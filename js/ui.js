'use strict';

/* ============================================================
 *  界面层：HUD、商城、关卡卡片、提示条
 * ============================================================ */

const UI = (function () {
  const dom = {};
  const hudCache = { level: null, delivered: null, carry: null, coins: null, coop: null, dist: null, hint: null, lives: [null, null], dead: [null, null], caged: [null, null], low: [null, null], chase: null, cageText: null };
  let shopPlayer = 0;

  function el(id) { return document.getElementById(id); }

  function cacheDom() {
    dom.hud = el('hud');
    dom.pcard = [el('pcard0'), el('pcard1')];
    dom.hearts = [el('hearts0'), el('hearts1')];
    dom.fuel = [el('fuel0'), el('fuel1')];
    dom.hudLevel = el('hudLevel');
    dom.hudDelivered = el('hudDelivered');
    dom.hudCarry = el('hudCarry');
    dom.depotArrow = el('depotArrow');
    dom.depotDist = el('depotDist');
    dom.hudCoins = el('hudCoins');
    dom.hudCoop = el('hudCoop');
    dom.hudHint = el('hudHint');
    dom.hudAlert = el('hudAlert');
    dom.alertLabel = el('alertLabel');
    dom.alertFill = el('alertFill');
    dom.chaseTimer = el('chaseTimer');
    dom.cageStatus = el('cageStatus');
    dom.btnMute = el('btnMute');
    dom.btnMuteMenu = el('btnMuteMenu');
    dom.menuCoins = el('menuCoins');
    dom.shopCoins = el('shopCoins');
    dom.shopGrid = el('shopGrid');
    dom.toasts = el('toasts');
    dom.minimapCanvas = el('minimapCanvas');
    dom.musicVol = [el('musicVol'), el('pauseMusicVol')];
    dom.screens = ['menu', 'levelselect', 'shop', 'help', 'pause', 'clear', 'fail', 'confirm'];
  }

  function addToast(text, ms) {
    if (!dom.toasts || !text) return;
    while (dom.toasts.children.length >= 3) {
      dom.toasts.removeChild(dom.toasts.firstChild);
    }
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = text;
    dom.toasts.appendChild(node);
    const life = ms || 2200;
    window.setTimeout(function () {
      if (!node.parentNode) return;
      node.classList.add('out');
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 320);
    }, life);
  }

  function showOnly(id) {
    for (let i = 0; i < dom.screens.length; i++) {
      const key = dom.screens[i];
      const node = el(key);
      if (node) node.classList.toggle('hidden', key !== id);
    }
  }

  function clearToasts() {
    if (dom.toasts) dom.toasts.innerHTML = '';
  }

  function setHudVisible(v) {
    if (dom.hud) dom.hud.classList.toggle('hidden', !v);
  }

  function updateWallet() {
    const value = String(save.coins);
    if (dom.menuCoins) dom.menuCoins.textContent = value;
    if (dom.shopCoins) dom.shopCoins.textContent = value;
  }

  function syncMuteUI() {
    const muted = AudioEngine.isMuted();
    if (dom.btnMute) dom.btnMute.classList.toggle('muted', muted);
    if (dom.btnMuteMenu) dom.btnMuteMenu.textContent = muted ? '音效：关' : '音效：开';
  }

  /* 音乐音量滑条：主菜单与暂停面板两处保持同步 */
  function syncMusicVolUI() {
    const v = Math.round(AudioEngine.getMusicVolume() * 100);
    for (let i = 0; i < dom.musicVol.length; i++) {
      if (dom.musicVol[i]) dom.musicVol[i].value = v;
    }
  }

  function bindMusicVol() {
    for (let i = 0; i < dom.musicVol.length; i++) {
      const input = dom.musicVol[i];
      if (!input) continue;
      input.addEventListener('input', function () {
        AudioEngine.setMusicVolume(Number(input.value) / 100);
        syncMusicVolUI();
      });
    }
    syncMusicVolUI();
  }

  function resetHudCache() {
    hudCache.level = null;
    hudCache.delivered = null;
    hudCache.carry = null;
    hudCache.coins = null;
    hudCache.coop = null;
    hudCache.dist = null;
    hudCache.hint = null;
    hudCache.lives = [null, null];
    hudCache.dead = [null, null];
    hudCache.caged = [null, null];
    hudCache.low = [null, null];
    hudCache.chase = null;
    hudCache.cageText = null;
  }

  function updateHud(force, rt) {
    if (!rt) return;
    if (force || hudCache.level !== rt.def.name) {
      if (dom.hudLevel) dom.hudLevel.textContent = rt.def.name;
      hudCache.level = rt.def.name;
    }
    const deliveredText = rt.delivered + ' / ' + rt.itemTotal;
    if (force || hudCache.delivered !== deliveredText) {
      if (dom.hudDelivered) dom.hudDelivered.textContent = deliveredText;
      hudCache.delivered = deliveredText;
    }
    let carryTotal = 0;
    for (let i = 0; i < rt.players.length; i++) carryTotal += rt.players[i].carry.length;
    const carryText = String(carryTotal);
    if (force || hudCache.carry !== carryText) {
      if (dom.hudCarry) dom.hudCarry.textContent = carryText;
      hudCache.carry = carryText;
    }
    const coinText = String(rt.coinsCount);
    if (force || hudCache.coins !== coinText) {
      if (dom.hudCoins) dom.hudCoins.textContent = coinText;
      hudCache.coins = coinText;
    }

    let coopDone = 0;
    const coopTotal = rt.coops ? rt.coops.length : 0;
    for (let i = 0; i < coopTotal; i++) if (rt.coops[i].unlocked) coopDone++;
    const coopText = coopDone + '/' + coopTotal;
    if (force || hudCache.coop !== coopText) {
      if (dom.hudCoop) dom.hudCoop.textContent = coopText;
      hudCache.coop = coopText;
    }

    // 追捕 HUD：警报条 / 追击倒计时 / 牢笼状态
    const alertPct = clamp(rt.alert || 0, 0, 100);
    const chaseActive = !!(rt.chase && rt.chase.active);
    const chaseText = chaseActive ? '追捕 ' + (rt.chase.timeLeft || 0).toFixed(1) + 's' : '';
    let alertLabel = '警卫巡逻';
    if (chaseActive) alertLabel = '全面追捕中！';
    else if (rt.alertChase) alertLabel = '正在追捕！';
    else if (alertPct > 66) alertLabel = '警卫逼近！';
    else if (alertPct > 8) alertLabel = '巡逻警戒';
    const chaseKey = alertLabel + '|' + chaseText + '|' + (chaseActive || !!rt.alertChase) + '|' + Math.round(alertPct);
    if (force || hudCache.chase !== chaseKey) {
      if (dom.alertLabel) dom.alertLabel.textContent = alertLabel;
      if (dom.chaseTimer) dom.chaseTimer.textContent = chaseText;
      if (dom.alertFill) dom.alertFill.style.width = alertPct.toFixed(0) + '%';
      if (dom.hudAlert) dom.hudAlert.classList.toggle('chasing', chaseActive || !!rt.alertChase);
      hudCache.chase = chaseKey;
    }

    let cagedName = null;
    for (let i = 0; i < rt.players.length; i++) {
      if (rt.players[i].caged) cagedName = i === 0 ? '奶糖兔' : '棉花兔';
    }
    let cageText = '';
    if (cagedName) {
      const rp = clamp((rt.rescueProgress || 0) / RESCUE_HOLD, 0, 1);
      if (rp > 0.01) cageText = '救援 ' + cagedName + ' 中… ' + Math.round(rp * 100) + '%';
      else cageText = cagedName + ' 被关在牢笼！靠近牢笼 ' + RESCUE_HOLD + ' 秒解救';
    }
    if (force || hudCache.cageText !== cageText) {
      if (dom.cageStatus) dom.cageStatus.textContent = cageText;
      hudCache.cageText = cageText;
    }

    // 离未启动的机关很近时，优先提示怎么解
    let nearCoop = null;
    if (rt.coops) {
      for (let i = 0; i < rt.coops.length; i++) {
        const c = rt.coops[i];
        if (c.unlocked) continue;
        for (let k = 0; k < rt.players.length; k++) {
          const p = rt.players[k];
          if (p.dead || p.caged) continue;
          if (dist2(p.x + p.w / 2, p.z, c.x, c.z) < 360 * 360) { nearCoop = c; break; }
        }
        if (nearCoop) break;
      }
    }

    // 指路箭头：镜头朝 +x 看，屏幕右方对应世界 +z
    if (dom.depotArrow && rt.level && rt.level.depot) {
      const dx = rt.level.depot.x - rt.camera.x;
      const dz = rt.level.depot.z - rt.camera.z;
      const dpx = Math.sqrt(dx * dx + dz * dz);
      const deg = Math.atan2(dz, dx) * 180 / Math.PI;
      dom.depotArrow.style.transform = 'rotate(' + deg.toFixed(1) + 'deg)';
      const distText = dpx < 150 ? '就在脚下' : Math.round(dpx / 100) + ' 米';
      if (force || hudCache.dist !== distText) {
        if (dom.depotDist) dom.depotDist.textContent = distText;
        hudCache.dist = distText;
      }
    }

    let hint;
    const left = Math.max(0, rt.itemTotal - rt.delivered);
    const anyDead = rt.players.some(function (p) { return p.dead && p.lives > 0; });
    const anyCaged = rt.players.some(function (p) { return p.caged; });
    const anyFree = rt.players.some(function (p) { return !p.dead && !p.caged; });
    if (rt.pendingFail > 0) hint = rt.failReason === 'caught' ? '两位兔兔都被抓了…' : (rt.failReason === 'chase' ? '追捕超时…' : '机会用完了…');
    else if (anyCaged) {
      const rp = clamp((rt.rescueProgress || 0) / RESCUE_HOLD, 0, 1);
      if (rp > 0) hint = '别走开！正在解救同伴 ' + Math.round(rp * 100) + '%';
      else if (anyFree) hint = '同伴被关进牢笼！靠近牢笼停留 ' + RESCUE_HOLD + ' 秒救出，或独自送完星核';
      else hint = '同伴被关在牢笼里了';
    }
    else if (chaseActive) hint = '全面追捕！' + (rt.chase.timeLeft || 0).toFixed(0) + ' 秒内把剩余 ' + left + ' 颗星核送回石台';
    else if (rt.alertChase) hint = '警卫正在追捕！快跑甩开他们的红色警戒圈';
    else if (anyDead) hint = '同伴正在复活…';
    else if (rt.players.some(function (p) { return p.fuelOut; })) hint = '能量耗尽！落地休息一会儿恢复';
    else if (nearCoop) hint = '双人机关：两个人各踩一块发光压板，护罩才会打开';
    else if (carryTotal > 0) hint = '跟着光柱把星核送回中央石台（还差 ' + left + ' 颗）';
    else hint = '地图上还散落着 ' + left + ' 颗星核';
    if (force || hudCache.hint !== hint) {
      if (dom.hudHint) dom.hudHint.textContent = hint;
      hudCache.hint = hint;
    }

    for (let i = 0; i < 2; i++) {
      const p = rt.players[i];
      if (!p) continue;
      if (force || hudCache.lives[i] !== p.lives) {
        if (dom.hearts[i]) {
          let html = '';
          for (let k = 0; k < 3; k++) {
            html += '<span class="heart' + (k < p.lives ? '' : ' off') + '">♥</span>';
          }
          dom.hearts[i].innerHTML = html;
        }
        hudCache.lives[i] = p.lives;
      }
      const dead = p.dead;
      if (force || hudCache.dead[i] !== dead) {
        if (dom.pcard[i]) dom.pcard[i].classList.toggle('dead', dead);
        hudCache.dead[i] = dead;
      }
      const caged = !!p.caged;
      if (force || hudCache.caged[i] !== caged) {
        if (dom.pcard[i]) dom.pcard[i].classList.toggle('caged', caged);
        hudCache.caged[i] = caged;
      }
      if (dom.fuel[i]) {
        const pct = clamp(p.fuel / FUEL_MAX, 0, 1) * 100;
        dom.fuel[i].style.width = pct.toFixed(1) + '%';
        const low = pct < 24;
        if (force || hudCache.low[i] !== low) {
          dom.fuel[i].classList.toggle('low', low);
          hudCache.low[i] = low;
        }
      }
    }
  }

  /* ---------------- 小地图（鸟瞰：上方 = 世界 +x，右方 = 世界 +z） ---------------- */
  function mmRoundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function updateMinimap(rt) {
    const cv = dom.minimapCanvas;
    if (!cv || !rt || !rt.level) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const lvl = rt.level;
    const pad = 7;
    const innerW = W - pad * 2, innerH = H - pad * 2;
    // 横纵分别缩放：地图上方 = 世界 +x（镜头前进方向），右方 = 世界 +z，尽量铺满面板
    const sx = innerW / lvl.depth;
    const sy = innerH / lvl.width;
    const mx = function (z) { return pad + (z + lvl.depth / 2) * sx; };
    const my = function (x) { return pad + innerH - x * sy; };

    const themeKey = rt.theme && rt.theme.key ? rt.theme.key : 'grass';
    let cm;
    if (themeKey === 'desert') {
      cm = { bg: 'rgba(196,140,70,.30)', fill: 'rgba(238,196,128,.95)', edge: 'rgba(150,96,40,.9)', plat: 'rgba(214,160,96,.9)' };
    } else if (themeKey === 'cave') {
      cm = { bg: 'rgba(48,48,96,.42)', fill: 'rgba(128,108,168,.95)', edge: 'rgba(60,52,104,.95)', plat: 'rgba(110,190,220,.85)' };
    } else {
      cm = { bg: 'rgba(70,120,170,.30)', fill: 'rgba(104,196,92,.95)', edge: 'rgba(38,104,52,.9)', plat: 'rgba(158,116,74,.9)' };
    }

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = cm.bg;
    ctx.fillRect(0, 0, W, H);

    // 悬浮岛
    const islands = lvl.islands || [];
    for (let i = 0; i < islands.length; i++) {
      const it = islands[i];
      const rx = mx(it.z) - it.d * sx / 2;
      const ry = my(it.x) - it.w * sy / 2;
      const rw = Math.max(3, it.d * sx);
      const rh = Math.max(3, it.w * sy);
      mmRoundRect(ctx, rx, ry, rw, rh, 3);
      ctx.fillStyle = cm.fill;
      ctx.fill();
      ctx.strokeStyle = cm.edge;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 浮空平台
    const plats = lvl.platforms || [];
    ctx.fillStyle = cm.plat;
    for (let i = 0; i < plats.length; i++) {
      const it = plats[i];
      const rx = mx(it.z) - it.d * sx / 2;
      const ry = my(it.x) - it.w * sy / 2;
      ctx.fillRect(rx, ry, Math.max(2, it.d * sx), Math.max(2, it.w * sy));
    }

    // 未拾取的星核
    const items = lvl.items || [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.taken) continue;
      ctx.beginPath();
      ctx.arc(mx(it.z), my(it.x), 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe57a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,70,0,.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // 中央交付石台
    if (lvl.depot) {
      const dxp = mx(lvl.depot.z), dyp = my(lvl.depot.x);
      ctx.beginPath();
      ctx.arc(dxp, dyp, 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,212,77,.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.save();
      ctx.translate(dxp, dyp);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffd44d';
      ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
      ctx.restore();
    }

    // 牢笼
    if (rt.cage) {
      let anyCaged = false;
      for (let i = 0; i < rt.players.length; i++) if (rt.players[i].caged) anyCaged = true;
      const kx = mx(rt.cage.z), ky = my(rt.cage.x);
      ctx.fillStyle = '#9aa4b8';
      ctx.fillRect(kx - 3, ky - 3, 6, 6);
      ctx.strokeStyle = anyCaged ? '#ff5a4d' : 'rgba(255,255,255,.85)';
      ctx.lineWidth = anyCaged ? 2 : 1.2;
      ctx.strokeRect(kx - 3, ky - 3, 6, 6);
    }

    // 巡逻守卫（三角指向移动方向）
    const guards = rt.guards || [];
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i];
      const chasing = (rt.chase && rt.chase.active) || g.chaseT > 0;
      const gx = mx(g.z), gy = my(g.x);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.atan2(-g.dirX, g.dirZ));
      ctx.beginPath();
      ctx.moveTo(4.6, 0);
      ctx.lineTo(-3.2, -3.2);
      ctx.lineTo(-3.2, 3.2);
      ctx.closePath();
      ctx.fillStyle = chasing ? '#ff5540' : '#ff9d3c';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,20,10,.6)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    // 两位角色
    for (let i = 0; i < rt.players.length; i++) {
      const p = rt.players[i];
      if (p.dead) continue;
      const px2 = mx(p.z), py2 = my(p.x + p.w / 2);
      ctx.beginPath();
      ctx.arc(px2, py2, 4, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#4aa8ff' : '#ff6b57';
      ctx.fill();
      ctx.strokeStyle = p.caged ? '#ff4d4d' : '#ffffff';
      ctx.lineWidth = p.caged ? 2.2 : 1.5;
      ctx.stroke();
      const label = i === 0 ? '1P' : '2P';
      ctx.font = '800 8px "Baloo 2", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(30,20,40,.75)';
      ctx.strokeText(label, px2, py2 - 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, px2, py2 - 6);
    }
  }

  function renderLevelCards() {
    const canvases = document.querySelectorAll('.lc-canvas');
    for (let i = 0; i < canvases.length; i++) {
      try { drawCardArt(canvases[i]); } catch (e) {}
    }
    const bestEls = document.querySelectorAll('[data-best]');
    for (let i = 0; i < bestEls.length; i++) {
      const key = bestEls[i].getAttribute('data-best');
      const v = (save.best && save.best[key]) || 0;
      bestEls[i].textContent = v > 0 ? '最佳 ' + v + ' 件' : '';
    }
  }

  function buildShop(playerIndex) {
    if (!dom.shopGrid) return;
    shopPlayer = playerIndex === 1 ? 1 : 0;
    const key = shopPlayer === 0 ? 'p1' : 'p2';
    dom.shopGrid.innerHTML = '';
    const tabs = document.querySelectorAll('.shop-tabs .tab');
    for (let i = 0; i < tabs.length; i++) {
      const t = Number(tabs[i].getAttribute('data-target'));
      tabs[i].classList.toggle('active', t === shopPlayer);
    }

    for (let i = 0; i < COSTUMES.length; i++) {
      const c = COSTUMES[i];
      const owned = save.owned.indexOf(c.id) >= 0;
      const equipped = save.equipped[key] === c.id;

      const card = document.createElement('div');
      card.className = 'shop-card' + (equipped ? ' equipped' : '');

      const canvas = document.createElement('canvas');
      canvas.className = 'shop-preview';
      card.appendChild(canvas);

      const name = document.createElement('div');
      name.className = 'shop-name';
      name.textContent = c.name;
      card.appendChild(name);

      const price = document.createElement('div');
      price.className = 'shop-price' + (owned ? ' owned' : '');
      if (owned) {
        price.textContent = '已拥有';
      } else {
        price.innerHTML = '<i class="ico-coin"></i> ' + c.price;
      }
      card.appendChild(price);

      const btn = document.createElement('button');
      btn.className = 'shop-action';
      btn.setAttribute('data-costume', c.id);
      if (equipped) {
        btn.classList.add('equipped');
        btn.textContent = '装备中';
        btn.setAttribute('data-action', 'none');
      } else if (owned) {
        btn.classList.add('owned');
        btn.textContent = '装备';
        btn.setAttribute('data-action', 'equip');
      } else if (save.coins >= c.price) {
        btn.textContent = '购买';
        btn.setAttribute('data-action', 'buy');
      } else {
        btn.classList.add('gray');
        btn.textContent = '金币不足';
        btn.setAttribute('data-action', 'none');
      }
      card.appendChild(btn);
      dom.shopGrid.appendChild(card);

      try { drawCharacterPreview(canvas, c.id, shopPlayer); } catch (e) {}
    }
  }

  function getShopPlayer() { return shopPlayer; }

  cacheDom();
  bindMusicVol();

  return {
    dom: dom,
    addToast: addToast,
    clearToasts: clearToasts,
    showOnly: showOnly,
    setHudVisible: setHudVisible,
    updateWallet: updateWallet,
    syncMuteUI: syncMuteUI,
    resetHudCache: resetHudCache,
    updateHud: updateHud,
    updateMinimap: updateMinimap,
    renderLevelCards: renderLevelCards,
    buildShop: buildShop,
    getShopPlayer: getShopPlayer
  };
})();
