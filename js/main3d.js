'use strict';

/* ============================================================
 *  主程序（3D 版）：状态机、渲染循环、界面交互
 * ============================================================ */

const G = {
  state: 'menu',
  runtime: null,
  levelIndex: 0,
  menuTime: 0,
  acc: 0,
  confirmOpen: false,
  confirmFrom: 'playing'
};

const canvas = document.getElementById('game');
const stage = document.getElementById('stage');
let render3DReady = false;
try {
  render3DReady = init3D(canvas);
} catch (e) {
  render3DReady = false;
}

function addToast(text, ms) {
  UI.addToast(text, ms);
}

/* ---------------- 画布尺寸 ---------------- */
function layout() {
  if (!stage) return;
  const pad = 12;
  const availW = Math.max(320, window.innerWidth - pad * 2);
  const availH = Math.max(240, window.innerHeight - pad * 2);
  const scale = Math.min(availW / VIEW_W, availH / VIEW_H);
  const w = Math.max(320, Math.floor(VIEW_W * scale));
  const h = Math.max(180, Math.floor(VIEW_H * scale));
  stage.style.width = w + 'px';
  stage.style.height = h + 'px';
  resize3D(w, h);
}

/* ---------------- 状态切换 ---------------- */
function startLevel(index) {
  try {
    index = clamp(index, 0, LEVEL_COUNT - 1);
    AudioEngine.ensure();
    const rt = createRuntime(index);
    G.runtime = rt;
    G.levelIndex = index;
    G.state = 'playing';
    G.confirmOpen = false;
    G.acc = 0;
    UI.clearToasts();
    UI.resetHudCache();
    UI.setHudVisible(true);
    UI.showOnly(null);
    UI.updateHud(true, rt);
    UI.updateWallet();
    AudioEngine.setTrack(rt.theme.key);
    keys.clear();
    clearMenu3D();
    buildLevel3D(rt);
    UI.addToast('第 ' + (index + 1) + ' 张地图 · ' + rt.def.name, 1600);
    const rtRef = rt;
    window.setTimeout(function () {
      if (G.runtime === rtRef && G.state === 'playing') {
        UI.addToast(rtRef.def.hint, 2800);
      }
    }, 1100);
  } catch (err) {
    handleRuntimeError(err);
    UI.addToast('关卡加载失败，请返回主界面重试', 3000);
  }
}

function goMenu() {
  G.state = 'menu';
  G.runtime = null;
  G.confirmOpen = false;
  G.acc = 0;
  keys.clear();
  UI.clearToasts();
  UI.setHudVisible(false);
  UI.showOnly('menu');
  UI.updateWallet();
  UI.renderLevelCards();
  AudioEngine.ensure();
  AudioEngine.setTrack('grass');
  clearLevel3D();
  if (!R3.menuRoot) buildMenu3D();
}

function openLevelSelect() {
  G.state = 'levels';
  G.acc = 0;
  keys.clear();
  UI.updateWallet();
  UI.renderLevelCards();
  UI.showOnly('levelselect');
}

function openShop() {
  G.state = 'shop';
  G.acc = 0;
  keys.clear();
  UI.updateWallet();
  UI.buildShop(UI.getShopPlayer());
  UI.showOnly('shop');
}

function showHelp() {
  G.state = 'help';
  UI.showOnly('help');
}

function closeHelp() {
  G.state = 'menu';
  UI.showOnly('menu');
}

function pauseGame() {
  if (G.state !== 'playing' || G.confirmOpen) return;
  G.state = 'paused';
  G.acc = 0;
  keys.clear();
  UI.showOnly('pause');
}

function resumeGame() {
  if (G.state !== 'paused' || G.confirmOpen) return;
  G.state = 'playing';
  G.acc = 0;
  keys.clear();
  UI.showOnly(null);
}

function openConfirm(from) {
  if (G.state !== 'playing' && G.state !== 'paused') return;
  G.confirmFrom = from;
  G.confirmOpen = true;
  keys.clear();
  UI.showOnly('confirm');
}

function closeConfirm() {
  if (!G.confirmOpen) return;
  G.confirmOpen = false;
  if (G.confirmFrom === 'pause') {
    G.state = 'paused';
    UI.showOnly('pause');
  } else {
    G.state = 'playing';
    G.acc = 0;
    UI.showOnly(null);
  }
}

function toggleMute() {
  AudioEngine.setMuted(!AudioEngine.isMuted());
  UI.syncMuteUI();
  if (!AudioEngine.isMuted()) AudioEngine.sfx.click();
}

