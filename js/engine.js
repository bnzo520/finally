'use strict';

/* ============================================================
 *  游戏引擎：开放地图运行时、物理、星核收集与交付
 * ============================================================ */

function makePlayer(id, spawn) {
  const key = id === 0 ? 'p1' : 'p2';
  let costume = (save && save.equipped && save.equipped[key]) || 'none';
  if (save && Array.isArray(save.owned) && save.owned.indexOf(costume) < 0) costume = 'none';
  return {
    id: id,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z || 0,
    w: PLAYER_W,
    h: PLAYER_H,
    d: PLAYER_D,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: false,
    standPlat: null,
    groundType: null,
    fuel: FUEL_MAX,
    fuelOut: false,
    lives: 3,
    dead: false,
    caged: false,
    respawnT: 0,
    invuln: 1.4,
    facing: id === 0 ? 1 : -1,
    squash: 0,
    blink: 0,
    blinkT: rand(1.6, 4.5),
    thrusting: false,
    fartT: 0,
    happyT: 0,
    dizzyT: 0,
    dustT: 0,
    costume: costume,
    carry: [],
    spawnX: spawn.x,
    spawnY: spawn.y,
    spawnZ: spawn.z || 0,
    safeX: spawn.x,
    safeY: spawn.y,
    safeZ: spawn.z || 0
  };
}

function createRuntime(index) {
  const def = LEVELS[index];
  const level = clone(def);

  level.items.forEach(function (it) {
    it.taken = false;
    it.holder = -1;
    if (typeof it.coop !== 'number') it.coop = -1;
  });
  level.coins.forEach(function (c) { c.taken = false; });
  level.platforms.forEach(function (p) { p.bounceAnim = 0; });

  const players = [makePlayer(0, level.spawn[0]), makePlayer(1, level.spawn[1])];

  // 岛屿和浮空平台都变成三维碰撞盒：配 z0 / z1 表示纵深范围
  const solids = [];
  let maxTopY = 780;
  for (let i = 0; i < level.islands.length; i++) {
    const s = level.islands[i];
    solids.push({
      x: s.x - s.w / 2, y: s.y, w: s.w, h: s.h,
      z0: s.z - s.d / 2, z1: s.z + s.d / 2,
      type: 'ground'
    });
    if (s.y > maxTopY) maxTopY = s.y;
  }
  for (let i = 0; i < level.platforms.length; i++) {
    const p = level.platforms[i];
    solids.push({
      x: p.x - p.w / 2, y: p.y, w: p.w, h: p.h,
      z0: p.z - p.d / 2, z1: p.z + p.d / 2,
      type: p.type, plat: p
    });
  }

  // 双人机关：两块压板 + 中央护罩
  const coops = [];
  const coopDefs = level.coops || [];
  for (let i = 0; i < coopDefs.length; i++) {
    const c = coopDefs[i];
    coops.push({
      idx: i,
      x: c.x,
      y: c.y,
      z: c.z,
      progress: 0,
      unlocked: false,
      pads: [
        { x: c.x, y: c.y, z: c.z - COOP_PAD_GAP, hold: false },
        { x: c.x, y: c.y, z: c.z + COOP_PAD_GAP, hold: false }
      ]
    });
  }

  // 追捕机制：牢笼与巡逻守卫
  let cage = null;
  const guards = [];
  const jail = level.jail || null;
  if (jail) {
    if (jail.cage) cage = { x: jail.cage.x, y: jail.cage.y, z: jail.cage.z };
    const gds = jail.guards || [];
    for (let i = 0; i < gds.length; i++) {
      const loop = gds[i].loop.map(function (w) {
        return { x: w[0], z: w[1], y: typeof w[2] === 'number' ? w[2] : (jail.cage ? jail.cage.y : 780) };
      });
      const start = loop[0];
      guards.push({
        id: i,
        loop: loop,
        idx: loop.length > 1 ? 1 : 0,
        x: start.x,
        z: start.z,
        y: start.y - 105,
        dirX: 1,
        dirZ: 0,
        chaseT: 0,
        coolT: 0,
        bob: i * 1.9,
        speed: 0
      });
    }
  }

  const rt = {
    def: def,
    level: level,
    levelIndex: index,
    theme: getTheme(def),
    players: players,
    coops: coops,
    camera: { x: 0, y: 0, z: 0, spanX: 0, spanZ: 0 },
    particles: [],
    texts: [],
    time: 0,
    shake: 0,
    coinsCount: 0,
    delivered: 0,
    itemTotal: level.items.length,
    carryMax: 3,
    xMax: level.width,
    zMax: level.depth / 2,
    fallY: maxTopY + 340,
    flagDone: false,
    pendingFail: 0,
    carryFullHintT: 0,
    lockHintT: 0,
    playerBumpT: 0,
    solids: solids,
    cage: cage,
    guards: guards,
    alert: 0,
    alertChase: false,
    rescueProgress: 0,
    chase: { active: false, timeLeft: CHASE_TIME },
    failReason: ''
  };
  rt.camera.x = (players[0].x + players[1].x) / 2 + PLAYER_W / 2;
  rt.camera.y = (players[0].y + players[1].y) / 2 + PLAYER_H / 2;
  rt.camera.z = (players[0].z + players[1].z) / 2;
  return rt;
}

/* ---------------- 特效 ---------------- */
function addParticle(rt, x, y, vx, vy, life, size, color, gravity, grow, z) {
  if (rt.particles.length > 240) rt.particles.shift();
  rt.particles.push({
    x: x, y: y, z: z || 0, vx: vx, vy: vy,
    life: life, maxLife: life, size: size, color: color,
    gravity: gravity || 0, grow: !!grow
  });
}

