'use strict';

/* ============================================================
 *  3D 场景：渲染器、开放地图搭建、逐帧同步、主菜单演示
 * ============================================================ */

let renderer3 = null;
let scene3 = null;
let camera3 = null;

const R3 = {
  levelRoot: null,
  menuRoot: null,
  rt: null,
  themeKey: 'grass',
  bgMesh: null,
  bgMat: null,
  bgKey: null,
  plats: [],
  coins: [],
  items: [],
  depot: null,
  waterfalls: [],
  coops: [],
  guards: [],
  cage: null,
  players: [],
  particles: [],
  textSprites: [],
  menuBunnies: [],
  menuItems: [],
  camX: 0,
  camY: 4,
  camZ: 0,
  menuT: 0
};

/* ---------------- 初始化 ---------------- */
function init3D(canvasEl) {
  if (typeof THREE === 'undefined') return false;
  try {
    renderer3 = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
  } catch (e) {
    renderer3 = null;
    return false;
  }
  renderer3.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer3.setClearColor(0x000000, 0);
  if ('outputEncoding' in renderer3 && THREE.sRGBEncoding !== undefined) {
    renderer3.outputEncoding = THREE.sRGBEncoding;
  }

  scene3 = new THREE.Scene();
  camera3 = new THREE.PerspectiveCamera(62, VIEW_W / VIEW_H, 0.1, 400);
  camera3.position.set(-9, 8.5, 0);
  camera3.lookAt(4, 4.2, 0);
  scene3.add(camera3);

  R3.hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.95);
  scene3.add(R3.hemi);
  R3.dir = new THREE.DirectionalLight(0xffffff, 0.7);
  R3.dir.position.set(-12, 26, 22);
  scene3.add(R3.dir);
  R3.amb = new THREE.AmbientLight(0xffffff, 0.22);
  scene3.add(R3.amb);

  // 背景插画改由 #stage 的 CSS 背景承担：
  // 本地 file:// 打开时浏览器不允许把图片上传成 3D 贴图，用 CSS 才能正常显示
  R3.bgMat = null;
  R3.bgMesh = null;
  return true;
}

/* 背景改成 CSS 后不需要跟着镜头缩放 */
function fitBackdrop() {}

/* 切换背景插画：直接换 #stage 的 CSS 背景图 */
function setBackdrop(key, pal) {
  R3.bgKey = key;
  const stage = document.getElementById('stage');
  if (!stage) return;
  const src = (typeof BG_TEX_SRC !== 'undefined' && BG_TEX_SRC[key]) ? BG_TEX_SRC[key] : '';
  const sky = pal ? pal.sky : 0x8ee7ff;
  stage.style.backgroundColor = '#' + ('000000' + sky.toString(16)).slice(-6);
  if (!src) {
    stage.style.backgroundImage = 'none';
    return;
  }
  stage.style.backgroundImage = 'url("' + src + '")';
  // 图已按 16:9 制作，铺满舞台且不裁切
  stage.style.backgroundSize = 'cover';
  stage.style.backgroundPosition = '50% 50%';
  stage.style.backgroundRepeat = 'no-repeat';
}

function resize3D(w, h) {
  if (!renderer3 || !camera3) return;
  const width = Math.max(2, Math.round(w));
  const height = Math.max(2, Math.round(h));
  renderer3.setSize(width, height, false);
  camera3.aspect = width / height;
  camera3.updateProjectionMatrix();
  fitBackdrop();
}

function has3D() { return !!renderer3; }

/* ---------------- 通用清理 ---------------- */
function disposeSpritesIn(root) {
  if (!root) return;
  root.traverse(function (o) {
    if (o.isSprite && o.material) {
      try {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      } catch (e) {}
    }
  });
}

function clearLevel3D() {
  if (R3.levelRoot && scene3) {
    disposeSpritesIn(R3.levelRoot);
    scene3.remove(R3.levelRoot);
  }
  R3.levelRoot = null;
  R3.rt = null;
  R3.plats = [];
  R3.coins = [];
  R3.items = [];
  R3.depot = null;
  R3.waterfalls = [];
  R3.coops = [];
  R3.guards = [];
  R3.cage = null;
  R3.players = [];
  R3.particles = [];
  R3.textSprites = [];
}

