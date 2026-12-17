'use strict';

/* ============================================================
 *  3D 美术资源：坐标换算、主题配色、材质缓存、几何体与兔子模型
 *  规则：1 个设计像素 = 0.02 世界单位，屏幕 1600×900 => 32×18 单位
 * ============================================================ */

const PX = 0.02;
const W3_H = VIEW_H * PX;      // 18：场景高度（含顶部边界）
const W3_DEPTH = 11;           // 场景纵深（前后边界之间）

const w3x = function (x) { return x * PX; };
const w3y = function (y) { return (VIEW_H - y) * PX; };
const w3s = function (v) { return v * PX; };

/* 每个主题的 3D 配色（与 2D 主题保持一致） */
const P3 = {
  grass: {
    sky: 0x8ee7ff, ground: 0x9a6136, groundTop: 0x6fce5a, groundDark: 0x6f4323,
    plat: 0xa86f40, platTop: 0x6fd05f, spike: 0x8a5a30, spikeLight: 0xc78c52,
    accent: 0xffd93d, deco: 0x3f9b4a, deco2: 0xff8fa8, wall: 0x9dffc0
  },
  desert: {
    sky: 0xffcf85, ground: 0xc88649, groundTop: 0xf0c784, groundDark: 0x9c6335,
    plat: 0xc2874d, platTop: 0xe6b878, spike: 0x5e9e48, spikeLight: 0x8fd06f,
    accent: 0x4fd3e0, deco: 0x4f9e4a, deco2: 0xffb347, wall: 0xffe08a
  },
  cave: {
    sky: 0x141a36, ground: 0x3d3250, groundTop: 0x6f5a8c, groundDark: 0x2a2238,
    plat: 0x5e4a76, platTop: 0x8b76a8, spike: 0x6fd8ee, spikeLight: 0xb5f6ff,
    accent: 0x8ef2ff, deco: 0x4b3d68, deco2: 0xff8fe0, wall: 0x8ef2ff
  }
};

/* ---------------- 材质缓存 ---------------- */
const MAT3 = {};
/* 统一的饱和度提升：颜色本来就是按屏幕色写的，直接提饱和比压灯光更稳，
   既不会把场景整体压暗，也不会让浅色（奶油色毛、白云）变脏 */
const SAT_BOOST = 1.9;
const SAT3 = {};
function satHex(color) {
  if (SAT3[color] !== undefined) return SAT3[color];
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  let out = color;
  if (hsl.s > 0.04) {
    const k = hsl.l > 0.85 ? 1.12 : SAT_BOOST;
    out = c.setHSL(hsl.h, Math.min(1, hsl.s * k), hsl.l).getHex();
  }
  SAT3[color] = out;
  return out;
}
function matKey(prefix, color, opts) {
  return prefix + color + '|' + (opts ? JSON.stringify(opts) : '');
}
function lam(color, opts) {
  const k = matKey('l', color, opts);
  if (!MAT3[k]) MAT3[k] = new THREE.MeshLambertMaterial(Object.assign({ color: satHex(color) }, opts || {}));
  return MAT3[k];
}
function pho(color, opts) {
  const k = matKey('p', color, opts);
  if (!MAT3[k]) MAT3[k] = new THREE.MeshPhongMaterial(Object.assign({ color: satHex(color), shininess: 60 }, opts || {}));
  return MAT3[k];
}
function bas(color, opts) {
  const k = matKey('b', color, opts);
  if (!MAT3[k]) MAT3[k] = new THREE.MeshBasicMaterial(Object.assign({ color: satHex(color) }, opts || {}));
  return MAT3[k];
}

/* ---------------- 几何体缓存（统一用单位尺寸 + 缩放） ---------------- */
const GEO3 = {};
function boxGeo() { return GEO3.box || (GEO3.box = new THREE.BoxGeometry(1, 1, 1)); }
function planeGeo() { return GEO3.plane || (GEO3.plane = new THREE.PlaneGeometry(1, 1)); }
function sphereGeo() { return GEO3.sphere || (GEO3.sphere = new THREE.SphereGeometry(1, 18, 14)); }
function domeGeo() {
  return GEO3.dome || (GEO3.dome = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
}
function cylGeo() { return GEO3.cyl || (GEO3.cyl = new THREE.CylinderGeometry(1, 1, 1, 16)); }
function coneGeo() { return GEO3.cone || (GEO3.cone = new THREE.ConeGeometry(1, 1, 14)); }
function octGeo() { return GEO3.oct || (GEO3.oct = new THREE.OctahedronGeometry(1, 0)); }
function icoGeo() { return GEO3.ico || (GEO3.ico = new THREE.IcosahedronGeometry(1, 0)); }
function torusGeo() { return GEO3.torus || (GEO3.torus = new THREE.TorusGeometry(1, 0.13, 8, 22)); }

function addBox(parent, w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(boxGeo(), material);
  m.scale.set(w, h, d);
  m.position.set(x || 0, y || 0, z || 0);
  parent.add(m);
  return m;
}
function addSphere(parent, r, material, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(sphereGeo(), material);
  m.scale.set(r * (sx === undefined ? 1 : sx), r * (sy === undefined ? 1 : sy), r * (sz === undefined ? 1 : sz));
  m.position.set(x || 0, y || 0, z || 0);
  parent.add(m);
  return m;
}
function addCyl(parent, r, h, material, x, y, z) {
  const m = new THREE.Mesh(cylGeo(), material);
  m.scale.set(r, h, r);
  m.position.set(x || 0, y || 0, z || 0);
  parent.add(m);
  return m;
}
function addCone(parent, r, h, material, x, y, z) {
  const m = new THREE.Mesh(coneGeo(), material);
  m.scale.set(r, h, r);
  m.position.set(x || 0, y || 0, z || 0);
  parent.add(m);
  return m;
}
function addOct(parent, r, material, x, y, z) {
  const m = new THREE.Mesh(octGeo(), material);
  m.scale.set(r, r * 1.6, r);
  m.position.set(x || 0, y || 0, z || 0);
  parent.add(m);
  return m;
}

/* ---------------- 星星 / 金币 ---------------- */
function starGeo3() {
  if (GEO3.star) return GEO3.star;
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 1 : 0.46;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 2
  });
  geo.center();
  GEO3.star = geo;
  return geo;
}

function makeStar(scale) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(starGeo3(), new THREE.MeshPhongMaterial({
    color: 0xffd93d, emissive: 0x9a6a00, shininess: 90, specular: 0xfff6c0
  }));
  m.scale.setScalar(scale || 0.42);
  m.rotation.y = Math.PI / 2;   // 星星正面朝向镜头（镜头在角色后方，沿 +x 看）
  g.add(m);
  g.userData.spin = m;
  return g;
}

function makeCoin() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(cylGeo(), new THREE.MeshPhongMaterial({
    color: 0xffd44d, emissive: 0x6b4600, shininess: 110, specular: 0xffffff
  }));
  m.scale.set(0.3, 0.08, 0.3);
  m.rotation.z = Math.PI / 2;   // 金币立起来正对镜头，旋转时才会一闪一闪
  g.add(m);
  g.userData.spin = g;
  return g;
}

/* ---------------- 脚下阴影（帮助判断落点） ---------------- */
let SHADOW_TEX = null;
function shadowTexture() {
  if (SHADOW_TEX) return SHADOW_TEX;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(24,16,12,0.55)');
  g.addColorStop(0.55, 'rgba(24,16,12,0.26)');
  g.addColorStop(1, 'rgba(24,16,12,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  SHADOW_TEX = new THREE.CanvasTexture(c);
  return SHADOW_TEX;
}

function makeShadowBlob(size) {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.9
  });
  const m = new THREE.Mesh(planeGeo(), mat);
  m.rotation.x = -Math.PI / 2;
  m.scale.set(size, size, 1);
  m.position.y = 0.02;
  m.renderOrder = 3;
  return m;
}