/* ---------------- 关卡结果 ---------------- */
function handleLevelClear(rt) {
  if (G.state !== 'playing' || !rt) return;
  G.state = 'clear';
  G.confirmOpen = false;
  G.acc = 0;
  keys.clear();

  const bonus = rt.delivered * COIN_BONUS;
  save.coins += rt.coinsCount + bonus;
  if (!save.best) save.best = {};
  save.best[rt.def.id] = Math.max(save.best[rt.def.id] || 0, rt.delivered);
  persist();
  UI.updateWallet();
  UI.setHudVisible(false);

  const isLast = G.levelIndex >= LEVEL_COUNT - 1;
  const setText = function (id, text) {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  setText('clearTitle', isLast ? '全部通关！' : '地图通关！');
  setText('clearSub', isLast ? '三张开放地图全部拿下，屁屁兔越狱成功！' : '星核全部归位！下一张地图还藏着 8 颗。');
  setText('clearStars', rt.delivered + ' / ' + rt.itemTotal);
  setText('clearCoins', '+' + rt.coinsCount);
  setText('clearBonus', '+' + bonus + '（' + rt.delivered + ' 件 × ' + COIN_BONUS + '）');
  setText('clearWallet', String(save.coins));

  const nextBtn = document.getElementById('btnNext');
  if (nextBtn) nextBtn.style.display = isLast ? 'none' : '';

  UI.showOnly('clear');
  UI.addToast('本局金币已存入钱包！', 2000);
}

function handleLevelFail(rt) {
  if (G.state !== 'playing') return;
  G.state = 'fail';
  G.confirmOpen = false;
  G.acc = 0;
  keys.clear();
  UI.setHudVisible(false);

  const setText = function (id, text) {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  if (rt) {
    setText('failCoins', rt.coinsCount + ' 枚');
    setText('failStars', rt.delivered + ' 件');
    if (rt.failReason === 'caught') {
      setText('failTitle', '全军覆没！');
      setText('failSub', '两位兔兔都被关进了牢笼，越狱失败。本局送达的星核已清空，重新开始吧。');
    } else if (rt.failReason === 'chase') {
      setText('failTitle', '追捕超时！');
      setText('failSub', '90 秒全面追捕结束，警卫封锁了整座浮岛。本局送达的星核已清空，重新开始吧。');
    } else {
      setText('failTitle', '机会用完了！');
      setText('failSub', '有一位小伙伴的 3 次机会全部用完，本局送达的星核已清空，重新开始吧。');
    }
  }
  UI.showOnly('fail');
}

/* ---------------- 渲染 ---------------- */
function render(dt) {
  if (!render3DReady) return;
  const rt = G.runtime;
  const inWorld = !!rt && (G.state === 'playing' || G.state === 'paused' || G.state === 'clear' || G.state === 'fail');

  if (inWorld) {
    if (!R3.levelRoot) buildLevel3D(rt);
    update3D(rt, dt);
    render3D();
    if (G.state === 'playing' || G.state === 'paused') updateHudFrame(rt);
  } else {
    if (!R3.menuRoot) buildMenu3D();
    updateMenu3D(G.menuTime);
    render3D();
  }
}

function updateHudFrame(rt) {
  UI.updateHud(false, rt);
  UI.updateMinimap(rt);
}

/* ---------------- 主循环 ---------------- */
let lastTime = performance.now();
let errorCount = 0;
let lastErrorToast = 0;

function handleRuntimeError(err) {
  errorCount++;
  try {
    console.error('[PootBros3D]', err);
  } catch (e) {}
  const now = performance.now();
  if (now - lastErrorToast > 5000 && errorCount < 30) {
    lastErrorToast = now;
    try { UI.addToast('小意外已自动恢复'); } catch (e) {}
  }
}

function frame(now) {
  window.requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!isFinite(dt) || dt < 0) dt = 0;
  if (dt > 0.1) dt = 0.1;

  try {
    if (G.state === 'menu' || G.state === 'levels' || G.state === 'shop' || G.state === 'help') {
      G.menuTime += dt;
    }

    if (G.runtime) {
      if (G.state === 'playing' && !G.confirmOpen) {
        G.acc += dt;
        let steps = 0;
        while (G.acc >= STEP && steps < 8 && G.state === 'playing') {
          updateWorld(G.runtime, STEP);
          G.acc -= STEP;
          steps++;
        }
        if (steps >= 8 || G.state !== 'playing') G.acc = 0;
      } else if (G.state === 'clear' || G.state === 'fail') {
        updateParticles(G.runtime, dt);
        updateTexts(G.runtime, dt);
        G.runtime.time += dt;
      }
    }

    render(dt);
    AudioEngine.update();
  } catch (err) {
    handleRuntimeError(err);
  }
}

/* ---------------- 键盘 ---------------- */
function onGameKeyDown(e) {
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (G.confirmOpen) {
      closeConfirm();
      return;
    }
    if (G.state === 'playing') {
      pauseGame();
      return;
    }
    if (G.state === 'paused') {
      resumeGame();
      return;
    }
    if (G.state === 'levels' || G.state === 'shop') {
      goMenu();
      return;
    }
    if (G.state === 'help') {
      closeHelp();
      return;
    }
  }
}