function burst(rt, x, y, n, colors, spread, gravity, z) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(spread * 0.25, spread);
    addParticle(
      rt, x, y,
      Math.cos(a) * sp,
      Math.sin(a) * sp - 60,
      rand(0.4, 0.95),
      rand(3, 7),
      colors[(Math.random() * colors.length) | 0],
      gravity === undefined ? 720 : gravity,
      false,
      z
    );
  }
}

function spawnFart(rt, p) {
  const palette = p.id === 0
    ? ['#ffe0ef', '#ffc7e3', '#fff3b0', '#e9ffcd']
    : ['#d9f4ff', '#bde8ff', '#e6dcff', '#e9ffcd'];
  for (let i = 0; i < 4; i++) {
    addParticle(
      rt,
      p.x + p.w / 2 + rand(-9, 9),
      p.y + p.h - 4,
      rand(-70, 70),
      rand(70, 185),
      rand(0.3, 0.6),
      rand(6, 14),
      palette[(Math.random() * palette.length) | 0],
      -30,
      true,
      p.z + rand(-10, 10)
    );
  }
}

function addWorldText(rt, x, y, text, color, size, z) {
  if (rt.texts.length > 20) rt.texts.shift();
  rt.texts.push({
    x: x, y: y, z: z || 0, text: text, color: color,
    size: size || 22, life: 1.1, maxLife: 1.1
  });
}

function updateParticles(rt, dt) {
  for (let i = rt.particles.length - 1; i >= 0; i--) {
    const p = rt.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      rt.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.vx *= 0.985;
  }
}

function updateTexts(rt, dt) {
  for (let i = rt.texts.length - 1; i >= 0; i--) {
    const t = rt.texts[i];
    t.life -= dt;
    t.y -= dt * 46;
    if (t.life <= 0) rt.texts.splice(i, 1);
  }
}

/* ---------------- 物理（3D AABB） ---------------- */
/* 角色在 z 轴以中心点记，x/y 仍以左上角记 */
function overlaps3(ent, s) {
  if (!(ent.x < s.x + s.w && ent.x + ent.w > s.x)) return false;
  if (!(ent.y < s.y + s.h && ent.y + ent.h > s.y)) return false;
  const half = (ent.d === undefined ? 0 : ent.d) / 2;
  return (ent.z - half) < s.z1 && (ent.z + half) > s.z0;
}

function moveX(rt, p, dx) {
  p.x += dx;
  for (let i = 0; i < rt.solids.length; i++) {
    const s = rt.solids[i];
    if (!overlaps3(p, s)) continue;
    if (dx > 0) p.x = s.x - p.w;
    else if (dx < 0) p.x = s.x + s.w;
    p.vx = 0;
  }
}

function moveZ(rt, p, dz) {
  p.z += dz;
  for (let i = 0; i < rt.solids.length; i++) {
    const s = rt.solids[i];
    if (!overlaps3(p, s)) continue;
    if (dz > 0) p.z = s.z0 - p.d / 2;
    else if (dz < 0) p.z = s.z1 + p.d / 2;
    p.vz = 0;
  }
}

function moveY(rt, p, dy) {
  p.y += dy;
  for (let i = 0; i < rt.solids.length; i++) {
    const s = rt.solids[i];
    if (!overlaps3(p, s)) continue;
    if (dy > 0) {
      p.y = s.y - p.h;
      if (s.type === 'bouncy' && p.vy > 470) {
        p.vy = -Math.max(770, p.vy * 1.02);
        p.grounded = false;
        p.standPlat = null;
        if (s.plat) s.plat.bounceAnim = 1;
        p.squash = 0.9;
        AudioEngine.sfx.bounce();
        burst(rt, p.x + p.w / 2, p.y + p.h, 8, ['#ffe08a', '#ffb347'], 240, 500, p.z);
        continue;
      }
      p.vy = 0;
      p.grounded = true;
      p.standPlat = s;
      p.groundType = s.type;
    } else if (dy < 0) {
      p.y = s.y + s.h;
      p.vy = 0;
    }
  }
}

/* ---------------- 危险与坠落 ---------------- */
function checkHazards(rt, p) {
  if (p.dead) return;
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;
  // 掉进虚空：无敌时间内只送回落脚点，不重复扣命
  if (p.y > rt.fallY) {
    rescueFromFall(rt, p);
    return;
  }
  if (p.invuln > 0) return;
  for (let i = 0; i < rt.level.spikes.length; i++) {
    const s = rt.level.spikes[i];
    if (Math.abs(p.z - s.z) > s.d / 2 + 16) continue;
    const r = { x: s.x - s.w / 2 + 4, y: s.y - 30, w: s.w - 8, h: 30 };
    if (circleRectOverlap(cx, cy, 21, r)) {
      hurtPlayer(rt, p, 'spike');
      return;
    }
  }
}

/* 掉进虚空：扣一次机会，然后送回上一个落脚点 */
function rescueFromFall(rt, p) {
  const costLife = p.invuln <= 0;
  burst(rt, p.x + p.w / 2, p.y, 12, ['#ffffff', '#c9f0ff'], 200, 200, p.z);
  p.x = p.safeX;
  p.y = p.safeY - 6;
  p.z = p.safeZ;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.grounded = false;
  p.invuln = 1.2;
  p.dizzyT = 0.9;
  p.squash = 0;
  if (!costLife) {
    addWorldText(rt, p.x + p.w / 2, p.y - 20, '掉下去了…', '#bfe9ff', 18, p.z);
    return;
  }
  p.lives = Math.max(0, p.lives - 1);
  dropCarry(rt, p);
  rt.shake = 14;
  AudioEngine.sfx.death();
  const col = p.id === 0 ? PLAYER_COLORS[0] : PLAYER_COLORS[1];
  burst(rt, p.x + p.w / 2, p.y + p.h / 2, 20, [col.body, col.dark, '#fff'], 400, 560, p.z);
  addWorldText(rt, p.x + p.w / 2, p.y - 18, '掉下去了  -1 机会', '#ff8a72', 22, p.z);
  if (p.lives <= 0) {
    rt.pendingFail = 1.15;
    if (typeof addToast === 'function') addToast((p.id === 0 ? '奶糖兔' : '棉花兔') + '的 3 次机会用完了！', 2400);
  }
}