function clearMenu3D() {
  if (R3.menuRoot && scene3) {
    disposeSpritesIn(R3.menuRoot);
    scene3.remove(R3.menuRoot);
  }
  R3.menuRoot = null;
  R3.menuBunnies = [];
  R3.menuItems = [];
}

/* ---------------- 主题灯光 ---------------- */
function applyThemeLighting(key, pal) {
  scene3.background = null;   // 天空交给 #stage 的 CSS 背景图
  scene3.fog = null;
  if (key === 'cave') {
    R3.hemi.color.setHex(0xc3cbe8);
    R3.hemi.groundColor.setHex(0x2a2340);
    R3.hemi.intensity = 0.52;
    R3.dir.color.setHex(0xdbe6ff);
    R3.dir.intensity = 0.26;
    R3.amb.intensity = 0.16;
  } else if (key === 'desert') {
    R3.hemi.color.setHex(0xfff3d0);
    R3.hemi.groundColor.setHex(0xd9a774);
    R3.hemi.intensity = 0.58;
    R3.dir.color.setHex(0xfff0c8);
    R3.dir.intensity = 0.38;
    R3.amb.intensity = 0.05;
  } else {
    R3.hemi.color.setHex(0xffffff);
    R3.hemi.groundColor.setHex(0x8fbf7a);
    R3.hemi.intensity = 0.5;
    R3.dir.color.setHex(0xffffff);
    R3.dir.intensity = 0.34;
    R3.amb.intensity = 0.04;
  }
}

/* ---------------- 场景范围边界 ---------------- */
/* 镜头抬高拉远后，原来立在四周的半透明光幕和封顶会横在镜头前面，
   看上去就是一堵透明空气墙，所以现在不再生成任何边界几何体，
   范围只由角色移动的 x / z 夹取限制 */