/* ---------------- 事件绑定 ---------------- */
function bindUI() {
  const on = function (id, evt, fn) {
    const node = document.getElementById(id);
    if (node) node.addEventListener(evt, fn);
  };

  on('btnStart', 'click', openLevelSelect);
  on('btnShop', 'click', openShop);
  on('btnLevelBack', 'click', goMenu);
  on('btnShopBack', 'click', goMenu);
  on('btnHelp', 'click', showHelp);
  on('btnHelpClose', 'click', closeHelp);
  on('btnPause', 'click', pauseGame);
  on('btnHome', 'click', function () { openConfirm('playing'); });
  on('btnResume', 'click', resumeGame);
  on('btnRestart', 'click', function () { startLevel(G.levelIndex); });
  on('btnPauseHome', 'click', function () { openConfirm('pause'); });
  on('btnConfirmYes', 'click', goMenu);
  on('btnConfirmNo', 'click', closeConfirm);
  on('btnNext', 'click', function () { startLevel(G.levelIndex + 1); });
  on('btnReplay', 'click', function () { startLevel(G.levelIndex); });
  on('btnClearHome', 'click', goMenu);
  on('btnRetry', 'click', function () { startLevel(G.levelIndex); });
  on('btnFailHome', 'click', goMenu);
  on('btnMute', 'click', toggleMute);
  on('btnMuteMenu', 'click', toggleMute);

  const cards = document.querySelectorAll('.level-card');
  for (let i = 0; i < cards.length; i++) {
    cards[i].addEventListener('click', function () {
      startLevel(Number(this.getAttribute('data-level')) || 0);
    });
  }

  const tabs = document.querySelectorAll('.shop-tabs .tab');
  for (let i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function () {
      UI.buildShop(Number(this.getAttribute('data-target')) || 0);
    });
  }

  const grid = document.getElementById('shopGrid');
  if (grid) {
    grid.addEventListener('click', function (e) {
      const target = e.target;
      if (!target || !target.closest) return;
      const btn = target.closest('.shop-action');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const id = btn.getAttribute('data-costume');
      if (!id || !action || action === 'none') return;
      const costume = getCostume(id);
      const key = UI.getShopPlayer() === 0 ? 'p1' : 'p2';

      if (action === 'equip') {
        if (save.owned.indexOf(id) >= 0) {
          save.equipped[key] = id;
          persist();
          AudioEngine.sfx.click();
          UI.buildShop(UI.getShopPlayer());
          UI.addToast('已装备：' + costume.name, 1400);
        }
        return;
      }

      if (action === 'buy') {
        if (save.owned.indexOf(id) >= 0) return;
        if (save.coins < costume.price) {
          UI.addToast('金币不够，去闯关捡金币吧！', 1800);
          return;
        }
        save.coins -= costume.price;
        save.owned.push(id);
        save.equipped[key] = id;
        persist();
        AudioEngine.sfx.purchase();
        UI.updateWallet();
        UI.buildShop(UI.getShopPlayer());
        UI.addToast('解锁并装备：' + costume.name, 2000);
      }
    });
  }

  document.addEventListener('click', function (e) {
    const t = e.target;
    if (t && t.closest && t.closest('button') && !AudioEngine.isMuted()) {
      AudioEngine.sfx.click();
    }
  }, true);

  window.addEventListener('resize', function () {
    window.requestAnimationFrame(layout);
  });
  window.addEventListener('orientationchange', function () {
    window.requestAnimationFrame(layout);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      keys.clear();
      if (G.state === 'playing' && !G.confirmOpen) pauseGame();
    }
  });

  window.addEventListener('error', function (e) {
    try { console.error('[window]', e.error || e.message); } catch (err) {}
  });
  window.addEventListener('unhandledrejection', function (e) {
    try { console.error('[promise]', e.reason); } catch (err) {}
  });
}

/* ---------------- 启动 ---------------- */
function init() {
  if (!render3DReady) {
    UI.addToast('当前浏览器不支持 WebGL，3D 版无法运行', 9000);
    return;
  }
  UI.updateWallet();
  UI.syncMuteUI();
  UI.renderLevelCards();
  layout();
  buildMenu3D();
  bindUI();
  goMenu();
  UI.setHudVisible(false);
  window.requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