function updatePlayer(rt, p, dt) {
  if (p.dead) {
    p.respawnT -= dt;
    if (p.respawnT <= 0 && p.lives > 0) respawnPlayer(rt, p);
    return;
  }
  // 被关进牢笼：钉在笼子里不能行动，等队友靠近解救
  if (p.caged) {
    p.vx = 0; p.vy = 0; p.vz = 0;
    p.thrusting = false;
    p.grounded = true;
    p.groundType = 'ground';
    p.standPlat = null;
    p.fuel = FUEL_MAX;
    p.fuelOut = false;
    p.squash = 0;
    p.happyT = 0;
    p.dizzyT = 0.6;
    p.invuln = Math.max(0, p.invuln - dt);
    p.blinkT -= dt;
    if (p.blinkT <= 0) { p.blink = 0.13; p.blinkT = rand(2.2, 5.2); }
    p.blink = Math.max(0, p.blink - dt);
    if (rt.cage) {
      p.x = rt.cage.x - p.w / 2;
      p.y = rt.cage.y - p.h;
      p.z = rt.cage.z;
    }
    return;
  }

  p.invuln = Math.max(0, p.invuln - dt);
  p.blinkT -= dt;
  if (p.blinkT <= 0) {
    p.blink = 0.13;
    p.blinkT = rand(2.2, 5.2);
  }
  p.blink = Math.max(0, p.blink - dt);
  p.squash = Math.max(0, p.squash - dt * 4.2);
  p.fartT -= dt;
  p.happyT = Math.max(0, p.happyT - dt);
  p.dizzyT = Math.max(0, p.dizzyT - dt);
  p.dustT = Math.max(0, p.dustT - dt);

  // 输入：前后(x) / 左右(z) / 放屁(上)
  let fwd = 0, side = 0, up = false;
  if (p.id === 0) {
    fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    up = keys.has('Space');
  } else {
    fwd = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
    side = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    up = keys.has('Slash') || keys.has('Numpad0');
  }

  const accel = p.grounded ? MOVE_ACCEL : AIR_ACCEL;
  if (fwd || side) {
    // 斜向输入归一化，避免斜着跑更快
    const len = Math.sqrt(fwd * fwd + side * side);
    const ax = fwd / len;
    const az = side / len;
    p.vx += ax * accel * dt;
    p.vz += az * accel * dt;
    if (side !== 0) p.facing = side > 0 ? 1 : -1;
  } else {
    const fric = p.grounded ? (p.groundType === 'ice' ? ICE_FRICTION : FRICTION) : 340;
    const sp = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
    if (sp <= fric * dt) {
      p.vx = 0;
      p.vz = 0;
    } else {
      const k = (sp - fric * dt) / sp;
      p.vx *= k;
      p.vz *= k;
    }
  }

  const maxSpeed = p.grounded && p.groundType === 'ice' ? 400 : MAX_SPEED;
  const spd = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  if (spd > maxSpeed) {
    p.vx *= maxSpeed / spd;
    p.vz *= maxSpeed / spd;
  }

  // 放屁推力
  p.thrusting = false;
  if (up && p.fuel > 0 && !p.fuelOut) {
    p.vy -= THRUST * dt;
    p.fuel = Math.max(0, p.fuel - FUEL_USE * dt);
    p.thrusting = true;
    if (p.fartT <= 0) {
      p.fartT = 0.17;
      AudioEngine.sfx.fart(p.id);
      spawnFart(rt, p);
      if (Math.random() < 0.14) {
        addWorldText(rt, p.x + p.w / 2 + rand(-8, 8), p.y - 20, ['噗~', '噗噗', '嘟——', '啾~'][randInt(0, 3)], '#dcffb0', 15, p.z);
      }
    }
    if (p.fuel <= 0 && !p.fuelOut) {
      p.fuel = 0;
      p.fuelOut = true;
      addWorldText(rt, p.x + p.w / 2, p.y - 34, '没气了…', '#ffc2a8', 16, p.z);
      if (typeof addToast === 'function') addToast('能量用完啦！落地休息一会儿才能再放屁', 2600);
    }
  }

  // 力竭时空中不再回复能量，必须落地才能恢复
  if (!p.fuelOut || p.grounded) {
    p.fuel = Math.min(FUEL_MAX, p.fuel + (p.grounded ? FUEL_REGEN_GROUND : FUEL_REGEN_AIR) * dt);
  }
  if (p.fuelOut && p.grounded && p.fuel >= 20) p.fuelOut = false;

  p.vy += GRAVITY * dt;
  p.vy = clamp(p.vy, -MAX_UP, MAX_FALL);

  const wasGrounded = p.grounded;
  const impact = p.vy;
  p.grounded = false;
  p.standPlat = null;
  p.groundType = null;

  moveX(rt, p, p.vx * dt);
  moveZ(rt, p, p.vz * dt);
  moveY(rt, p, p.vy * dt);

  if (!wasGrounded && p.grounded) {
    if (impact > 420) {
      p.squash = clamp(impact / 1600, 0.15, 0.9);
      if (impact > 620) AudioEngine.sfx.land();
      for (let k = 0; k < 5; k++) {
        addParticle(rt, p.x + p.w / 2 + rand(-12, 12), p.y + p.h - 2,
          rand(-90, 90), rand(-70, -20), rand(0.25, 0.5), rand(2.5, 4.5), '#fff6e0', 260, true,
          p.z + rand(-14, 14));
      }
    }
  }

  // 站在实地上时记录安全落脚点，掉进虚空后从这里回来
  if (p.grounded && p.groundType === 'ground') {
    p.safeX = p.x;
    p.safeY = p.y;
    p.safeZ = p.z;
  }

  // 奔跑扬尘
  if (p.grounded && spd > 265 && p.dustT <= 0) {
    p.dustT = 0.13;
    addParticle(rt, p.x + p.w / 2 - p.facing * 15, p.y + p.h - 2,
      -p.facing * rand(20, 60), rand(-46, -12), rand(0.25, 0.45), rand(2, 4), '#fffaf0', 240, false, p.z);
  }

  // 地图边界
  if (p.x < 0) {
    p.x = 0;
    if (p.vx < 0) p.vx = 0;
  }
  if (p.x + p.w > rt.xMax) {
    p.x = rt.xMax - p.w;
    if (p.vx > 0) p.vx = 0;
  }
  if (p.y < 0) {
    p.y = 0;
    if (p.vy < 0) p.vy = 0;
  }
  if (p.z < -rt.zMax) {
    p.z = -rt.zMax;
    if (p.vz < 0) p.vz = 0;
  } else if (p.z > rt.zMax) {
    p.z = rt.zMax;
    if (p.vz > 0) p.vz = 0;
  }

  checkHazards(rt, p);
}