/* ---------------- 关卡搭建 ---------------- */
function buildLevel3D(rt) {
  if (!scene3) return;
  clearLevel3D();
  R3.rt = rt;
  R3.themeKey = rt.theme.key;
  const pal = P3[rt.theme.key] || P3.grass;
  const level = rt.level;
  const root = new THREE.Group();
  scene3.add(root);
  R3.levelRoot = root;

  applyThemeLighting(rt.theme.key, pal);
  setBackdrop(rt.theme.key, pal);

  // 悬浮岛屿
  for (let i = 0; i < level.islands.length; i++) {
    const s = level.islands[i];
    const m = makeIsland(rt.theme.key, pal, s);
    m.position.set(w3x(s.x), w3y(s.y), w3x(s.z));
    root.add(m);
    if (m.userData.waterfalls) R3.waterfalls.push.apply(R3.waterfalls, m.userData.waterfalls);
    const deco = makeIslandDecor(rt.theme.key, pal, s, i + 1);
    deco.position.copy(m.position);
    root.add(deco);
  }

  // 岛间吊桥：复刻参考图中连接浮岛的绳索与木板
  const bridges = level.bridges || [];
  for (let i = 0; i < bridges.length; i++) {
    const a = level.islands[bridges[i][0]];
    const b = level.islands[bridges[i][1]];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    const nx = dx / len;
    const nz = dz / len;
    const edge = function (s, sign) {
      const r = 0.88 / Math.sqrt((nx / (s.w / 2)) * (nx / (s.w / 2)) + (nz / (s.d / 2)) * (nz / (s.d / 2)));
      return new THREE.Vector3(w3x(s.x + nx * r * sign), w3y(s.y) + 0.06, w3x(s.z + nz * r * sign));
    };
    root.add(makeRopeBridge(edge(a, 1), edge(b, -1)));
  }

  // 浮空平台
  for (let i = 0; i < level.platforms.length; i++) {
    const p = level.platforms[i];
    const g = makePlatform(pal, p);
    g.position.set(w3x(p.x), w3y(p.y), w3x(p.z));
    root.add(g);
    R3.plats.push({ mesh: g, p: p });
  }

  // 尖刺
  for (let i = 0; i < level.spikes.length; i++) {
    const s = level.spikes[i];
    const g = makeSpikeRow(pal, s);
    g.position.set(w3x(s.x), w3y(s.y), w3x(s.z));
    root.add(g);
  }

  // 金币
  for (let i = 0; i < level.coins.length; i++) {
    const c = level.coins[i];
    const g = makeCoin();
    g.position.set(w3x(c.x), w3y(c.y), w3x(c.z));
    root.add(g);
    R3.coins.push({ mesh: g, c: c, phase: i * 1.1 });
  }

  // 星核
  for (let i = 0; i < level.items.length; i++) {
    const it = level.items[i];
    const g = makeRelic(rt.theme.key);
    g.position.set(w3x(it.x), w3y(it.y), w3x(it.z));
    root.add(g);
    R3.items.push({ mesh: g, it: it, phase: i * 0.9 });
  }

  // 双人机关：两块压板 + 锁住星核的护罩
  for (let i = 0; i < rt.coops.length; i++) {
    const c = rt.coops[i];
    const g = makeCoopMechanism(rt.theme.key, pal, c);
    g.position.set(w3x(c.x), w3y(c.y), w3x(c.z));
    root.add(g);
    R3.coops.push({ mesh: g, ud: g.userData, phase: i * 0.8 });
  }

  // 中央交付石台
  const dm = makeDepot(rt.theme.key, pal);
  dm.position.set(w3x(level.depot.x), w3y(level.depot.y), w3x(level.depot.z));
  root.add(dm);
  R3.depot = { mesh: dm, ud: dm.userData };

  // 牢笼与巡逻守卫
  if (rt.cage) {
    const cm = makeCage(rt.theme.key, pal);
    cm.position.set(w3x(rt.cage.x), w3y(rt.cage.y), w3x(rt.cage.z));
    root.add(cm);
    R3.cage = { mesh: cm, ud: cm.userData };
  }
  for (let gi = 0; gi < rt.guards.length; gi++) {
    const gs = rt.guards[gi];
    const gm = makeGuard(rt.theme.key, pal);
    gm.position.set(w3x(gs.x), w3y(gs.y), w3x(gs.z));
    root.add(gm);
    R3.guards.push({ mesh: gm, ud: gm.userData, phase: gi * 1.9 });
  }

  // 角色
  for (let i = 0; i < rt.players.length; i++) {
    const p = rt.players[i];
    const g = makeBunny(i, p.costume);
    g.rotation.y = Math.PI / 2;
    g.rotation.order = 'YXZ'; // 先偏航再俯仰，飞行前倾只绕本地 X 轴，不会带出左右歪斜
    root.add(g);
    const tag = makeTextSprite(i === 0 ? '1P' : '2P', i === 0 ? '#cfe9ff' : '#ffd7c9', 0.34);
    tag.position.set(0, 1.95, 0);
    g.add(tag);

    // 头顶环绕的携带位小球
    const orbs = [];
    const orbMat = pho(0xffd93d, { emissive: 0x7a5200, shininess: 110 });
    for (let k = 0; k < rt.carryMax; k++) {
      const orb = new THREE.Mesh(sphereGeo(), orbMat);
      orb.scale.setScalar(0.1);
      const a = (Math.PI * 2 / rt.carryMax) * k - Math.PI / 2;
      orb.position.set(Math.cos(a) * 0.3, 1.55, Math.sin(a) * 0.3);
      orb.visible = false;
      g.add(orb);
      orbs.push(orb);
    }

    R3.players.push({ mesh: g, parts: g.userData.parts, orbs: orbs });
  }

  // 粒子池
  for (let i = 0; i < 170; i++) {
    const m = new THREE.Mesh(sphereGeo(), new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, depthWrite: false
    }));
    m.visible = false;
    root.add(m);
    R3.particles.push(m);
  }

  R3.camX = w3x(rt.camera.x);
  R3.camY = clamp(w3y(rt.camera.y), 2.0, 9.5);
  R3.camZ = w3x(rt.camera.z);
}

