'use strict';

/* ============================================================
 *  屁屁兔越狱 · 核心工具 / 存档 / 音频 / 输入
 * ============================================================ */

const VIEW_W = 1600;
const VIEW_H = 900;

const GRAVITY = 1900;
const MAX_FALL = 1450;
const MAX_UP = 640;
const MOVE_ACCEL = 2700;
const AIR_ACCEL = 1500;
const FRICTION = 3000;
const ICE_FRICTION = 380;
const MAX_SPEED = 345;
const THRUST = 2600;
const FUEL_MAX = 100;
const FUEL_USE = 44;
const FUEL_REGEN_GROUND = 66;
const FUEL_REGEN_AIR = 11;
const PLAYER_W = 44;
const PLAYER_H = 50;
const PLAYER_D = 44;      // 角色在 z 轴上的厚度（像素）
const STEP = 1 / 120;
const COIN_BONUS = 5; // 每颗星星额外奖励的金币

/* 双人机关：两块压板的间距 / 踩板判定半径 / 需要同时踩住的时间（秒） */
const COOP_PAD_GAP = 95;
const COOP_PAD_R = 66;
const COOP_HOLD = 1.05;

/* 追捕与牢笼机制 */
const ALERT_RISE = 26;         // 被守卫视野覆盖时警报值每秒上升
const ALERT_NOISE_RISE = 18;   // 放屁推进时额外吸引注意
const ALERT_DECAY = 16;        // 脱离视野后警报值每秒回落
const ALERT_CHASE_HOLD = 5.5;  // 警报拉满后守卫追捕的持续时间（秒）
const GUARD_DETECT_R = 215;    // 守卫巡逻时的视野半径（像素）
const GUARD_PATROL_SPEED = 135;
const GUARD_CHASE_SPEED = 180;   // 低于角色极速 345，全速奔跑能甩开守卫但仍会被逼近
const GUARD_CATCH_R = 46;      // 抓捕判定半径
const GUARD_CATCH_DY = 150;    // 抓捕判定的高度差上限
const CHASE_TIME = 90;         // 最后两颗星核触发全面追捕的限时（秒）
const CHASE_TRIGGER_LEFT = 2;  // 剩余星核 <= 2 时触发追捕
const RESCUE_R = 115;          // 靠近牢笼可救援的距离
const RESCUE_HOLD = 1.5;       // 停留救援所需秒数

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const dist2 = (x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1;
  return dx * dx + dy * dy;
};
const rectsOverlap = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function circleRectOverlap(cx, cy, cr, r) {
  const nx = clamp(cx, r.x, r.x + r.w);
  const ny = clamp(cy, r.y, r.y + r.h);
  return dist2(cx, cy, nx, ny) <= cr * cr;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- 存档 ---------------- */
const SAVE_KEY = 'pootbros_save_v2';
const DEFAULT_SAVE = {
  coins: 0,
  owned: ['none'],
  equipped: { p1: 'none', p2: 'none' },
  muted: false,
  best: { grass: 0, desert: 0, cave: 0 }
};

function clone(obj) {
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch (e) {
    return obj;
  }
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return clone(DEFAULT_SAVE);
    const data = JSON.parse(raw);
    const merged = Object.assign(clone(DEFAULT_SAVE), data || {});
    merged.equipped = Object.assign(clone(DEFAULT_SAVE.equipped), (data && data.equipped) || {});
    merged.best = Object.assign(clone(DEFAULT_SAVE.best), (data && data.best) || {});
    if (!Array.isArray(merged.owned) || !merged.owned.length) merged.owned = ['none'];
    if (merged.owned.indexOf('none') < 0) merged.owned.push('none');
    merged.coins = Math.max(0, Number(merged.coins) || 0);
    if (merged.owned.indexOf(merged.equipped.p1) < 0) merged.equipped.p1 = 'none';
    if (merged.owned.indexOf(merged.equipped.p2) < 0) merged.equipped.p2 = 'none';
    return merged;
  } catch (e) {
    return clone(DEFAULT_SAVE);
  }
}

let save = loadSave();