/* ---------------- 兔子模型（Q 版：奶油 / 白毛，蝴蝶结 / 小花，背带裤 / 连衣裙） ---------------- */
function makeBunny(id, costumeId) {
  const g = new THREE.Group();
  const isP1 = id !== 1;

  const furMat = lam(isP1 ? 0xf7e3ce : 0xffffff);
  const innerMat = lam(0xffc3cf);
  const cheekMat = lam(0xffb0bd, { transparent: true, opacity: 0.85 });
  const eyeMat = bas(0x241a17);
  const whiteMat = bas(0xffffff);
  const pinkMat = lam(0xf98ca6);
  const pinkDeep = lam(0xe0708f);
  const clothMat = lam(isP1 ? 0x7ba7cd : 0xf7d97e);   // 蓝色背带裤 / 黄色连衣裙
  const clothDeep = lam(isP1 ? 0x6289ad : 0xe6c257);
  const padMat = lam(0xffb6c0);

  // 身体：下宽上窄的圆肚子
  const body = addSphere(g, 0.30, furMat, 0, 0.35, 0, 1, 0.95, 0.9);
  // 头：大头身比例
  const head = addSphere(g, 0.34, furMat, 0, 0.78, 0, 1.02, 0.96, 0.98);

  // 耳朵：内层粉色，向外微微张开
  function buildEar(sign) {
    const ear = new THREE.Group();
    ear.position.set(sign * 0.125, 0.96, -0.02);
    addSphere(ear, 0.058, furMat, 0, 0.16, 0, 1, 2.75, 0.7);
    addSphere(ear, 0.042, innerMat, 0, 0.17, 0.05, 1, 2.55, 0.5);
    g.add(ear);
    return ear;
  }
  const earL = buildEar(-1);
  const earR = buildEar(1);

  // 大黑眼睛 + 高光
  const eyeL = addSphere(g, 0.075, eyeMat, -0.135, 0.79, 0.285, 0.92, 1, 0.55);
  const eyeR = addSphere(g, 0.075, eyeMat, 0.135, 0.79, 0.285, 0.92, 1, 0.55);
  addSphere(g, 0.026, whiteMat, -0.112, 0.815, 0.322);
  addSphere(g, 0.026, whiteMat, 0.158, 0.815, 0.322);
  addSphere(g, 0.013, whiteMat, -0.165, 0.772, 0.318);
  addSphere(g, 0.013, whiteMat, 0.105, 0.772, 0.318);

  // 腮红 / 鼻子 / 张嘴笑
  addSphere(g, 0.065, cheekMat, -0.225, 0.715, 0.215, 1, 0.8, 0.5);
  addSphere(g, 0.065, cheekMat, 0.225, 0.715, 0.215, 1, 0.8, 0.5);
  addSphere(g, 0.024, pinkDeep, 0, 0.752, 0.318, 1.2, 0.85, 0.6);
  addSphere(g, 0.055, lam(0x6d3a3a), 0, 0.698, 0.302, 1, 0.8, 0.32);
  addSphere(g, 0.03, lam(0xff8fa8), 0, 0.682, 0.312, 1, 0.62, 0.3);

  // 胡须
  const whiskMat = lam(isP1 ? 0xdcc0a6 : 0xd8d2c8);
  for (let s = -1; s <= 1; s += 2) {
    for (let w = 0; w < 2; w++) {
      const wh = addBox(g, 0.115, 0.006, 0.006, whiskMat, s * 0.265, 0.722 + w * 0.028, 0.235);
      wh.rotation.set(0, s * 0.55, s * (0.12 - w * 0.26));
    }
  }
  // 头顶一撮碎毛
  const tuft = new THREE.Group();
  tuft.position.set(0, 1.07, 0.05);
  for (let t = 0; t < 3; t++) {
    addSphere(tuft, 0.05, furMat, (t - 1) * 0.048, (1 - Math.abs(t - 1)) * 0.03, 0, 1, 0.85, 0.65);
  }
  g.add(tuft);

  // 头饰：1P 粉色蝴蝶结，2P 粉色小花
  const acc = new THREE.Group();
  if (isP1) {
    acc.position.set(-0.12, 1.075, 0.14);
    acc.rotation.set(0.12, -0.15, 0.34);
    addSphere(acc, 0.062, pinkMat, -0.068, 0, 0, 1.12, 1.15, 0.42);
    addSphere(acc, 0.062, pinkMat, 0.068, 0, 0, 1.12, 1.15, 0.42);
    addSphere(acc, 0.042, pinkDeep, 0, 0, 0.008, 1, 1, 0.8);
    addCone(acc, 0.02, 0.07, pinkMat, -0.085, -0.058, 0).rotation.z = 0.8;
    addCone(acc, 0.02, 0.07, pinkMat, 0.085, -0.058, 0).rotation.z = -0.8;
  } else {
    acc.position.set(0.17, 1.01, 0.2);
    acc.rotation.set(0.3, 0.32, -0.35);
    for (let k = 0; k < 5; k++) {
      const a = (Math.PI * 2 / 5) * k - Math.PI / 2;
      addSphere(acc, 0.042, pinkMat, Math.cos(a) * 0.082, Math.sin(a) * 0.082, 0, 1.1, 1.1, 0.32);
    }
    addSphere(acc, 0.03, lam(0xffd45c), 0, 0, 0.016, 1, 1, 0.55);
  }
  g.add(acc);

  // 衣服
  if (isP1) {
    // 蓝色背带裤
    addSphere(g, 0.305, clothMat, 0, 0.30, 0, 1, 0.76, 0.94);
    addSphere(g, 0.115, clothMat, 0, 0.485, 0.235, 1.2, 0.95, 0.4);
    addSphere(g, 0.034, whiteMat, 0, 0.49, 0.285, 1, 1, 0.4);
    addSphere(g, 0.016, lam(0xffd45c), 0, 0.49, 0.30, 1, 1, 0.5);
    // 背带扣子
    addSphere(g, 0.019, lam(0xffd45c), -0.086, 0.552, 0.268, 1, 1, 0.6);
    addSphere(g, 0.019, lam(0xffd45c), 0.086, 0.552, 0.268, 1, 1, 0.6);
  } else {
    // 黄色连衣裙：A 字裙摆 + 圆上装
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.355, 0.3, 22, 1), clothMat);
    skirt.scale.set(1, 1, 0.94);
    skirt.position.set(0, 0.24, 0);
    g.add(skirt);
    addSphere(g, 0.31, clothMat, 0, 0.37, 0, 1, 0.78, 0.95);
    // 腰间缎带 + 蝴蝶结
    addCyl(g, 0.315, 0.028, pinkMat, 0, 0.405, 0);
    addSphere(g, 0.038, pinkDeep, -0.05, 0.405, 0.3, 1.3, 0.9, 0.55);
    addSphere(g, 0.038, pinkDeep, 0.05, 0.405, 0.3, 1.3, 0.9, 0.55);
    addSphere(g, 0.05, pinkMat, 0.1, 0.44, 0.245, 1.2, 1.2, 0.5);
    addSphere(g, 0.026, lam(0xffd45c), 0.1, 0.44, 0.262, 1, 1, 0.6);
  }

  // 手（抱在身前）
  const armZ = 0.235;
  const armL = addSphere(g, 0.076, furMat, -0.2, 0.4, armZ);
  const armR = addSphere(g, 0.076, furMat, 0.2, 0.4, armZ);

  // 手里的小道具：1P 胡萝卜，2P 小黄花
  const prop = new THREE.Group();
  if (isP1) {
    prop.position.set(0.02, 0.40, 0.325);
    prop.rotation.set(0.12, 0, 0.42);
    const carrot = new THREE.Mesh(coneGeo(), lam(0xf7923c));
    carrot.scale.set(0.088, 0.24, 0.088);
    carrot.rotation.z = Math.PI;
    carrot.position.y = -0.015;
    prop.add(carrot);
    addSphere(prop, 0.086, lam(0xf7923c), 0, 0.092, 0, 1, 0.5, 1);
    for (let k = -1; k <= 1; k++) {
      addCone(prop, 0.026, 0.12, lam(0x5aa84a), k * 0.045, 0.175, 0).rotation.z = k * 0.45;
    }
  } else {
    prop.position.set(0.235, 0.42, 0.245);
    prop.rotation.set(0.1, 0, -0.22);
    addCyl(prop, 0.013, 0.34, lam(0x4f9e4a), 0, 0.05, 0);
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI * 2 / 6) * k;
      addSphere(prop, 0.048, lam(0xffd75e), Math.cos(a) * 0.072, 0.235 + Math.sin(a) * 0.072, 0, 1, 1, 0.45);
    }
    addSphere(prop, 0.038, lam(0xffb347), 0, 0.235, 0.018, 1, 1, 0.6);
  }
  g.add(prop);

  // 脚：圆滚滚的兔爪，带粉色肉垫
  const footY = 0.068;
  const footL = addSphere(g, 0.105, furMat, -0.145, footY, 0.1, 1, 0.62, 1.3);
  const footR = addSphere(g, 0.105, furMat, 0.145, footY, 0.1, 1, 0.62, 1.3);
  addSphere(g, 0.045, padMat, -0.145, footY + 0.035, 0.19, 1, 0.3, 0.9);
  addSphere(g, 0.045, padMat, 0.145, footY + 0.035, 0.19, 1, 0.3, 0.9);

  // 尾巴
  addSphere(g, 0.1, furMat, 0, 0.29, -0.27);

  const parts = {
    body: body, head: head, earL: earL, earR: earR,
    eyeL: eyeL, eyeR: eyeR, armL: armL, armR: armR,
    footL: footL, footR: footR, prop: prop, costume: null,
    // 动画用的基准值，改模型时不用再去动 scene3d
    earTilt: 0.13,
    eyeBase: [0.069, 0.075, 0.041],
    headY: 0.78,
    footY: footY,
    armZ: armZ,
    propBaseY: prop.position.y,
    propBaseRZ: prop.rotation.z,
    shadow: makeShadowBlob(0.95)
  };
  g.add(parts.shadow);
  // 戴帽子类服饰时：耳朵向后折起、藏起头顶碎毛和默认头饰，帽子才不会穿模
  const HAT_COSTUMES = ['straw', 'tophat', 'guard', 'crown', 'halo', 'poop'];
  if (HAT_COSTUMES.indexOf(costumeId) >= 0) {
    earL.rotation.set(-1.15, -0.35, earL.rotation.z);
    earR.rotation.set(-1.15, 0.35, earR.rotation.z);
    parts.earTilt = 0.55;
    tuft.visible = false;
    acc.visible = false;
  }
  parts.costume = makeCostume(g, costumeId, isP1);
  g.userData.parts = parts;
  return g;
}

/* 服饰：用简单几何体表现，保证 3D 下也能一眼认出。
   坐标已按头部尺寸核对：帽檐贴在头顶（世界 y≈1.11），耳朵折起后不会穿插 */