function dropCarry(rt, p) {
  if (!p.carry.length) return;
  for (let i = 0; i < p.carry.length; i++) {
    const it = p.carry[i];
    it.taken = false;
    it.holder = -1;
  }
  addWorldText(rt, p.x + p.w / 2, p.y - 30, '星核掉回原地了', '#ffc2a8', 17, p.z);
  p.carry = [];
}

function hurtPlayer(rt, p, cause) {
  if (p.dead || p.invuln > 0) return;
  p.lives = Math.max(0, p.lives - 1);
  p.dead = true;
  p.respawnT = 1.05;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.thrusting = false;
  rt.shake = 15;
  dropCarry(rt, p);
  AudioEngine.sfx.death();
  const col = p.id === 0 ? PLAYER_COLORS[0] : PLAYER_COLORS[1];
  burst(rt, p.x + p.w / 2, p.y + p.h / 2, 22, [col.body, col.dark, '#fff'], 420, 600, p.z);
  addWorldText(rt, p.x + p.w / 2, p.y - 6, '-1 机会', '#ff8a72', 24, p.z);
  if (p.lives <= 0) {
    rt.pendingFail = 1.15;
    if (typeof addToast === 'function') addToast((p.id === 0 ? '奶糖兔' : '棉花兔') + '的 3 次机会用完了！', 2400);
  }
}

function respawnPlayer(rt, p) {
  if (p.lives <= 0) return;
  p.x = p.safeX;
  p.y = p.safeY - 6;
  p.z = p.safeZ;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.dead = false;
  p.invuln = 1.8;
  p.fuel = FUEL_MAX;
  p.fuelOut = false;
  p.grounded = false;
  p.squash = 0;
  p.thrusting = false;
  p.happyT = 0;
  p.dizzyT = 1.1;
  burst(rt, p.x + p.w / 2, p.y + p.h / 2, 10, ['#ffffff', '#c9f0ff'], 220, 200, p.z);
}

/* ---------------- 双人碰撞借力 ---------------- */
function resolvePlayerCollision(rt) {
  const a = rt.players[0];
  const b = rt.players[1];
  if (!a || !b || a.dead || b.dead || a.caged || b.caged) return;

  const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2, by = b.y + b.h / 2;
  const dz = a.z - b.z;

  // 踩在同伴头顶：直接给上方角色一个向上的借力弹跳
  const upper = a.y <= b.y ? a : b;
  const lower = a.y <= b.y ? b : a;
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const footGap = (upper.y + upper.h) - lower.y;
  if (overlapX > 12 && Math.abs(dz) < 44 && footGap >= -16 && footGap < 28 && upper.vy > 40) {
    upper.y = lower.y - upper.h - 1;
    upper.z = lower.z;
    upper.vy = -Math.max(560, Math.min(760, Math.abs(upper.vy) * 0.9));
    upper.grounded = false;
    upper.standPlat = null;
    upper.squash = 0.72;
    lower.squash = Math.max(lower.squash, 0.8);
    lower.vy = Math.max(lower.vy, 0);
    if (rt.playerBumpT <= 0) {
      rt.playerBumpT = 0.3;
      AudioEngine.sfx.bounce();
      const ux = upper.x + upper.w / 2;
      addWorldText(rt, ux, upper.y - 30, '借力！', '#bdf7ff', 18, upper.z);
      const col = PLAYER_COLORS[lower.id];
      burst(rt, ux, lower.y + 4, 7, [col.light, '#ffffff'], 180, 320, lower.z);
    }
    return;
  }

  // 只在水平面上分开：竖直方向不位移、也不给推力，否则高低差一大就会把同伴顶飞
  const dx = bx - ax;
  const dzH = b.z - a.z;
  const distH = Math.sqrt(dx * dx + dzH * dzH);
  const minD = 46;
  if (Math.abs(by - ay) > 40 || distH >= minD) return;
  let nx = 1, nz = 0;
  if (distH > 0.001) {
    nx = dx / distH;
    nz = dzH / distH;
  }
  const push = (minD - distH) / 2 + 0.5;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;

  const avn = a.vx * nx + a.vz * nz;
  const bvn = b.vx * nx + b.vz * nz;
  const rel = bvn - avn;
  if (rel < -30) {
    const impulse = Math.min(220, -rel * 0.5);
    a.vx -= nx * impulse;
    a.vz -= nz * impulse;
    b.vx += nx * impulse;
    b.vz += nz * impulse;

    if (rt.playerBumpT <= 0) {
      rt.playerBumpT = 0.28;
      AudioEngine.sfx.bounce();
      const col = PLAYER_COLORS[a.id];
      burst(rt, (ax + bx) / 2, (ay + by) / 2, 6, [col.light, '#ffffff'], 160, 320, (a.z + b.z) / 2);
    }
  }

  a.x = clamp(a.x, 0, Math.max(0, rt.xMax - a.w));
  b.x = clamp(b.x, 0, Math.max(0, rt.xMax - b.w));
  a.z = clamp(a.z, -rt.zMax, rt.zMax);
  b.z = clamp(b.z, -rt.zMax, rt.zMax);
}

