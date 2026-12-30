/* VOID STRIKES X — lobby, profile, character selection/customization,
   settings, multiplayer client (v2.6 Clan/Friends, Spectator/Killcam, Gun Game) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  var MODES = [
    { id: 'br', icon: '🪂', name: 'BATTLE ROYALE', players: '8 FIGHTERS',
      desc: 'Parachute into 5 districts — City Centre, Warehouse Yard, Ridge Hill, Void Forest, River Bridge. Loot the shotgun + DMR, grab the airdrop, drive the buggy, revive teammates.' },
    { id: 'tdm', icon: '⚔️', name: 'TEAM DEATHMATCH', players: '4 VS 4',
      desc: 'You and 3 ally bots against 4 enemies. Respawn and fight — first squad to 10 eliminations wins.' },
    { id: 'survival', icon: '🌊', name: 'SOLO SURVIVAL', players: '1 VS WAVES',
      desc: 'Alone against growing waves of enemy bots. Clear all 5 waves to win. +30 HP between waves.' },
    { id: 'zombie', icon: '☣️', name: 'ZOMBIE APOCALYPSE', players: 'SURVIVAL',
      desc: 'Fast melee zombies swarm you in the toxic dark. Keep moving, aim for the head, survive 5 waves.' },
    { id: 'gungame', icon: '🔫', name: 'GUN GAME', players: '1 VS 7 BOTS',
      desc: 'Every kill advances your weapon: SMG → Shotgun → AR → DMR → Sniper. Clear all 5 first to win. Bots race you.' },
    { id: 'training', icon: '🎯', name: 'AIM TRAINER', players: 'PRACTICE',
      desc: '60 seconds, moving targets, zero damage to you. Damage/headshot/range/streak scoring with an S–E aim grade.' }
  ];
  var CHARACTERS = window.VSCharacters.CHARACTERS;
  var WEAPON_INFO = [
    { id: 'ar', icon: '🔫', desc: 'Full-auto assault rifle. Reliable damage at every range — the all-rounder.',
      bars: [['DAMAGE', 55], ['FIRE RATE', 65], ['RANGE', 70]] },
    { id: 'smg', icon: '⚡', desc: 'Blistering fire rate for close-quarters shredding. Weak at long range.',
      bars: [['DAMAGE', 35], ['FIRE RATE', 100], ['RANGE', 40]] },
    { id: 'sniper', icon: '🎯', desc: 'One shot, huge damage, deep aim zoom. Slow between shots — make it count.',
      bars: [['DAMAGE', 100], ['FIRE RATE', 15], ['RANGE', 100]] },
    { id: 'shotgun', icon: '💥', desc: 'Pump shotgun, 8 pellets. Deletes up close, tickles at range. Key 4.',
      bars: [['DAMAGE', 90], ['FIRE RATE', 25], ['RANGE', 25]] },
    { id: 'dmr', icon: '🔭', desc: 'Semi-auto marksman rifle. Heavy mid/long shots, fast follow-ups. Key 5.',
      bars: [['DAMAGE', 75], ['FIRE RATE', 45], ['RANGE', 85]] }
  ];
  var FREE_SKINS = ['void', 'gold', 'crimson', 'frost', 'toxic', 'carbon'];

  function load(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return v && typeof v === 'object' ? Object.assign({}, fallback, v) : Object.assign({}, fallback);
    } catch (e) { return Object.assign({}, fallback); }
  }
  var profile = load('vs1_profile', { name: 'PLAYER', xp: 0, kills: 0, matches: 0, wins: 0,
    rp: 0, onlineMode: 'ffa',
    character: 'raven', weapon: 'ar', mode: 'br', brTeam: 'solo', coins: 600, unlocked: ['raven'], unlockedSkins: FREE_SKINS.slice(), custom: {}, mastery: {} });
  var settings = load('vs1_settings', { sensitivity: 1, music: 35, sfx: 80,
    quality: 'medium', graphics: 'auto', fpsTarget: 60, resolution: 100,
    invertY: false, mute: false,
    difficulty: 'normal', gyro: 'off', gyroSens: 1, gyroInvertY: false,
    autoFire: false, showFps: true, btnSize: 100, btnOpacity: 92,
    leftHand: false, submitLeaderboard: true, weatherCycle: true,
    lowEnd: false, hdEffects: 'auto' });
  /* v1.7: old stored settings have no graphics key -> Auto (smooth) */
  if (!settings.graphics) settings.graphics = 'auto';
  if (!settings.fpsTarget) settings.fpsTarget = 60;
  if (!settings.resolution) settings.resolution = 100;
  if (settings.submitLeaderboard == null) settings.submitLeaderboard = true;
  if (settings.weatherCycle == null) settings.weatherCycle = true;
  if (settings.lowEnd == null) settings.lowEnd = false;
  if (!settings.hdEffects) settings.hdEffects = 'auto';
  if (!settings.graphics) settings.graphics = 'auto'; // Auto default
  function saveProfile() { try { localStorage.setItem('vs1_profile', JSON.stringify(profile)); } catch (e) {} }
  function saveSettings() { try { localStorage.setItem('vs1_settings', JSON.stringify(settings)); } catch (e) {} }
  function character() { return window.VSCharacters.byId(profile.character); }
  function customFor(id) {
    return window.VSCharacters.normalizeCustom((profile.custom || {})[id]);
  }
  /* v1.0 -> v1.1 profile migration: VANGUARD becomes RAVEN; a previously
     selected GHOST/TITAN stays unlocked free; everyone gets starting coins. */
  (function migrateProfile() {
    if (typeof profile.coins !== 'number') profile.coins = 600;
    if (typeof profile.rp !== 'number' || profile.rp < 0) profile.rp = 0;
    profile.rp = Math.floor(profile.rp);
    if (['ffa', 'duo', 'squad', 'br', 'brduo'].indexOf(profile.onlineMode) < 0) profile.onlineMode = 'ffa';
    if (!Array.isArray(profile.unlocked)) profile.unlocked = ['raven'];
    if (!profile.custom || typeof profile.custom !== 'object') profile.custom = {};
    if (!profile.mastery || typeof profile.mastery !== 'object') profile.mastery = {};
    if (!Array.isArray(profile.unlockedSkins)) profile.unlockedSkins = FREE_SKINS.slice();
    FREE_SKINS.forEach(function (k) {
      if (profile.unlockedSkins.indexOf(k) < 0) profile.unlockedSkins.push(k);
    });
    if (!window.VSGame.WEAPONS[profile.weapon]) profile.weapon = 'ar';
    if (profile.unlocked.indexOf('raven') < 0) profile.unlocked.push('raven');
    if (profile.character === 'vanguard') profile.character = 'raven';
    if ((profile.character === 'ghost' || profile.character === 'titan') &&
        profile.unlocked.indexOf(profile.character) < 0) profile.unlocked.push(profile.character);
    if (!CHARACTERS.some(function (c) { return c.id === profile.character; }) ||
        profile.unlocked.indexOf(profile.character) < 0) profile.character = 'raven';
    if (window.VSMissions) window.VSMissions.ensure(profile);
    if (window.VSBattlePass) window.VSBattlePass.ensure(profile);
    if (window.VSClan) window.VSClan.ensure(profile);
    if (window.VSAchievements) window.VSAchievements.ensure(profile);
    saveProfile();
  })();
  function level() { return Math.floor(profile.xp / 500) + 1; }
  function rank() { return window.VSRanked.tierFor(profile.rp || 0); }
  function displayName() {
    return window.VSClan ? window.VSClan.displayName(profile) : profile.name;
  }
  /* Per-operator mastery: real progression earned by playing matches as
     that operator (300 mastery XP per operator level). */
  function masteryFor(id) {
    var m = (profile.mastery || {})[id];
    if (!m || typeof m !== 'object') m = { matches: 0, kills: 0, wins: 0, xp: 0 };
    ['matches', 'kills', 'wins', 'xp'].forEach(function (k) {
      if (typeof m[k] !== 'number' || m[k] < 0) m[k] = 0;
    });
    return m;
  }
  function operatorLevel(id) { return Math.floor(masteryFor(id).xp / 300) + 1; }

  /* ---------- lobby rendering ---------- */
  function renderProfile() {
    $('profileName').innerHTML = (window.VSClan && window.VSClan.ensure(profile).tag
      ? '<span style="color:' + window.VSClan.ensure(profile).color + '">[' +
        escapeHtml(window.VSClan.ensure(profile).tag) + ']</span> ' : '') +
      escapeHtml(profile.name);
    var rk = rank();
    var passTitle = profile.pass && profile.pass.title;
    $('profileLevel').innerHTML = 'LVL ' + level() + ' · <span style="color:' + rk.color + '">' +
      rk.icon + ' ' + rk.name.toUpperCase() + ' · ' + rk.rp + ' RP</span>' +
      (passTitle ? ' · <span style="color:#ffd23f">🎟 ' + passTitle + '</span>' : '');
    $('profileAvatar').textContent = (profile.name || 'P').charAt(0).toUpperCase();
    $('profileAvatar').style.background = 'linear-gradient(135deg,' + character().css + ',#111)';
    if ($('coinCount')) $('coinCount').textContent = profile.coins;
    var kd = profile.matches ? (profile.kills / Math.max(1, profile.matches)).toFixed(1) : '0.0';
    $('statsStrip').innerHTML =
      [['LEVEL', level()], ['COINS 🪙', profile.coins], ['TOTAL KILLS', profile.kills], ['MATCHES', profile.matches],
       ['WINS', profile.wins], ['KILLS / MATCH', kd],
       [rk.icon + ' ' + rk.name.toUpperCase() + (rk.next ? ' · ' + rk.next.toGo + ' TO ' + rk.next.name.toUpperCase() : ' · MAX TIER'),
        rk.rp + ' RP']]
      .map(function (s) { return '<div class="stat-box"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>'; }).join('') +
      '<div class="stat-box"><b>' + profile.xp + ' XP</b><span>NEXT LEVEL</span>' +
      '<div class="xp-bar"><div style="width:' + ((profile.xp % 500) / 5) + '%"></div></div></div>';
    var mode = MODES.filter(function (m) { return m.id === profile.mode; })[0] || MODES[0];
    $('playNowSub').textContent = mode.name + (mode.id === 'br' ? ' ' + (profile.brTeam || 'solo').toUpperCase() : '') + ' · ' + mode.players.toLowerCase() + ' · as ' + character().name;
  }
  function barsHtml(bars) {
    return bars.map(function (b) {
      return '<div class="bar-row"><span>' + b[0] + '</span><div class="bar"><div style="width:' + b[1] + '%"></div></div></div>';
    }).join('');
  }
  function figureSvg(css) {
    return '<svg width="86" height="118" viewBox="0 0 86 118">' +
      '<rect x="30" y="6" width="26" height="24" fill="#141416"/>' +
      '<rect x="33" y="17" width="20" height="5" fill="#ff2a1f"/>' +
      '<rect x="22" y="32" width="42" height="40" fill="' + css + '"/>' +
      '<rect x="22" y="46" width="42" height="16" fill="#17171c"/>' +
      '<rect x="6" y="34" width="13" height="38" fill="' + css + '" transform="rotate(18 12 34)"/>' +
      '<rect x="66" y="34" width="13" height="38" fill="' + css + '" transform="rotate(-32 72 34)"/>' +
      '<rect x="52" y="52" width="34" height="7" fill="#0c0c0e" transform="rotate(-8 52 52)"/>' +
      '<rect x="26" y="74" width="14" height="42" fill="#232329"/>' +
      '<rect x="46" y="74" width="14" height="42" fill="#232329"/></svg>';
  }
  function renderCards() {
    if (!profile.brTeam) profile.brTeam = 'solo';
    Array.prototype.forEach.call(document.querySelectorAll('[data-br-team]'), function (el) {
      el.classList.toggle('active', el.getAttribute('data-br-team') === profile.brTeam);
      el.onclick = function () {
        profile.brTeam = el.getAttribute('data-br-team'); profile.mode = 'br';
        saveProfile(); window.VSAudio.unlock(); window.VSAudio.click();
        renderCards(); renderProfile();
      };
    });
    $('modeGrid').innerHTML = MODES.map(function (m) {
      return '<button class="mode-card' + (profile.mode === m.id ? ' selected' : '') + '" data-mode="' + m.id + '">' +
        '<div class="mode-icon">' + m.icon + '</div><h3>' + m.name + '</h3><p>' + m.desc + '</p>' +
        '<div class="mode-meta"><span class="mode-players">' + m.players + '</span>' +
        '<span class="mode-play">DEPLOY ▶</span></div></button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (el) {
      el.addEventListener('click', function () {
        profile.mode = el.getAttribute('data-mode'); saveProfile();
        renderCards(); renderProfile(); startMatch(profile.mode);
      });
    });
    $('weaponGrid').innerHTML = WEAPON_INFO.map(function (w) {
      var g = window.VSGame.WEAPONS[w.id];
      return '<button class="pick-card' + (profile.weapon === w.id ? ' selected' : '') + '" data-weapon="' + w.id + '">' +
        '<div class="weapon-art">' + w.icon + '</div><h3>' + g.name + '</h3>' +
        '<div class="role">DMG ' + g.damage + (g.pellets ? 'x' + g.pellets : '') + ' · MAG ' + g.mag + ' · KEY ' + (window.VSGame.WEAPON_ORDER.indexOf(w.id) + 1) + '</div>' +
        '<p>' + w.desc + '</p>' + barsHtml(w.bars) +
        '<div class="pick-tag">' + (profile.weapon === w.id ? '✓ STARTING WEAPON' : 'SET AS STARTING') + '</div></button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-weapon]'), function (el) {
      el.addEventListener('click', function () {
        profile.weapon = el.getAttribute('data-weapon'); saveProfile();
        window.VSAudio.unlock(); window.VSAudio.click();
        renderCards(); refreshPreviewModel();
      });
    });
    renderSkinShop();
  }
  function skinUnlocked(id) {
    return !window.VSCharacters.WEAPON_SKINS[id].price ||
      (profile.unlockedSkins || []).indexOf(id) >= 0;
  }
  function renderSkinShop() {
    var grid = $('skinGrid'); if (!grid) return;
    var cur = customFor(profile.character).weaponSkin;
    grid.innerHTML = Object.keys(window.VSCharacters.WEAPON_SKINS).map(function (id) {
      var sk = window.VSCharacters.WEAPON_SKINS[id];
      var owned = skinUnlocked(id), equipped = cur === id;
      var hex = function (n) { return '#' + n.toString(16).padStart(6, '0'); };
      return '<button class="pick-card' + (equipped ? ' selected' : '') + '" data-skin="' + id + '">' +
        '<div class="weapon-art skin-art" style="background:linear-gradient(135deg,' +
        hex(sk.body) + ',' + hex(sk.accent) + ');color:' + hex(sk.glow) + '">🔫</div>' +
        '<h3>' + sk.name + '</h3><div class="role">' +
        (sk.price ? (owned ? 'OWNED' : '🪙 ' + sk.price + ' COINS') : 'FREE') + '</div>' +
        '<div class="pick-tag">' + (equipped ? '✓ EQUIPPED' : owned ? 'EQUIP SKIN' : '🔒 UNLOCK') +
        '</div></button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-skin]'), function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-skin');
        var sk = window.VSCharacters.WEAPON_SKINS[id];
        window.VSAudio.unlock();
        if (!skinUnlocked(id)) {
          if (profile.coins < sk.price) {
            window.VSAudio.click();
            if ($('skinMsg')) $('skinMsg').textContent =
              'Not enough coins for ' + sk.name + ' — need 🪙 ' + sk.price +
              ', you have 🪙 ' + profile.coins + ' (15/kill, 100/win).';
            return;
          }
          profile.coins -= sk.price;
          profile.unlockedSkins.push(id);
          window.VSAudio.win();
          if ($('skinMsg')) $('skinMsg').textContent = '🔓 ' + sk.name + ' unlocked and equipped!';
        } else {
          window.VSAudio.click();
          if ($('skinMsg')) $('skinMsg').textContent = sk.name + ' equipped on ' +
            character().name + ' — applies to every weapon.';
        }
        var c = customFor(profile.character);
        c.weaponSkin = id;
        profile.custom[profile.character] = c;
        saveProfile(); renderProfile(); renderSkinShop(); refreshPreviewModel();
      });
    });
  }
  function drawMapPreview() {
    var c = $('mapPreview'), x = c.getContext('2d');
    x.fillStyle = '#101014'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = 'rgba(225,6,0,.25)';
    for (var g = 0; g < c.width; g += 32) { x.beginPath(); x.moveTo(g, 0); x.lineTo(g, c.height); x.stroke(); }
    for (g = 0; g < c.height; g += 32) { x.beginPath(); x.moveTo(0, g); x.lineTo(c.width, g); x.stroke(); }
    var span = 156, sx = c.width / span, sz = c.height / span;
    var all = window.VSGame.BASE_OBSTACLES.concat(window.VSGame.BR_EXTRA_OBSTACLES);
    all.forEach(function (o) {
      x.fillStyle = o[5] === 'tree' ? '#2e6b34' : o[5] === 'building' || o[5] === 'warehouse' ? '#3a3a44' : '#6b4a26';
      x.fillRect((o[0] - o[2] / 2 + span / 2) * sx, (o[1] - o[3] / 2 + span / 2) * sz, o[2] * sx, o[3] * sz);
    });
    x.fillStyle = 'rgba(40,110,160,.8)';
    x.fillRect((34 + span / 2) * sx, (45.5 + span / 2) * sz, 37 * sx, 7 * sz);
    x.fillStyle = '#ffd23f'; x.font = '900 10px Arial'; x.textAlign = 'center';
    window.VSGame.BR_DISTRICTS.forEach(function (d) {
      x.fillText(d.name, (d.x + span / 2) * sx, (d.z + span / 2) * sz);
    });
    x.textAlign = 'left';
    x.fillStyle = '#ff2a1f'; x.font = '900 15px Arial';
    x.fillText('VOID CITY — 5 DISTRICTS (BR)', 14, 24);
  }

  /* ---------- animated background ---------- */
  var bgRunning = true;
  function animateBg() {
    if (!bgRunning) return;
    requestAnimationFrame(animateBg);
    if (document.hidden || !$('lobby') || $('lobby').classList.contains('hidden')) return;
    var c = $('bgCanvas'), x = c.getContext('2d');
    /* half-resolution background canvas: big fill-rate saving on phones */
    var bw = Math.ceil(innerWidth / 2), bh = Math.ceil(innerHeight / 2);
    if (c.width !== bw) { c.width = bw; c.height = bh; }
    var t = performance.now() / 1000, W = c.width, H = c.height;
    var grad = x.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#05050a'); grad.addColorStop(0.62, '#14060a'); grad.addColorStop(1, '#2a0505');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    // red moon glow
    var mg = x.createRadialGradient(W * 0.78, H * 0.2, 8, W * 0.78, H * 0.2, 190);
    mg.addColorStop(0, 'rgba(255,60,40,.85)'); mg.addColorStop(0.18, 'rgba(225,6,0,.4)'); mg.addColorStop(1, 'transparent');
    x.fillStyle = mg; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffb9a8'; x.beginPath(); x.arc(W * 0.78, H * 0.2, 30, 0, 6.29); x.fill();
    // sweeping searchlights
    [0.16, 0.88].forEach(function (fx, i) {
      var bx = W * fx, ang = -Math.PI / 2 + Math.sin(t * 0.35 + i * 2.4) * 0.55;
      x.save(); x.translate(bx, H); x.rotate(ang);
      var lg = x.createLinearGradient(0, 0, H * 0.95, 0);
      lg.addColorStop(0, 'rgba(255,220,190,.20)'); lg.addColorStop(1, 'transparent');
      x.fillStyle = lg;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(H * 0.95, -46); x.lineTo(H * 0.95, 46); x.closePath(); x.fill();
      x.restore();
    });
    // skyline layers (procedural, seeded)
    [[0.58, '#15151d', 1.0, 7], [0.72, '#0a0a0e', 1.5, 13]].forEach(function (layer) {
      var base = H * layer[0] + H * 0.42 * (layer[2] - 1) * 0.2;
      x.fillStyle = layer[1];
      var seed = layer[3], bx = -((t * 4 * layer[2]) % 90);
      for (var i = -1; i < W / 90 + 2; i++) {
        seed = (seed * 16807) % 2147483647;
        var bw = 46 + (seed % 44), bh = (70 + (seed % 150)) * layer[2];
        var px = bx + i * 90;
        x.fillRect(px, H - bh * 0.62 - (H - base) * 0.15, bw, H);
        x.fillStyle = 'rgba(255,196,107,.75)';
        for (var wy = 0; wy < 5; wy++) for (var wx = 0; wx < 3; wx++)
          if ((seed >> (wy * 3 + wx)) & 1)
            x.fillRect(px + 8 + wx * 14, H - bh * 0.62 - (H - base) * 0.15 + 12 + wy * 20, 6, 8);
        x.fillStyle = layer[1];
      }
    });
    // rising embers
    for (var e = 0; e < 42; e++) {
      var ex = (e * 173.3 + t * (12 + e % 17)) % W;
      var ey = H - ((e * 97.7 + t * (26 + (e % 23))) % H);
      x.fillStyle = 'rgba(255,' + (70 + (e % 90)) + ',30,' + (0.35 + 0.4 * Math.abs(Math.sin(t * 2 + e))) + ')';
      x.beginPath(); x.arc(ex, ey, 1.6, 0, 6.29); x.fill();
    }
  }

  /* ---------- navigation & settings ---------- */
  function showPanel(name) {
    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-nav') === name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.panel'), function (p) {
      p.classList.toggle('active', p.id === 'panel-' + name);
    });
    window.scrollTo(0, 0);
    requestAnimationFrame(function () { window.scrollTo(0, 0); });
    previewActive = name === 'characters';
    document.body.classList.toggle('operators-open', previewActive);
    if (previewActive) { initPreview(); renderCharacterScreen(); }
  }
  Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) {
    b.addEventListener('click', function () {
      window.VSAudio.unlock(); window.VSAudio.startMusic(); window.VSAudio.click();
      showPanel(b.getAttribute('data-nav'));
    });
  });
  $('profileChip').addEventListener('click', function () { showPanel('settings'); });

  function applyTouchSettings() {
    var root = document.documentElement.style;
    root.setProperty('--tbtn-scale', String((settings.btnSize || 100) / 100));
    root.setProperty('--tbtn-opacity', String((settings.btnOpacity || 92) / 100));
    document.body.classList.toggle('left-hand', !!settings.leftHand);
  }
  function bindSettings() {
    $('setName').value = profile.name;
    $('setSensitivity').value = settings.sensitivity;
    $('setMusic').value = settings.music;
    $('setSfx').value = settings.sfx;
    $('setQuality').value = settings.graphics || 'auto';
    $('setFpsTarget').value = String(settings.fpsTarget || 60);
    $('setResolution').value = settings.resolution || 100;
    $('setInvertY').checked = settings.invertY;
    $('setMute').checked = settings.mute;
    $('setDifficulty').value = settings.difficulty || 'normal';
    $('setGyro').value = settings.gyro || 'off';
    $('setGyroSens').value = settings.gyroSens || 1;
    $('setGyroInvertY').checked = !!settings.gyroInvertY;
    $('setAutoFire').checked = !!settings.autoFire;
    $('setShowFps').checked = !!settings.showFps;
    $('setBtnSize').value = settings.btnSize || 100;
    $('setBtnOpacity').value = settings.btnOpacity || 92;
    $('setLeftHand').checked = !!settings.leftHand;
    if ($('setSubmitLeaderboard')) $('setSubmitLeaderboard').checked = settings.submitLeaderboard !== false;
    if ($('setWeatherCycle')) $('setWeatherCycle').checked = settings.weatherCycle !== false;
    if ($('setLowEnd')) $('setLowEnd').checked = !!settings.lowEnd;
    if ($('setHdEffects')) $('setHdEffects').value = settings.hdEffects || 'auto';
    applyTouchSettings();
    var labels = function () {
      $('sensVal').textContent = '×' + Number(settings.sensitivity).toFixed(1);
      $('musicVal').textContent = settings.music + '%';
      $('sfxVal').textContent = settings.sfx + '%';
      $('gyroSensVal').textContent = '×' + Number(settings.gyroSens || 1).toFixed(1);
      $('btnSizeVal').textContent = (settings.btnSize || 100) + '%';
      $('btnOpacityVal').textContent = (settings.btnOpacity || 92) + '%';
      $('resolutionVal').textContent = (settings.resolution || 100) + '%';
    };
    labels();
    $('setName').addEventListener('input', function () {
      profile.name = ($('setName').value.trim() || 'PLAYER').toUpperCase().slice(0, 20);
      saveProfile(); renderProfile();
    });
    $('setSensitivity').addEventListener('input', function () {
      settings.sensitivity = Number($('setSensitivity').value); saveSettings(); labels();
    });
    $('setMusic').addEventListener('input', function () {
      settings.music = Number($('setMusic').value); saveSettings(); labels();
      window.VSAudio.unlock(); window.VSAudio.startMusic(); window.VSAudio.setSettings(settings);
    });
    $('setSfx').addEventListener('input', function () {
      settings.sfx = Number($('setSfx').value); saveSettings(); labels();
      window.VSAudio.unlock(); window.VSAudio.setSettings(settings); window.VSAudio.click();
    });
    $('setQuality').addEventListener('change', function () {
      settings.graphics = $('setQuality').value;
      settings.quality = settings.graphics === 'auto' ? 'medium' : settings.graphics;
      saveSettings(); window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    });
    $('setFpsTarget').addEventListener('change', function () {
      settings.fpsTarget = Number($('setFpsTarget').value); saveSettings();
    });
    $('setResolution').addEventListener('input', function () {
      settings.resolution = Number($('setResolution').value); saveSettings(); labels();
    });
    $('setInvertY').addEventListener('change', function () {
      settings.invertY = $('setInvertY').checked; saveSettings();
    });
    $('setMute').addEventListener('change', function () {
      settings.mute = $('setMute').checked; saveSettings();
      window.VSAudio.setSettings(settings);
    });
    $('setDifficulty').addEventListener('change', function () {
      settings.difficulty = $('setDifficulty').value; saveSettings();
      window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    });
    $('setGyro').addEventListener('change', function () {
      settings.gyro = $('setGyro').value; saveSettings();
      var st = $('gyroStatus');
      if (settings.gyro === 'off') {
        st.textContent = 'Gyro off. Enable it above — your phone may ask for motion permission.';
        return;
      }
      st.textContent = 'Requesting motion permission…';
      /* iOS requires this from a user gesture — this change event is one. */
      window.VSGame.enableGyro().then(function (res) {
        st.textContent = res.ok
          ? 'Gyro ON (' + (settings.gyro === 'scope' ? 'scope only' : 'always') +
            '). Hold the phone how you play, then tap CALIBRATE / RECENTER.'
          : 'Gyro unavailable: ' + res.reason + ' Touch drag aim still works.';
        if (res.ok) window.VSAudio.uiConfirm();
      });
    });
    $('setGyroSens').addEventListener('input', function () {
      settings.gyroSens = Number($('setGyroSens').value); saveSettings(); labels();
    });
    $('setGyroInvertY').addEventListener('change', function () {
      settings.gyroInvertY = $('setGyroInvertY').checked; saveSettings();
    });
    $('gyroCalibrateBtn').addEventListener('click', function () {
      var st = $('gyroStatus');
      if ((settings.gyro || 'off') === 'off') {
        st.textContent = 'Turn gyro aim on first (Always or Scope only), then calibrate.';
        return;
      }
      window.VSGame.enableGyro().then(function (res) {
        if (res.ok) {
          window.VSGame.calibrateGyro();
          st.textContent = 'Gyro calibrated to how you are holding the phone now. In-game: pause menu → RECENTER GYRO AIM.';
          window.VSAudio.uiConfirm();
        } else st.textContent = 'Gyro unavailable: ' + res.reason;
      });
    });
    $('setAutoFire').addEventListener('change', function () {
      settings.autoFire = $('setAutoFire').checked; saveSettings();
    });
    $('setShowFps').addEventListener('change', function () {
      settings.showFps = $('setShowFps').checked; saveSettings();
    });
    $('setBtnSize').addEventListener('input', function () {
      settings.btnSize = Number($('setBtnSize').value); saveSettings(); labels(); applyTouchSettings();
    });
    $('setBtnOpacity').addEventListener('input', function () {
      settings.btnOpacity = Number($('setBtnOpacity').value); saveSettings(); labels(); applyTouchSettings();
    });
    $('setLeftHand').addEventListener('change', function () {
      settings.leftHand = $('setLeftHand').checked; saveSettings(); applyTouchSettings();
    });
    if ($('setSubmitLeaderboard')) $('setSubmitLeaderboard').addEventListener('change', function () {
      settings.submitLeaderboard = $('setSubmitLeaderboard').checked; saveSettings();
    });
    if ($('setWeatherCycle')) $('setWeatherCycle').addEventListener('change', function () {
      settings.weatherCycle = $('setWeatherCycle').checked; saveSettings();
      window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    });
    if ($('setLowEnd')) $('setLowEnd').addEventListener('change', function () {
      settings.lowEnd = $('setLowEnd').checked; saveSettings();
      window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    });
    if ($('setHdEffects')) $('setHdEffects').addEventListener('change', function () {
      settings.hdEffects = $('setHdEffects').value; saveSettings();
      window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    });
    $('resetStatsBtn').addEventListener('click', function () {
      if (!confirm('Reset your VOID STRIKES X profile, stats and selections?')) return;
      profile = { name: 'PLAYER', xp: 0, kills: 0, matches: 0, wins: 0, rp: 0,
                  onlineMode: 'ffa',
                  character: 'raven', weapon: 'ar', mode: 'br', brTeam: 'solo',
                  coins: 600, unlocked: ['raven'], unlockedSkins: FREE_SKINS.slice(), custom: {}, mastery: {} };
      viewIndex = CHARACTERS.findIndex(function (c) { return c.id === 'raven'; });
      saveProfile(); $('setName').value = profile.name;
      if (window.VSMissions) window.VSMissions.ensure(profile);
      if (window.VSBattlePass) window.VSBattlePass.ensure(profile);
      if (window.VSClan) window.VSClan.ensure(profile);
      if (window.VSAchievements) window.VSAchievements.ensure(profile);
      saveProfile();
      renderCards(); renderProfile(); renderCharacterScreen(); renderMissions(); renderBattlePass(); renderClan(); renderAchievements();
    });
  }

  /* ---------- match start / end ---------- */
  var currentMode = 'br';
  var matchCharacterId = profile.character;
  function startMatch(mode) {
    rotateHintDismissed = false;
    if (typeof lockLandscape === 'function') lockLandscape();
    if (typeof updateRotateHint === 'function') updateRotateHint();
    currentMode = mode;
    matchCharacterId = profile.character;
    window.VSAudio.unlock(); window.VSAudio.startMusic(); window.VSAudio.setSettings(settings);
    bgRunning = false;
    $('lobby').classList.add('hidden');
    $('gameWrap').classList.remove('hidden');
    $('touchControls').classList.toggle('hidden', !window.VSGame.isTouch());
    var modeLabel = mode === 'br' ? 'BATTLE ROYALE — ' + (profile.brTeam || 'solo').toUpperCase() : mode === 'multiplayer'
      ? 'ONLINE — ' + (mp.roomMode === 'duo' ? 'DUO 2v2' : mp.roomMode === 'squad' ? 'SQUAD 4v4'
        : mp.roomMode === 'br' ? 'BR SOLO' : mp.roomMode === 'brduo' ? 'BR DUO' : 'FFA') :
      (MODES.filter(function (m) { return m.id === mode; })[0] || {}).name;
    var opts = {
      playerName: displayName(), clanColor: window.VSClan ? window.VSClan.ensure(profile).color : '#ffffff', character: character(),
      customization: customFor(profile.character),
      startWeapon: profile.weapon, settings: settings, modeLabel: modeLabel,
      brTeam: profile.brTeam || 'solo'
    };
    if (mode === 'multiplayer') {
      opts.mpMode = mp.roomMode || 'ffa';
      opts.myTeam = mp.myTeam;
      opts.teamScores = mp.teamScores;
      var me = mp.players.get(mp.myId);
      opts.spawn = me ? [me.x, me.z] : [0, 0];
      opts.spawnY = me ? (me.y || 0) : 0;
      opts.zone = mp.zone || null;
      opts.remotes = Array.from(mp.players.values()).filter(function (p) { return p.id !== mp.myId; });
      opts.mp = {
        sendState: function (x, y, z, ry, act) { mpSend({ type: 'state', x: x, y: y, z: z, ry: ry, act: act || 0 }); },
        sendShoot: function (claim) {
          if (typeof claim === 'string') claim = { targetId: claim, weapon: arguments[1] };
          claim.type = 'shoot';
          claim.rttMs = Math.round(mp.rttMs || 0); // server rewind = rtt/2 + 100ms interp, capped 250ms
          mpSend(claim);
        }
      };
    }
    window.VSGame.start(mode, opts);
    window.VSGame.requestLock();
  }
  $('playNowBtn').addEventListener('click', function () { startMatch(profile.mode); });

  window.VSGame.init({
    onEnd: function (result) {
      profile.matches++;
      profile.kills += result.kills;
      if (result.won) profile.wins++;
      profile.xp += result.kills * 25 + (result.won ? 100 : 30);
      profile.coins += result.coins || 0;
      var rpChange = window.VSRanked.applyRp(profile.rp || 0,
        window.VSRanked.rpDelta(result, profile.rp || 0));
      profile.rp = rpChange.after;
      var mst = masteryFor(matchCharacterId);
      mst.matches++; mst.kills += result.kills;
      if (result.won) mst.wins++;
      mst.xp += result.kills * 25 + (result.won ? 100 : 30);
      if (!profile.mastery) profile.mastery = {};
      profile.mastery[matchCharacterId] = mst;
      var missionsDone = window.VSMissions
        ? window.VSMissions.applyResult(profile, result) : [];
      var passGain = window.VSBattlePass
        ? window.VSBattlePass.addXp(profile,
            window.VSBattlePass.matchXp(result) + missionsDone.length * 15)
        : null;
      var clanGain = window.VSClan ? window.VSClan.applyResult(profile, result) : null;
      if (currentMode === 'multiplayer') result.onlineMode = mp.roomMode || 'ffa';
      var achUnlocked = window.VSAchievements
        ? window.VSAchievements.applyResult(profile, result) : [];
      saveProfile(); renderProfile(); renderMissions(); renderBattlePass(); renderClan(); renderAchievements();
      achUnlocked.forEach(function (d, i) {
        setTimeout(function () { achievementToast(d); }, 600 + i * 2600);
      });
      if (achUnlocked.length) {
        var abox = $('endStats');
        if (abox) {
          var ael = document.createElement('div');
          ael.className = 'stat-box mission-done';
          ael.innerHTML = '<b>🏅 ' + achUnlocked.length + ' ACHIEVEMENT' +
            (achUnlocked.length > 1 ? 'S' : '') + ' UNLOCKED</b><span>' +
            achUnlocked.map(function (d) {
              return d.icon + ' ' + d.name + ' (+🪙' + d.coins + ')';
            }).join(' · ') + '</span>';
          abox.appendChild(ael);
        }
      }
      showRpResult(rpChange, result);
      if (clanGain && clanGain.gained) {
        var cbox = $('endStats');
        if (cbox) {
          var cel = document.createElement('div');
          cel.className = 'stat-box mission-done';
          cel.innerHTML = '<b>🛡 +' + clanGain.gained + ' CLAN XP</b><span>' +
            escapeHtml(displayName()) + ' · Clan Lv ' + clanGain.level.level +
            (clanGain.leveledUp ? ' · LEVEL UP!' : '') + '</span>';
          cbox.appendChild(cel);
        }
      }
      if (missionsDone.length) {
        var mbox = $('endStats');
        if (mbox) {
          var mel = document.createElement('div');
          mel.className = 'stat-box mission-done';
          mel.innerHTML = '<b>🎯 ' + missionsDone.length + ' MISSION' +
            (missionsDone.length > 1 ? 'S' : '') + ' COMPLETE</b><span>' +
            missionsDone.map(function (m) {
              return m.name + ' (🪙' + m.coins + ' +' + m.rp + ' RP)';
            }).join(' · ') + ' — claim in lobby MISSIONS</span>';
          mbox.appendChild(mel);
        }
      }
      if (passGain && passGain.gained) {
        var pbox = $('endStats');
        if (pbox) {
          var pel = document.createElement('div');
          pel.className = 'stat-box mission-done';
          pel.innerHTML = '<b>🎟 +' + passGain.gained + ' PASS XP</b><span>' +
            'Battle Pass Tier ' + passGain.afterTier + ' / 20' +
            (passGain.claimable.length
              ? ' · ' + passGain.claimable.length + ' reward(s) ready to claim in lobby'
              : ' · keep playing to climb') + '</span>';
          pbox.appendChild(pel);
        }
      }
      submitLeaderboard();
    },
    onRestart: function () {
      if (currentMode === 'multiplayer') {
        // Server keeps scores/health, so a fresh match starts from the room.
        $('gameWrap').classList.add('hidden');
        $('lobby').classList.remove('hidden');
        bgRunning = true; animateBg(); showPanel('multiplayer');
        mpStatus('Back in the room. Press START MATCH, or vote REMATCH on the end screen next time.', 'ok');
      } else startMatch(currentMode);
    },
    onRematch: function () { mpSend({ type: 'rematch' }); },
    onRadio: function (id) { mpSend({ type: 'radio', radio: id }); },
    onHeal: function (kind) { mpSend({ type: 'heal', kind: kind }); },
    onQuit: function () {
      $('gameWrap').classList.add('hidden');
      $('lobby').classList.remove('hidden');
      bgRunning = true; animateBg(); renderProfile(); renderMissions(); renderBattlePass(); renderClan(); renderAchievements();
    }
  });


  /* ---------- v1.3 public share / invite / online count ---------- */
  var GAME_URL = (location.protocol === 'http:' || location.protocol === 'https:')
    ? location.origin + '/' : 'https://void-strikes-1.onrender.com/';
  var SHARE_TEXT = '🔥 VOID STRIKES X — free 3D shooter in your browser! Battle Royale, online rooms, 9 operators. NO MERCY. NO LIMITS. ONLY SURVIVAL. Play: ' + GAME_URL;
  function copyText(text, btn, doneLabel) {
    function done() {
      if (!btn) return;
      var old = btn.textContent; btn.textContent = doneLabel || 'COPIED ✓';
      setTimeout(function () { btn.textContent = old; }, 1800);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(); });
    } else fallbackCopy();
    function fallbackCopy() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta); done();
    }
  }
  function whatsappShare(text) {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-share]'), function (btn) {
    btn.addEventListener('click', function () {
      window.VSAudio.unlock(); window.VSAudio.click();
      var kind = btn.getAttribute('data-share');
      if (kind === 'copy') copyText(GAME_URL, btn, 'LINK COPIED ✓');
      else if (kind === 'whatsapp') whatsappShare(SHARE_TEXT);
      else if (navigator.share) {
        navigator.share({ title: 'VOID STRIKES X', text: SHARE_TEXT, url: GAME_URL }).catch(function () {});
      } else copyText(SHARE_TEXT, btn, 'COPIED — PASTE ANYWHERE ✓');
    });
  });
  function inviteLink() { return mp.code ? GAME_URL + '?room=' + mp.code : GAME_URL; }
  $('mpInviteCopyBtn').addEventListener('click', function () {
    if (mp.code) copyText(inviteLink(), this, 'INVITE LINK COPIED ✓');
  });
  $('mpInviteWaBtn').addEventListener('click', function () {
    if (!mp.code) return;
    whatsappShare('⚔ Join my VOID STRIKES X room ' + mp.code + '! Tap to join instantly: ' + inviteLink());
  });
  function pollOnlineCount() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    fetch('/health').then(function (r) { return r.json(); }).then(function (h) {
      var label = h.players + (h.players === 1 ? ' PLAYER' : ' PLAYERS') + ' ONLINE NOW' +
        (h.rooms ? ' · ' + h.rooms + (h.rooms === 1 ? ' ROOM' : ' ROOMS') : '');
      Array.prototype.forEach.call(document.querySelectorAll('.online-count'), function (el) {
        el.textContent = label;
        el.parentElement.classList.remove('hidden');
      });
    }).catch(function () { /* count is a bonus; never break the lobby */ });
  }
  pollOnlineCount();
  setInterval(pollOnlineCount, 15000);

  /* ---------- Phase 9 visitor counter + public stats ---------- */
  function renderVisitStats(st) {
    var el = $('visitCount'); if (!el || !st) return;
    el.textContent = st.visitsTotal.toLocaleString() + ' VISITS · ' +
      st.visitsToday.toLocaleString() + ' TODAY · PEAK ' + st.peakPlayers + ' PLAYERS';
    $('visitPill').classList.remove('hidden');
  }
  function fetchStats() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    fetch('/stats', { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(renderVisitStats).catch(function () {});
  }
  (function countVisit() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    try {
      var deviceId = localStorage.getItem('vsxDeviceId');
      if (!deviceId) {
        deviceId = 'vsx-' + Math.random().toString(36).slice(2) +
          Date.now().toString(36) + Math.random().toString(36).slice(2);
        localStorage.setItem('vsxDeviceId', deviceId);
      }
      if (sessionStorage.getItem('vsxVisitSent')) { fetchStats(); return; }
      sessionStorage.setItem('vsxVisitSent', '1');
      fetch('/visit?id=' + encodeURIComponent(deviceId), { method: 'POST' })
        .then(function () { fetchStats(); })
        .catch(function () { fetchStats(); });
    } catch (e) { fetchStats(); }
  })();
  setInterval(fetchStats, 60000);

  /* ---------- v1.4.1 PWA: install button + service worker ---------- */
  var deferredInstallPrompt = null;
  var CHROME_INTENT = 'intent://void-strikes-1.onrender.com/#Intent;scheme=https;package=com.android.chrome;end';
  function uaInfo() {
    var ua = navigator.userAgent || '';
    return {
      ua: ua,
      android: /Android/i.test(ua),
      ios: /iPad|iPhone|iPod/.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
      samsung: /SamsungBrowser/i.test(ua),
      // In-app webviews (WhatsApp / Instagram / Facebook / generic Android WebView)
      // can NEVER install a PWA — the user must open the game in Chrome.
      inApp: /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|MicroMessenger|; wv\)/i.test(ua)
    };
  }
  function isInstalledApp() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) ||
      window.navigator.standalone === true;
  }
  /* Free Fire-style landscape: in the installed app, lock to landscape on the
     first tap and at match start (Android Chrome installed PWAs support
     screen.orientation.lock; errors are swallowed everywhere else). */
  var landscapeLocked = false;
  var rotateHintDismissed = false;
  function lockLandscape() {
    if (landscapeLocked) return;
    if (!isInstalledApp() && !document.fullscreenElement) return;
    try {
      if (screen.orientation && screen.orientation.lock) {
        var p = screen.orientation.lock('landscape');
        if (p && p.then) p.then(function () { landscapeLocked = true; updateRotateHint(); })
          .catch(function () { /* portrait hint covers this case */ });
      }
    } catch (e) { /* unsupported — rotate hint covers it */ }
  }
  function isPortrait() { return window.innerHeight > window.innerWidth; }
  function updateRotateHint() {
    var hint = document.getElementById('rotateHint');
    if (!hint) return;
    var show = isInstalledApp() && isPortrait() && !rotateHintDismissed;
    hint.classList.toggle('hidden', !show);
  }
  (function buildRotateHint() {
    var hint = document.createElement('div');
    hint.id = 'rotateHint';
    hint.className = 'rotate-hint hidden';
    hint.innerHTML = '<img src="/icons/icon-192.png" alt="VOID STRIKES X" width="96" height="96">' +
      '<div class="rotate-phone">📱</div>' +
      '<h2>ROTATE YOUR PHONE</h2>' +
      '<p>VOID STRIKES X plays in <b>landscape</b>, like a real battle game.</p>' +
      '<button type="button" class="rotate-dismiss">Continue in portrait</button>';
    document.body.appendChild(hint);
    hint.querySelector('.rotate-dismiss').addEventListener('click', function () {
      rotateHintDismissed = true; updateRotateHint();
    });
    window.addEventListener('resize', updateRotateHint);
    window.addEventListener('orientationchange', function () {
      rotateHintDismissed = false;
      setTimeout(updateRotateHint, 60);
    });
    document.addEventListener('pointerdown', lockLandscape);
    /* Installed app opens landscape directly via manifest orientation;
       also attempt the lock immediately on load (may need a gesture on
       some devices — failure is caught, rotate hint is the fallback). */
    lockLandscape();
    updateRotateHint();
  })();
  function refreshInstallButtons() {
    var hide = isInstalledApp();
    Array.prototype.forEach.call(document.querySelectorAll('.install-btn'), function (btn) {
      btn.classList.toggle('hidden', hide);
    });
  }
  function showInstallSteps(html) {
    $('installSteps').innerHTML = html;
    $('installModal').classList.remove('hidden');
  }
  function installInstructions() {
    var info = uaInfo();
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      return 'You are playing the one-file version. To install the app, open the live game on your phone:<br><br>' +
        '<a href="https://void-strikes-1.onrender.com/" target="_blank" rel="noopener">void-strikes-1.onrender.com</a><br><br>' +
        'Then tap <b>📱 INSTALL VOID STRIKES X APP</b> there.';
    }
    if (info.ios) {
      return 'On iPhone / iPad (Safari):<br>' +
        '1. Tap the <b>Share</b> button ⬆️ at the bottom of Safari.<br>' +
        '2. Scroll down and tap <b>Add to Home Screen</b>.<br>' +
        '3. Tap <b>Add</b> — VOID STRIKES X appears on your home screen like a real app.';
    }
    if (info.android && info.inApp) {
      return '⚠️ You opened the game <b>inside another app</b> (WhatsApp / Instagram / Facebook). ' +
        'Apps opened this way <b>cannot be installed</b>.<br><br>' +
        'Tap below to open VOID STRIKES X in <b>Chrome</b>, then tap <b>📱 INSTALL VOID STRIKES X APP</b>:' +
        '<br><br><a class="install-open-chrome" href="' + CHROME_INTENT + '">🌐 OPEN IN CHROME</a>' +
        '<br><br>Or copy this link and paste it in Chrome:<br><b>void-strikes-1.onrender.com</b>';
    }
    if (info.android && info.samsung) {
      return 'On Android (Samsung Internet):<br>' +
        '1. Tap the <b>☰ menu</b> at the bottom of Samsung Internet.<br>' +
        '2. Tap <b>Add page to</b> → <b>Home screen</b>.<br>' +
        '3. Tap <b>Add</b> — VOID STRIKES X appears on your home screen like a real app.<br><br>' +
        'Tip: in <b>Chrome</b> you get a one-tap install:<br><br>' +
        '<a class="install-open-chrome" href="' + CHROME_INTENT + '">🌐 OPEN IN CHROME</a>';
    }
    if (info.android) {
      return 'On Android (Chrome):<br>' +
        '1. Tap the <b>⋮ menu</b> at the top-right of Chrome.<br>' +
        '2. Tap <b>Install app</b> (on some phones it says <b>Add to Home screen</b>).<br>' +
        '3. Tap <b>Install</b> — VOID STRIKES X appears on your home screen like a real app.<br><br>' +
        'No <b>Install app</b> option? Wait a few seconds on this page, reload once, ' +
        'then check the ⋮ menu again. Make sure you opened the link in <b>Chrome</b>, ' +
        'not inside WhatsApp / Instagram.';
    }
    return 'On Android (Chrome): tap the <b>⋮ menu</b> → <b>Install app</b> → <b>Install</b>.<br><br>' +
      'On iPhone (Safari): <b>Share</b> ⬆️ → <b>Add to Home Screen</b>.<br><br>' +
      'On PC Chrome/Edge: click the <b>install icon</b> in the address bar.';
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    refreshInstallButtons();
  });
  window.addEventListener('appinstalled', function () {
    deferredInstallPrompt = null;
    refreshInstallButtons();
    var banner = document.getElementById('inAppBanner');
    if (banner) banner.remove();
  });
  Array.prototype.forEach.call(document.querySelectorAll('.install-btn'), function (btn) {
    btn.addEventListener('click', function () {
      window.VSAudio.unlock(); window.VSAudio.click();
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        deferredInstallPrompt.userChoice.then(function () { deferredInstallPrompt = null; })
          .catch(function () { deferredInstallPrompt = null; });
      } else {
        showInstallSteps(installInstructions());
      }
    });
  });
  $('installCloseBtn').addEventListener('click', function () {
    $('installModal').classList.add('hidden');
  });
  $('installModal').addEventListener('click', function (e) {
    if (e.target === this) this.classList.add('hidden');
  });
  refreshInstallButtons();
  /* In-app browser warning banner (Android WhatsApp/Instagram/Facebook webviews
     cannot install — point the user at Chrome). */
  (function () {
    var info = uaInfo();
    if (!info.android || !info.inApp || isInstalledApp()) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    try { if (sessionStorage.getItem('vsInAppBannerDismissed')) return; } catch (e) {}
    var banner = document.createElement('div');
    banner.id = 'inAppBanner';
    banner.className = 'inapp-banner';
    banner.innerHTML = '<span>📱 To <b>install the app</b>, open VOID STRIKES X in Chrome — ' +
      'this in-app browser cannot install apps.</span>' +
      '<a class="inapp-open" href="' + CHROME_INTENT + '">OPEN IN CHROME</a>' +
      '<button type="button" class="inapp-close" aria-label="Dismiss">✕</button>';
    document.body.appendChild(banner);
    banner.querySelector('.inapp-close').addEventListener('click', function () {
      banner.remove();
      try { sessionStorage.setItem('vsInAppBannerDismissed', '1'); } catch (e) {}
    });
  })();
  /* Fallback registration (the head script registers immediately; this is a
     no-op duplicate that returns the same registration). */
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' ||
       location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(function () { /* install is a bonus; never break the game */ });
  }


  /* ---------- Phase 6 Battle Pass Season 1 ---------- */
  function renderBattlePass() {
    if (!window.VSBattlePass || !$('passGrid')) return;
    var pass = window.VSBattlePass.ensure(profile);
    var tier = window.VSBattlePass.tierFor(pass.xp);
    var claimable = window.VSBattlePass.claimable(profile);
    var inTier = tier >= 20 ? 100 : pass.xp - tier * window.VSBattlePass.XP_PER_TIER;
    if ($('passTierLabel')) $('passTierLabel').textContent = 'TIER ' + tier + ' / 20';
    if ($('passFill')) $('passFill').style.width = inTier + '%';
    if ($('passXpLabel')) $('passXpLabel').textContent = tier >= 20
      ? pass.xp + ' XP · MAX TIER'
      : inTier + ' / 100 XP to Tier ' + (tier + 1) + ' · ' + pass.xp + ' XP total';
    if ($('passClaimable')) $('passClaimable').textContent = claimable.length
      ? '🎁 ' + claimable.length + ' PASS REWARD' + (claimable.length > 1 ? 'S' : '') + ' READY' : '';
    $('passGrid').innerHTML = window.VSBattlePass.REWARDS.map(function (r) {
      var claimed = pass.claimed.indexOf(r.tier) >= 0;
      var ready = !claimed && r.tier <= tier;
      var btn = claimed
        ? '<button class="btn-mini pass-claim" disabled>✓ CLAIMED</button>'
        : ready
          ? '<button class="btn-mini pass-claim ready" data-pass-tier="' + r.tier + '">CLAIM</button>'
          : '<button class="btn-mini pass-claim" disabled>🔒 ' + (r.tier * 100) + ' XP</button>';
      return '<div class="pass-card' + (ready ? ' ready' : claimed ? ' claimed' : ' locked') + '">' +
        '<div class="pass-tier">TIER ' + r.tier + '</div>' +
        '<div class="pass-reward">' + r.label + '</div>' + btn + '</div>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-pass-tier]'), function (btn) {
      btn.onclick = function () {
        var reward = window.VSBattlePass.claim(profile,
          Number(btn.getAttribute('data-pass-tier')));
        if (!reward) { renderBattlePass(); return; }
        saveProfile(); renderProfile(); renderBattlePass(); renderCards();
        window.VSAudio.unlock(); window.VSAudio.uiConfirm();
        var msg = $('passMsg');
        if (msg) msg.textContent = '🎟 Claimed Tier ' + reward.tier + ': ' + reward.label +
          '. Balance: 🪙' + profile.coins +
          (reward.title ? ' · Title equipped: ' + reward.title : '') +
          (reward.skin ? ' · Skin unlocked in ARMORY / Customize' : '') +
          (reward.emote ? ' · Emote unlocked in Operators → Customize → EMOTE' : '');
      };
    });
  }

  /* ---------- Phase 5 daily / weekly missions ---------- */
  function escapeHtmlMission(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function renderMissions() {
    if (!window.VSMissions) return;
    var m = window.VSMissions.ensure(profile);
    var claimable = 0;
    ['daily', 'weekly'].forEach(function (scope) {
      var grid = $(scope === 'daily' ? 'missionDaily' : 'missionWeekly');
      if (!grid) return;
      grid.innerHTML = window.VSMissions.DEFS[scope].map(function (def) {
        var e = m[scope][def.id];
        var done = e.progress >= def.target;
        if (done && !e.claimed) claimable++;
        var pct = Math.round(e.progress / def.target * 100);
        var btn = e.claimed
          ? '<button class="btn-mini mission-claim" disabled>✓ CLAIMED</button>'
          : done
            ? '<button class="btn-mini mission-claim ready" data-claim-scope="' + scope +
              '" data-claim-id="' + def.id + '">CLAIM 🪙' + def.coins + ' +' + def.rp + ' RP</button>'
            : '<button class="btn-mini mission-claim" disabled>🪙' + def.coins + ' +' + def.rp + ' RP</button>';
        return '<div class="mission-card' + (done && !e.claimed ? ' complete' : '') +
          (e.claimed ? ' claimed' : '') + '">' +
          '<div class="mission-name">' + def.icon + ' ' + escapeHtmlMission(def.name) + '</div>' +
          '<div class="mission-bar"><div style="width:' + pct + '%"></div></div>' +
          '<div class="mission-meta"><span>' + e.progress + ' / ' + def.target +
          (def.unit || '') + '</span>' + btn + '</div></div>';
      }).join('');
    });
    var dd = $('missionDailyDate'); if (dd) dd.textContent = '· ' + m.dailyKey;
    var wd = $('missionWeeklyDate'); if (wd) wd.textContent = '· week of ' + m.weeklyKey;
    var cb = $('missionClaimable');
    if (cb) cb.textContent = claimable ? '🎁 ' + claimable + ' REWARD' + (claimable > 1 ? 'S' : '') + ' READY' : '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-claim-id]'), function (btn) {
      btn.onclick = function () {
        var reward = window.VSMissions.claim(profile,
          btn.getAttribute('data-claim-scope'), btn.getAttribute('data-claim-id'));
        if (!reward) { renderMissions(); return; }
        var scope = btn.getAttribute('data-claim-scope');
        var pg = window.VSBattlePass
          ? window.VSBattlePass.addXp(profile, scope === 'weekly' ? 60 : 25) : null;
        saveProfile(); renderProfile(); renderMissions(); renderBattlePass(); renderClan();
        window.VSAudio.unlock(); window.VSAudio.uiConfirm();
        var msg = $('missionMsg');
        if (msg) msg.textContent = '🎁 Claimed ' + reward.name + ' — +🪙' +
          reward.coins + ' coins, +' + reward.rp + ' RP' +
          (pg ? ', +🎟' + pg.gained + ' Pass XP (Tier ' + pg.afterTier + ')' : '') +
          '. Balance: 🪙' +
          profile.coins + ' · ' + profile.rp + ' RP (' + rank().name + ').';
        submitLeaderboard();
      };
    });
  }

  /* ---------- Phase 8 achievements (device-local, 20) ---------- */
  function achievementToast(def) {
    var el = $('achievementToast');
    if (!el) return;
    el.innerHTML = '<span class="ach-toast-icon">' + def.icon + '</span>' +
      '<span><b>ACHIEVEMENT UNLOCKED</b><br>' + escapeHtml(def.name) +
      ' · +🪙' + def.coins + '</span>';
    el.classList.remove('hidden');
    el.classList.add('show');
    if (window.VSAudio.uiConfirm) { window.VSAudio.unlock(); window.VSAudio.uiConfirm(); }
    clearTimeout(achievementToast._t);
    achievementToast._t = setTimeout(function () {
      el.classList.remove('show'); el.classList.add('hidden');
    }, 3400);
  }
  function renderAchievements() {
    if (!window.VSAchievements || !$('achievementGrid')) return;
    var rows = window.VSAchievements.progress(profile);
    var done = rows.filter(function (r) { return r.unlocked; }).length;
    var count = $('achievementCount');
    if (count) count.textContent = '🏅 ' + done + ' / ' + rows.length + ' UNLOCKED';
    $('achievementGrid').innerHTML = rows.map(function (r) {
      return '<div class="ach-card' + (r.unlocked ? ' unlocked' : '') + '">' +
        '<div class="ach-icon">' + r.def.icon + '</div>' +
        '<div class="ach-name">' + escapeHtml(r.def.name) +
        (r.unlocked ? ' ✓' : '') + '</div>' +
        '<div class="ach-desc">' + escapeHtml(r.def.desc) + '</div>' +
        '<div class="ach-bar"><div style="width:' + r.pct + '%"></div></div>' +
        '<div class="ach-meta"><span>' + r.value + ' / ' + r.target + '</span>' +
        '<span>🪙' + r.def.coins + '</span></div></div>';
    }).join('');
  }
  /* Retroactive: profile totals earned before Phase 8 count too. */
  function checkAchievementsRetro() {
    if (!window.VSAchievements) return;
    var unlocked = window.VSAchievements.applyResult(profile, {});
    if (unlocked.length) {
      saveProfile(); renderProfile();
      unlocked.forEach(function (d, i) {
        setTimeout(function () { achievementToast(d); }, 900 + i * 2600);
      });
    }
    renderAchievements();
  }

  /* ---------- Phase 7 clan / friends lite (device-local) ---------- */
  function renderClan() {
    if (!window.VSClan || !$('clanTitle')) return;
    var clan = window.VSClan.ensure(profile);
    var lvl = window.VSClan.levelFor(clan.xp);
    $('clanTitle').innerHTML = clan.tag || clan.name
      ? '<span style="color:' + clan.color + '">[' + escapeHtml(clan.tag || 'VOID') +
        ']</span> ' + escapeHtml(clan.name || 'VOID CLAN')
      : 'NO CLAN YET';
    $('clanLevelLabel').textContent = clan.tag || clan.name ? '🛡 CLAN LV ' + lvl.level : '';
    $('clanXpLabel').textContent = clan.xp + ' CLAN XP';
    $('clanFill').style.width = lvl.pct + '%';
    $('clanFill').style.background = clan.color;
    $('clanNextLabel').textContent = lvl.nextNeed
      ? lvl.intoLevel + ' / ' + lvl.nextNeed + ' to Lv ' + (lvl.level + 1) : 'MAX LEVEL';
    if (document.activeElement !== $('clanTagInput')) $('clanTagInput').value = clan.tag;
    if (document.activeElement !== $('clanNameInput')) $('clanNameInput').value = clan.name;
    var sel = $('clanColorInput');
    if (sel && !sel.children.length) {
      sel.innerHTML = window.VSClan.COLORS.map(function (c) {
        return '<option value="' + c + '" style="color:' + c + '">■ ' + c + '</option>';
      }).join('');
    }
    if (sel) sel.value = clan.color;
    $('myFriendCode').value = window.VSClan.friendCodeFor(profile.name);
    var list = $('friendList');
    list.innerHTML = profile.friends.length ? profile.friends.map(function (f) {
      return '<li>' + (f.tag ? '<span style="color:' + clan.color + '">[' +
        escapeHtml(f.tag) + ']</span> ' : '') + escapeHtml(f.name) +
        ' <span class="friend-code">' + escapeHtml(f.code) + '</span>' +
        '<button type="button" data-friend-remove="' + escapeHtml(f.code) + '">REMOVE</button></li>';
    }).join('') : '<li class="friend-empty">No friends yet — add a name or VOID- code above.</li>';
    Array.prototype.forEach.call(list.querySelectorAll('[data-friend-remove]'), function (el) {
      el.addEventListener('click', function () {
        window.VSClan.removeFriend(profile, el.getAttribute('data-friend-remove'));
        saveProfile(); renderClan();
        $('clanMsg').textContent = 'Friend removed (this device only).';
      });
    });
  }
  if ($('clanSaveBtn')) $('clanSaveBtn').addEventListener('click', function () {
    var clan = window.VSClan.ensure(profile);
    clan.tag = window.VSClan.cleanTag($('clanTagInput').value);
    clan.name = window.VSClan.cleanName($('clanNameInput').value);
    clan.color = $('clanColorInput').value;
    window.VSClan.ensure(profile);
    saveProfile(); renderProfile(); renderClan(); submitLeaderboard();
    window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    $('clanMsg').textContent = clan.tag
      ? '🛡 Clan saved: ' + displayName() + ' — tag now shows in lobby, nameplate + leaderboard.'
      : 'Clan cleared. Add a tag (1–5 letters/numbers) to show it in game.';
  });
  if ($('friendAddBtn')) $('friendAddBtn').addEventListener('click', function () {
    var friend = window.VSClan.addFriend(profile, $('friendInput').value);
    if (!friend) {
      $('clanMsg').textContent = 'Enter a friend name, [TAG] name, or VOID-XXXXX code.';
      return;
    }
    $('friendInput').value = '';
    saveProfile(); renderClan();
    window.VSAudio.unlock(); window.VSAudio.uiConfirm();
    $('clanMsg').textContent = '👥 Friend saved on this device: ' + friend.name +
      ' (' + friend.code + '). Invite them with the game link + room code.';
  });
  if ($('friendInput')) $('friendInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') $('friendAddBtn').click();
  });
  if ($('copyFriendCodeBtn')) $('copyFriendCodeBtn').addEventListener('click', function () {
    copyText(window.VSClan.friendCodeFor(profile.name), $('copyFriendCodeBtn'), 'COPIED ✓');
  });

  /* ---------- Phase 3 ranked result + leaderboard ---------- */
  function showRpResult(change, result) {
    var box = $('endStats'); if (!box) return;
    var tier = change.tierAfter;
    var el = document.createElement('div');
    el.className = 'stat-box rp-result';
    el.style.borderTopColor = tier.color;
    var placeTxt = result.mode === 'br' && result.placement
      ? ' · #' + result.placement + ' PLACEMENT' : '';
    el.innerHTML = '<b id="rpDeltaCount">+0 RP</b><span>' + tier.icon + ' ' +
      tier.name.toUpperCase() + placeTxt + ' · ' + window.VSRanked.SEASON + '</span>' +
      '<div class="rp-total" id="rpTotalCount">' + change.before + ' RP</div>';
    box.appendChild(el);
    var deltaEl = $('rpDeltaCount'), totalEl = $('rpTotalCount');
    var t0 = performance.now(), dur = 1100;
    (function tick(now) {
      var t = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - t, 3);
      var d = Math.round(change.delta * ease);
      if (deltaEl) deltaEl.textContent = (d >= 0 ? '+' : '') + d + ' RP';
      if (totalEl) totalEl.textContent = Math.round(change.before + change.delta * ease) + ' RP';
      if (t < 1) requestAnimationFrame(tick);
    })(t0);
  }
  function renderLeaderboard(data) {
    var list = $('leaderboardList'); if (!list) return;
    var entries = (data && data.entries) || [];
    var myName = (profile.name || 'PLAYER').toUpperCase();
    var mine = null;
    entries.forEach(function (e) { if (String(e.name).toUpperCase() === myName) mine = e; });
    if (!entries.length) {
      list.innerHTML = '<li class="lb-empty">No ranked players yet — finish a match to claim #1.</li>';
    } else {
      list.innerHTML = entries.slice(0, 10).map(function (e) {
        var t = window.VSRanked.tierFor(e.rp);
        var isMe = String(e.name).toUpperCase() === myName;
        return '<li' + (isMe ? ' class="lb-me"' : '') + '><span class="lb-rank">#' + e.rank +
          '</span>' + (e.clanTag ? '<span class="lb-clan" style="color:' +
            escapeHtml(e.clanColor || '#ff2a1f') + '">[' + escapeHtml(e.clanTag) + ']</span>' : '') +
          '<span class="lb-name">' + escapeHtml(e.name) + (isMe ? ' (YOU)' : '') +
          (e.clanLevel ? ' · 🛡Lv' + e.clanLevel : '') +
          '</span><span class="lb-tier" style="color:' + t.color + '">' + t.icon + ' ' + t.name +
          '</span><span class="lb-rp">' + e.rp + ' RP</span><span class="lb-kw">' +
          e.kills + ' kills · ' + e.wins + ' wins</span></li>';
      }).join('');
    }
    var yr = $('leaderboardYourRank');
    if (yr) yr.textContent = mine
      ? 'YOUR RANK #' + mine.rank + ' · ' + rank().icon + ' ' + rank().name + ' · ' + profile.rp + ' RP'
      : 'YOUR RANK — unranked on this server · ' + rank().icon + ' ' + rank().name + ' · ' +
        profile.rp + ' RP (finish a match to appear)';
    var note = $('leaderboardNote');
    if (note && data && data.note) note.textContent = data.note;
  }
  function fetchLeaderboard() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      renderLeaderboard({ entries: [] });
      return;
    }
    fetch('/leaderboard?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(renderLeaderboard)
      .catch(function () {
        var list = $('leaderboardList');
        if (list) list.innerHTML = '<li class="lb-empty">Leaderboard server unreachable — single-player RP still saves on this device.</li>';
      });
  }
  function submitLeaderboard() {
    if (settings.submitLeaderboard === false) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var clanNow = window.VSClan ? window.VSClan.ensure(profile) : {};
    var payload = { type: 'submit_result', name: profile.name, rp: profile.rp || 0,
                    kills: profile.kills || 0, wins: profile.wins || 0,
                    clanTag: clanNow.tag || '', clanName: clanNow.name || '',
                    clanColor: clanNow.color || '#ff2a1f',
                    clanLevel: window.VSClan ? window.VSClan.levelFor(clanNow.xp).level : 1 };
    if (mp.ws && mp.ws.readyState === 1) { mpSend(payload); return; }
    /* brief standalone connection when not in a room */
    try {
      var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      var ws = new WebSocket(proto + '//' + location.host + '/ws');
      var done = false;
      var finish = function () { if (!done) { done = true; try { ws.close(); } catch (e) {} } };
      ws.onopen = function () { ws.send(JSON.stringify(payload)); };
      ws.onmessage = function (ev) {
        try { var m = JSON.parse(ev.data); if (m.type === 'leaderboard') renderLeaderboard(m); } catch (e) {}
        finish();
      };
      ws.onerror = finish;
      setTimeout(finish, 5000);
    } catch (e) { /* RP is already saved locally */ }
  }
  if ($('leaderboardRefresh')) $('leaderboardRefresh').addEventListener('click', function () {
    window.VSAudio.unlock(); window.VSAudio.click(); fetchLeaderboard();
  });

  /* ---------- multiplayer client ---------- */
  var mp = { ws: null, code: null, myId: null, players: new Map(), rttMs: 0, pingTimer: null,
             roomMode: 'ffa', myTeam: null, teamScores: [0, 0], chatChannel: 'all', zone: null };
  function mpStatus(text, cls) {
    var el = $('mpStatus'); el.textContent = text;
    el.className = 'mp-status' + (cls ? ' ' + cls : '');
  }
  function mpSend(obj) {
    if (mp.ws && mp.ws.readyState === 1) mp.ws.send(JSON.stringify(obj));
  }
  function nameOf(id) {
    if (id === mp.myId) return displayName();
    var p = mp.players.get(id);
    return p ? p.name : 'PLAYER';
  }
  function renderMpPlayers() {
    $('mpPlayers').innerHTML = Array.from(mp.players.values()).map(function (p) {
      var team = (mp.roomMode !== 'ffa' && mp.roomMode !== 'br' && p.team != null)
        ? ' · <span class="team-tag team-' + (p.team % 2) + '">' +
          (p.team === mp.myTeam ? '◆ YOUR DUO' : 'DUO ' + (p.team + 1)) + '</span>' : '';
      return '<li>' + escapeHtml(p.name) + (p.id === mp.myId ? ' (YOU)' : '') +
             ' · ' + window.VSCharacters.byId(p.character).name + team + '</li>';
    }).join('');
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function chatLine(from, text, channel) {
    var log = $('mpChatLog');
    var d = document.createElement('div');
    if (channel === 'team') d.className = 'chat-team';
    d.innerHTML = '<b>' + escapeHtml(from) + (channel === 'team' ? ' [TEAM]' : '') +
      ':</b> ' + escapeHtml(text);
    log.appendChild(d); log.scrollTop = log.scrollHeight;
  }
  function connectMp(firstMessage) {
    if (!location.host) {
      mpStatus('Online rooms need the game server. Run: python backend/server.py — then open http://localhost:8765', 'err');
      return;
    }
    if (mp.ws && mp.ws.readyState <= 1) { mpSend(firstMessage); return; }
    mpStatus('Connecting to VOID STRIKES X server…');
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    mp.ws = new WebSocket(proto + '//' + location.host + '/ws');
    mp.ws.onopen = function () {
      mpSend(firstMessage);
      clearInterval(mp.pingTimer);
      var ping = function () { mpSend({ type: 'ping', t: performance.now() }); };
      ping(); mp.pingTimer = setInterval(ping, 2000);
    };
    mp.ws.onclose = function () {
      clearInterval(mp.pingTimer); mp.pingTimer = null; mp.rttMs = 0;
      if (mp.code) mpStatus('Disconnected from room ' + mp.code + '.', 'err');
      mp.code = null; mp.myId = null; mp.players.clear();
      $('mpRoom').classList.add('hidden');
    };
    mp.ws.onerror = function () {
      mpStatus('Could not reach the server. Single-player modes still work.', 'err');
    };
    mp.ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      switch (msg.type) {
        case 'created': case 'joined':
          mp.code = msg.code; mp.myId = msg.playerId;
          if (msg.room) { mp.roomMode = msg.room.mode || 'ffa';
            mp.teamScores = msg.room.teamScores || [0, 0];
            mp.zone = msg.room.zone || null; }
          mp.myTeam = (msg.team != null ? msg.team : null);
          updateChatChannelBtn();
          mp.players = new Map(msg.players.map(function (p) { return [p.id, p]; }));
          $('mpRoomCode').textContent = msg.code;
          $('mpRoom').classList.remove('hidden');
          renderMpPlayers();
          mpStatus((msg.quick
              ? (msg.type === 'created' ? '⚡ Quick Match: new public room ' + msg.code + ' created — send the invite link so players can join!'
                                        : '⚡ Quick Match: joined public room ' + msg.code + '!')
              : (msg.type === 'created' ? 'Room created! Send friends the INVITE LINK below (or code ' + msg.code + ').'
                                        : 'Joined room ' + msg.code + '.')) +
            ' Press START MATCH when your squad is ready.' +
            ((mp.roomMode === 'br' || mp.roomMode === 'brduo')
              ? ' Online BR: parachute drop, server zone, no respawns — last ' +
                (mp.roomMode === 'brduo' ? 'team (friendly fire OFF)' : 'player') +
                ' wins. Loot is client-side.'
              : mp.roomMode !== 'ffa' ? ' You are on ' + (mp.myTeam === 0 ? 'TEAM 1 ◆' : 'TEAM 2 ◆') +
                ' — friendly fire is OFF, first team to 10 wins.' : ''), 'ok');
          $('mpRematchStatus').classList.add('hidden');
          chatLine('VOID', 'Welcome to room ' + msg.code + ' (' +
            (mp.roomMode === 'duo' ? 'DUO 2v2' : mp.roomMode === 'squad' ? 'SQUAD 4v4'
              : mp.roomMode === 'br' ? 'ONLINE BR SOLO' : mp.roomMode === 'brduo' ? 'ONLINE BR DUO'
              : 'FFA') + ')');
          break;
        case 'player_joined':
          mp.players.set(msg.player.id, msg.player); renderMpPlayers();
          chatLine('VOID', msg.player.name + ' joined the room');
          if (currentMode === 'multiplayer' && !$('gameWrap').classList.contains('hidden'))
            window.VSGame.remoteJoined(msg.player);
          break;
        case 'player_left': {
          var left = mp.players.get(msg.playerId);
          mp.players.delete(msg.playerId); renderMpPlayers();
          chatLine('VOID', (msg.name || 'PLAYER') + ' left the room');
          window.VSGame.remoteLeft(msg.playerId, msg.name);
          break;
        }
        case 'state': {
          var p = mp.players.get(msg.playerId);
          if (p) { p.x = msg.x; p.y = msg.y; p.z = msg.z; p.ry = msg.ry; p.act = msg.act; }
          window.VSGame.remoteState(msg.playerId, msg.x, msg.y, msg.z, msg.ry, msg.act);
          break;
        }
        case 'pong': {
          if (typeof msg.t === 'number') {
            var rtt = performance.now() - msg.t;
            mp.rttMs = mp.rttMs ? mp.rttMs * 0.7 + rtt * 0.3 : rtt;
            if (window.VSGame.setPing) window.VSGame.setPing(mp.rttMs);
          }
          break;
        }
        case 'shot_rejected':
          if (window.VSGame.shotRejected) window.VSGame.shotRejected(msg.reason, msg.rewindMs);
          break;
        case 'hit':
          window.VSGame.remoteHit(msg.targetId, msg.shooterId, msg.hp, mp.myId, msg.damage, msg.zone);
          break;
        case 'death':
          if (msg.room) { mp.teamScores = msg.room.teamScores || mp.teamScores;
            if (msg.room.zone) mp.zone = msg.room.zone; }
          window.VSGame.remoteDeath(msg.targetId, msg.killerId, msg.scores, mp.myId, nameOf, msg.room);
          break;
        case 'respawn':
          window.VSGame.remoteRespawn(msg.playerId, msg.x, msg.y, msg.z, msg.hp, mp.myId);
          break;
        case 'match_started':
          if (msg.room) { mp.roomMode = msg.room.mode || mp.roomMode;
            mp.teamScores = msg.room.teamScores || [0, 0];
            mp.zone = msg.room.zone || null; }
          if (Array.isArray(msg.players)) {
            var meNow = msg.players.filter(function (p) { return p.id === mp.myId; })[0];
            if (meNow) mp.myTeam = (meNow.team != null ? meNow.team : null);
          }
          if (Array.isArray(msg.players))
            mp.players = new Map(msg.players.map(function (p) { return [p.id, p]; }));
          renderMpPlayers();
          $('mpRematchStatus').classList.add('hidden');
          if (msg.rematch) chatLine('VOID', (mp.roomMode === 'br' || mp.roomMode === 'brduo')
            ? '⚔ REMATCH! New parachute drop, zone reset — last one standing again.'
            : '⚔ REMATCH! Scores reset, teams kept — first to 10 again.');
          startMatch('multiplayer');
          break;
        case 'match_over': {
          if (msg.room) mp.teamScores = msg.room.teamScores || mp.teamScores;
          var overTxt = (mp.roomMode === 'br' || mp.roomMode === 'brduo')
            ? '🏆 ' + nameOf(msg.winnerId) + ' wins Online BR' +
              (msg.placement ? ' — you placed #' + msg.placement : '') + '!'
            : msg.winnerTeam != null
            ? '🏆 ' + (msg.winnerTeam === mp.myTeam ? 'YOUR TEAM' : 'ENEMY TEAM') +
              ' wins ' + mp.teamScores[msg.winnerTeam] + '–' + mp.teamScores[1 - msg.winnerTeam] + '!'
            : '🏆 ' + nameOf(msg.winnerId) + ' wins the match!';
          chatLine('VOID', overTxt + ' Vote REMATCH on the end screen.');
          if (window.VSGame.remoteMatchOver) window.VSGame.remoteMatchOver(msg, mp.myId, nameOf);
          break;
        }
        case 'leaderboard':
          renderLeaderboard(msg);
          break;
        case 'rematch_status': {
          var txt = '⚔ REMATCH votes: ' + msg.votes + '/' + msg.total +
            (msg.names && msg.names.length ? ' (' + msg.names.join(', ') + ')' : '') +
            ' — starts when everyone votes.';
          var rs = $('rematchStatus'); rs.textContent = txt; rs.classList.remove('hidden');
          var ms = $('mpRematchStatus'); ms.textContent = txt; ms.classList.remove('hidden');
          break;
        }
        case 'chat':
          chatLine(msg.from, msg.text, msg.channel);
          break;
        case 'radio':
          chatLine(msg.from || 'TEAM', '📻 ' + msg.text, msg.team != null ? 'team' : 'all');
          if (window.VSGame.receiveRadio) window.VSGame.receiveRadio(msg);
          break;
        case 'zone':
          mp.zone = msg.zone || mp.zone;
          if (window.VSGame.setZone) window.VSGame.setZone(msg.zone, msg.alive);
          break;
        case 'heal':
          if (msg.playerId === mp.myId && window.VSGame.setHp)
            window.VSGame.setHp(msg.hp);
          break;
        case 'error':
          mpStatus(msg.message, 'err');
          break;
      }
    };
  }
  $('mpQuickBtn').addEventListener('click', function () {
    window.VSAudio.unlock(); window.VSAudio.click();
    mpStatus('⚡ Finding a public room…');
    connectMp({ type: 'quick_join', name: displayName(), character: profile.character, custom: customFor(profile.character) });
  });
  function renderMpModeButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-mp-mode]'), function (el) {
      el.classList.toggle('active', el.getAttribute('data-mp-mode') === profile.onlineMode);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-mp-mode]'), function (el) {
    el.addEventListener('click', function () {
      profile.onlineMode = el.getAttribute('data-mp-mode'); saveProfile();
      window.VSAudio.unlock(); window.VSAudio.click(); renderMpModeButtons();
    });
  });
  renderMpModeButtons();
  $('mpCreateBtn').addEventListener('click', function () {
    window.VSAudio.unlock();
    connectMp({ type: 'create', mode: profile.onlineMode || 'ffa',
      name: displayName(), character: profile.character, custom: customFor(profile.character) });
  });
  $('mpJoinBtn').addEventListener('click', function () {
    var code = $('mpCodeInput').value.trim().toUpperCase();
    if (code.length !== 6) { mpStatus('Enter the 6-character room code.', 'err'); return; }
    connectMp({ type: 'join', code: code, name: displayName(), character: profile.character, custom: customFor(profile.character) });
  });
  $('mpCodeInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') $('mpJoinBtn').click();
  });
  $('mpStartBtn').addEventListener('click', function () { mpSend({ type: 'start' }); });
  $('mpLeaveBtn').addEventListener('click', function () {
    if (mp.ws) mp.ws.close();
    mpStatus('Left the room. Create or join another one any time.');
  });
  $('mpCopyBtn').addEventListener('click', function () {
    if (!mp.code) return;
    if (navigator.clipboard) navigator.clipboard.writeText(mp.code);
    $('mpCopyBtn').textContent = 'COPIED ✓';
    setTimeout(function () { $('mpCopyBtn').textContent = 'COPY'; }, 1600);
  });
  function updateChatChannelBtn() {
    var btn = $('mpChatChannel'); if (!btn) return;
    var teamRoom = mp.roomMode && mp.roomMode !== 'ffa' && mp.roomMode !== 'br';
    if (!teamRoom) mp.chatChannel = 'all';
    btn.textContent = mp.chatChannel === 'team' ? '◆ TEAM' : 'ALL';
    btn.classList.toggle('active', mp.chatChannel === 'team');
    btn.title = teamRoom ? 'Toggle team / all chat' : 'Team chat opens in Duo/Squad/BR Duo rooms';
  }
  if ($('mpChatChannel')) $('mpChatChannel').addEventListener('click', function () {
    if (!mp.roomMode || mp.roomMode === 'ffa' || mp.roomMode === 'br') {
      chatLine('VOID', 'Team chat is for Duo/Squad/BR Duo rooms — this room is all chat.');
      return;
    }
    mp.chatChannel = mp.chatChannel === 'team' ? 'all' : 'team';
    updateChatChannelBtn();
  });
  updateChatChannelBtn();
  function sendChat() {
    var v = $('mpChatInput').value.trim();
    if (!v) return;
    mpSend({ type: 'chat', text: v, channel: mp.chatChannel || 'all' });
    $('mpChatInput').value = '';
  }
  $('mpChatSend').addEventListener('click', sendChat);
  $('mpChatInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendChat(); });


  /* ---------- character selection screen (v1.2 redesign) ---------- */
  var viewIndex = Math.max(0, CHARACTERS.findIndex(function (c) { return c.id === profile.character; }));
  var customTab = 'outfit';
  var previewActive = false;
  var preview = { renderer: null, scene: null, camera: null, rig: null, glb: null,
                  rotY: 0, rotVel: 0, swayAmp: 0, dist: 4.05, distTarget: 4.05, anim: 'idle',
                  token: 0, last: 0, ring: null, ring2: null, ticks: null,
                  particles: null, smoke: null, lastInteract: 0, enterT: 1, dragging: false };
  function viewed() { return CHARACTERS[viewIndex]; }
  function isUnlocked(id) { return profile.unlocked.indexOf(id) >= 0; }
  function previewPixelRatio() {
    var g = settings.graphics || 'auto';
    var cap = g === 'low' ? 0.85 : g === 'high' ? 1.75 : g === 'medium' ? 1.25 : 1.0;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  function initPreview() {
    if (preview.renderer || typeof THREE === 'undefined') return;
    var canvas = $('charCanvas');
    preview.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !window.VSGame.isTouch(), alpha: true, powerPreference: 'high-performance' });
    preview.renderer.setPixelRatio(previewPixelRatio());
    preview.renderer.shadowMap.enabled = settings.graphics === 'high' && !window.VSGame.isTouch();
    preview.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    preview.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    preview.renderer.toneMappingExposure = 1.05; // v1.2.2 middle ground (0.82 was silhouette-dark)
    if ('outputColorSpace' in preview.renderer) preview.renderer.outputColorSpace = THREE.SRGBColorSpace;
    preview.scene = new THREE.Scene();
    preview.scene.background = null; // transparent: CSS deep-red stage glow shows through
    preview.renderer.setClearColor(0x000000, 0);
    preview.scene.fog = new THREE.Fog(0x0a0304, 10, 22);
    /* Framing (v1.2.1): operator is ~2.05m tall; fov 38 at dist 4.05
       shows 2*4.05*tan(19deg)=2.79m vertically, so the operator fills
       ~74% of the stage with head, boots and platform all in frame. */
    preview.camera = new THREE.PerspectiveCamera(38, 1.2, 0.1, 60);
    var sc = preview.scene;
    // cinematic red + white lighting
    sc.add(new THREE.HemisphereLight(0xdfe6f2, 0x2a1212, 0.55));
    var key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-3, 5.5, 4.5); // front-left: face lit
    key.castShadow = settings.graphics === 'high' && !window.VSGame.isTouch();
    key.shadow.mapSize.set(1024, 1024);
    sc.add(key);
    var spot = new THREE.SpotLight(0xffffff, 34, 18, 0.46, 0.65, 1.4);
    spot.position.set(0, 6.5, 3.2); sc.add(spot); sc.add(spot.target);
    spot.target.position.set(0, 0.9, 0);
    var rim = new THREE.PointLight(0xc40500, 14, 16); rim.position.set(-3, 2.8, -3.2); sc.add(rim);
    var rim2 = new THREE.PointLight(0xd81f14, 7, 13); rim2.position.set(3.2, 1.2, -2.4); sc.add(rim2);
    var fill = new THREE.PointLight(0xdfe8ff, 5.5, 14); fill.position.set(3.6, 1.6, 2.8); sc.add(fill);
    // (v1.2.1: visible spotlight cone mesh removed — it read as a grey
    // triangle and washed the scene; the SpotLight itself remains.)
    // layered platform: base, step, top, glowing rings, hologram ticks
    function disc(rTop, rBot, h, y, color, rough, metal) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 48),
        new THREE.MeshStandardMaterial({ color: color, roughness: rough, metalness: metal }));
      m.position.y = y; m.receiveShadow = true; sc.add(m); return m;
    }
    disc(1.55, 1.75, 0.10, -0.21, 0x111116, 0.5, 0.6);
    disc(1.28, 1.45, 0.10, -0.11, 0x17171d, 0.4, 0.65);
    disc(1.05, 1.18, 0.09, -0.025, 0x1e1e25, 0.32, 0.7);
    preview.ring = new THREE.Mesh(new THREE.TorusGeometry(1.10, 0.016, 10, 72),
      new THREE.MeshBasicMaterial({ color: 0xd10600 }));
    preview.ring.rotation.x = Math.PI / 2; preview.ring.position.y = 0.025; sc.add(preview.ring);
    preview.ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.012, 8, 72),
      new THREE.MeshBasicMaterial({ color: 0x8f0300, transparent: true, opacity: 0.8 }));
    preview.ring2.rotation.x = Math.PI / 2; preview.ring2.position.y = -0.055; sc.add(preview.ring2);
    preview.ticks = new THREE.Group();
    for (var ti = 0; ti < 28; ti++) {
      var ta = ti / 28 * Math.PI * 2;
      var tick = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.012, ti % 7 === 0 ? 0.16 : 0.08),
        new THREE.MeshBasicMaterial({ color: ti % 7 === 0 ? 0xd10600 : 0x6a6a76 }));
      tick.position.set(Math.sin(ta) * 1.26, -0.045, Math.cos(ta) * 1.26);
      tick.rotation.y = ta;
      preview.ticks.add(tick);
    }
    sc.add(preview.ticks);
    var shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.85, 36),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    shadowDisc.rotation.x = -Math.PI / 2; shadowDisc.position.y = 0.028; sc.add(shadowDisc);
    // background depth: layered panels + pillars BEHIND the operator only
    // (z <= -3.4; camera sits at z=+4.05, so nothing can block the view)
    var backPanel = new THREE.Mesh(new THREE.PlaneGeometry(11, 6.5),
      new THREE.MeshStandardMaterial({ color: 0x180608, roughness: 0.98, emissive: 0x1c0203, emissiveIntensity: 0.7 }));
    backPanel.position.set(0, 2.4, -4.6); sc.add(backPanel);
    [-1, 1].forEach(function (sd) {
      var side = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 6.5),
        new THREE.MeshStandardMaterial({ color: 0x120507, roughness: 0.98, emissive: 0x120203, emissiveIntensity: 0.6 }));
      side.position.set(sd * 4.6, 2.4, -3.2); side.rotation.y = sd * -0.65; sc.add(side);
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 5.2, 0.05),
        new THREE.MeshBasicMaterial({ color: 0x6e0300 }));
      strip.position.set(sd * 3.1, 2.3, -4.35); sc.add(strip);
    });
    for (var i = 0; i < 7; i++) {
      var px = (i - 3) * 1.55;
      var pil = new THREE.Mesh(new THREE.BoxGeometry(0.34, 5.2, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x1a1216, roughness: 0.95 }));
      pil.position.set(px, 2.35, -3.7 - Math.abs(i - 3) * 0.4); sc.add(pil);
      var tip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.38),
        new THREE.MeshBasicMaterial({ color: 0x8f0300 }));
      tip.position.copy(pil.position); tip.position.y = 5.0; sc.add(tip);
    }
    // ember particles + drifting smoke (cheap Points, preallocated)
    function makePoints(count, size, color, opacity, additive) {
      var pos = new Float32Array(count * 3), vel = new Float32Array(count * 3);
      for (var j = 0; j < count; j++) {
        pos[j * 3] = (Math.random() - 0.5) * 5.5;
        pos[j * 3 + 1] = Math.random() * 3.6 - 0.1;
        pos[j * 3 + 2] = -2.6 + Math.random() * 3.4;
        vel[j * 3] = (Math.random() - 0.5) * 0.05;
        vel[j * 3 + 1] = 0.10 + Math.random() * 0.22;
        vel[j * 3 + 2] = (Math.random() - 0.5) * 0.04;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var pts = new THREE.Points(geo, new THREE.PointsMaterial({
        size: size, color: color, transparent: true, opacity: opacity,
        depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
      pts.userData = { pos: pos, vel: vel, count: count };
      sc.add(pts);
      return pts;
    }
    var lowQ = settings.graphics !== 'high';
    preview.particles = makePoints(lowQ ? 90 : 220, 0.035, 0xff7a30, 0.85, true);
    preview.smoke = makePoints(lowQ ? 26 : 60, 0.55, 0x4a4a52, 0.038, false);
    // drag rotate with inertia / pinch + wheel zoom / flick to switch
    var pointers = new Map(), drag = null, pinchDist = 0;
    function interact() { preview.lastInteract = performance.now(); }
    canvas.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
      interact(); preview.dragging = true; preview.rotVel = 0;
      if (pointers.size === 1)
        drag = { x: e.clientX, t: performance.now(), moved: 0 };
      if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        drag = null;
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      interact();
      if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0)
          preview.distTarget = Math.max(3.0, Math.min(5.6, preview.distTarget * pinchDist / Math.max(30, d)));
        pinchDist = d;
        return;
      }
      if (!drag) return;
      var dx = e.clientX - drag.x;
      drag.moved += Math.abs(dx);
      preview.rotY += dx * 0.011;
      preview.rotVel = dx * 0.011 * 60; // rad/s, for inertia on release
      drag.x = e.clientX;
    });
    function endPointer(e) {
      pointers.delete(e.pointerId);
      interact();
      if (pointers.size === 0) {
        preview.dragging = false;
        if (drag && performance.now() - drag.t < 280 && drag.moved > 130) {
          preview.rotVel = 0;
          stepCharacter(e.clientX < canvas.getBoundingClientRect().left + canvas.clientWidth / 2 ? 1 : -1);
        }
        drag = null;
      }
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault(); interact();
      preview.distTarget = Math.max(3.0, Math.min(5.6,
        preview.distTarget + Math.sign(e.deltaY) * 0.32));
    }, { passive: false });
    interact();
    refreshPreviewModel();
    requestAnimationFrame(previewLoop);
  }
  function refreshPreviewModel() {
    if (!preview.scene) return;
    var ch = viewed();
    if (preview.rig) { preview.scene.remove(preview.rig.group); preview.rig = null; }
    if (preview.glb) { preview.scene.remove(preview.glb); preview.glb = null; }
    // lazy: only the viewed operator is built for the preview
    preview.rig = window.VSCharacters.build(ch.id, customFor(ch.id), profile.weapon);
    preview.baseScale = preview.rig.group.scale.x;
    preview.scene.add(preview.rig.group);
    preview.enterT = 0; // rotate/scale-in transition
    tryLoadGlb(ch.id, ++preview.token);
  }
  /* Optional GLB preview: a properly licensed models/<id>.glb on the
     server is lazy-loaded (only for the viewed operator) via GLTFLoader.
     Any failure silently keeps the procedural model. */
  function tryLoadGlb(id, token) {
    if (!window.VSGLTFLoader || !location.host) return;
    fetch('models/' + id + '.glb', { method: 'HEAD' }).then(function (r) {
      if (!r.ok || token !== preview.token) return;
      new window.VSGLTFLoader().load('models/' + id + '.glb', function (gltf) {
        if (token !== preview.token || viewed().id !== id) return;
        var obj = gltf.scene;
        var box = new THREE.Box3().setFromObject(obj);
        var size = box.getSize(new THREE.Vector3());
        var scale = size.y > 0 ? 2.05 / size.y : 1;
        obj.scale.setScalar(scale);
        obj.position.y = -box.min.y * scale;
        preview.glbBaseY = obj.position.y;
        if (preview.rig) { preview.scene.remove(preview.rig.group); preview.rig = null; }
        preview.glb = obj; preview.scene.add(obj);
        preview.enterT = 0;
      }, undefined, function () { /* keep procedural */ });
    }).catch(function () { /* keep procedural */ });
  }
  function updatePoints(pts, dt, riseScale) {
    if (!pts) return;
    var pos = pts.userData.pos, vel = pts.userData.vel, n = pts.userData.count;
    for (var j = 0; j < n; j++) {
      pos[j * 3] += vel[j * 3] * dt;
      pos[j * 3 + 1] += vel[j * 3 + 1] * riseScale * dt;
      pos[j * 3 + 2] += vel[j * 3 + 2] * dt;
      if (pos[j * 3 + 1] > 3.7) pos[j * 3 + 1] = -0.1;
      if (pos[j * 3] > 2.9) pos[j * 3] = -2.9; else if (pos[j * 3] < -2.9) pos[j * 3] = 2.9;
    }
    pts.geometry.attributes.position.needsUpdate = true;
  }
  function previewLoop(now) {
    requestAnimationFrame(previewLoop);
    if (!previewActive || !preview.renderer || $('lobby').classList.contains('hidden') ||
        !$('panel-characters').classList.contains('active')) {
      preview.last = now; return; // paused (incl. particles) while hidden
    }
    var dt = Math.min(0.05, (now - (preview.last || now)) / 1000 || 0.016);
    preview.last = now;
    var canvas = $('charCanvas');
    var w = canvas.clientWidth, h = canvas.clientHeight;
    var pr = previewPixelRatio();
    if (preview.renderer.getPixelRatio() !== pr) preview.renderer.setPixelRatio(pr);
    if (w && (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr))) {
      preview.renderer.setSize(w, h, false);
      preview.camera.aspect = w / h; preview.camera.updateProjectionMatrix();
    }
    var t = now / 1000;
    // rotation: drag 360 + inertia; after 5s idle, smooth +-25deg showcase
    // sway (full oscillation ~14s) around the front-facing angle instead of
    // continuous spin, so the operator is never caught side/back-on.
    if (!preview.dragging && Math.abs(preview.rotVel) > 0.02) {
      preview.rotY += preview.rotVel * dt;
      preview.rotVel *= Math.exp(-dt * 2.6);
    }
    var swayTarget = (!preview.dragging && preview.anim === 'idle' &&
                      now - preview.lastInteract > 5000) ? 1 : 0;
    preview.swayAmp += (swayTarget - preview.swayAmp) * (1 - Math.exp(-dt * 1.2));
    var sway = Math.sin(t * (Math.PI * 2 / 14)) * 0.436 * preview.swayAmp;
    preview.dist += (preview.distTarget - preview.dist) * (1 - Math.exp(-dt * 7));
    if (preview.ring) preview.ring.material.color.setHSL(0.0, 0.96, 0.35 + Math.sin(t * 3) * 0.045); // deep true red, not pink
    if (preview.ring2) preview.ring2.rotation.z = t * 0.25;
    if (preview.ticks) preview.ticks.rotation.y = -t * 0.12;
    updatePoints(preview.particles, dt, 1);
    updatePoints(preview.smoke, dt, 0.35);
    preview.enterT = Math.min(1, preview.enterT + dt * 2.4);
    var enter = 1 - Math.pow(1 - preview.enterT, 3);
    var model = preview.glb || (preview.rig && preview.rig.group);
    if (model) {
      model.rotation.y = preview.rotY + sway - (1 - enter) * 0.35;
      if (!preview.glb) model.scale.setScalar((preview.baseScale || 1) * (0.94 + enter * 0.06));
      else model.position.y = (preview.glbBaseY || 0) - (1 - enter) * 0.06;
    }
    if (preview.rig) {
      var opts = { state: preview.anim, aiming: preview.anim === 'shoot' };
      if (preview.anim === 'shoot') opts.recoil = Math.max(0, Math.sin(t * 9)) * 0.8;
      if (preview.anim === 'reload') opts.reloadT = (t % 1.7) / 1.7;
      if (preview.anim === 'emote') opts.emote = customFor(viewed().id).emote;
      if (preview.anim === 'defeat') opts.deadT = Math.min(1, (t % 3) / 1.1);
      else if (preview.rig.group.rotation.x !== 0) {
        preview.rig.group.rotation.x = 0; preview.rig.group.position.y = 0;
      }
      window.VSCharacters.animate(preview.rig, opts, dt);
    }
    preview.camera.position.set(0, 1.30, preview.dist);
    preview.camera.lookAt(0, 0.90, 0);
    preview.renderer.render(preview.scene, preview.camera);
  }
  function stepCharacter(dir) {
    viewIndex = (viewIndex + dir + CHARACTERS.length) % CHARACTERS.length;
    window.VSAudio.unlock(); window.VSAudio.click();
    renderCharacterScreen();
  }
  function statBars(ch) {
    var aimRating = Math.round(Math.max(20, Math.min(100, (1.18 - ch.aim) * 190)));
    var stealthRating = Math.round(Math.max(20, Math.min(100, (1.18 - ch.stealth) * 190)));
    var rows = [
      ['HEALTH', ch.hp + ' HP', ch.hp / 1.6],
      ['SPEED', Math.round(ch.speed * 100) + '%', ch.speed * 68],
      ['ARMOR', Math.round(ch.armor * 100) + '%', 18 + ch.armor * 420],
      ['AIM', aimRating, aimRating],
      ['STEALTH', stealthRating, stealthRating]
    ];
    return rows.map(function (r) {
      return '<div class="bar-row"><span>' + r[0] + '</span><div class="bar"><div style="width:' +
        Math.max(4, Math.min(100, r[2])) + '%"></div></div><span class="bar-val">' + r[1] + '</span></div>';
    }).join('');
  }
  function charMsg(text, err) {
    var el = $('charMsg'); el.textContent = text || '';
    el.className = 'char-msg' + (err ? ' err' : '');
  }
  function renderWeaponBox(ch) {
    var sig = ch.weapon || 'ar';
    var cur = profile.weapon;
    var info = WEAPON_INFO.filter(function (w) { return w.id === cur; })[0] || WEAPON_INFO[0];
    var g = window.VSGame.WEAPONS[cur];
    var sigName = window.VSGame.WEAPONS[sig].name;
    $('weaponSig').textContent = '★ ' + sigName;
    $('weaponName2').textContent = g.name + (cur === sig ? '  ★' : '');
    $('weaponStats').innerHTML =
      'DMG <b>' + g.damage + '</b> · MAG <b>' + g.mag + '</b> · ' +
      (g.auto ? 'FULL-AUTO' : 'SEMI-AUTO') + ' · RANGE <b>' + g.range + 'm</b><br>' +
      escapeHtml(info.desc) +
      (cur === sig ? '<br><b>Signature weapon equipped as your starter.</b>'
                   : '<br>Signature: <b>' + sigName + '</b> — tap it below to equip as starter.');
    $('weaponChips').innerHTML = WEAPON_INFO.map(function (w) {
      var wg = window.VSGame.WEAPONS[w.id];
      return '<button data-pweapon="' + w.id + '"' + (cur === w.id ? ' class="active"' : '') + '>' +
        wg.name.replace('VOID-', '') + (w.id === sig ? ' <span class="sig-dot">★</span>' : '') + '</button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-pweapon]'), function (el) {
      el.addEventListener('click', function () {
        profile.weapon = el.getAttribute('data-pweapon');
        saveProfile();
        window.VSAudio.unlock(); window.VSAudio.click();
        renderCards();           // keep Armory in sync
        renderWeaponBox(viewed());
        refreshPreviewModel();   // preview held weapon updates immediately
        charMsg(window.VSGame.WEAPONS[profile.weapon].name + ' set as starting weapon.');
      });
    });
  }
  function renderCharacterScreen() {
    if (!$('charName')) return;
    var ch = viewed(), unlocked = isUnlocked(ch.id), equipped = profile.character === ch.id;
    var panel = $('panel-characters');
    var rarity = window.VSCharacters.RARITIES[ch.rarity] || window.VSCharacters.RARITIES.RARE;
    panel.style.setProperty('--rarity', rarity.color);
    panel.style.setProperty('--rarity-glow', rarity.glow);
    $('coinCount').textContent = profile.coins;
    $('stageWatermark').textContent = ch.name;
    $('stageRarity').textContent = '◆ ' + ch.rarity;
    $('charRarity').textContent = '◆ ' + ch.rarity;
    var mst = masteryFor(ch.id), oLvl = operatorLevel(ch.id);
    $('charLevel').textContent = 'OPERATOR LVL ' + oLvl;
    $('charMastery').textContent = mst.matches + ' matches · ' + mst.kills + ' kills · ' +
      mst.wins + ' wins with ' + ch.name + ' · ' + (mst.xp % 300) + '/300 mastery XP to LVL ' + (oLvl + 1);
    $('masteryFill').style.width = ((mst.xp % 300) / 3) + '%';
    $('charRole').textContent = ch.role;
    $('charName').textContent = ch.name;
    $('charName').style.color = ch.css;
    $('charDesc').textContent = ch.bio || ch.desc;
    $('abilityName').textContent = ch.ability.name;
    $('abilityCd').textContent = 'Q · ' + ch.ability.cd + 's COOLDOWN';
    $('abilityDesc').textContent = ch.ability.desc;
    $('charBars').innerHTML = statBars(ch);
    renderWeaponBox(ch);
    var req = $('unlockReq');
    if (equipped) {
      req.textContent = '✓ EQUIPPED — ' + ch.name + ' deploys with you in every mode.';
      req.className = 'unlock-req ok';
    } else if (unlocked) {
      req.textContent = '✓ UNLOCKED — equip ' + ch.name + ' to deploy as them.';
      req.className = 'unlock-req ok';
    } else {
      req.textContent = '🔒 UNLOCK REQUIREMENT: 🪙 ' + ch.price + ' coins · You have 🪙 ' +
        profile.coins + ' · Account LVL ' + level() +
        (profile.coins >= ch.price ? ' · Ready to unlock!' :
          ' · Need 🪙 ' + (ch.price - profile.coins) + ' more (15/kill, 100/win, 30/loss)');
      req.className = 'unlock-req';
    }
    var equipBtn = $('charEquipBtn'), unlockBtn = $('charUnlockBtn');
    equipBtn.classList.toggle('hidden', !unlocked);
    unlockBtn.classList.toggle('hidden', unlocked);
    equipBtn.disabled = equipped;
    equipBtn.textContent = equipped ? '✓ EQUIPPED' : 'EQUIP ' + ch.name;
    unlockBtn.textContent = '🔓 UNLOCK — 🪙 ' + ch.price;
    unlockBtn.disabled = profile.coins < ch.price;
    $('charThumbs').innerHTML = CHARACTERS.map(function (c, i) {
      var state = profile.character === c.id ? '✓ EQUIPPED' :
        isUnlocked(c.id) ? 'UNLOCKED · LVL ' + operatorLevel(c.id) : '🔒 🪙 ' + c.price;
      var rc = (window.VSCharacters.RARITIES[c.rarity] || {}).color || '#4db8ff';
      return '<button class="char-thumb' + (i === viewIndex ? ' viewing' : '') +
        (profile.character === c.id ? ' equipped' : '') + (isUnlocked(c.id) ? '' : ' locked') +
        '" data-thumb="' + i + '" style="--rarity:' + rc + '">' +
        '<div class="thumb-fig">' + figureSvg(c.css) + '</div>' +
        '<div class="thumb-name" style="color:' + c.css + '">' + c.name + '</div>' +
        '<div class="thumb-role">' + c.role + '</div>' +
        '<div class="thumb-rarity">◆ ' + c.rarity + ' · ' +
          window.VSGame.WEAPONS[c.weapon || 'ar'].name.replace('VOID-', '') + '</div>' +
        '<div class="thumb-state">' + state + '</div></button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-thumb]'), function (el) {
      el.addEventListener('click', function () {
        viewIndex = Number(el.getAttribute('data-thumb'));
        window.VSAudio.unlock(); window.VSAudio.click();
        charMsg(''); renderCharacterScreen();
      });
    });
    // info panel swap transition
    var info = $('charInfo');
    info.classList.remove('swap'); void info.offsetWidth; info.classList.add('swap');
    preview.rotY = 0; preview.rotVel = 0; preview.swayAmp = 0;
    preview.lastInteract = performance.now(); // front view, sway after 5s
    renderCustomization();
    refreshPreviewModel();
  }
  var CUSTOM_TABS = [['outfit', 'OUTFIT'], ['mask', 'MASK'], ['helmet', 'HELMET'],
    ['gloves', 'GLOVES'], ['boots', 'BOOTS'], ['backpack', 'BACKPACK'],
    ['vest', 'VEST'], ['weaponSkin', 'WEAPON SKIN'], ['emote', 'EMOTE']];
  function swatchFor(tab, value) {
    var hex = null;
    if (tab === 'outfit' && value !== 'signature') hex = window.VSCharacters.OUTFITS[value].primary;
    if (tab === 'outfit' && value === 'signature') hex = window.VSCharacters.OUTFITS[viewed().outfit].primary;
    if (tab === 'weaponSkin') hex = window.VSCharacters.WEAPON_SKINS[value].accent;
    if (tab === 'gloves' || tab === 'boots') hex = window.VSCharacters.GEAR_COLORS[value].hex;
    if (hex == null) return '';
    return '<span class="swatch" style="background:#' + hex.toString(16).padStart(6, '0') + '"></span>';
  }
  function renderCustomization() {
    $('customTabs').innerHTML = CUSTOM_TABS.map(function (t) {
      return '<button data-tab="' + t[0] + '"' + (customTab === t[0] ? ' class="active"' : '') + '>' + t[1] + '</button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (el) {
      el.addEventListener('click', function () {
        customTab = el.getAttribute('data-tab');
        window.VSAudio.unlock(); window.VSAudio.click();
        renderCustomization();
      });
    });
    var ch = viewed(), custom = customFor(ch.id);
    $('customOptions').innerHTML = window.VSCharacters.OPTIONS[customTab].map(function (o) {
      var locked = customTab === 'weaponSkin' && !skinUnlocked(o[0]);
      var emoteLocked = customTab === 'emote' && o[0] === 'flex' &&
        !(profile.pass && profile.pass.emotes &&
          profile.pass.emotes.indexOf('flex') >= 0);
      var price = locked ? window.VSCharacters.WEAPON_SKINS[o[0]].price : 0;
      return '<button class="custom-opt' + (custom[customTab] === o[0] ? ' selected' : '') +
        '" data-opt="' + o[0] + '">' + swatchFor(customTab, o[0]) + o[1] +
        (locked ? ' 🔒🪙' + price : emoteLocked ? ' 🔒' : '') + '</button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-opt]'), function (el) {
      el.addEventListener('click', function () {
        if (customTab === 'weaponSkin' && !skinUnlocked(el.getAttribute('data-opt'))) {
          window.VSAudio.unlock(); window.VSAudio.click();
          charMsg('🔒 Locked skin — unlock it with coins in the ARMORY, or earn it in the Battle Pass.', true);
          return;
        }
        if (customTab === 'emote' && el.getAttribute('data-opt') === 'flex' &&
            !(profile.pass && profile.pass.emotes &&
              profile.pass.emotes.indexOf('flex') >= 0)) {
          window.VSAudio.unlock(); window.VSAudio.click();
          charMsg('🔒 VOID FLEX unlocks at Battle Pass Tier 7 (PLAY screen).', true);
          return;
        }
        var c = customFor(ch.id);
        c[customTab] = el.getAttribute('data-opt');
        profile.custom[ch.id] = c; saveProfile();
        window.VSAudio.unlock(); window.VSAudio.click();
        if (customTab === 'emote') setPreviewAnim('emote');
        renderCustomization(); refreshPreviewModel();
        charMsg('Saved — ' + ch.name + ' will wear this in-game.');
      });
    });
  }
  function setPreviewAnim(anim) {
    preview.anim = anim;
    Array.prototype.forEach.call(document.querySelectorAll('#animBtns button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-anim') === anim);
    });
  }
  $('animBtns').innerHTML = [['idle', 'IDLE'], ['walk', 'WALK'], ['run', 'RUN'],
    ['sprint', 'SPRINT'], ['shoot', 'SHOOT'], ['reload', 'RELOAD'],
    ['victory', 'VICTORY'], ['emote', 'EMOTE']]
    .map(function (a) {
      return '<button data-anim="' + a[0] + '"' + (a[0] === 'idle' ? ' class="active"' : '') + '>' + a[1] + '</button>';
    }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('#animBtns button'), function (el) {
    el.addEventListener('click', function () {
      window.VSAudio.unlock(); window.VSAudio.click();
      setPreviewAnim(el.getAttribute('data-anim'));
    });
  });
  $('charPrev').addEventListener('click', function () { charMsg(''); stepCharacter(-1); });
  $('charNext').addEventListener('click', function () { charMsg(''); stepCharacter(1); });
  $('charEquipBtn').addEventListener('click', function () {
    var ch = viewed();
    if (!isUnlocked(ch.id)) return;
    profile.character = ch.id; saveProfile();
    window.VSAudio.unlock(); window.VSAudio.kill();
    renderProfile(); renderCharacterScreen();
    charMsg(ch.name + ' equipped — they will appear in your next match.');
  });
  $('charUnlockBtn').addEventListener('click', function () {
    var ch = viewed();
    if (isUnlocked(ch.id)) return;
    if (profile.coins < ch.price) {
      charMsg('Not enough coins — play matches to earn more (kills + wins pay coins).', true);
      return;
    }
    profile.coins -= ch.price;
    profile.unlocked.push(ch.id);
    profile.character = ch.id;
    saveProfile();
    window.VSAudio.unlock(); window.VSAudio.win();
    renderProfile(); renderCharacterScreen();
    charMsg('🔓 ' + ch.name + ' unlocked and equipped!');
  });
  document.addEventListener('keydown', function (e) {
    if (!previewActive || $('lobby').classList.contains('hidden')) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'ArrowLeft') { charMsg(''); stepCharacter(-1); }
    if (e.code === 'ArrowRight') { charMsg(''); stepCharacter(1); }
  });

  /* ---------- boot / loader ---------- */
  document.addEventListener('pointerdown', function () {
    window.VSAudio.unlock(); window.VSAudio.setSettings(settings);
  }, { once: true });
  window.VSAudio.setSettings(settings);
  renderCards(); renderProfile(); renderMissions(); renderBattlePass(); renderClan(); bindSettings(); drawMapPreview(); animateBg(); fetchLeaderboard(); checkAchievementsRetro();

  /* App shortcuts: ?go=modes|multiplayer|characters opens that panel. */
  (function () {
    var go = null;
    try { go = new URLSearchParams(location.search).get('go'); } catch (e) {}
    if (go && ['modes', 'multiplayer', 'characters', 'weapons', 'settings'].indexOf(go) !== -1) {
      showPanel(go);
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
    }
  })();

  /* Invite link: ?room=CODE opens ONLINE, prefills and auto-joins. */
  (function () {
    var code = null;
    try { code = new URLSearchParams(location.search).get('room'); } catch (e) {}
    if (!code) return;
    code = code.trim().toUpperCase().slice(0, 6);
    if (!code) return;
    $('mpCodeInput').value = code;
    showPanel('multiplayer');
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      mpStatus('Invite link detected — joining room ' + code + ' as ' + profile.name + '…');
      connectMp({ type: 'join', code: code, name: displayName(), character: profile.character, custom: customFor(profile.character) });
    } else {
      mpStatus('Invite for room ' + code + ': online rooms need the live game at ' + GAME_URL + '?room=' + code, 'err');
    }
  })();

  var steps = ['DEPLOYING TO THE VOID…', 'LOADING OPERATORS…', 'ARMING WEAPONS…', 'BUILDING VOID CITY…', 'READY, LEGEND.'];
  var step = 0;
  var loadTimer = setInterval(function () {
    step++;
    $('loaderFill').style.width = Math.min(100, step * 26) + '%';
    $('loaderStatus').textContent = steps[Math.min(step, steps.length - 1)];
    if (step >= 4) {
      clearInterval(loadTimer);
      if (typeof THREE === 'undefined') {
        $('loaderStatus').textContent = '3D ENGINE FAILED TO LOAD — CHECK YOUR CONNECTION AND RELOAD.';
        return;
      }
      $('loader').classList.add('done');
      $('lobby').classList.remove('hidden');
      setTimeout(function () { $('loader').style.display = 'none'; }, 700);
    }
  }, 260);
})();