function makeCostume(g, id, isP1) {
  const group = new THREE.Group();
  group.position.y = 0.16;   // 头部抬高后，帽子类饰品整体上移
  g.add(group);
  if (!id || id === 'none') return null;
  // 与角色服装同色系，避免撞色
  const clothDeepCol = isP1 ? 0x6289ad : 0xe6c257;

  if (id === 'straw') {
    const brim = new THREE.Mesh(cylGeo(), lam(0xf0cf7a));
    brim.scale.set(0.34, 0.022, 0.34);
    brim.position.set(0, 0.95, 0);
    group.add(brim);
    // 帽顶半球：底缘半径与头部在该高度的轮廓吻合，正好扣在头顶
    addSphere(group, 0.22, lam(0xe8bf63), 0, 0.97, 0, 1, 0.55, 1);
    const band = new THREE.Mesh(cylGeo(), lam(clothDeepCol));
    band.scale.set(0.225, 0.04, 0.225);
    band.position.set(0, 0.99, 0);
    group.add(band);
  } else if (id === 'shades') {
    // 镜框贴在眼睛前面（眼睛中心 y0.79、镜面 z≈0.326）
    addBox(group, 0.46, 0.1, 0.05, bas(0x1b1b24), 0, 0.64, 0.335);
    addBox(group, 0.05, 0.03, 0.03, bas(0x1b1b24), 0, 0.65, 0.345);
    addBox(group, 0.09, 0.03, 0.015, bas(0x6f8fb0), -0.1, 0.665, 0.365);
    addBox(group, 0.05, 0.02, 0.015, bas(0x6f8fb0), 0.13, 0.66, 0.365);
  } else if (id === 'bunny') {
    // 胡萝卜斜挎在背后，刚好贴着背部曲面，不穿进身体
    const carrot = new THREE.Group();
    carrot.position.set(0.2, 0.3, -0.36);
    carrot.rotation.set(-0.15, 0, 0.5);
    addCone(carrot, 0.09, 0.42, lam(0xff9a3c), 0, 0, 0);
    addCone(carrot, 0.055, 0.14, lam(0x4faa4a), 0, 0.26, 0);
    group.add(carrot);
  } else if (id === 'cape') {
    // 披风：开口圆筒壳垂在背部，肩部窄、下摆宽，从后面看能包住身体又不遮头
    const capeCol = isP1 ? 0x3f8fd4 : 0xd2395c;
    const shellGeo = new THREE.CylinderGeometry(0.24, 0.4, 0.62, 14, 1, true, Math.PI - 0.75, 1.5);
    const cape = new THREE.Mesh(shellGeo, lam(capeCol, { side: THREE.DoubleSide }));
    cape.position.set(0, 0.36, -0.02);
    group.add(cape);
    addSphere(group, 0.035, pho(0xffd35c, { emissive: 0x6a4c00, shininess: 100 }), 0, 0.4, 0.21);
  } else if (id === 'tophat') {
    const brim = new THREE.Mesh(cylGeo(), bas(0x22222c));
    brim.scale.set(0.3, 0.025, 0.3);
    brim.position.set(0, 0.95, 0);
    group.add(brim);
    const top = new THREE.Mesh(cylGeo(), bas(0x2a2a36));
    top.scale.set(0.185, 0.26, 0.185);
    top.position.set(0, 1.1, 0);
    group.add(top);
    const band = new THREE.Mesh(cylGeo(), bas(clothDeepCol));
    band.scale.set(0.19, 0.06, 0.19);
    band.position.set(0, 1.0, 0);
    group.add(band);
  } else if (id === 'guard') {
    const brim = new THREE.Mesh(cylGeo(), bas(0x243a5c));
    brim.scale.set(0.3, 0.025, 0.3);
    brim.position.set(0, 0.95, 0);
    group.add(brim);
    const top = new THREE.Mesh(cylGeo(), bas(0x2c4a72));
    top.scale.set(0.215, 0.13, 0.215);
    top.position.set(0, 1.045, 0);
    group.add(top);
    // 帽檐向前伸出，徽章嵌在帽墙正面
    addBox(group, 0.3, 0.03, 0.14, bas(0x243a5c), 0, 0.945, 0.22);
    addBox(group, 0.1, 0.06, 0.025, bas(0xffd93d), 0, 1.05, 0.215);
  } else if (id === 'crown') {
    // 环带正好套住头顶轮廓，尖齿圈在折耳上方
    const ring = new THREE.Mesh(cylGeo(), new THREE.MeshPhongMaterial({ color: 0xffd23f, emissive: 0x7a5200, shininess: 120 }));
    ring.scale.set(0.19, 0.085, 0.19);
    ring.position.set(0, 0.94, 0);
    group.add(ring);
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 / 5) * i;
      addCone(group, 0.045, 0.11, matGold(), Math.cos(a) * 0.155, 1.04, Math.sin(a) * 0.155);
    }
    addSphere(group, 0.035, bas(0xff5d7a), 0, 0.98, 0.19);
  } else if (id === 'halo') {
    const halo = new THREE.Mesh(torusGeo(), new THREE.MeshBasicMaterial({ color: 0xfff0a0 }));
    halo.rotation.x = Math.PI / 2;
    halo.scale.set(0.22, 0.22, 0.22);
    halo.position.set(0, 1.16, 0);
    group.add(halo);
  } else if (id === 'poop') {
    // 缩小后正好坐在头顶，不再顶到耳朵
    addSphere(group, 0.125, lam(0xc98a18), 0, 0.94, 0, 1, 0.55, 1);
    addSphere(group, 0.092, lam(0xf0b52e), 0, 1.015, 0, 1, 0.55, 1);
    addSphere(group, 0.062, lam(0xffd45c), 0, 1.075, 0, 1, 0.6, 1);
  }
  group.userData.id = id;
  return group;
}

function matGold() {
  return new THREE.MeshPhongMaterial({ color: 0xffd23f, emissive: 0x6b4600, shininess: 110 });
}

/* ---------------- 场景构件 ---------------- */
function makeGroundSeg(themeKey, pal, seg) {
  const g = new THREE.Group();
  const w = w3x(seg.w);
  const topY = w3y(seg.y);
  const depth = W3_DEPTH;
  const height = topY + 2.5;
  const sideMat = lam(pal.ground);
  const topMat = lam(pal.groundTop);
  const bottomMat = lam(pal.groundDark);
  const mats = [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat];
  const box = new THREE.Mesh(boxGeo(), mats);
  box.scale.set(w, height, depth);
  box.position.set(0, topY - height / 2, 0);
  g.add(box);
  // 顶面草/沙层
  const cap = addBox(g, Math.max(0.02, w - 0.04), 0.16, depth * 0.98, topMat, 0, topY + 0.02, 0);
  cap.renderOrder = 1;
  // 土层纹理小石子
  const stoneMat = lam(pal.groundDark);
  const rng = mulberry32(seg.x * 31 + seg.w);
  for (let i = 0; i < Math.min(16, Math.floor(seg.w / 110)); i++) {
    const sx = rng() * w - w / 2;
    addSphere(g, 0.12 + rng() * 0.1, stoneMat, sx, topY - 0.5 - rng() * 1.2, depth / 2 - 0.02, 1, 0.7, 0.25);
  }
  // 地面装饰
  addGroundDecor(g, themeKey, pal, seg, topY);
  return g;
}

function addGroundDecor(g, themeKey, pal, seg, topY) {
  const rng = mulberry32(seg.x * 7 + seg.w * 3 + 11);
  const count = Math.max(3, Math.floor(seg.w / 190));
  for (let i = 0; i < count; i++) {
    const x = (rng() * 0.92 + 0.04) * w3x(seg.w) - w3x(seg.w) / 2;
    const z = (rng() - 0.5) * (W3_DEPTH - 3.4);
    if (themeKey === 'grass') {
      if (rng() < 0.55) {
        // 草丛
        const tuft = new THREE.Group();
        tuft.position.set(x, topY, z);
        for (let k = 0; k < 3; k++) {
          const blade = addCone(tuft, 0.1, 0.36 + rng() * 0.22, lam(pal.deco), (k - 1) * 0.14, 0.18, 0);
          blade.rotation.z = (k - 1) * 0.22;
        }
        g.add(tuft);
      } else if (rng() < 0.5) {
        // 小花
        const flower = new THREE.Group();
        flower.position.set(x, topY + 0.16, z);
        addCyl(flower, 0.02, 0.3, lam(0x4f9e4a), 0, -0.15, 0);
        addSphere(flower, 0.07, lam(pal.deco2), 0, 0, 0);
        g.add(flower);
      } else {
        // 小灌木
        const bush = new THREE.Group();
        bush.position.set(x, topY, z);
        addSphere(bush, 0.34, lam(0x2f8442), 0, 0.2, 0, 1, 0.8, 1);
        addSphere(bush, 0.22, lam(0x48a755), 0.24, 0.14, 0.1, 1, 0.75, 1);
        g.add(bush);
      }
    } else if (themeKey === 'desert') {
      if (rng() < 0.5) {
        // 仙人掌
        const cactus = new THREE.Group();
        cactus.position.set(x, topY, z);
        addCyl(cactus, 0.12, 0.72, lam(0x4f9e4a), 0, 0.36, 0);
        addCyl(cactus, 0.07, 0.3, lam(0x4f9e4a), -0.16, 0.42, 0).rotation.z = 0.6;
        addCyl(cactus, 0.07, 0.26, lam(0x4f9e4a), 0.16, 0.3, 0).rotation.z = -0.6;
        g.add(cactus);
      } else {
        // 沙石堆
        addSphere(g, 0.22 + rng() * 0.16, lam(0xa9713d), x, topY + 0.08, z, 1, 0.5, 1);
      }
    } else {
      // 洞穴发光晶体
      const crystal = new THREE.Group();
      crystal.position.set(x, topY, z);
      const cMat = new THREE.MeshPhongMaterial({
        color: rng() < 0.5 ? 0x8ef2ff : 0xff8fe0, emissive: rng() < 0.5 ? 0x1f7f96 : 0x8f2f6a, shininess: 120
      });
      addOct(crystal, 0.16 + rng() * 0.12, cMat, 0, 0.3, 0);
      addOct(crystal, 0.1 + rng() * 0.08, cMat, 0.22, 0.16, 0.1);
      g.add(crystal);
    }
  }
}

function makePlatform(pal, p) {
  const g = new THREE.Group();
  const w = w3x(p.w);
  const depth = p.d ? w3x(p.d) : W3_DEPTH;
  if (p.type === 'bouncy') {
    // 蘑菇弹跳台：菌盖顶面正好落在碰撞面上，踩上去才不会觉得陷进去
    const stemMat = lam(0xe8dcc0);
    addCyl(g, 0.24, 0.9, stemMat, -w * 0.2, -0.62, 0);
    addCyl(g, 0.24, 0.9, stemMat, w * 0.2, -0.62, 0);
    addSphere(g, 1, lam(0xffc94d), 0, -0.34, 0, w * 0.56, 0.34, depth * 0.52);
    g.userData.kind = 'bouncy';
  } else if (p.type === 'ice') {
    const iceMat = new THREE.MeshPhongMaterial({
      color: 0x9fe8f7, emissive: 0x1d5c72, shininess: 130, transparent: true, opacity: 0.82
    });
    addBox(g, w, 0.5, depth, iceMat, 0, -0.25, 0);
    addBox(g, w * 0.96, 0.08, depth * 0.96, bas(0xe6ffff, { transparent: true, opacity: 0.7 }), 0, 0.02, 0);
    for (let i = 0; i < 3; i++) {
      addCone(g, 0.1, 0.34, bas(0xd8fdff, { transparent: true, opacity: 0.75 }), (i - 1) * w * 0.3, -0.62, depth * 0.28);
    }
    g.userData.kind = 'ice';
  } else {
    const bodyMat = lam(pal.plat);
    const topMat = lam(pal.platTop);
    addBox(g, w, 0.52, depth, bodyMat, 0, -0.26, 0);
    addBox(g, w * 0.98, 0.12, depth * 0.98, topMat, 0, 0.02, 0);
    if (p.moving) {
      // 移动平台：加发光边条
      addBox(g, w * 0.9, 0.04, 0.14, bas(pal.accent, { transparent: true, opacity: 0.85 }), 0, 0.1, depth * 0.42);
      addBox(g, w * 0.9, 0.04, 0.14, bas(pal.accent, { transparent: true, opacity: 0.85 }), 0, 0.1, -depth * 0.42);
      g.userData.kind = 'moving';
    } else {
      g.userData.kind = 'normal';
    }
  }
  return g;
}