/* ---------------- 每帧同步 ---------------- */
function update3D(rt, dt) {
  if (!R3.levelRoot) return;
  const time = rt.time;

  // 第三人称相机：抬高俯角看清落点与障碍；画面以落后的人为下沿，保证两人同框
  const fx = w3x(rt.camera.x);
  const fz = w3x(rt.camera.z);
  const fy = clamp(w3y(rt.camera.y), 2.0, 9.5);
  const k = Math.min(1, dt * 8);
  R3.camX += (fx - R3.camX) * k;
  R3.camZ += (fz - R3.camZ) * k;
  R3.camY += (fy - R3.camY) * Math.min(1, dt * 5);

  // 两人拉开多少，镜头就退多远、抬多高；z 方向的距离更占画面，权重加大
  const spanPx = Math.max(rt.camera.spanX || 0, (rt.camera.spanZ || 0) * 1.7);
  const far = clamp((spanPx - 240) / 620, 0, 1);
  const dist = 9.4 + far * 5.2;
  const high = 10.6 + far * 2.6;
  camera3.position.set(R3.camX - dist, R3.camY + high, R3.camZ);
  camera3.lookAt(R3.camX + dist * 0.55, R3.camY + 1.75, R3.camZ);
  if (rt.shake > 0) {
    const sh = rt.shake * 0.012;
    camera3.position.x += Math.sin(time * 61) * sh;
    camera3.position.y += Math.cos(time * 53) * sh;
  }

  // 瀑布贴图向下流动（前后两层错速），底部水雾缓慢呼吸
  if (R3.waterfalls.length) {
    const tex = R3.waterfalls[0].mat.map;
    if (tex) tex.offset.y = -time * 0.42;
    const texB = R3.waterfalls[0].matBack ? R3.waterfalls[0].matBack.map : null;
    if (texB) texB.offset.y = -time * 0.26;
    const texS = R3.waterfalls[0].streamMat ? R3.waterfalls[0].streamMat.map : null;
    if (texS) texS.offset.y = -time * 0.3;
    for (let i = 0; i < R3.waterfalls.length; i++) {
      const f = R3.waterfalls[i];
      // 底部泡沫团轻微起伏，像水在翻
      if (f.splash) {
        for (let k = 0; k < f.splash.length; k++) {
          const sp = f.splash[k];
          sp.m.position.y = sp.baseY + Math.sin(time * 1.9 + sp.phase) * sp.amp;
          const s = 1 + Math.sin(time * 2.6 + sp.phase * 1.7) * 0.1;
          sp.m.scale.set(sp.baseS * s, sp.baseS * 0.66 * s, sp.baseS * s);
        }
      }
    }
  }

  // 平台
  for (let i = 0; i < R3.plats.length; i++) {
    const it = R3.plats[i];
    const p = it.p;
    if (it.mesh.userData.kind === 'bouncy') {
      const b = p.bounceAnim || 0;
      it.mesh.scale.set(1 + b * 0.12, 1 - b * 0.22, 1);
    }
  }

  // 金币
  for (let i = 0; i < R3.coins.length; i++) {
    const it = R3.coins[i];
    it.mesh.visible = !it.c.taken;
    if (it.c.taken) continue;
    it.mesh.position.y = w3y(it.c.y) + Math.sin(time * 3 + it.phase) * 0.12;
    const spin = it.mesh.userData.spin;
    if (spin) spin.rotation.y = time * 3.2 + it.phase;
  }

  // 星核：悬浮 + 自转 + 光环
  for (let i = 0; i < R3.items.length; i++) {
    const it = R3.items[i];
    it.mesh.visible = !it.it.taken;
    if (it.it.taken) continue;
    it.mesh.position.y = w3y(it.it.y) + Math.sin(time * 2.2 + it.phase) * 0.16;
    const ud = it.mesh.userData;
    ud.core.rotation.y = time * 1.8 + it.phase;
    ud.core.rotation.x = Math.sin(time * 0.9 + it.phase) * 0.3;
    ud.ringA.rotation.z = time * 2.2 + it.phase;
    ud.ringB.rotation.y = time * 1.6 + it.phase;
    ud.halo.scale.setScalar(0.55 + Math.sin(time * 3 + it.phase) * 0.05);
  }

  // 双人机关：压板踩住会亮，护罩随进度变白，启动后整体散开
  for (let i = 0; i < R3.coops.length; i++) {
    const v = R3.coops[i];
    const st = rt.coops && rt.coops[i];
    const ud = v.ud;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.6 + v.phase);
    const unlocked = st ? st.unlocked : false;
    ud.core.rotation.y = time * 1.3 + v.phase;
    ud.core.position.y = 0.3 + Math.sin(time * 2.4 + v.phase) * 0.03;

    for (let s = 0; s < ud.pads.length; s++) {
      const pad = ud.pads[s];
      const on = st && st.pads && st.pads[s] ? st.pads[s].hold : false;
      pad.ringMat.opacity = unlocked ? 0.2 : (on ? 1 : 0.42 + pulse * 0.3);
      pad.faceMat.opacity = unlocked ? 0.06 : (on ? 0.5 : 0.12 + pulse * 0.1);
      pad.ring.scale.setScalar(w3x(COOP_PAD_R) * (on ? 1.08 : 1));
    }

    if (unlocked) {
      ud.shield.visible = false;
      ud.shieldRing.visible = false;
      ud.shieldMid.visible = false;
    } else {
      const pr = st ? clamp(st.progress / COOP_HOLD, 0, 1) : 0;
      ud.shield.visible = true;
      ud.shieldRing.visible = true;
      ud.shieldMid.visible = true;
      ud.shieldMat.opacity = 0.26 + pr * 0.3 + pulse * 0.05;
      ud.shieldMat.color.setHex(pr > 0.02 ? 0xffffff : ud.accent);
      ud.shield.scale.setScalar(1.35 + pr * 0.12);
      ud.shieldMid.scale.setScalar(0.9 + pr * 0.1);
      ud.shieldMid.position.y = 0.98 + Math.sin(time * 3 + v.phase) * 0.04;
      ud.shieldRing.scale.setScalar(1.35 * (1 + pr * 0.12));
      ud.shieldRingMat.opacity = 0.55 + pr * 0.4;
    }
  }

  // 交付石台：光环脉动 + 宝珠自转 + 光柱呼吸
  if (R3.depot) {
    const ud = R3.depot.ud;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
    ud.ring.scale.setScalar(1.42 + pulse * 0.16);
    ud.ringMat.opacity = 0.55 + pulse * 0.4;
    ud.orb.rotation.y = time * 1.4;
    ud.orb.position.y = 1.5 + Math.sin(time * 1.8) * 0.1;
    ud.beamMat.opacity = 0.05 + pulse * 0.04;
  }

  // 巡逻守卫：位置、朝向、警戒环与警报灯
  const alertK = clamp(rt.alert / 100, 0, 1);
  for (let gi = 0; gi < R3.guards.length && gi < rt.guards.length; gi++) {
    const gv = R3.guards[gi];
    const st = rt.guards[gi];
    const ud = gv.ud;
    const chasing = (rt.chase.active || st.chaseT > 0) && st.coolT <= 0;
    const bobY = Math.sin(time * 2.6 + gv.phase) * 0.12;
    gv.mesh.position.set(w3x(st.x), w3y(st.y) + bobY, w3x(st.z));
    gv.mesh.rotation.y = Math.atan2(st.dirX, st.dirZ);
    gv.mesh.rotation.z = Math.sin(time * 1.8 + gv.phase) * 0.05;
    ud.rotor.rotation.y = time * (chasing ? 34 : 20);
    const ringCol = chasing ? 0xff5a4d : (alertK > 0.66 ? 0xff8a4d : (alertK > 0.33 ? 0xffc24d : 0xffe06a));
    ud.ringMat.color.setHex(ringCol);
    ud.fillMat.color.setHex(ringCol);
    ud.ringMat.opacity = chasing ? 0.7 + 0.15 * Math.sin(time * 12) : 0.32 + alertK * 0.3;
    ud.fillMat.opacity = chasing ? 0.1 : 0.045 + alertK * 0.05;
    ud.beaconMat.color.setHex(chasing ? (Math.sin(time * 18) > 0 ? 0xff3b30 : 0x7a1a15) : (alertK > 0.5 ? 0xff8a4d : 0x8a3a32));
    ud.eyeMat.color.setHex(chasing ? 0xff5a4d : 0xffe06a);
    ud.coneMat.color.setHex(chasing ? 0xff8a7a : 0xffe89a);
    ud.coneMat.opacity = chasing ? 0.3 : 0.14 + alertK * 0.08;
    const rr = w3x(GUARD_DETECT_R) * (chasing ? 1.12 : 1) * (1 + 0.02 * Math.sin(time * 3 + gv.phase));
    ud.ring.scale.setScalar(rr);
    ud.fill.scale.setScalar(rr);
    if (ud.cap) ud.cap.rotation.z = Math.sin(time * 5 + gv.phase) * 0.06;
  }

  // 牢笼：门开合、锁指示灯、救援进度环
  if (R3.cage) {
    const ud = R3.cage.ud;
    let anyCaged = false;
    for (let i = 0; i < rt.players.length; i++) if (rt.players[i].caged) anyCaged = true;
    const wantOpen = (anyCaged && !rt.flagDone) ? 0 : 1;
    ud.doorOpen += (wantOpen - ud.doorOpen) * Math.min(1, dt * 6);
    ud.door.rotation.y = ud.doorBase - ud.doorOpen * 1.85;
    const rp = clamp(rt.rescueProgress / RESCUE_HOLD, 0, 1);
    if (ud.latchMat) {
      ud.latchMat.color.setHex(anyCaged ? (rp > 0 ? 0xffd35c : 0xff5a4d) : 0x69e08a);
    }
    if (anyCaged && !rt.flagDone) {
      ud.ringMat.color.setHex(rp > 0 ? 0x9dffb0 : 0xff8a7a);
      ud.ringMat.opacity = 0.4 + 0.25 * Math.sin(time * 6) * (rp > 0 ? 1 : 0.5) + rp * 0.3;
      ud.ring.scale.setScalar(1.55 * (0.92 + rp * 0.4));
    } else {
      ud.ringMat.color.setHex(0x8ef2ff);
      ud.ringMat.opacity = 0.12 + 0.06 * Math.sin(time * 2);
      ud.ring.scale.setScalar(1.55);
    }
    ud.label.position.y = 3.7 + Math.sin(time * 2.2) * 0.08;
    ud.label.material.opacity = anyCaged ? 1 : 0.55;
  }

  // 角色
  for (let i = 0; i < R3.players.length && i < rt.players.length; i++) {
    const p = rt.players[i];
    const mesh = R3.players[i].mesh;
    const parts = R3.players[i].parts;
    mesh.visible = !p.dead;
    if (p.dead) continue;
    mesh.position.set(w3x(p.x + p.w / 2), w3y(p.y + p.h), w3x(p.z));
    // 朝着移动方向转身（模型本地正面朝 +z）
    const sp = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
    if (sp > 14) {
      const want = Math.atan2(p.vx, p.vz);
      let diff = want - mesh.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      mesh.rotation.y += diff * Math.min(1, dt * 13);
    }
    const sq = p.squash || 0;
    const base = 1.55;
    mesh.scale.set(base * (1 + sq * 0.16), base * (1 - sq * 0.2), base);
    if (p.grounded) mesh.position.y += Math.sin(time * 4 + i) * 0.015;

    // 携带的星核小球
    const orbs = R3.players[i].orbs;
    for (let k = 0; k < orbs.length; k++) {
      orbs[k].visible = k < p.carry.length;
    }

    if (parts) {
      // 呼吸时头部轻微起伏，耳朵跟着摆；基准值都从模型里读，换模型不用改这里
      const tilt = parts.earTilt === undefined ? 0.16 : parts.earTilt;
      const swing = Math.sin(time * 13 + i) * (p.thrusting ? 0.16 : 0.055);
      parts.earL.rotation.z = tilt + swing;
      parts.earR.rotation.z = -tilt - swing;
      if (parts.head) {
        parts.head.position.y = (parts.headY === undefined ? 0.78 : parts.headY) + Math.sin(time * 2.4 + i * 1.7) * 0.008;
      }
      const eb = parts.eyeBase || [0.052, 0.052, 0.052];
      const ek = p.blink > 0 ? 0.2 : 1;
      parts.eyeL.scale.set(eb[0], eb[1] * ek, eb[2]);
      parts.eyeR.scale.set(eb[0], eb[1] * ek, eb[2]);
      const fy = parts.footY === undefined ? 0.07 : parts.footY;
      parts.footL.position.y = fy + (p.thrusting ? 0.05 : 0);
      parts.footR.position.y = fy + (p.thrusting ? 0.05 : 0);
      // 飞行时朝面朝方向轻微前倾（绕本地 X 轴）；原来绕 Z 轴的 -0.1 是 2D 侧视遗留，在 3D 里会表现为左倾
      const leanTarget = p.thrusting ? 0.12 : 0;
      mesh.rotation.x += (leanTarget - mesh.rotation.x) * Math.min(1, dt * 10);
      mesh.rotation.z = 0;
      if (parts.shadow) {
        parts.shadow.material.opacity = p.grounded ? 1 : 0.3;
        parts.shadow.rotation.x = -Math.PI / 2 - mesh.rotation.x; // 影子始终贴平地面，不跟着身体前倾
      }
      if (parts.armL && parts.armR) {
        const flap = p.thrusting ? Math.sin(time * 22) * 0.35 : 0;
        const az = parts.armZ === undefined ? 0.06 : parts.armZ;
        parts.armL.position.z = az + flap * 0.3;
        parts.armR.position.z = az - flap * 0.3;
      }
    }
  }

  // 粒子
  for (let i = 0; i < R3.particles.length; i++) {
    const mesh = R3.particles[i];
    if (i < rt.particles.length) {
      const p = rt.particles[i];
      const a = clamp(p.life / p.maxLife, 0, 1);
      mesh.visible = true;
      mesh.position.set(w3x(p.x), w3y(p.y), w3x(p.z || 0));
      const size = Math.max(0.03, w3s(p.size) * (p.grow ? (1.6 - a * 0.6) : 1));
      mesh.scale.setScalar(size);
      mesh.material.color.set(p.color);
      mesh.material.opacity = a;
    } else {
      mesh.visible = false;
    }
  }

  // 飘字
  syncTexts(rt);
}