/* ---------------- 平台 ---------------- */
function updatePlatforms(rt, dt) {
  for (let i = 0; i < rt.level.platforms.length; i++) {
    const p = rt.level.platforms[i];
    if (p.bounceAnim > 0) p.bounceAnim = Math.max(0, p.bounceAnim - dt * 3.6);
  }
}

/* ---------------- 双人机关 ---------------- */
/* 两块压板必须由两个不同的人同时踩住，护罩才会打开 */
function updateCoops(rt, dt) {
  if (!rt.coops.length) return;
  for (let i = 0; i < rt.coops.length; i++) {
    const c = rt.coops[i];
    if (c.unlocked) continue;

    const onPad = [false, false];
    const by = [-1, -1];
    for (let k = 0; k < rt.players.length; k++) {
      const p = rt.players[k];
      if (p.dead || p.caged) continue;
      const cx = p.x + p.w / 2;
      for (let s = 0; s < 2; s++) {
        if (onPad[s]) continue;               // 一块压板只认一个人
        const pad = c.pads[s];
        if (dist2(cx, p.z, pad.x, pad.z) > COOP_PAD_R * COOP_PAD_R) continue;
        if (Math.abs((p.y + p.h) - pad.y) > 80) continue;
        onPad[s] = true;
        by[s] = p.id;
        break;
      }
    }
    // 两个人各踩一块才算数，同一个人来回跑没用
    const both = onPad[0] && onPad[1] && by[0] !== by[1];
    for (let s = 0; s < 2; s++) c.pads[s].hold = onPad[s];

    if (both) {
      c.progress = Math.min(COOP_HOLD, c.progress + dt);
      if (c.progress >= COOP_HOLD) {
        c.unlocked = true;
        rt.shake = 8;
        AudioEngine.sfx.checkpoint();
        burst(rt, c.x, c.y - 70, 30, ['#8ef2ff', '#fff3a6', '#ffffff'], 380, 260, c.z);
        addWorldText(rt, c.x, c.y - 130, '双人机关启动！', '#aef4ff', 26, c.z);
        if (typeof addToast === 'function') addToast('双人机关启动！护罩里的星核可以抱走了', 2400);
      }
    } else {
      c.progress = Math.max(0, c.progress - dt * 1.8);
    }
  }
}

/* ---------------- 金币 / 星核收集 ---------------- */
function updatePickups(rt) {
  for (let k = 0; k < rt.players.length; k++) {
    const p = rt.players[k];
    if (p.dead || p.caged) continue;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;

    for (let i = 0; i < rt.level.coins.length; i++) {
      const c = rt.level.coins[i];
      if (c.taken) continue;
      if (dist2(cx, cy, c.x, c.y) < 46 * 46 && Math.abs(p.z - c.z) < 110) {
        c.taken = true;
        rt.coinsCount++;
        p.happyT = Math.max(p.happyT, 0.5);
        AudioEngine.sfx.coin();
        burst(rt, c.x, c.y, 6, ['#ffe57a', '#ffc93c'], 180, 300, c.z);
        addWorldText(rt, c.x, c.y - 12, '+1', '#ffe57a', 18, c.z);
      }
    }
  }
}

function updateItems(rt, dt) {
  if (rt.carryFullHintT > 0) rt.carryFullHintT = Math.max(0, rt.carryFullHintT - dt);
  if (rt.lockHintT > 0) rt.lockHintT = Math.max(0, rt.lockHintT - dt);
  for (let i = 0; i < rt.level.items.length; i++) {
    const it = rt.level.items[i];
    if (it.taken) continue;
    const locked = it.coop >= 0 && rt.coops[it.coop] && !rt.coops[it.coop].unlocked;
    for (let k = 0; k < rt.players.length; k++) {
      const p = rt.players[k];
      if (p.dead || p.caged) continue;
      const dx = p.x + p.w / 2 - it.x;
      const dz = p.z - it.z;
      const dy = p.y + p.h / 2 - it.y;
      if (dx * dx + dz * dz > 82 * 82 || Math.abs(dy) > 120) continue;
      if (locked) {
        if (rt.lockHintT <= 0) {
          rt.lockHintT = 2.8;
          addWorldText(rt, it.x, it.y - 30, '护罩锁住了', '#ffd0b0', 16, it.z);
          if (typeof addToast === 'function') {
            addToast('这颗星核被护罩锁住了：两个人各踩一块发光压板', 2600);
          }
        }
        break;
      }
      if (p.carry.length >= rt.carryMax) {
        if (rt.carryFullHintT <= 0) {
          rt.carryFullHintT = 3;
          addWorldText(rt, it.x, it.y - 26, '拿不动了', '#ffd0b0', 16, it.z);
          if (typeof addToast === 'function') addToast('最多只能抱 3 件，先送回中央石台！', 2200);
        }
        continue;
      }
      it.taken = true;
      it.holder = p.id;
      p.carry.push(it);
      p.happyT = 1.0;
      p.fuel = Math.min(FUEL_MAX, p.fuel + 26);
      p.fuelOut = false;
      AudioEngine.sfx.star();
      rt.shake = 4;
      burst(rt, it.x, it.y, 16, ['#fff3a6', '#b7f6ff', '#ffffff'], 300, 240, it.z);
      addWorldText(rt, it.x, it.y - 24, '+1 星核 ' + p.carry.length + '/' + rt.carryMax, '#ffe89a', 20, it.z);
      if (typeof addToast === 'function') {
        addToast('拿到星核！抱满 3 颗就送回中央石台', 1800);
      }
      break;
    }
  }
}