function makeSpikeRow(pal, s) {
  const g = new THREE.Group();
  const w = w3x(s.w);
  const depth = w3x(s.d || 120);
  const h = w3x(s.h || 32);
  const count = Math.max(1, Math.floor(s.w / 24));
  const step = w / count;
  const bodyMat = lam(pal.spike);
  const lightMat = lam(pal.spikeLight);
  // 沿纵深方向铺满整块尖刺阵
  const rows = Math.max(2, Math.round(depth / 1.0));
  const zStep = depth / rows;
  for (let r = 0; r < rows; r++) {
    const z = (r - (rows - 1) / 2) * zStep;
    for (let i = 0; i < count; i++) {
      const x = -w / 2 + step * (i + 0.5);
      addCone(g, step * 0.48, h, bodyMat, x, h / 2, z);
      addCone(g, step * 0.24, h * 0.55, lightMat, x + step * 0.08, h * 0.3, z + 0.09);
    }
  }
  addBox(g, w + 0.1, 0.16, depth + 0.4, lam(pal.groundDark), 0, -0.06, 0);
  return g;
}

/* ---------------- 悬浮岛屿：不规则岩体 / 瀑布 / 垂藤 ---------------- */
function islandEdgePoint(a, rx, rz) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const p = 0.52;
  return {
    x: (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), p) * rx,
    z: (s < 0 ? -1 : 1) * Math.pow(Math.abs(s), p) * rz
  };
}

function pushIslandFace(pos, col, a, b, c, color) {
  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
}

function saturate(c, k) {
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const boost = hsl.l > 0.85 ? 1.12 : (k || SAT_BOOST);
  if (hsl.s > 0.02) c.setHSL(hsl.h, Math.min(1, hsl.s * boost), hsl.l);
  return c;
}

function islandRockColor(themeKey, rng, moss) {
  let palette;
  if (moss) {
    palette = themeKey === 'desert'
      ? [0x58623c, 0x465638, 0x6c7040]
      : [0x244d38, 0x2f6240, 0x3b7346, 0x294f3b];
  } else if (themeKey === 'desert') {
    palette = [0x4c4b4d, 0x5c5750, 0x6d6253, 0x3d4148, 0x776a58];
  } else if (themeKey === 'cave') {
    palette = [0x222a43, 0x2b3550, 0x35415a, 0x29324b, 0x414b62];
  } else {
    palette = [0x283b4d, 0x334a5b, 0x3e5565, 0x243449, 0x53616b];
  }
  return saturate(new THREE.Color(palette[(rng() * palette.length) | 0]).multiplyScalar(0.86 + rng() * 0.28));
}

function makeIslandBody(themeKey, pal, isl, rng) {
  const group = new THREE.Group();
  const w = w3x(isl.w);
  const d = w3x(isl.d);
  const h = w3x(isl.h);
  const bodyH = Math.max(4.2, Math.min(h * 2.6, Math.min(w, d) * 1.35));
  const tipH = bodyH * (0.38 + rng() * 0.18);
  const segments = isl.w * isl.d > 420000 ? 22 : 16;
  const defs = [
    { y: 0, s: 1.0, j: 0.025 },
    { y: -0.32, s: 1.025, j: 0.06 },
    { y: -bodyH * 0.22, s: 0.94, j: 0.12 },
    { y: -bodyH * 0.47, s: 0.86, j: 0.14 },
    { y: -bodyH * 0.72, s: 0.69, j: 0.16 },
    { y: -bodyH, s: 0.49, j: 0.15 },
    { y: -bodyH - tipH * 0.62, s: 0.24, j: 0.12 },
    { y: -bodyH - tipH, s: 0.025, j: 0.02 }
  ];
  const rings = [];
  for (let k = 0; k < defs.length; k++) {
    const def = defs[k];
    const ring = [];
    const ox = k < 2 ? 0 : (rng() - 0.5) * w * 0.045;
    const oz = k < 2 ? 0 : (rng() - 0.5) * d * 0.045;
    for (let i = 0; i < segments; i++) {
      const a = Math.PI * 2 * i / segments;
      const jitter = 1 + (rng() - 0.5) * def.j * 2;
      const p = islandEdgePoint(a, w * 0.5 * def.s * jitter, d * 0.5 * def.s * jitter);
      ring.push(new THREE.Vector3(p.x + ox, def.y + (k < 2 ? 0 : (rng() - 0.5) * 0.22), p.z + oz));
    }
    rings.push(ring);
  }

  const rockPos = [];
  const rockCol = [];
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < segments; i++) {
      const n = (i + 1) % segments;
      const ui = rings[k][i];
      const un = rings[k][n];
      const li = rings[k + 1][i];
      const ln = rings[k + 1][n];
      const c1 = islandRockColor(themeKey, rng, k === 0);
      const c2 = islandRockColor(themeKey, rng, k === 0);
      pushIslandFace(rockPos, rockCol, ui, un, li, c1);
      pushIslandFace(rockPos, rockCol, un, ln, li, c2);
    }
  }
  const rockGeo = new THREE.BufferGeometry();
  rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(rockPos, 3));
  rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(rockCol, 3));
  rockGeo.computeVertexNormals();
  const rockMesh = new THREE.Mesh(rockGeo, lam(0xffffff, { vertexColors: true, flatShading: true }));
  group.add(rockMesh);

  // 顶面仍保持平面，与物理碰撞面一致；边缘只做轻微自然起伏
  const capPos = [];
  const capCol = [];
  const capBase = themeKey === 'desert' ? 0x8c7544 : (themeKey === 'cave' ? 0x244d43 : 0x326c38);
  const center = new THREE.Vector3(0, 0.015, 0);
  for (let i = 0; i < segments; i++) {
    const n = (i + 1) % segments;
    const color = saturate(new THREE.Color(capBase).multiplyScalar(0.97 + rng() * 0.07));
    pushIslandFace(capPos, capCol, center, rings[0][n], rings[0][i], color);
  }
  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  capGeo.setAttribute('color', new THREE.Float32BufferAttribute(capCol, 3));
  capGeo.computeVertexNormals();
  group.add(new THREE.Mesh(capGeo, lam(0xffffff, { vertexColors: true, flatShading: true })));

  return { group: group, rim: rings[0], bodyH: bodyH, tipH: tipH, w: w, d: d };
}

function addBranch(parent, from, to, radius, material) {
  const delta = new THREE.Vector3().subVectors(to, from);
  const len = delta.length();
  const mesh = new THREE.Mesh(cylGeo(), material);
  mesh.scale.set(radius, len, radius);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  parent.add(mesh);
  return mesh;
}

function addHangingVine(parent, start, length, rng, glowing) {
  const sway = (rng() - 0.5) * 0.45;
  const points = [
    start.clone(),
    new THREE.Vector3(start.x * 1.015 + sway, -length * 0.28, start.z * 1.015),
    new THREE.Vector3(start.x * 0.985 - sway * 0.4, -length * 0.66, start.z * 0.985 + sway * 0.3),
    new THREE.Vector3(start.x * 0.94 + sway * 0.2, -length, start.z * 0.94)
  ];
  const curve = new THREE.CatmullRomCurve3(points);
  const vine = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 12, 0.018 + rng() * 0.018, 4, false),
    lam(glowing ? 0x2b8974 : 0x285b35)
  );
  parent.add(vine);
  const leafMat = lam(glowing ? 0x4bc69a : 0x377743);
  for (let i = 1; i < 4; i++) {
    const p = curve.getPoint(i * 0.22);
    addSphere(parent, 0.065 + rng() * 0.035, leafMat, p.x + 0.04, p.y, p.z, 1.5, 0.5, 0.8);
  }
}

let WATERFALL_TEXTURE = null;
function waterfallTexture() {
  if (WATERFALL_TEXTURE) return WATERFALL_TEXTURE;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 64; x++) {
      const u = x / 63;
      const edge = Math.pow(Math.sin(u * Math.PI), 0.55);
      const streak = 0.45 + 0.55 * Math.abs(Math.sin(x * 0.71 + y * 0.075 + Math.sin(y * 0.03) * 2));
      const broken = 0.75 + 0.25 * Math.sin(y * 0.19 + x * 0.37);
      const alpha = edge * streak * broken;
      const idx = (y * 64 + x) * 4;
      image.data[idx] = 174 + Math.round(streak * 70);
      image.data[idx + 1] = 226 + Math.round(streak * 25);
      image.data[idx + 2] = 255;
      image.data[idx + 3] = Math.round(alpha * 225);
    }
  }
  ctx.putImageData(image, 0, 0);
  WATERFALL_TEXTURE = new THREE.CanvasTexture(canvas);
  WATERFALL_TEXTURE.wrapS = THREE.RepeatWrapping;
  WATERFALL_TEXTURE.wrapT = THREE.RepeatWrapping;
  WATERFALL_TEXTURE.repeat.set(1, 1.8);
  return WATERFALL_TEXTURE;
}

let WATERFALL_TEXTURE_BACK = null;
function waterfallTextureBack() {
  if (WATERFALL_TEXTURE_BACK) return WATERFALL_TEXTURE_BACK;
  // 同一张水纹克隆一份：后方水带滚动更慢、更淡，制造纵深
  WATERFALL_TEXTURE_BACK = waterfallTexture().clone();
  WATERFALL_TEXTURE_BACK.wrapS = THREE.RepeatWrapping;
  WATERFALL_TEXTURE_BACK.wrapT = THREE.RepeatWrapping;
  WATERFALL_TEXTURE_BACK.repeat.set(1, 1.15);
  WATERFALL_TEXTURE_BACK.needsUpdate = true;
  return WATERFALL_TEXTURE_BACK;
}

let STREAM_TEXTURE = null;
/* 岛顶溪流专用贴图：连续的水道（不是瀑布那种断续水膜），
   中间实、两侧渐隐，带顺流方向的水纹 */