function syncTexts(rt) {
  const root = R3.levelRoot;
  if (!root) return;
  const live = [];
  for (let i = 0; i < rt.texts.length; i++) {
    const t = rt.texts[i];
    let spr = t._spr3;
    if (!spr) {
      const unit = Math.max(0.5, w3s(t.size || 22) * 2.6);
      spr = makeTextSprite(t.text, t.color, unit);
      t._spr3 = spr;
      root.add(spr);
    }
    const a = clamp(t.life / t.maxLife, 0, 1);
    spr.position.set(w3x(t.x), w3y(t.y) + 0.5, w3x(t.z || 0));
    spr.material.opacity = a;
    live.push(spr);
  }
  for (let i = 0; i < R3.textSprites.length; i++) {
    const spr = R3.textSprites[i];
    if (live.indexOf(spr) < 0) {
      root.remove(spr);
      try {
        if (spr.material.map) spr.material.map.dispose();
        spr.material.dispose();
      } catch (e) {}
    }
  }
  R3.textSprites = live;
}

/* ---------------- 主菜单 3D 演示场景 ---------------- */
/* 背景用封面图 cover.png，3D 兔子叠加在上面做"活过来"的飞行动画 */
function buildMenu3D() {
  if (!scene3) return;
  clearMenu3D();
  const pal = P3.grass;
  const root = new THREE.Group();
  scene3.add(root);
  R3.menuRoot = root;
  applyThemeLighting('grass', pal);

  // 使用封面图作为舞台背景（底部用 CSS 渐变遮掉图片上的文字）
  const stage = document.getElementById('stage');
  if (stage) {
    stage.style.backgroundImage = 'url("assets/cover.png")';
    stage.style.backgroundSize = 'cover';
    stage.style.backgroundPosition = '50% 50%';
    stage.style.backgroundRepeat = 'no-repeat';
    stage.style.backgroundColor = '#8ee7ff';
  }

  // 相机正对封面图
  camera3.position.set(0, 4.5, 12);
  camera3.lookAt(0, 2.5, 0);
}

function updateMenu3D(time) {
  if (!R3.menuRoot) return;
  // 相机轻微呼吸，画面有活感
  camera3.position.x = Math.sin(time * 0.18) * 0.4;
  camera3.position.y = 4.5 + Math.sin(time * 0.22) * 0.06;
  camera3.lookAt(Math.sin(time * 0.18) * 0.4, 2.5, 0);
}

/* ---------------- 渲染 ---------------- */
function render3D() {
  if (!renderer3 || !scene3 || !camera3) return;
  renderer3.render(scene3, camera3);
}