/* ---------------- 交付 ---------------- */
function updateDepot(rt) {
  if (rt.flagDone) return;
  if (rt.pendingFail > 0) return;
  const d = rt.level.depot;
  for (let i = 0; i < rt.players.length; i++) {
    const p = rt.players[i];
    if (p.dead || p.caged) continue;
    const dx = p.x + p.w / 2 - d.x;
    const dz = p.z - d.z;
    if (dx * dx + dz * dz > 130 * 130) continue;
    if (Math.abs((p.y + p.h) - d.y) > 140) continue;
    if (!p.carry.length) continue;

    const n = p.carry.length;
    for (let k = 0; k < p.carry.length; k++) {
      p.carry[k].taken = true;
      p.carry[k].holder = -1;
    }
    p.carry = [];
    p.happyT = 1.2;
    rt.delivered += n;
    rt.coinsCount += n * 3;
    rt.shake = 7;
    AudioEngine.sfx.checkpoint();
    burst(rt, d.x, d.y - 60, 26, ['#b7f6ff', '#fff3a6', '#ffffff'], 340, 260, d.z);
    addWorldText(rt, d.x, d.y - 110, '交付 +' + n, '#aef4ff', 26, d.z);
    if (typeof addToast === 'function') {
      addToast('交付 ' + n + ' 件！已送回 ' + rt.delivered + ' / ' + rt.itemTotal, 2000);
    }

    // 只剩最后两颗星核 → 触发 90 秒全面追捕
    if (rt.delivered < rt.itemTotal && (rt.itemTotal - rt.delivered) <= CHASE_TRIGGER_LEFT) {
      startChase(rt);
    }

    if (rt.delivered >= rt.itemTotal) {
      rt.flagDone = true;
      burst(rt, d.x, d.y - 90, 44, ['#ffe57a', '#ff8fa8', '#8ef2ff', '#9dffb0'], 460, 420, d.z);
      AudioEngine.sfx.clearLevel();
      if (typeof handleLevelClear === 'function') handleLevelClear(rt);
      return;
    }
  }
}

/* ---------------- 相机（跟随角色三维位置） ---------------- */
/* 焦点偏向 x 较小的一侧，也就是落在后面的人：
   镜头看起来是朝 +x 方向，所以落后的角色贴在画面下沿，前面的角色往上延伸 */