function streamTexture() {
  if (STREAM_TEXTURE) return STREAM_TEXTURE;
  const W = 64;
  const H = 64;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      // 两侧各 16% 渐隐，水道边缘柔和不出现直线
      const e = Math.min(1, Math.min(u, 1 - u) / 0.16);
      const edge = Math.pow(e, 0.75);
      // 顺流方向的细水纹
      const line = 0.5 + 0.5 * Math.sin(v * 9.0 + Math.sin(u * 5.0) * 1.2);
      const fine = 0.5 + 0.5 * Math.sin(v * 26.0 + u * 7.0);
      const lum = 0.84 + 0.16 * (line * 0.6 + fine * 0.4);
      const idx = (y * W + x) * 4;
      image.data[idx] = Math.round(112 + 52 * lum);
      image.data[idx + 1] = Math.round(198 + 42 * lum);
      image.data[idx + 2] = 250;
      image.data[idx + 3] = Math.max(0, Math.min(255, Math.round(edge * (0.78 + 0.22 * lum) * 255)));
    }
  }
  ctx.putImageData(image, 0, 0);
  STREAM_TEXTURE = new THREE.CanvasTexture(canvas);
  STREAM_TEXTURE.wrapS = THREE.RepeatWrapping;
  STREAM_TEXTURE.wrapT = THREE.RepeatWrapping;
  STREAM_TEXTURE.repeat.set(1, 3.0);
  return STREAM_TEXTURE;
}