function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (e) {
    /* 浏览器禁用本地存储时静默失败，不影响游戏 */
  }
}

/* ---------------- 音频 ---------------- */
const AudioEngine = (function () {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let sfxGain = null;
  let noiseBuf = null;
  let ready = false;
  let muted = !!save.muted;
  let song = null;
  let songStep = 0;
  let nextNote = 0;
  // 环境音：每关一层独立的环境循环
  let trackName = 'grass';
  let windNext = 0, padNext = 0, bellNext = 0, chirpNext = 0, dripNext = 0, droneNext = 0;
  // 文件 BGM：His Theme（HTMLAudioElement，file:// 下也能播放；加载失败时回退到合成音乐）
  const BGM_SRC = 'assets/his-theme.mp3';
  let bgmAudio = null;    // HTMLAudioElement 实例
  let bgmFailed = false;  // 加载失败
  // 音乐音量（0~1），持久化到存档；同时控制文件 BGM 与合成音乐通道
  let musicVol = (typeof save.musicVol === 'number') ? clamp(save.musicVol, 0, 1) : 0.45;

  const SONGS = {
    grass: {
      bpm: 118,
      wave: 'triangle',
      bassWave: 'sine',
      mel: [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33,
            523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 0],
      bass: [130.81, 0, 130.81, 0, 174.61, 0, 174.61, 0,
             130.81, 0, 130.81, 0, 196.0, 0, 196.0, 0],
      // C 大调：C → F → C → G，每 4 步换一次
      chords: [
        [130.81, 164.81, 196.0],
        [174.61, 220.0, 261.63],
        [130.81, 164.81, 196.0],
        [196.0, 246.94, 293.66]
      ]
    },
    desert: {
      bpm: 104,
      wave: 'square',
      bassWave: 'triangle',
      mel: [587.33, 0, 698.46, 783.99, 880.0, 0, 783.99, 698.46,
            587.33, 698.46, 0, 880.0, 987.77, 880.0, 783.99, 0],
      bass: [146.83, 0, 146.83, 0, 196.0, 0, 196.0, 0,
             146.83, 0, 146.83, 0, 220.0, 0, 196.0, 0],
      // D 小调：Dm → Dm → Gm → A
      chords: [
        [146.83, 174.61, 220.0],
        [146.83, 174.61, 220.0],
        [196.0, 233.08, 293.66],
        [220.0, 277.18, 329.63]
      ]
    },
    cave: {
      bpm: 88,
      wave: 'sine',
      bassWave: 'sine',
      mel: [440.0, 0, 523.25, 0, 659.25, 587.33, 0, 440.0,
            349.23, 0, 440.0, 0, 523.25, 0, 587.33, 0],
      bass: [110.0, 0, 110.0, 0, 110.0, 0, 110.0, 0,
             87.31, 0, 87.31, 0, 98.0, 0, 98.0, 0],
      // A 小调：Am → F → Dm → E，夜间洞穴更幽暗
      chords: [
        [110.0, 130.81, 164.81],
        [174.61, 220.0, 261.63],
        [146.83, 174.61, 220.0],
        [164.81, 207.65, 246.94]
      ]
    }
  };

  function makeNoise() {
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  /* ---------------- 文件 BGM：His Theme（HTMLAudioElement，file:// 也能用） ---------------- */
  function useFileBgm() { return !bgmFailed; }

  function onBgmFail() {
    bgmFailed = true;
    if (bgmAudio) { try { bgmAudio.pause(); } catch (e) {} bgmAudio = null; }
    // 文件不可用时回退到合成 BGM
    if (ctx && ready) {
      const s = SONGS[trackName] || SONGS.grass;
      song = s;
      songStep = 0;
      nextNote = ctx.currentTime + 0.1;
    }
  }

  function ensureBgm() {
    if (bgmFailed || !ready) return;
    if (bgmAudio) {
      // 已有实例：在用户手势上下文里确保播放（之前被自动播放策略拦截过的，现在也能恢复）
      if (!muted && bgmAudio.paused) {
        bgmAudio.volume = musicVol;
        bgmAudio.play().catch(function () {});
      }
      return;
    }
    try {
      const a = new Audio();
      a.src = BGM_SRC;
      a.loop = true;
      a.preload = 'auto';
      a.volume = muted ? 0 : musicVol;
      a.addEventListener('error', function () { onBgmFail(); });
      bgmAudio = a;
      // 首次 ensure() 通常发生在用户手势回调里（pointerdown/keydown/按钮 click），
      // 此时 play() 可以成功通过浏览器自动播放策略
      if (!muted) {
        a.play().catch(function () {
          // 如果还是被拦截（极个别场景），等下次 ensure() 再试
        });
      }
    } catch (e) {
      onBgmFail();
    }
  }

  function setMusicVolume(v) {
    musicVol = clamp(Number(v) || 0, 0, 1);
    save.musicVol = musicVol;
    persist();
    if (bgmAudio) {
      try { bgmAudio.volume = muted ? 0 : musicVol; } catch (e) {}
    }
    if (ctx && musicGain) {
      try {
        const t = ctx.currentTime;
        musicGain.gain.cancelScheduledValues(t);
        musicGain.gain.setValueAtTime(musicGain.gain.value, t);
        musicGain.gain.linearRampToValueAtTime(0.71 * musicVol, t + 0.08);
      } catch (e) {}
    }
  }

  function getMusicVolume() { return musicVol; }

  function init() {
    if (ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.71 * musicVol;
      musicGain.connect(master);
      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.62;
      sfxGain.connect(master);
      noiseBuf = makeNoise();
      ready = true;
      if (song) {
        songStep = 0;
        nextNote = ctx.currentTime + 0.08;
      }
    } catch (e) {
      ready = false;
      ctx = null;
    }
  }

  function ensure() {
    init();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    ensureBgm();
  }

  function setMuted(v) {
    muted = !!v;
    save.muted = muted;
    persist();
    if (ctx && master) {
      try {
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(muted ? 0 : 0.9, t + 0.15);
      } catch (e) {}
    }
    if (bgmAudio) {
      try {
        bgmAudio.volume = muted ? 0 : musicVol;
        if (muted) bgmAudio.pause();
        else if (bgmAudio.paused) bgmAudio.play().catch(function () {});
      } catch (e) {}
    }
  }

  function tone(type, f0, f1, dur, vol, when, dest) {
    if (!ready || !ctx || muted) return;
    try {
      const t = ctx.currentTime + (when || 0);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(Math.max(20, f0), t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0003, vol), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(dest || sfxGain);
      o.start(t);
      o.stop(t + dur + 0.03);
      o.onended = function () {
        try { o.disconnect(); g.disconnect(); } catch (e) {}
      };
    } catch (e) {}
  }

  function noise(dur, vol, freq, when, dest) {
    if (!ready || !ctx || muted || !noiseBuf) return;
    try {
      const t = ctx.currentTime + (when || 0);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq || 1200, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0003, vol), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(dest || sfxGain);
      src.start(t);
      src.stop(t + dur + 0.02);
      src.onended = function () {
        try { src.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {}
      };
    } catch (e) {}
  }

  /* ---------------- 环境音（每关一层独立氛围） ---------------- */
  // 长音：慢起音 + 长衰减，适合洞穴 pad / 沙漠低鸣
  function padTone(type, freq, dur, attack, vol, when) {
    if (!ready || !ctx || muted) return;
    try {
      const t = ctx.currentTime + (when || 0);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, freq), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0003, vol), t + Math.max(0.05, attack));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(musicGain);
      o.start(t);
      o.stop(t + dur + 0.05);
      o.onended = function () {
        try { o.disconnect(); g.disconnect(); } catch (e) {}
      };
    } catch (e) {}
  }

  // 一阵风：带通噪声缓慢起落
  function windGust(dur, vol, freq, when) {
    if (!ready || !ctx || muted || !noiseBuf) return;
    try {
      const t = ctx.currentTime + (when || 0);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.9;
      f.frequency.setValueAtTime(freq, t);
      f.frequency.linearRampToValueAtTime(Math.max(60, freq * 0.72), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0003, vol), t + dur * 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(musicGain);
      src.start(t);
      src.stop(t + dur + 0.05);
      src.onended = function () {
        try { src.disconnect(); f.disconnect(); g.disconnect(); } catch (e) {}
      };
    } catch (e) {}
  }

  // 草地：偶尔的鸟叫
  function birdChirp(when) {
    const base = rand(1900, 2600);
    for (let i = 0; i < 3; i++) {
      tone('sine', base * rand(0.94, 1.06), base * rand(1.15, 1.35), 0.09, 0.022, (when || 0) + i * 0.13, musicGain);
    }
  }

  // 夜间洞穴：空灵和声垫（叠八度的慢和弦）
  const CAVE_CHORDS = [
    [220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66],
    [174.61, 220.0, 261.63],
    [164.81, 207.65, 246.94]
  ];
  function cavePad(when) {
    const chord = CAVE_CHORDS[Math.floor(rand(0, CAVE_CHORDS.length)) % CAVE_CHORDS.length];
    for (let i = 0; i < chord.length; i++) {
      const at = (when || 0) + i * 0.08;
      padTone('sine', chord[i] * 0.5, rand(4.5, 6.0), 2.0, 0.035, at);
      padTone('sine', chord[i], rand(4.5, 6.0), 2.4, 0.03, at);
    }
  }
  // 夜间洞穴：远处飘来的空灵铃声
  function caveBell(when) {
    const f = rand(1300, 2100);
    padTone('sine', f, rand(1.4, 2.2), 0.02, 0.03, when);
    padTone('sine', f * 1.5, 1.2, 0.02, 0.012, (when || 0) + 0.05);
  }
  // 夜间洞穴：水滴声 + 一记轻回声
  function caveDrip(when) {
    const f0 = rand(750, 950);
    tone('sine', f0, rand(380, 480), 0.14, 0.035, when, musicGain);
    tone('sine', f0 * 0.98, rand(380, 480), 0.12, 0.016, (when || 0) + 0.24, musicGain);
  }

  function updateAmbient(now) {
    // 草地 / 沙漠：风（沙漠更低更沉）
    if (trackName === 'grass' || trackName === 'desert') {
      const isDesert = trackName === 'desert';
      if (now >= windNext) {
        windGust(rand(1.8, 2.6), isDesert ? 0.036 : 0.028, isDesert ? 420 : 850, windNext - now);
        windNext = now + (isDesert ? rand(2.0, 3.4) : rand(1.4, 2.6));
      }
    }
    // 草地：鸟叫
    if (trackName === 'grass' && now >= chirpNext) {
      birdChirp(chirpNext - now);
      chirpNext = now + rand(2.4, 6.5);
    }
    // 沙漠：偶尔的低鸣
    if (trackName === 'desert' && now >= droneNext) {
      padTone('sine', rand(68, 82), 5.5, 2.2, 0.05, droneNext - now);
      droneNext = now + rand(7, 12);
    }
    // 夜间洞穴：空灵和声垫 + 铃声 + 水滴
    if (trackName === 'cave') {
      if (now >= padNext) {
        cavePad(padNext - now);
        padNext = now + rand(6.5, 9.5);
      }
      if (now >= bellNext) {
        caveBell(bellNext - now);
        bellNext = now + rand(2.8, 6.5);
      }
      if (now >= dripNext) {
        caveDrip(dripNext - now);
        dripNext = now + rand(1.8, 4.2);
      }
    }
  }

  const sfx = {
    fart: function (playerId) {
      if (!ready || muted) return;
      try {
        const pitch = playerId === 0 ? 1.0 : 1.17;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        lfo.type = 'square';
        lfo.frequency.setValueAtTime(26, t);
        lfo.frequency.linearRampToValueAtTime(14, t + 0.22);
        lfoGain.gain.value = 34;
        o.frequency.setValueAtTime(135 * pitch, t);
        o.frequency.exponentialRampToValueAtTime(52 * pitch, t + 0.24);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1100, t);
        filter.frequency.exponentialRampToValueAtTime(240, t + 0.24);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.22, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        lfo.connect(lfoGain);
        lfoGain.connect(o.frequency);
        o.connect(filter);
        filter.connect(g);
        g.connect(sfxGain);
        o.start(t);
        lfo.start(t);
        o.stop(t + 0.28);
        lfo.stop(t + 0.28);
        o.onended = function () {
          try { o.disconnect(); lfo.disconnect(); lfoGain.disconnect(); filter.disconnect(); g.disconnect(); } catch (e) {}
        };
        noise(0.16, 0.1, 700, 0, sfxGain);
      } catch (e) {}
    },
    coin: function () {
      tone('square', 988, 1319, 0.07, 0.15);
      tone('square', 1319, 1760, 0.09, 0.13, 0.06);
    },
    star: function () {
      tone('triangle', 784, 784, 0.12, 0.22);
      tone('triangle', 988, 988, 0.12, 0.2, 0.09);
      tone('triangle', 1319, 1568, 0.22, 0.18, 0.18);
    },
    death: function () {
      tone('sawtooth', 440, 90, 0.5, 0.22);
      noise(0.35, 0.16, 600);
    },
    bounce: function () {
      tone('sine', 190, 760, 0.22, 0.22);
    },
    switchOn: function () {
      tone('square', 330, 250, 0.06, 0.16);
      tone('square', 440, 520, 0.08, 0.13, 0.06);
    },
    switchOff: function () {
      tone('square', 300, 200, 0.07, 0.1);
    },
    checkpoint: function () {
      tone('triangle', 659, 659, 0.1, 0.18);
      tone('triangle', 880, 880, 0.1, 0.16, 0.08);
      tone('triangle', 1319, 1319, 0.16, 0.14, 0.16);
    },
    clearLevel: function () {
      const notes = [523, 659, 784, 1047, 1319];
      for (let i = 0; i < notes.length; i++) {
        tone('triangle', notes[i], notes[i], 0.18, 0.22, i * 0.11);
      }
      noise(0.3, 0.08, 3000, 0.5);
    },
    purchase: function () {
      tone('square', 1047, 1319, 0.08, 0.15);
      tone('square', 1568, 2093, 0.14, 0.13, 0.09);
    },
    click: function () {
      tone('square', 620, 560, 0.045, 0.08);
    },
    land: function () {
      noise(0.06, 0.05, 400);
    },
    rockCreak: function () {
      tone('sawtooth', 120, 90, 0.16, 0.06);
      noise(0.2, 0.05, 500);
    },
    rockFall: function () {
      tone('sawtooth', 110, 55, 0.5, 0.12);
      noise(0.5, 0.08, 320);
    },
    rockLand: function () {
      tone('sine', 130, 48, 0.34, 0.24);
      noise(0.3, 0.18, 260);
    },
    alarm: function () {
      tone('sawtooth', 660, 880, 0.16, 0.15);
      tone('sawtooth', 880, 660, 0.16, 0.15, 0.17);
      tone('sawtooth', 660, 880, 0.16, 0.14, 0.34);
      tone('sawtooth', 880, 660, 0.22, 0.14, 0.51);
    },
    caught: function () {
      tone('sawtooth', 520, 130, 0.42, 0.2);
      noise(0.3, 0.14, 500, 0.02);
      tone('square', 200, 110, 0.18, 0.12, 0.36);
    },
    rescue: function () {
      tone('triangle', 660, 660, 0.1, 0.2);
      tone('triangle', 880, 880, 0.1, 0.2, 0.09);
      tone('triangle', 1319, 1319, 0.22, 0.2, 0.18);
      noise(0.16, 0.05, 3200, 0.2);
    }
  };

  function setTrack(name) {
    trackName = SONGS[name] ? name : 'grass';
    if (useFileBgm()) {
      // 文件 BGM（His Theme）接管全局音乐，停用合成旋律
      song = null;
      ensureBgm();
    } else {
      const s = SONGS[trackName];
      if (song !== s) {
        song = s;
        songStep = 0;
        if (ready) nextNote = ctx.currentTime + 0.1;
      }
    }
    if (ready) {
      const t = ctx.currentTime;
      // 换关时重置环境音节奏，快速进入新氛围
      windNext = t + 0.4;
      padNext = t + 1.2;
      bellNext = t + rand(2.0, 4.0);
      chirpNext = t + rand(1.0, 3.0);
      dripNext = t + rand(1.5, 3.0);
      droneNext = t + 2.0;
    }
  }

  function scheduleStep(s, step, when) {
    const dur = 60 / s.bpm / 2;
    const m = s.mel[step];
    if (m > 0) {
      tone(s.wave, m, m, dur * 0.86, 0.085, when - ctx.currentTime, musicGain);
      tone(s.wave, m * 0.5, m * 0.5, dur * 0.9, 0.03, when - ctx.currentTime, musicGain);
    }
    const b = s.bass[step];
    if (b > 0) {
      tone(s.bassWave, b, b, dur * 1.55, 0.1, when - ctx.currentTime, musicGain);
    }
    // 每 4 步换一次和弦：慢起音的和弦垫铺满整个小节，主旋律不再单薄
    if (s.chords && step % 4 === 0) {
      const chord = s.chords[step / 4];
      if (chord) {
        for (let i = 0; i < chord.length; i++) {
          const at = when - ctx.currentTime + i * 0.03;
          padTone('triangle', chord[i], dur * 4.4, 0.28, 0.032, at);
          padTone('sine', chord[i] * 2, dur * 4.4, 0.4, 0.01, at);
        }
      }
    }
    if (step % 2 === 0) {
      noise(0.035, 0.018, 6500, when - ctx.currentTime, musicGain);
    }
  }

  function update() {
    if (!ready || muted || !ctx) return;
    if (ctx.state !== 'running' || document.hidden) return;
    const now = ctx.currentTime;
    // 文件 BGM 模式下 song 为 null，只跑环境音；合成回退模式才排旋律
    if (song) {
      if (nextNote < now || nextNote > now + 1.2) nextNote = now + 0.06;
      let guard = 0;
      while (nextNote < now + 0.24 && guard < 8) {
        scheduleStep(song, songStep, nextNote);
        nextNote += 60 / song.bpm / 2;
        songStep = (songStep + 1) % 16;
        guard++;
      }
    }
    updateAmbient(now);
  }

  return {
    ensure: ensure,
    setMuted: setMuted,
    isMuted: function () { return muted; },
    setTrack: setTrack,
    update: update,
    setMusicVolume: setMusicVolume,
    getMusicVolume: getMusicVolume,
    sfx: sfx,
    // 调试用：暴露内部状态，F12 输入 AudioEngine.debug() 查看
    debug: function () {
      return { ready: ready, ctx: !!ctx, ctxState: ctx ? ctx.state : null,
               muted: muted, musicVol: musicVol, bgmFailed: bgmFailed,
               hasBgmAudio: !!bgmAudio, bgmPaused: bgmAudio ? bgmAudio.paused : null,
               song: !!song, trackName: trackName };
    }
  };
})();

// 调试日志：每次关键路径打 log
window.addEventListener('pointerdown', function () {
  AudioEngine.ensure();
  console.log('[AE] pointerdown → ensure() called', AudioEngine.debug());
}, true);
window.addEventListener('keydown', function () {
  AudioEngine.ensure();
  console.log('[AE] keydown → ensure() called', AudioEngine.debug());
}, true);

// 页面加载后打一次状态
window.addEventListener('load', function () {
  console.log('[AE] page load, AudioEngine ready:', typeof AudioEngine);
  setTimeout(function () {
    console.log('[AE] 1s after load:', AudioEngine.debug());
  }, 1000);
});

/* ---------------- 键盘输入 ---------------- */
const keys = new Set();
const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Slash', 'Numpad0', 'Escape'];

window.addEventListener('keydown', function (e) {
  if (GAME_KEYS.indexOf(e.code) >= 0) {
    if (e.preventDefault) e.preventDefault();
  }
  keys.add(e.code);
  if (typeof onGameKeyDown === 'function') onGameKeyDown(e);
});

window.addEventListener('keyup', function (e) {
  keys.delete(e.code);
});

window.addEventListener('blur', function () {
  keys.clear();
});