function updateCamera(rt, dt) {
  let sx = 0, sy = 0, sz = 0, n = 0;
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  // 有人被关在牢笼里时，镜头优先跟着还能行动的队友
  let hasFree = false;
  for (let i = 0; i < rt.players.length; i++) {
    if (!rt.players[i].dead && !rt.players[i].caged) hasFree = true;
  }
  for (let i = 0; i < rt.players.length; i++) {
    const p = rt.players[i];
    if (p.dead) continue;
    if (p.caged && hasFree) continue;
    const cx = p.x + p.w / 2;
    sx += cx;
    sy += p.y + p.h / 2;
    sz += p.z;
    n++;
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  if (!n) return;
  sx /= n;
  sy /= n;
  sz /= n;

  const spanX = n > 1 ? maxX - minX : 0;
  const spanZ = n > 1 ? maxZ - minZ : 0;
  // 落后的人留在画面下沿一带，前面的人自然往上排开
  const focusX = n > 1 ? minX + spanX * 0.3 : sx;

  const kx = Math.min(1, dt * 6.5);
  rt.camera.x += (focusX - rt.camera.x) * kx;
  rt.camera.z += (sz - rt.camera.z) * kx;
  rt.camera.y += (sy - rt.camera.y) * Math.min(1, dt * 4);
  rt.camera.spanX = spanX;
  rt.camera.spanZ = spanZ;
}

/* ---------------- 世界更新 ---------------- */
function updateWorld(rt, dt) {
  rt.time += dt;
  rt.shake = Math.max(0, rt.shake - dt * 44);

  updatePlatforms(rt, dt);

  for (let i = 0; i < rt.players.length; i++) updatePlayer(rt, rt.players[i], dt);

  resolvePlayerCollision(rt);
  rt.playerBumpT = Math.max(0, rt.playerBumpT - dt);

  updatePickups(rt);
  updateCoops(rt, dt);
  updateItems(rt, dt);
  updateDepot(rt);
  updateGuards(rt, dt);
  updateJail(rt, dt);

  updateParticles(rt, dt);
  updateTexts(rt, dt);
  updateCamera(rt, dt);

  if (rt.pendingFail > 0) {
    rt.pendingFail -= dt;
    if (rt.pendingFail <= 0) {
      rt.pendingFail = 0;
      if (typeof handleLevelFail === 'function') handleLevelFail(rt);
    }
  }
}

/* ============================================================
 *  追捕机制：巡逻守卫 / 警报值 / 牢笼与解救
 * ============================================================ */
function playerName(id) {
  return id === 0 ? '奶糖兔' : '棉花兔';
}

function moveGuardToward(g, tx, tz, ty, speed, dt) {
  let dx = tx - g.x, dz = tz - g.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  if (dist > 0.001) {
    const step = Math.min(dist, speed * dt);
    dx /= dist;
    dz /= dist;
    g.x += dx * step;
    g.z += dz * step;
    const k = Math.min(1, dt * 6);
    g.dirX += (dx - g.dirX) * k;
    g.dirZ += (dz - g.dirZ) * k;
    const dl = Math.sqrt(g.dirX * g.dirX + g.dirZ * g.dirZ) || 1;
    g.dirX /= dl;
    g.dirZ /= dl;
  }
  g.y += (ty - g.y) * Math.min(1, dt * 3.2);
  g.speed = speed;
}

/* 只剩最后两颗星核未送达：进入 90 秒全面追捕 */
function startChase(rt) {
  if (rt.chase.active || rt.flagDone) return;
  rt.chase.active = true;
  rt.chase.timeLeft = CHASE_TIME;
  rt.alert = 100;
  rt.alertChase = false;
  rt.shake = 12;
  AudioEngine.sfx.alarm();
  for (let i = 0; i < rt.guards.length; i++) {
    rt.guards[i].chaseT = 0;
    rt.guards[i].coolT = 0;
  }
  const d = rt.level.depot;
  addWorldText(rt, d.x, d.y - 150, '全面追捕！90 秒', '#ff9b8a', 30, d.z);
  if (typeof addToast === 'function') {
    addToast('只差最后两颗星核！警卫全面追捕——90 秒内送回中央石台！', 3600);
  }
}

/* 队友靠近牢笼够久：把被关的同伴放出来 */
function releaseCaged(rt, p) {
  const cage = rt.cage;
  if (!cage) return;
  p.caged = false;
  p.x = cage.x - p.w / 2;
  p.y = cage.y - p.h;
  p.z = cage.z;
  p.vx = 0; p.vy = 0; p.vz = 0;
  p.grounded = true;
  p.invuln = 2.2;
  p.happyT = 1.2;
  p.fuel = FUEL_MAX;
  p.fuelOut = false;
  p.safeX = p.x;
  p.safeY = p.y;
  p.safeZ = p.z;
  rt.shake = 6;
  rt.rescueProgress = 0;
  AudioEngine.sfx.rescue();
  burst(rt, cage.x, cage.y - 50, 26, ['#8ef2ff', '#fff3a6', '#ffffff', '#9dffb0'], 340, 300, cage.z);
  addWorldText(rt, cage.x, cage.y - 130, '救出成功！', '#b8ffd0', 26, cage.z);
  if (typeof addToast === 'function') addToast(playerName(p.id) + ' 被救出来了！', 2200);
  // 给刚出笼的同伴一点喘息时间
  for (let i = 0; i < rt.guards.length; i++) {
    rt.guards[i].chaseT = 0;
    rt.guards[i].coolT = Math.max(rt.guards[i].coolT, 1.8);
  }
}

/* 角色被守卫抓到：关进牢笼，掉落的星核回到原地 */
function catchPlayer(rt, p, guard) {
  if (!p || p.caged || p.dead || p.invuln > 0 || rt.flagDone || rt.pendingFail > 0) return;
  const cage = rt.cage;
  if (!cage) return;
  dropCarry(rt, p);
  p.caged = true;
  p.vx = 0; p.vy = 0; p.vz = 0;
  p.thrusting = false;
  p.grounded = true;
  p.fuel = FUEL_MAX;
  p.fuelOut = false;
  p.squash = 0;
  p.happyT = 0;
  p.x = cage.x - p.w / 2;
  p.y = cage.y - p.h;
  p.z = cage.z;
  p.safeX = p.x;
  p.safeY = p.y;
  p.safeZ = p.z;
  rt.rescueProgress = 0;
  rt.shake = 12;
  AudioEngine.sfx.caught();
  burst(rt, cage.x, cage.y - 45, 24, ['#ff8a72', '#ffe08a', '#ffffff'], 340, 320, cage.z);
  addWorldText(rt, cage.x, cage.y - 125, '被抓进牢笼！', '#ff9b8a', 24, cage.z);
  if (typeof addToast === 'function') {
    addToast(playerName(p.id) + ' 被警卫抓进牢笼了！队友靠近牢笼停留 ' + RESCUE_HOLD + ' 秒可解救', 3200);
  }
  if (guard) {
    guard.chaseT = 0;
    guard.coolT = Math.max(guard.coolT, 1.2);
  }
  // 两个人都被关进牢笼 → 越狱失败
  let cagedCount = 0;
  for (let i = 0; i < rt.players.length; i++) if (rt.players[i].caged) cagedCount++;
  if (cagedCount >= rt.players.length) {
    rt.failReason = 'caught';
    rt.pendingFail = 1.15;
    if (typeof addToast === 'function') addToast('两位兔兔都被关进牢笼了，越狱失败！', 2600);
  }
}

function updateGuards(rt, dt) {
  if (!rt.guards.length) return;
  const chaseActive = rt.chase.active;
  if (chaseActive) {
    rt.chase.timeLeft = Math.max(0, rt.chase.timeLeft - dt);
    if (rt.chase.timeLeft <= 0 && !rt.flagDone && rt.pendingFail <= 0) {
      rt.chase.active = false;
      rt.failReason = 'chase';
      rt.pendingFail = 1.2;
      rt.shake = 12;
      AudioEngine.sfx.alarm();
      const d = rt.level.depot;
      addWorldText(rt, d.x, d.y - 130, '追捕超时！', '#ff9b8a', 30, d.z);
      if (typeof addToast === 'function') addToast('90 秒追捕超时，警卫封锁了整座浮岛…', 3000);
      return;
    }
  }

  let seen = false;
  let noisy = false;
  for (let gi = 0; gi < rt.guards.length; gi++) {
    const g = rt.guards[gi];
    if (g.coolT > 0) g.coolT = Math.max(0, g.coolT - dt);
    const canChase = (chaseActive || g.chaseT > 0) && g.coolT <= 0 && !rt.flagDone && rt.pendingFail <= 0;

    let target = null;
    if (canChase) {
      let best = Infinity;
      for (let i = 0; i < rt.players.length; i++) {
        const p = rt.players[i];
        if (p.dead || p.caged) continue;
        const d2 = dist2(g.x, g.z, p.x + p.w / 2, p.z);
        if (d2 < best) { best = d2; target = p; }
      }
    }

    if (target) {
      const tx = target.x + target.w / 2;
      const tz = target.z;
      const ty = (target.y + target.h) - 100;
      moveGuardToward(g, tx, tz, ty, GUARD_CHASE_SPEED, dt);
      if (!chaseActive) g.chaseT = Math.max(0, g.chaseT - dt);
    } else {
      const wp = g.loop[g.idx];
      const d = Math.sqrt(dist2(g.x, g.z, wp.x, wp.z));
      if (d < 14) g.idx = (g.idx + 1) % g.loop.length;
      moveGuardToward(g, wp.x, wp.z, wp.y - 105, GUARD_PATROL_SPEED, dt);
    }

    // 巡逻视野：没在追人的守卫发现玩家就会推高警报
    if (!chaseActive && !target) {
      for (let i = 0; i < rt.players.length; i++) {
        const p = rt.players[i];
        if (p.dead || p.caged) continue;
        if (dist2(p.x + p.w / 2, p.z, g.x, g.z) < GUARD_DETECT_R * GUARD_DETECT_R) {
          seen = true;
          if (p.thrusting) noisy = true;
        }
      }
    }

    // 抓捕：守卫正在追人（或全面追捕中）并且碰到角色
    if ((target || chaseActive) && g.coolT <= 0 && !rt.flagDone && rt.pendingFail <= 0) {
      for (let i = 0; i < rt.players.length; i++) {
        const p = rt.players[i];
        if (p.dead || p.caged || p.invuln > 0) continue;
        const dx = p.x + p.w / 2 - g.x;
        const dz = p.z - g.z;
        const dy = Math.abs((p.y + p.h) - (g.y + 105));
        if (dx * dx + dz * dz < GUARD_CATCH_R * GUARD_CATCH_R && dy < GUARD_CATCH_DY) {
          catchPlayer(rt, p, g);
          if (rt.pendingFail > 0) break;
        }
      }
    }
  }

  // 警报值变化
  if (chaseActive) {
    rt.alert = 100;
    rt.alertChase = false;
  } else if (rt.pendingFail > 0 || rt.flagDone) {
    rt.alert = Math.max(0, rt.alert - ALERT_DECAY * dt);
  } else if (rt.alertChase) {
    rt.alert = 100;
    let anyChasing = false;
    for (let gi = 0; gi < rt.guards.length; gi++) if (rt.guards[gi].chaseT > 0) anyChasing = true;
    if (!anyChasing) {
      rt.alertChase = false;
      rt.alert = 55;
    }
  } else if (seen) {
    rt.alert = Math.min(100, rt.alert + (ALERT_RISE + (noisy ? ALERT_NOISE_RISE : 0)) * dt);
    if (rt.alert >= 100) {
      rt.alertChase = true;
      for (let gi = 0; gi < rt.guards.length; gi++) {
        if (rt.guards[gi].coolT <= 0) rt.guards[gi].chaseT = ALERT_CHASE_HOLD;
      }
      rt.shake = 6;
      AudioEngine.sfx.alarm();
      let mx = 0, my = 0, mz = 0;
      for (let i = 0; i < rt.players.length; i++) {
        const p = rt.players[i];
        if (p.dead || p.caged) continue;
        mx = p.x + p.w / 2; my = p.y - 40; mz = p.z;
        break;
      }
      addWorldText(rt, mx, my, '被警卫发现了！', '#ff9b8a', 22, mz);
      if (typeof addToast === 'function') addToast('警报拉满！警卫开始追捕你们，快跑甩开他们！', 2600);
    }
  } else {
    rt.alert = Math.max(0, rt.alert - ALERT_DECAY * dt);
  }
}

/* 牢笼：被关角色钉在笼中；队友靠近停留 RESCUE_HOLD 秒即可解救 */
function updateJail(rt, dt) {
  const cage = rt.cage;
  if (!cage) return;
  let cagedP = null;
  for (let i = 0; i < rt.players.length; i++) if (rt.players[i].caged) cagedP = rt.players[i];
  if (!cagedP || rt.flagDone || rt.pendingFail > 0) {
    rt.rescueProgress = Math.max(0, rt.rescueProgress - dt * 2);
    return;
  }
  let near = false;
  for (let i = 0; i < rt.players.length; i++) {
    const p = rt.players[i];
    if (p.dead || p.caged) continue;
    const dx = p.x + p.w / 2 - cage.x;
    const dz = p.z - cage.z;
    const dy = Math.abs((p.y + p.h) - cage.y);
    if (dx * dx + dz * dz < RESCUE_R * RESCUE_R && dy < 160) { near = true; break; }
  }
  if (near) {
    rt.rescueProgress += dt;
    if (rt.rescueProgress >= RESCUE_HOLD) {
      releaseCaged(rt, cagedP);
    }
  } else {
    rt.rescueProgress = Math.max(0, rt.rescueProgress - dt * 1.5);
  }
}