/* 水帘几何：上窄下宽的梯形，水往下落时自然摊开 */
function waterRibbonGeometry(height, topW, botW, rows) {
  const r = rows || 10;
  const pos = [];
  const uv = [];
  for (let i = 0; i < r; i++) {
    const t0 = i / r;
    const t1 = (i + 1) / r;
    const w0 = (topW + (botW - topW) * t0) * 0.5;
    const w1 = (topW + (botW - topW) * t1) * 0.5;
    const y0 = -height * t0;
    const y1 = -height * t1;
    pos.push(-w0, y0, 0, w0, y0, 0, -w1, y1, 0);
    uv.push(0, t0, 1, t0, 0, t1);
    pos.push(w0, y0, 0, w1, y1, 0, -w1, y1, 0);
    uv.push(1, t0, 1, t1, 0, t1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/* 岛顶溪流：躺在岛面上的一段水带，从岛内缓缓流向边缘再溢下去。
   沿 -z 方向铺开（z=-len 是岛内，z=0 是石缘） */
function topStreamGeometry(len, wIn, wOut, meander, rows) {
  const r = rows || 14;
  const pos = [];
  const uv = [];
  function pt(t, side) {
    const z = -len + len * t;
    const w = (wIn + (wOut - wIn) * t) * 0.5;
    // 轻微蜿蜒，像自然汇成的小水沟
    const xOff = Math.sin(t * 2.6) * meander;
    return { x: xOff + side * w, z: z, u: (side + 1) * 0.5, v: t };
  }
  for (let i = 0; i < r; i++) {
    const t0 = i / r;
    const t1 = (i + 1) / r;
    const a = pt(t0, -1);
    const b = pt(t0, 1);
    const c = pt(t1, -1);
    const d = pt(t1, 1);
    pos.push(a.x, 0, a.z, b.x, 0, b.z, c.x, 0, c.z);
    uv.push(a.u, a.v, b.u, b.v, c.u, c.v);
    pos.push(b.x, 0, b.z, d.x, 0, d.z, c.x, 0, c.z);
    uv.push(b.u, b.v, d.u, d.v, c.u, c.v);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function addWaterfall(parent, edge, height, width, rng, topLen) {
  const group = new THREE.Group();
  group.position.set(edge.x, -0.06, edge.z);
  group.rotation.y = Math.atan2(edge.x, edge.z);
  const streamLen = topLen || 0;
  let streamMat = null;

  // 岛顶溪流：一条从岛内流向石缘的水道，说明水是从岛顶流下来的
  if (streamLen > 0.5) {
    // 河床：略宽的深色水沟，让水看起来是嵌在岛面上的
    const bedMat = bas(0x2b6b52, { transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    const bed = new THREE.Mesh(
      topStreamGeometry(streamLen, width * 0.5, width * 1.12, width * 0.3, 14), bedMat
    );
    bed.position.set(0, 0.068, 0);
    group.add(bed);
    // 水面：连续的水道
    const sMat = new THREE.MeshBasicMaterial({
      map: streamTexture(), color: 0xdff6ff, transparent: true, opacity: 0.92,
      depthWrite: false, side: THREE.DoubleSide
    });
    const stream = new THREE.Mesh(
      topStreamGeometry(streamLen, width * 0.36, width * 0.9, width * 0.3, 14), sMat
    );
    stream.position.set(0, 0.085, 0);
    group.add(stream);
    streamMat = sMat;
    // 石缘处翻起的一小簇白沫，把溪流和落水接起来
    const r = width * 0.13;
    const foam = new THREE.Mesh(icoGeo(), bas(0xf2fdff, { transparent: true, opacity: 0.95, depthWrite: false }));
    foam.scale.set(r, r * 0.36, r);
    foam.position.set(0, 0.06, -0.03);
    foam.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    group.add(foam);
  }

  // 后层：更宽更淡的下坠水带，让水流看起来有厚度
  const matBack = new THREE.MeshBasicMaterial({
    map: waterfallTextureBack(), color: 0xa8e8fa, transparent: true, opacity: 0.5,
    depthWrite: false, side: THREE.DoubleSide
  });
  const back = new THREE.Mesh(waterRibbonGeometry(height * 0.98, width * 0.95, width * 1.6, 8), matBack);
  back.position.set(0, 0, -0.03);
  group.add(back);
  // 主水帘：上窄下宽，水往下落时摊开
  const mat = new THREE.MeshBasicMaterial({
    map: waterfallTexture(), color: 0xc8f5ff, transparent: true, opacity: 0.82,
    depthWrite: false, side: THREE.DoubleSide
  });
  const ribbon = new THREE.Mesh(waterRibbonGeometry(height, width * 0.78, width * 1.28, 10), mat);
  ribbon.position.set(0, 0, 0.04);
  group.add(ribbon);
  // 中央亮芯
  const core = new THREE.Mesh(waterRibbonGeometry(height, width * 0.24, width * 0.42, 1), new THREE.MeshBasicMaterial({
    color: 0xf2ffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide
  }));
  core.position.set(-width * 0.06, 0, 0.055);
  group.add(core);
  // 落水点翻起的白色泡沫团
  const foamMat = bas(0xf2fdff);
  const splash = [];
  for (let i = 0; i < 9; i++) {
    const r = width * (0.1 + rng() * 0.13);
    const m = new THREE.Mesh(icoGeo(), foamMat);
    m.scale.set(r, r * 0.66, r);
    const py = -height + r * 0.36 + rng() * 0.08;
    m.position.set((rng() - 0.5) * width * 1.5, py, 0.05 + rng() * 0.28);
    m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    group.add(m);
    splash.push({ m: m, baseY: py, baseS: r, phase: rng() * 6.28, amp: 0.03 + rng() * 0.05 });
  }
  parent.add(group);
  return { mat: mat, matBack: matBack, streamMat: streamMat, splash: splash, phase: rng() * 6.28, width: width };
}

function makeIsland(themeKey, pal, isl) {
  const g = new THREE.Group();
  const rng = mulberry32(Math.round(isl.x * 13 + isl.z * 7 + isl.w));
  const body = makeIslandBody(themeKey, pal, isl, rng);
  g.add(body.group);

  // 纵向岩脊让轮廓呈现参考图里的破碎巨岩，而不是平滑圆锥
  const ribCount = clamp(Math.round((body.w + body.d) * 0.42), 4, 12);
  for (let i = 0; i < ribCount; i++) {
    const a = rng() * Math.PI * 2;
    const p = islandEdgePoint(a, body.w * 0.43, body.d * 0.43);
    const rib = new THREE.Mesh(icoGeo(), lam(islandRockColor(themeKey, rng, false).getHex()));
    rib.scale.set(0.18 + rng() * 0.28, 0.65 + rng() * body.bodyH * 0.24, 0.16 + rng() * 0.25);
    rib.position.set(p.x, -body.bodyH * (0.2 + rng() * 0.45), p.z);
    rib.rotation.set((rng() - 0.5) * 0.25, -a, (rng() - 0.5) * 0.3);
    g.add(rib);
  }

  const vineCount = clamp(Math.round((body.w + body.d) * 0.38), 3, 11);
  for (let i = 0; i < vineCount; i++) {
    const a = rng() * Math.PI * 2;
    const p = islandEdgePoint(a, body.w * 0.5, body.d * 0.5);
    addHangingVine(g, new THREE.Vector3(p.x, 0.03, p.z), body.bodyH * (0.35 + rng() * 0.62), rng, themeKey === 'cave' && rng() < 0.35);
  }

  // 大岛多瀑、小岛单瀑；瀑布一直垂入下方云海
  const area = isl.w * isl.d;
  let fallCount = area > 650000 ? 3 : (area > 280000 ? 2 : (area > 150000 && rng() < 0.72 ? 1 : 0));
  const falls = [];
  const angles = [Math.PI, Math.PI * 0.52, Math.PI * 0.78, -Math.PI * 0.48];
  for (let i = 0; i < fallCount; i++) {
    const a = angles[(i + ((rng() * 2) | 0)) % angles.length] + (rng() - 0.5) * 0.22;
    const p = islandEdgePoint(a, body.w * 0.505, body.d * 0.505);
    const width = 0.75 + rng() * (area > 500000 ? 1.0 : 0.5);
    // 岛顶溪流长度：从岛内一路流到石缘
    const topLen = Math.min(body.w, body.d) * (0.2 + rng() * 0.12);
    falls.push(addWaterfall(g, new THREE.Vector3(p.x, 0, p.z), body.bodyH + body.tipH + 2.6, width, rng, topLen));
  }
  g.userData.waterfalls = falls;
  return g;
}

/* ---------------- 参考图风格植被：伞形乔木 / 椰子树 / 荧光树 ---------------- */
/* 椰叶：参考图里是一整片带锯齿边的宽叶，左右两侧深浅不同。
   这里按叶脉分段生成三角面，边缘交替外凸做锯齿，整片合成一个几何体 */
let PALM_FROND_GEO = null;
function palmFrondGeo() {
  if (PALM_FROND_GEO) return PALM_FROND_GEO;
  const pos = [];
  const col = [];
  function tri(a, b, c, shade) {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) col.push(shade, shade, shade);
  }
  // 叶片半宽随长度变化：根部窄、中段最宽、叶尖收成尖
  const prof = [[0, 0.03], [0.1, 0.14], [0.24, 0.215], [0.42, 0.248], [0.62, 0.222], [0.8, 0.16], [1, 0.006]];
  function hw(t) {
    for (let i = 1; i < prof.length; i++) {
      if (t <= prof[i][0]) {
        const a = prof[i - 1], b = prof[i];
        const k = (t - a[0]) / (b[0] - a[0] || 1);
        return a[1] + (b[1] - a[1]) * k;
      }
    }
    return 0.005;
  }
  function ribY(t) { return 0.22 * t - 0.3 * t * t; }
  const N = 14;
  const L = 1;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const x0 = L * t0, x1 = L * t1;
    const y0 = ribY(t0), y1 = ribY(t1);
    const notch0 = i % 2 === 0 ? 1 : 0.88;
    const notch1 = i % 2 === 0 ? 0.88 : 1;
    const shade = i % 2 === 0 ? 1 : 0.76;
    for (let side = -1; side <= 1; side += 2) {
      const s = side === -1 ? shade : shade * 0.84;
      const e0 = [x0, y0 - 0.02, side * hw(t0) * notch0];
      const e1 = [x1, y1 - 0.02, side * hw(t1) * notch1];
      const r0 = [x0, y0, 0];
      const r1 = [x1, y1, 0];
      tri(r0, e0, e1, s);
      tri(r0, e1, r1, s * 0.92);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  PALM_FROND_GEO = geo;
  return geo;
}

function makeAcaciaTree(rng, glowing) {
  const g = new THREE.Group();
  const height = 1.9 + rng() * 1.0;
  const trunkMat = glowing ? pho(0x5b4630, { emissive: 0x1d3a12, shininess: 60 }) : lam(0x4c3b30);
  const base = new THREE.Vector3(0, 0, 0);
  const bend = new THREE.Vector3((rng() - 0.5) * 0.2, height * 0.52, (rng() - 0.5) * 0.14);
  const crown = new THREE.Vector3(bend.x + (rng() - 0.5) * 0.24, height, bend.z);
  addBranch(g, base, bend, 0.085, trunkMat);
  addBranch(g, bend, crown, 0.06, trunkMat);
  const leafMats = glowing
    ? [pho(0x3f9e42, { emissive: 0x123f18, shininess: 70 }), pho(0x5cbf4e, { emissive: 0x1a5220, shininess: 70 })]
    : [lam(0x225c3a), lam(0x2d7040), lam(0x3b8246)];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * 2 * i / 5 + rng() * 0.35;
    const r = 0.28 + rng() * 0.32;
    const end = new THREE.Vector3(crown.x + Math.cos(a) * r, height + (rng() - 0.5) * 0.18, crown.z + Math.sin(a) * r);
    addBranch(g, bend, end, 0.032, trunkMat);
    addSphere(g, 0.48 + rng() * 0.26, leafMats[i % leafMats.length], end.x, end.y + 0.08, end.z, 1.4, 0.28, 1.1);
    if (glowing && i % 2 === 0) {
      addSphere(g, 0.055, bas(0x8affdc), end.x + 0.12, end.y + 0.16, end.z, 1, 1, 1);
    }
  }
  return g;
}

/* 椰子树：分段带环的浅色树干 + 伞形羽状叶冠 + 三颗椰子 */
function makePalmTree(rng, themeKey) {
  const g = new THREE.Group();
  const height = 1.7 + rng() * 0.55;
  const leanX = (rng() - 0.5) * 0.6;
  const leanZ = (rng() - 0.5) * 0.42;
  const barkMat = lam(themeKey === 'desert' ? 0xc5a675 : 0xcdb692);
  const ringMat = lam(themeKey === 'desert' ? 0x9a7443 : 0xa3865c);

  let prev = new THREE.Vector3(0, 0, 0);
  const segs = 4;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const next = new THREE.Vector3(leanX * t * t, height * t, leanZ * t * t);
    const r = 0.128 - 0.045 * t;
    addBranch(g, prev, next, r, barkMat);
    if (i < segs) {
      const ring = new THREE.Mesh(cylGeo(), ringMat);
      ring.scale.set(r * 1.06, 0.026, r * 1.06);
      ring.position.copy(next);
      g.add(ring);
    }
    prev = next;
  }

  // 叶冠：上层叶片上扬、下层下垂，围成一团伞形树冠
  const frondMat = lam(
    themeKey === 'desert' ? 0x86ae3c : (themeKey === 'cave' ? 0x3f8f45 : 0x4f9e34),
    { vertexColors: true, side: THREE.DoubleSide }
  );
  const geo = palmFrondGeo();
  const count = 10;
  for (let i = 0; i < count; i++) {
    const pivot = new THREE.Group();
    pivot.position.copy(prev);
    pivot.position.y -= 0.05;
    pivot.rotation.y = Math.PI * 2 * i / count + (rng() - 0.5) * 0.22;
    const frond = new THREE.Mesh(geo, frondMat);
    frond.rotation.z = i % 2 === 0 ? 0.74 + rng() * 0.26 : 0.3 + rng() * 0.2;
    frond.rotation.x = (rng() - 0.5) * 0.16;
    const sc = 1.5 + rng() * 0.2;
    frond.scale.set(sc, sc, sc);
    pivot.add(frond);
    g.add(pivot);
  }

  // 椰子：三颗聚在叶冠根部，稍微往下露出来
  const nutMat = lam(0xf3e8d2);
  for (let k = 0; k < 3; k++) {
    const a = Math.PI * 2 * k / 3 + rng() * 0.6;
    addSphere(g, 0.108 - k * 0.007, nutMat,
      prev.x + Math.cos(a) * 0.11, prev.y - 0.17 - k * 0.018, prev.z + Math.sin(a) * 0.11);
  }
  return g;
}

function makeJungleShrub(rng, themeKey, glowing) {
  const g = new THREE.Group();
  const colors = themeKey === 'desert' ? [0x657d3f, 0x7f9247] : [0x2a693c, 0x3b8445, 0x4a9650];
  for (let i = 0; i < 3; i++) {
    addSphere(g, 0.2 + rng() * 0.14, lam(colors[i % colors.length]), (i - 1) * 0.17, 0.13 + rng() * 0.08, (rng() - 0.5) * 0.14, 1.15, 0.72, 1);
  }
  if (glowing) {
    const c = themeKey === 'cave' ? 0x79f5e0 : 0xb4ff7a;
    addOct(g, 0.07, pho(c, { emissive: c, shininess: 100 }), 0.04, 0.28, 0.04);
  }
  return g;
}

/* 岛屿顶面的装饰物（不影响碰撞） */
function makeIslandDecor(themeKey, pal, isl, seed) {
  const g = new THREE.Group();
  const halfW = isl.w / 2 - 45;
  const halfD = isl.d / 2 - 45;
  if (halfW <= 20 || halfD <= 20) return g;
  const rng = mulberry32(seed * 977 + 17);
  const area = isl.w * isl.d;
  const clear = Math.min(165, Math.min(halfW, halfD) * 0.54);

  // 低矮苔藓与草坡色块
  const patchCount = clamp(Math.round(area / 105000), 3, 11);
  const patchColor = themeKey === 'desert' ? 0x82994d : (themeKey === 'cave' ? 0x3d7a60 : 0x529548);
  for (let i = 0; i < patchCount; i++) {
    const px = (rng() * 2 - 1) * halfW;
    const pz = (rng() * 2 - 1) * halfD;
    const r = 0.35 + rng() * 0.65;
    addSphere(g, r, lam(patchColor), w3x(px), -0.015, w3x(pz), 1.25, 0.055, 1);
  }

  function placeNode(node, minScale, maxScale) {
    for (let tries = 0; tries < 12; tries++) {
      const lx = (rng() * 2 - 1) * halfW;
      const lz = (rng() * 2 - 1) * halfD;
      const edgeShape = Math.pow(Math.abs(lx) / halfW, 3.85) + Math.pow(Math.abs(lz) / halfD, 3.85);
      if (edgeShape > 0.92 || (Math.abs(lx) < clear && Math.abs(lz) < clear)) continue;
      node.position.set(w3x(lx), 0.015, w3x(lz));
      node.rotation.y = rng() * Math.PI * 2;
      node.scale.setScalar(minScale + rng() * (maxScale - minScale));
      g.add(node);
      return;
    }
  }

  // 乔木沿岛缘形成不规则林冠，中间留出星核与机关的场地
  const treeCount = clamp(Math.round(area / 95000), 2, 16);
  for (let i = 0; i < treeCount; i++) {
    const glow = rng() < (themeKey === 'cave' ? 0.34 : 0.12);
    const tree = rng() < 0.44 ? makePalmTree(rng, themeKey) : makeAcaciaTree(rng, glow);
    placeNode(tree, 0.9, 1.45);
  }

  const shrubCount = clamp(Math.round(area / 60000), 4, 18);
  for (let i = 0; i < shrubCount; i++) {
    placeNode(makeJungleShrub(rng, themeKey, rng() < 0.18), 0.72, 1.35);
  }

  // 顶面岩块与小型荧光植物
  const cragCount = clamp(Math.round(area / 240000), 1, 5);
  for (let i = 0; i < cragCount; i++) {
    const crag = new THREE.Group();
    const mat = lam(themeKey === 'desert' ? 0x655e51 : 0x344958);
    const main = new THREE.Mesh(icoGeo(), mat);
    main.scale.set(0.25 + rng() * 0.25, 0.35 + rng() * 0.55, 0.22 + rng() * 0.22);
    main.position.y = main.scale.y * 0.45;
    main.rotation.set(0.2, rng() * 3, (rng() - 0.5) * 0.35);
    crag.add(main);
    const small = new THREE.Mesh(icoGeo(), mat);
    small.scale.setScalar(0.16 + rng() * 0.1);
    small.position.set(0.25, 0.08, 0.12);
    crag.add(small);
    placeNode(crag, 0.8, 1.35);
  }

  const glowCount = clamp(Math.round(area / 120000), 3, 9);
  for (let i = 0; i < glowCount; i++) {
    const flora = new THREE.Group();
    const cyan = themeKey === 'desert' && rng() < 0.5 ? 0xffd76a : (themeKey === 'cave' ? 0x77f5e4 : 0x8effc2);
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * 0.12;
      addCyl(flora, 0.018, 0.16 + k * 0.04, lam(0x3c6b4c), x, 0.08 + k * 0.02, 0);
      addSphere(flora, 0.055 + k * 0.012, pho(cyan, { emissive: cyan, shininess: 80 }), x, 0.18 + k * 0.04, 0, 1.2, 0.55, 1.2);
    }
    placeNode(flora, 0.8, 1.25);
  }
  return g;
}

/* ---------------- 岛间吊桥（装饰） ---------------- */
function makeRopeBridge(start, end) {
  const g = new THREE.Group();
  const delta = new THREE.Vector3().subVectors(end, start);
  const distance = delta.length();
  const steps = clamp(Math.round(distance / 0.34), 8, 34);
  const side = new THREE.Vector3(-delta.z, 0, delta.x).normalize();
  const yaw = Math.atan2(delta.x, delta.z);
  const wood = lam(0x6b4a32);
  const woodLight = lam(0x8b6541);
  const ropeMat = lam(0x4b3a2b);
  const centers = [];
  const rails = [[], []];
  const sag = Math.min(0.65, distance * 0.075);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = start.clone().lerp(end, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    centers.push(p);
    for (let s = 0; s < 2; s++) {
      const sign = s === 0 ? -1 : 1;
      rails[s].push(new THREE.Vector3(p.x + side.x * 0.46 * sign, p.y + 0.48, p.z + side.z * 0.46 * sign));
    }
    if (i === steps) continue;
    const plank = addBox(g, 0.88, 0.065, distance / steps * 0.74, i % 3 ? wood : woodLight, p.x, p.y, p.z);
    plank.rotation.y = yaw;
    if (i % 4 === 0) {
      for (let s = 0; s < 2; s++) {
        const sign = s === 0 ? -1 : 1;
        addCyl(g, 0.018, 0.48, ropeMat, p.x + side.x * 0.46 * sign, p.y + 0.24, p.z + side.z * 0.46 * sign);
      }
    }
  }
  for (let s = 0; s < 2; s++) {
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rails[s]), steps * 2, 0.022, 4, false), ropeMat);
    g.add(rope);
  }
  for (let i = 0; i < 2; i++) {
    const p = i === 0 ? start : end;
    for (let s = -1; s <= 1; s += 2) {
      addCyl(g, 0.055, 0.85, wood, p.x + side.x * 0.48 * s, p.y + 0.34, p.z + side.z * 0.48 * s);
    }
  }
  return g;
}

/* ---------------- 双人机关：双压板 + 护罩 ---------------- */
function makeCoopMechanism(themeKey, pal, c) {
  const g = new THREE.Group();
  const accent = themeKey === 'desert' ? 0x4fd3e0 : (themeKey === 'cave' ? 0x8ef2ff : 0x6ff0d8);
  const stone = themeKey === 'desert' ? 0x8a6a44 : (themeKey === 'cave' ? 0x3f4a68 : 0x6c6355);

  // 中央基座与晶体
  const base = new THREE.Mesh(cylGeo(), lam(stone));
  base.scale.set(0.66, 0.18, 0.66);
  base.position.y = 0.07;
  g.add(base);
  const core = new THREE.Mesh(octGeo(), pho(accent, { emissive: 0x0d5a66, shininess: 120 }));
  core.scale.set(0.16, 0.24, 0.16);
  core.position.y = 0.3;
  g.add(core);
  const seatRing = new THREE.Mesh(torusGeo(), bas(accent, { transparent: true, opacity: 0.85 }));
  seatRing.rotation.x = Math.PI / 2;
  seatRing.scale.setScalar(0.52);
  seatRing.position.y = 0.15;
  g.add(seatRing);

  // 护罩：锁住星核的半透明罩，机关启动后消失
  const shieldMat = new THREE.MeshBasicMaterial({
    color: accent, transparent: true, opacity: 0.34,
    depthWrite: false, side: THREE.DoubleSide
  });
  const shield = new THREE.Mesh(domeGeo(), shieldMat);
  shield.scale.setScalar(1.35);
  g.add(shield);
  const shieldRingMat = new THREE.MeshBasicMaterial({
    color: accent, transparent: true, opacity: 0.7, depthWrite: false
  });
  const shieldRing = new THREE.Mesh(torusGeo(), shieldRingMat);
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.scale.setScalar(1.35);
  shieldRing.position.y = 0.04;
  g.add(shieldRing);
  // 罩子中腰再加一圈，光罩才有体积感
  const shieldMid = new THREE.Mesh(torusGeo(), shieldRingMat);
  shieldMid.rotation.x = Math.PI / 2;
  shieldMid.scale.setScalar(0.9);
  shieldMid.position.y = 0.98;
  g.add(shieldMid);

  // 左右两块压板
  const pads = [];
  for (let i = 0; i < 2; i++) {
    const sign = i === 0 ? -1 : 1;
    const pad = new THREE.Group();
    pad.position.set(0, 0, w3x(sign * COOP_PAD_GAP));
    const disc = new THREE.Mesh(cylGeo(), lam(stone));
    disc.scale.set(w3x(COOP_PAD_R), 0.12, w3x(COOP_PAD_R));
    disc.position.y = 0.04;
    pad.add(disc);
    const ringMat = new THREE.MeshBasicMaterial({
      color: accent, transparent: true, opacity: 0.55, depthWrite: false
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 1, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.11;
    ring.scale.setScalar(w3x(COOP_PAD_R));
    pad.add(ring);
    // 中间一层淡淡的发光面，让压板在草地上也能一眼认出来
    const faceMat = new THREE.MeshBasicMaterial({
      color: accent, transparent: true, opacity: 0.16, depthWrite: false
    });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.62, 28), faceMat);
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.105;
    face.scale.setScalar(w3x(COOP_PAD_R));
    pad.add(face);
    g.add(pad);
    pads.push({ mesh: pad, ring: ring, ringMat: ringMat, faceMat: faceMat });
  }

  g.userData = {
    core: core, shield: shield, shieldMat: shieldMat,
    shieldRing: shieldRing, shieldMid: shieldMid, shieldRingMat: shieldRingMat,
    pads: pads, accent: accent
  };
  return g;
}

/* ---------------- 星核（收集目标） ---------------- */
function makeRelic(themeKey) {
  const g = new THREE.Group();
  const color = themeKey === 'desert' ? 0x4fd3e0 : (themeKey === 'cave' ? 0xffa6f0 : 0xffd93d);
  const emissive = themeKey === 'desert' ? 0x0d5a66 : (themeKey === 'cave' ? 0x7a2f66 : 0x7a5200);

  const core = new THREE.Mesh(octGeo(), new THREE.MeshPhongMaterial({
    color: color, emissive: emissive, shininess: 120, specular: 0xffffff
  }));
  core.scale.set(0.26, 0.36, 0.26);
  g.add(core);

  const ringMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9 });
  const ringA = new THREE.Mesh(torusGeo(), ringMat);
  ringA.scale.setScalar(0.42);
  g.add(ringA);
  const ringB = new THREE.Mesh(torusGeo(), ringMat);
  ringB.scale.setScalar(0.52);
  ringB.rotation.x = Math.PI / 2;
  g.add(ringB);

  const halo = new THREE.Mesh(sphereGeo(), new THREE.MeshBasicMaterial({
    color: color, transparent: true, opacity: 0.14,
    depthWrite: false, blending: THREE.AdditiveBlending
  }));
  halo.scale.setScalar(0.6);
  g.add(halo);

  g.userData = { core: core, ringA: ringA, ringB: ringB, halo: halo };
  return g;
}

/* ---------------- 中央交付石台 ---------------- */
function makeDepot(themeKey, pal) {
  const g = new THREE.Group();

  // 石台基座
  const base = new THREE.Mesh(cylGeo(), lam(pal.groundDark));
  base.scale.set(1.75, 0.5, 1.75);
  base.position.y = -0.25;
  g.add(base);
  const disc = new THREE.Mesh(cylGeo(), pho(pal.platTop, { shininess: 90 }));
  disc.scale.set(1.4, 0.16, 1.4);
  disc.position.y = 0.03;
  g.add(disc);

  // 发光圆环
  const ringMat = new THREE.MeshBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.9 });
  const ring = new THREE.Mesh(torusGeo(), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.scale.setScalar(1.42);
  ring.position.y = 0.14;
  g.add(ring);

  // 四根柱子
  const pillarMat = lam(pal.plat);
  const gemMat = pho(pal.accent, { emissive: 0x1d5c72, shininess: 110 });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (Math.PI / 2) * i;
    const px = Math.cos(a) * 1.52;
    const pz = Math.sin(a) * 1.52;
    addBox(g, 0.26, 2.1, 0.26, pillarMat, px, 1.05, pz);
    addOct(g, 0.16, gemMat, px, 2.2, pz);
  }

  // 中央悬浮宝珠
  const orb = new THREE.Mesh(icoGeo(), pho(pal.accent, { emissive: 0x2a6c80, shininess: 120 }));
  orb.scale.setScalar(0.4);
  orb.position.y = 1.5;
  g.add(orb);

  // 直冲云霄的光柱：在任何位置都能看到交付点
  const beamMat = new THREE.MeshBasicMaterial({
    color: pal.accent, transparent: true, opacity: 0.08,
    depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
  });
  const beam = new THREE.Mesh(cylGeo(), beamMat);
  beam.scale.set(0.8, 34, 0.8);
  beam.position.y = 19.6;
  g.add(beam);
  const beamInner = new THREE.Mesh(cylGeo(), new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.045,
    depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
  }));
  beamInner.scale.set(0.28, 34, 0.28);
  beamInner.position.y = 19.6;
  g.add(beamInner);

  g.userData = {
    ring: ring, ringMat: ringMat, orb: orb, beam: beam, beamMat: beamMat, disc: disc
  };
  return g;
}

/* ---------------- 追捕机制：巡逻守卫（狱警无人机） ---------------- */
function makeGuard(themeKey, pal) {
  const g = new THREE.Group();
  const navy = 0x33415f, navyDark = 0x222c45, gold = 0xffd35c, brass = 0xc9a23f;

  // 机身与腰带
  addSphere(g, 0.6, lam(navy), 0, 0.5, 0, 1, 0.9, 1);
  addCyl(g, 0.56, 0.14, pho(gold, { emissive: 0x6a4c00, shininess: 90 }), 0, 0.4, 0);
  // 警帽
  const cap = new THREE.Group();
  cap.position.set(0, 0.92, 0);
  addCyl(cap, 0.4, 0.22, lam(navyDark), 0, 0.08, 0);
  addCyl(cap, 0.48, 0.07, lam(navyDark), 0, 0.2, 0);
  addBox(cap, 0.72, 0.06, 0.4, pho(navyDark, { shininess: 70 }), 0, 0.02, 0.4);
  addOct(cap, 0.1, pho(gold, { emissive: 0x7a5600, shininess: 100 }), 0, 0.12, 0.4);
  g.add(cap);
  // 面罩与眼睛
  addBox(g, 0.7, 0.2, 0.28, pho(0x101a2c, { shininess: 120 }), 0, 0.58, 0.44);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe06a });
  addBox(g, 0.15, 0.09, 0.08, eyeMat, -0.17, 0.58, 0.6);
  addBox(g, 0.15, 0.09, 0.08, eyeMat, 0.17, 0.58, 0.6);
  // 顶部警报灯
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff5a4d });
  addCyl(g, 0.13, 0.07, lam(brass), 0, 1.26, 0);
  addSphere(g, 0.12, beaconMat, 0, 1.36, 0);
  // 旋翼
  const rotor = new THREE.Group();
  rotor.position.set(0, -0.1, 0);
  addCyl(rotor, 0.26, 0.1, pho(navyDark, { shininess: 80 }), 0, 0, 0);
  for (let i = 0; i < 2; i++) {
    const blade = addBox(rotor, 1.5, 0.035, 0.12, lam(0x9fb4cc), 0, -0.11, 0);
    blade.rotation.y = (Math.PI / 2) * i;
  }
  g.add(rotor);
  // 探照灯光锥
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffe89a, transparent: true, opacity: 0.18, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.4, 18, 1, true), coneMat);
  cone.rotation.x = Math.PI * 0.34;
  cone.position.set(0, -0.62, 1.0);
  g.add(cone);
  // 警戒范围环：贴在守卫下方正好落到地面
  const range = w3x(GUARD_DETECT_R);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffe06a, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 56), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -2.0;
  ring.scale.setScalar(range);
  g.add(ring);
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xffe06a, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide
  });
  const fill = new THREE.Mesh(new THREE.CircleGeometry(0.94, 56), fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = -2.02;
  fill.scale.setScalar(range);
  g.add(fill);

  g.userData = {
    cap: cap, rotor: rotor, beaconMat: beaconMat, eyeMat: eyeMat,
    cone: cone, coneMat: coneMat, ring: ring, ringMat: ringMat, fill: fill, fillMat: fillMat
  };
  return g;
}

/* ---------------- 追捕机制：牢笼（关押被抓的角色） ---------------- */
function makeCage(themeKey, pal) {
  const g = new THREE.Group();
  const stone = themeKey === 'desert' ? 0x9a7648 : (themeKey === 'cave' ? 0x454a70 : 0x77685a);
  const iron = 0x55617a, ironDark = 0x333d55, gold = 0xffd35c;

  // 底座
  const base = new THREE.Mesh(cylGeo(), lam(stone));
  base.scale.set(1.55, 0.22, 1.55);
  base.position.y = 0.0;
  g.add(base);
  const baseRim = new THREE.Mesh(torusGeo(), pho(ironDark, { shininess: 70 }));
  baseRim.rotation.x = Math.PI / 2;
  baseRim.scale.setScalar(1.42);
  baseRim.position.y = 0.12;
  g.add(baseRim);

  // 顶环与顶盖
  const topRing = new THREE.Mesh(torusGeo(), pho(iron, { shininess: 80 }));
  topRing.rotation.x = Math.PI / 2;
  topRing.scale.setScalar(1.18);
  topRing.position.y = 2.62;
  g.add(topRing);
  const topCap = new THREE.Mesh(cylGeo(), lam(ironDark));
  topCap.scale.set(1.4, 0.14, 1.4);
  topCap.position.y = 2.76;
  g.add(topCap);
  addOct(g, 0.2, pho(gold, { emissive: 0x6a4c00, shininess: 100 }), 0, 2.98, 0);

  // 竖栏（-x 侧留出门洞）
  const R = 1.16;
  const bars = 12;
  const doorHalf = 0.46;
  for (let i = 0; i < bars; i++) {
    const a = (Math.PI * 2 / bars) * i;
    const da = Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2));
    if (Math.abs(da) < doorHalf + 0.12) continue;
    addCyl(g, 0.048, 2.6, pho(iron, { shininess: 80 }), Math.sin(a) * R, 1.42, Math.cos(a) * R);
  }
  const bandY = [0.5, 1.45, 2.4];
  for (let bi = 0; bi < bandY.length; bi++) {
    const band = new THREE.Mesh(torusGeo(), pho(ironDark, { shininess: 70 }));
    band.rotation.x = Math.PI / 2;
    band.scale.setScalar(R);
    band.position.y = bandY[bi];
    g.add(band);
  }

  // 门：绕铰链竖轴旋转，解锁时向外打开
  const hingeA = -Math.PI / 2 - doorHalf, endA = -Math.PI / 2 + doorHalf;
  const hx = Math.sin(hingeA) * R, hz = Math.cos(hingeA) * R;
  const ex = Math.sin(endA) * R, ez = Math.cos(endA) * R;
  const dLen = Math.sqrt((ex - hx) * (ex - hx) + (ez - hz) * (ez - hz));
  const doorBase = Math.atan2(ex - hx, ez - hz);
  const door = new THREE.Group();
  door.position.set(hx, 0, hz);
  door.rotation.y = doorBase;
  addCyl(door, 0.048, 2.6, pho(iron, { shininess: 80 }), 0, 1.42, 0);
  addCyl(door, 0.048, 2.6, pho(iron, { shininess: 80 }), 0, 1.42, dLen * 0.5);
  addCyl(door, 0.048, 2.6, pho(iron, { shininess: 80 }), 0, 1.42, dLen);
  addBox(door, 0.075, 0.075, dLen, pho(ironDark, { shininess: 70 }), 0, 0.5, dLen / 2);
  addBox(door, 0.075, 0.075, dLen, pho(ironDark, { shininess: 70 }), 0, 2.4, dLen / 2);
  addBox(door, 0.16, 0.26, 0.12, pho(gold, { emissive: 0x6a4c00, shininess: 100 }), 0, 1.45, dLen + 0.03);
  const latchMat = new THREE.MeshBasicMaterial({ color: 0x69e08a });
  const latch = addSphere(door, 0.09, latchMat, 0, 1.74, dLen + 0.05);
  g.add(door);

  // 地面提示环（救援进度）
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x8ef2ff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 56), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.16;
  ring.scale.setScalar(1.55);
  g.add(ring);

  // 头顶标牌
  const label = makeTextSprite('牢笼', '#ffd9c8', 0.62);
  label.position.set(0, 3.7, 0);
  g.add(label);

  g.userData = {
    door: door, doorBase: doorBase, doorOpen: 0, latch: latch, latchMat: latchMat,
    ring: ring, ringMat: ringMat, label: label
  };
  return g;
}

/* ---------------- 文字精灵 ---------------- */
function makeTextSprite(text, colorCss, unit) {
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  const font = '900 44px "Microsoft YaHei", "Trebuchet MS", sans-serif';
  ctx.font = font;
  const tw = Math.max(48, Math.ceil(ctx.measureText(text).width) + 28);
  canvas.width = tw;
  canvas.height = 72;
  ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(38, 24, 18, .65)';
  ctx.strokeText(text, tw / 2, 38);
  ctx.fillStyle = colorCss || '#fff6d0';
  ctx.fillText(text, tw / 2, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const u = unit || 1.0;
  spr.scale.set(u * (tw / 72), u, 1);
  return spr;
}

/* ---------------- 背景美术贴图（三张关卡插图） ---------------- */
const BG_TEX_SRC = {
  grass: 'assets/bg-grass.jpg',
  desert: 'assets/bg-desert.jpg',
  cave: 'assets/bg-cave.jpg'
};
const BG_TEX = {};
const BG_TEX_PENDING = {};
const BG_TEX_LOADING = {};

/* 插图右下角带“AI生成”水印：先用邻近像素横向补齐，再轻微糊一下，最后才转成贴图 */
function cleanBackdropImage(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(img, 0, 0, w, h);
  const bx = Math.round(w * 0.88);
  const by = Math.round(h * 0.9);
  const bw = w - bx;
  const bh = h - by;
  if (bw > 4 && bh > 4) {
    const sw = Math.max(10, Math.round(w * 0.035));
    ctx.drawImage(canvas, bx - sw, by, sw, bh, bx, by, bw, bh);
    if ('filter' in ctx) {
      ctx.save();
      ctx.filter = 'blur(1.6px)';
      ctx.drawImage(canvas, bx, by, bw, bh, bx, by, bw, bh);
      ctx.restore();
    }
  }
  return canvas;
}

/* file:// 直接打开时，图片画进画布会被判为跨域污染，WebGL 无法上传，背景会变空白。
   先在 1×1 画布上探一下，能读像素才走修补流程，否则退回原图直出 */
function canPatchImage(img) {
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 1, 1);
    ctx.getImageData(0, 0, 1, 1);
    return true;
  } catch (e) {
    return false;
  }
}

function loadBgTexture(key, cb) {
  if (BG_TEX[key]) {
    if (typeof cb === 'function') cb(BG_TEX[key]);
    return;
  }
  if (!BG_TEX_PENDING[key]) BG_TEX_PENDING[key] = [];
  if (typeof cb === 'function') BG_TEX_PENDING[key].push(cb);
  if (BG_TEX_LOADING[key]) return;
  // 直接用 file:// 打开时，浏览器不允许把本地图片上传成 WebGL 贴图，
  // 硬塞贴图只会让背景变黑，这里保持纯色天空（放 GitHub Pages 上则正常显示插画）
  if (location.protocol === 'file:') {
    BG_TEX_LOADING[key] = false;
    BG_TEX_PENDING[key] = [];
    return;
  }
  BG_TEX_LOADING[key] = true;
  function finish(tex) {
    BG_TEX[key] = tex;
    BG_TEX_LOADING[key] = false;
    const list = BG_TEX_PENDING[key] || [];
    for (let i = 0; i < list.length; i++) {
      try { list[i](tex); } catch (e) {}
    }
    BG_TEX_PENDING[key] = [];
  }
  const img = new Image();
  img.onload = function () {
    let tex;
    if (canPatchImage(img)) {
      tex = new THREE.CanvasTexture(cleanBackdropImage(img));
      tex.encoding = THREE.sRGBEncoding;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
    } else {
      tex = new THREE.Texture(img);
      tex.encoding = THREE.sRGBEncoding;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
    }
    finish(tex);
  };
  img.onerror = function () {
    BG_TEX_LOADING[key] = false;
    BG_TEX_PENDING[key] = [];
  };
  img.src = BG_TEX_SRC[key];
}
