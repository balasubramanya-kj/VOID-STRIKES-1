/* VOID STRIKES 1 — Three.js third-person shooter engine (v1.1)
   All geometry is procedural (primitives). No copyrighted assets.
   Modes: br | tdm | survival | zombie | training | multiplayer        */
(function () {
  'use strict';

  var WEAPONS = {
    ar:     { id: 'ar',     name: 'VOID-AR',     damage: 18, interval: 115,  mag: 30, reload: 1600, range: 95,  spread: 0.012, zoom: 55, auto: true },
    smg:    { id: 'smg',    name: 'VOID-SMG',    damage: 11, interval: 68,   mag: 40, reload: 1300, range: 65,  spread: 0.028, zoom: 58, auto: true },
    sniper: { id: 'sniper', name: 'VOID-LONGSHOT', damage: 85, interval: 1150, mag: 5, reload: 2400, range: 170, spread: 0.001, zoom: 32, auto: false }
  };
  var WEAPON_ORDER = ['ar', 'smg', 'sniper'];
  var ARENA = 48; // playable half-extent

  // x, z, width, depth, height, kind
  var OBSTACLES = [
    [0, -14, 12, 8, 10, 'building'], [-20, -20, 10, 10, 8, 'building'], [20, -22, 10, 8, 12, 'building'],
    [-22, 14, 12, 8, 9, 'building'], [22, 16, 10, 10, 7, 'building'], [0, 22, 14, 7, 11, 'building'],
    [-38, -2, 8, 12, 8, 'building'], [38, 0, 8, 12, 9, 'building'], [0, 2, 7, 7, 6, 'building'],
    [-10, -34, 3, 3, 1.2, 'crate'], [12, -8, 3, 3, 1.2, 'crate'], [-14, 28, 3, 3, 1.2, 'crate'],
    [14, 34, 3, 3, 1.2, 'crate'], [-32, 30, 3, 3, 1.2, 'crate'], [32, -34, 3, 3, 1.2, 'crate'],
    [-6, 12, 4, 2, 1.4, 'crate'], [8, -28, 4, 2, 1.4, 'crate'], [-30, -34, 4, 2, 1.4, 'crate'],
    [30, 30, 4, 2, 1.4, 'crate'], [-12, -4, 2, 6, 2.2, 'wall'], [12, 8, 2, 6, 2.2, 'wall']
  ];
  var SPAWNS = [[-40, -40], [40, -40], [-40, 40], [40, 40], [0, -42], [0, 42], [-42, 0], [42, 0],
                [-28, -40], [28, 40], [-40, 24], [40, -24]];
  var BOT_NAMES = ['RAVEN', 'VIPER', 'HAVOC', 'ONYX', 'JACKAL', 'SABLE', 'RAPTOR', 'COBRA', 'WRAITH', 'FALCON'];

  var $ = function (id) { return document.getElementById(id); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var rand = function (a, b) { return a + Math.random() * (b - a); };

  var renderer = null, scene = null, camera = null, clock = null, raf = null;
  var S = null; // match state
  var keys = {}, firing = false, aiming = false, dragging = false, lastDrag = null;
  var joyVec = { x: 0, y: 0 };
  var touchLook = null;
  var callbacks = {};

  /* ---------------- character models (v1.1 rigs) ----------------
     Models + animation live in characters.js (original procedural
     operators). The game drives each rig with a state every frame. */
  var charCycle = [];
  function nextBotCharacter() {
    if (!charCycle.length) {
      charCycle = window.VSCharacters.CHARACTERS.map(function (c) { return c.id; });
      for (var i = charCycle.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = charCycle[i]; charCycle[i] = charCycle[j]; charCycle[j] = tmp;
      }
    }
    return charCycle.pop();
  }
  function makeRig(charId, custom, weaponId) {
    return window.VSCharacters.build(charId, custom, weaponId || 'ar');
  }

  function textSprite(text, color) {
    var c = document.createElement('canvas'); c.width = 256; c.height = 56;
    var x = c.getContext('2d');
    x.font = '900 30px Arial'; x.textAlign = 'center';
    x.shadowColor = '#000'; x.shadowBlur = 6; x.fillStyle = color || '#fff';
    x.fillText(text, 128, 38);
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
    sp.scale.set(2.4, 0.52, 1); sp.position.y = 2.45;
    return sp;
  }
  function healthBarSprite() {
    var bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x111111, transparent: true, opacity: 0.75, depthTest: false }));
    bg.scale.set(1.25, 0.15, 1); bg.position.y = 2.18;
    var fg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xe10600, depthTest: false }));
    fg.scale.set(1.18, 0.09, 1); fg.position.y = 2.18;
    return { bg: bg, fg: fg };
  }

  /* ---------------- world ---------------- */
  function groundTexture(zombie) {
    var c = document.createElement('canvas'); c.width = c.height = 512;
    var x = c.getContext('2d');
    x.fillStyle = zombie ? '#141a12' : '#19191e'; x.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 900; i++) {
      x.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.05) + ')';
      x.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
    }
    x.strokeStyle = zombie ? 'rgba(90,200,80,.25)' : 'rgba(225,6,0,.22)'; x.lineWidth = 2;
    for (var g = 0; g <= 512; g += 64) {
      x.beginPath(); x.moveTo(g, 0); x.lineTo(g, 512); x.stroke();
      x.beginPath(); x.moveTo(0, g); x.lineTo(512, g); x.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 10);
    return tex;
  }
  function buildWorld(mode) {
    var zombie = mode === 'zombie';
    scene = new THREE.Scene();
    scene.background = new THREE.Color(zombie ? 0x0a120a : 0x0b0b12);
    scene.fog = new THREE.Fog(zombie ? 0x0a120a : 0x0b0b12, 45, 150);
    scene.add(new THREE.HemisphereLight(zombie ? 0x9fd08a : 0xbdd0ff, 0x201014, 0.85));
    var sun = new THREE.DirectionalLight(zombie ? 0xbfff9a : 0xffe2d0, 1.15);
    sun.position.set(40, 60, 25);
    if (S.settings.quality === 'high') {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
      sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
    }
    scene.add(sun);
    var redGlow = new THREE.PointLight(0xe10600, 0.9, 90); redGlow.position.set(0, 18, 0); scene.add(redGlow);

    var ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240),
      new THREE.MeshLambertMaterial({ map: groundTexture(zombie) }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    ground.userData.isGround = true; scene.add(ground); S.groundMesh = ground;

    // moon + perimeter
    var moon = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 20),
      new THREE.MeshBasicMaterial({ color: zombie ? 0xc6ffb0 : 0xffd9d4 }));
    moon.position.set(-70, 62, -110); scene.add(moon);
    var wallMat = new THREE.MeshLambertMaterial({ color: 0x141418 });
    var trimMat = new THREE.MeshBasicMaterial({ color: zombie ? 0x3fae2a : 0xe10600 });
    [[0, -ARENA - 2, ARENA * 2 + 6, 2], [0, ARENA + 2, ARENA * 2 + 6, 2],
     [-ARENA - 2, 0, 2, ARENA * 2 + 6], [ARENA + 2, 0, 2, ARENA * 2 + 6]].forEach(function (w) {
      var wall = new THREE.Mesh(new THREE.BoxGeometry(w[2], 5, w[3]), wallMat);
      wall.position.set(w[0], 2.5, w[1]); scene.add(wall);
      var trim = new THREE.Mesh(new THREE.BoxGeometry(w[2], 0.28, w[3] + 0.1), trimMat);
      trim.position.set(w[0], 5.05, w[1]); scene.add(trim);
    });

    S.obstacleMeshes = [];
    OBSTACLES.forEach(function (o, i) {
      var kind = o[5];
      var color = kind === 'building' ? (i % 2 ? 0x23232b : 0x2b2b33) : (kind === 'crate' ? 0x4a3421 : 0x2e2e36);
      var m = new THREE.Mesh(new THREE.BoxGeometry(o[2], o[4], o[3]),
        new THREE.MeshLambertMaterial({ color: color }));
      m.position.set(o[0], o[4] / 2, o[1]);
      m.castShadow = true; m.receiveShadow = true;
      m.userData.obstacle = o; scene.add(m); S.obstacleMeshes.push(m);
      if (kind === 'building') { // lit windows + red roof trim
        var trim = new THREE.Mesh(new THREE.BoxGeometry(o[2] + 0.15, 0.22, o[3] + 0.15), trimMat);
        trim.position.set(o[0], o[4] + 0.1, o[1]); scene.add(trim);
        var winMat = new THREE.MeshBasicMaterial({ color: zombie ? 0x7dff5e : 0xffc46b });
        for (var wy = 2; wy < o[4] - 1; wy += 2.2) {
          for (var wx = -o[2] / 2 + 1.4; wx < o[2] / 2 - 0.6; wx += 2.4) {
            if (Math.random() < 0.45) continue;
            var win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), winMat);
            win.position.set(o[0] + wx, wy, o[1] + o[3] / 2 + 0.03); scene.add(win);
          }
        }
      }
    });
  }

  function collide(pos, radius, feetY) {
    pos.x = clamp(pos.x, -ARENA, ARENA);
    pos.z = clamp(pos.z, -ARENA, ARENA);
    for (var i = 0; i < OBSTACLES.length; i++) {
      var o = OBSTACLES[i];
      if (feetY > o[4] - 0.25) continue; // jumping over low crates
      var hw = o[2] / 2 + radius, hd = o[3] / 2 + radius;
      var dx = pos.x - o[0], dz = pos.z - o[1];
      if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
        var px = hw - Math.abs(dx), pz = hd - Math.abs(dz);
        if (px < pz) pos.x = o[0] + (dx >= 0 ? hw : -hw);
        else pos.z = o[1] + (dz >= 0 ? hd : -hd);
      }
    }
  }
  function losBlocked(ax, az, bx, bz) {
    var steps = 24;
    for (var i = 2; i < steps - 1; i++) {
      var t = i / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      for (var j = 0; j < OBSTACLES.length; j++) {
        var o = OBSTACLES[j];
        if (o[4] < 1.6) continue;
        if (Math.abs(x - o[0]) < o[2] / 2 && Math.abs(z - o[1]) < o[3] / 2) return true;
      }
    }
    return false;
  }

  /* ---------------- entities ---------------- */
  function makeBot(opts) {
    var charId = opts.charId || nextBotCharacter();
    var ch = window.VSCharacters.byId(charId);
    var rig = makeRig(charId, opts.custom, opts.weapon || 'ar');
    var mesh = rig.group;
    mesh.position.set(opts.x, 0, opts.z);
    var hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.95),
      new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.y = 1.02; mesh.add(hitbox);
    var hb = healthBarSprite(); mesh.add(hb.bg); mesh.add(hb.fg);
    if (opts.name) mesh.add(textSprite(opts.name, opts.team === 'ally' ? '#7dd7ff' : '#ffb3ad'));
    scene.add(mesh);
    var hp = opts.hp || ch.hp;
    var bot = {
      id: opts.id || ('bot' + Math.random().toString(36).slice(2, 8)),
      name: opts.name || ch.name, team: opts.team || 'enemy', kind: opts.kind || 'shooter',
      charId: charId, character: ch, rig: rig,
      mesh: mesh, hitbox: hitbox, hb: hb, hp: hp, maxHp: hp,
      speed: (opts.speed || rand(3.4, 4.4)) * (opts.kind === 'zombie' ? 1 : ch.speed),
      yaw: rand(0, 6.28), alive: true,
      shootTimer: rand(0.6, 1.8), strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: rand(1, 2.5), walkPhase: rand(0, 6), meleeTimer: 0,
      moveAxis: opts.moveAxis || 0, baseX: opts.x, baseZ: opts.z, phase: rand(0, 6),
      damage: opts.damage || 7, respawnTimer: 0,
      recoil: 0, flinch: 0, deadT: 0, movingNow: false, reloadAnimT: -1
    };
    hitbox.userData.bot = bot;
    S.bots.push(bot);
    return bot;
  }
  function removeBot(bot) {
    scene.remove(bot.mesh);
    S.bots = S.bots.filter(function (b) { return b !== bot; });
  }
  function burst(pos, color, n) {
    var geo = new THREE.BufferGeometry();
    var pts = new Float32Array(n * 3), vel = [];
    for (var i = 0; i < n; i++) {
      pts[i * 3] = pos.x; pts[i * 3 + 1] = pos.y; pts[i * 3 + 2] = pos.z;
      vel.push([rand(-4, 4), rand(1, 6), rand(-4, 4)]);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    var p = new THREE.Points(geo, new THREE.PointsMaterial({ color: color, size: 0.16, transparent: true }));
    scene.add(p);
    S.effects.push({ obj: p, vel: vel, life: 0.7, kind: 'particles' });
  }
  function tracer(from, to, color) {
    var geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    var line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: color || 0xffd23f, transparent: true, opacity: 0.95 }));
    scene.add(line);
    S.effects.push({ obj: line, life: 0.07, kind: 'fade' });
  }

  /* ---------------- HUD ---------------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function feed(html) {
    var el = $('killFeed'), d = document.createElement('div');
    d.className = 'kf'; d.innerHTML = html; el.appendChild(d);
    while (el.children.length > 5) el.removeChild(el.firstChild);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 4200);
  }
  var bannerTimer = null;
  function banner(text, ms) {
    var b = $('banner'); b.textContent = text; b.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.classList.add('hidden'); }, ms || 2200);
  }
  function hitmarker(kill) {
    var h = $('hitmarker');
    h.style.color = kill ? '#ff2a1f' : '#ffffff';
    h.classList.add('show');
    clearTimeout(h._t); h._t = setTimeout(function () { h.classList.remove('show'); }, 130);
  }
  function objectiveText() {
    var m = S.mode;
    if (m === 'br') return 'Alive: ' + (S.bots.filter(function (b) { return b.alive; }).length + (S.player.alive ? 1 : 0)) + ' · Zone ' + Math.round(S.zone.radius) + 'm';
    if (m === 'tdm') return 'Your team ' + S.teamScore + ' — ' + S.enemyScore + ' Enemy · First to 10';
    if (m === 'survival' || m === 'zombie') return 'Wave ' + S.wave + ' / 5 · Enemies left: ' + S.bots.filter(function (b) { return b.alive; }).length;
    if (m === 'training') return 'Time ' + Math.ceil(S.timeLeft) + 's · Score ' + S.score;
    if (m === 'multiplayer') return 'Online room · First to 10 kills · Kills ' + S.kills;
    return '';
  }
  function updateAbilityHud() {
    if (!S || !S.character) return;
    var ready = S.abilityCd <= 0;
    $('abilityHudName').textContent = S.character.ability.name;
    $('abilityFill').style.width = (ready ? 100 :
      (1 - S.abilityCd / S.character.ability.cd) * 100) + '%';
    $('abilityHudKey').textContent = S.abilityT > 0 ? 'ACTIVE ' + Math.ceil(S.abilityT) + 's' :
      ready ? (isTouch() ? 'READY' : 'Q READY') : Math.ceil(S.abilityCd) + 's';
    $('abilityHudKey').style.color = ready || S.abilityT > 0 ? '#ffd23f' : '#9a9aa3';
  }
  function updateHUD() {
    var p = S.player, w = WEAPONS[S.weapon];
    $('healthFill').style.width = clamp(p.hp / p.maxHp * 100, 0, 100) + '%';
    $('healthText').textContent = Math.max(0, Math.ceil(p.hp));
    $('ammoText').innerHTML = S.ammo[S.weapon] + ' <span>/ ∞</span>';
    $('weaponName').textContent = w.name + (S.reloading ? ' · RELOADING…' : '');
    $('reloadHint').classList.toggle('hidden', !(S.ammo[S.weapon] === 0 && !S.reloading));
    $('hudScore').textContent = S.mode === 'training' ? 'SCORE ' + S.score : 'KILLS ' + S.kills;
    $('hudObjective').textContent = objectiveText();
    updateAbilityHud();
    var slots = $('weaponSlots').children;
    for (var i = 0; i < slots.length; i++)
      slots[i].classList.toggle('active', WEAPON_ORDER[i] === S.weapon);
  }
  function drawMinimap() {
    var c = $('minimap'), x = c.getContext('2d'), W = c.width;
    var toMap = function (v) { return (v + ARENA) / (ARENA * 2) * W; };
    x.fillStyle = 'rgba(8,8,10,.9)'; x.fillRect(0, 0, W, W);
    x.fillStyle = '#3a3a42';
    OBSTACLES.forEach(function (o) {
      x.fillRect(toMap(o[0] - o[2] / 2), toMap(o[1] - o[3] / 2),
                 o[2] / (ARENA * 2) * W, o[3] / (ARENA * 2) * W);
    });
    if (S.mode === 'br') {
      x.strokeStyle = '#ff2a1f'; x.lineWidth = 2; x.beginPath();
      x.arc(toMap(S.zone.x), toMap(S.zone.z), S.zone.radius / (ARENA * 2) * W, 0, 6.29); x.stroke();
    }
    S.bots.forEach(function (b) {
      if (!b.alive || b.team === 'target') return;
      if (b.team === 'enemy' && S.scanT <= 0 &&
          b.mesh.position.distanceTo(S.player.mesh.position) > (b.kind === 'zombie' ? 26 : 20)) return;
      x.fillStyle = b.team === 'ally' ? '#4db8ff' : '#ff2a1f';
      x.beginPath(); x.arc(toMap(b.mesh.position.x), toMap(b.mesh.position.z), 3, 0, 6.29); x.fill();
    });
    Object.keys(S.remotes).forEach(function (id) {
      var r = S.remotes[id]; if (!r.alive) return;
      x.fillStyle = '#ffd23f'; x.beginPath();
      x.arc(toMap(r.mesh.position.x), toMap(r.mesh.position.z), 3.5, 0, 6.29); x.fill();
    });
    var p = S.player.mesh.position;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(toMap(p.x), toMap(p.z), 4, 0, 6.29); x.fill();
    x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(toMap(p.x), toMap(p.z));
    x.lineTo(toMap(p.x + Math.sin(S.yaw) * 6), toMap(p.z + Math.cos(S.yaw) * 6)); x.stroke();
  }

  /* ---------------- combat ---------------- */
  function damagePlayer(amount, sourceName) {
    if (!S.player.alive || S.mode === 'training' || S.mode === 'multiplayer') return;
    amount *= (1 - (S.character.armor || 0));
    if (S.shield > 0) {
      var absorbed = Math.min(S.shield, amount);
      S.shield -= absorbed; amount -= absorbed;
      if (amount <= 0) { updateHUD(); return; }
    }
    S.player.hp -= amount;
    window.VSAudio.hurt();
    var f = $('damageFlash'); f.style.opacity = '1';
    setTimeout(function () { f.style.opacity = '0'; }, 130);
    if (S.player.hp <= 0) {
      S.player.hp = 0; S.player.alive = false; S.deaths++; S.playerDeadT = 0;
      burst(S.player.mesh.position.clone().setY(1.2), 0xe10600, 36);
      window.VSAudio.explosion();
      if (S.mode === 'tdm') {
        S.enemyScore++; feed('<b>' + esc(sourceName || 'ENEMY') + '</b> eliminated YOU');
        banner('ELIMINATED — RESPAWNING…', 2600);
        S.respawnTimer = 3; updateHUD(); checkTdmEnd();
      } else {
        endMatch(false, sourceName ? 'Eliminated by ' + sourceName : 'You were eliminated');
      }
    }
    updateHUD();
  }
  function killBot(bot, byPlayer, killerName) {
    bot.alive = false; bot.hp = 0; bot.deadT = 0;
    burst(bot.mesh.position.clone().setY(1.2), bot.kind === 'zombie' ? 0x59d13d : 0xe10600, 34);
    if (byPlayer) { S.kills++; window.VSAudio.kill(); hitmarker(true); }
    feed('<b>' + esc(killerName || S.playerName) + '</b> ▸ ' + esc(bot.name));
    if (S.mode === 'tdm') {
      if (bot.team === 'enemy') S.teamScore++; else S.enemyScore++;
      bot.respawnTimer = 3;
      updateHUD(); checkTdmEnd();
    } else if (S.mode === 'training') {
      S.score += 100;
      var match = S;
      setTimeout(function () { if (S === match && S.running) { removeBot(bot); spawnTarget(); } }, 1100);
    } else {
      if (S.mode === 'br') checkBrEnd();
      if ((S.mode === 'survival' || S.mode === 'zombie') &&
          S.bots.filter(function (b) { return b.alive; }).length === 0) nextWave();
    }
    updateHUD();
  }
  function damageBot(bot, amount, byPlayer, killerName) {
    if (!bot.alive) return;
    bot.hp -= amount; bot.flinch = 1;
    bot.hb.fg.scale.x = 1.18 * clamp(bot.hp / bot.maxHp, 0, 1);
    if (byPlayer) { window.VSAudio.hit(); hitmarker(false); if (S.mode === 'training') S.score += 10; }
    if (bot.hp <= 0) killBot(bot, byPlayer, killerName);
    updateHUD();
  }
  function checkBrEnd() {
    if (S.bots.filter(function (b) { return b.alive; }).length === 0 && S.player.alive)
      endMatch(true, 'Last fighter standing in the VOID');
  }
  function checkTdmEnd() {
    if (S.teamScore >= 10) endMatch(true, 'Your squad reached 10 eliminations first');
    else if (S.enemyScore >= 10) endMatch(false, 'Enemy squad reached 10 eliminations first');
  }
  function spawnTarget() {
    var moving = Math.random() < 0.55;
    makeBot({ name: 'TARGET', team: 'target', kind: 'target', hp: 60,
      custom: { outfit: 'desert', weaponSkin: 'gold' }, speed: 0,
      x: rand(-34, 34), z: rand(-38, 10), moveAxis: moving ? rand(4, 9) : 0 });
  }
  function spawnWave() {
    var n = S.mode === 'zombie' ? 4 + S.wave * 2 : 2 + S.wave;
    for (var i = 0; i < n; i++) {
      var a = rand(0, Math.PI * 2), d = rand(30, 42);
      var x = clamp(S.player.mesh.position.x + Math.sin(a) * d, -ARENA + 2, ARENA - 2);
      var z = clamp(S.player.mesh.position.z + Math.cos(a) * d, -ARENA + 2, ARENA - 2);
      if (S.mode === 'zombie') {
        makeBot({ name: 'ZOMBIE', team: 'enemy', kind: 'zombie', hp: 70 + S.wave * 15,
          charId: i % 2 ? 'venom' : 'shadow',
          custom: { outfit: 'toxic', mask: 'fang', helmet: 'none', backpack: 'none' },
          speed: rand(4.6, 5.8) + S.wave * 0.25,
          damage: 9 + S.wave, x: x, z: z });
      } else {
        makeBot({ name: BOT_NAMES[i % BOT_NAMES.length], team: 'enemy', kind: 'shooter',
          hp: 90 + S.wave * 10,
          speed: rand(3.6, 4.6), damage: 6 + S.wave, x: x, z: z });
      }
    }
    banner((S.mode === 'zombie' ? '☣ WAVE ' : 'WAVE ') + S.wave, 2000);
    if (S.mode === 'zombie') window.VSAudio.zombie();
    updateHUD();
  }
  function nextWave() {
    if (S.wave >= 5) {
      endMatch(true, S.mode === 'zombie' ? 'You survived the apocalypse' : 'All 5 waves cleared');
      return;
    }
    S.wave++;
    S.player.hp = Math.min(S.player.maxHp, S.player.hp + 30);
    banner('WAVE CLEARED · +30 HP', 1800);
    S.waveTimer = 2.2;
    updateHUD();
  }

  function reload() {
    var w = WEAPONS[S.weapon];
    if (S.reloading || S.ammo[S.weapon] === w.mag || !S.player.alive) return;
    var dur = w.reload * (S.character.reload || 1) *
      (S.character.id === 'blaze' && S.abilityT > 0 ? 0.6 : 1);
    S.reloading = true; S.reloadStart = performance.now(); S.reloadDur = dur;
    window.VSAudio.reload(); updateHUD();
    var match = S, weapon = S.weapon;
    setTimeout(function () {
      if (S !== match) return;
      S.ammo[weapon] = WEAPONS[weapon].mag; S.reloading = false; updateHUD();
    }, dur);
  }
  function switchWeapon(id) {
    if (S.weapon === id || !WEAPONS[id]) return;
    S.weapon = id; S.reloading = false;
    if (S.player.rig) window.VSCharacters.setWeapon(S.player.rig, id, S.customization.weaponSkin);
    window.VSAudio.click(); updateHUD();
  }
  function activateAbility() {
    if (!S || !S.running || S.paused || !S.player.alive || S.abilityCd > 0) return;
    var ab = S.character.ability, online = S.mode === 'multiplayer';
    S.abilityCd = ab.cd; S.abilityT = ab.dur; S.emoteT = 0;
    window.VSAudio.ability();
    banner('⚡ ' + ab.name, 1500);
    if (S.character.id === 'raven') S.scanT = ab.dur;
    if (S.character.id === 'venom' && !online) S.healT = ab.dur;
    if (S.character.id === 'titan' && !online) S.shield = 50;
    if (S.character.id === 'nova') S.dashT = 0.30;
    if (online && ['venom', 'titan', 'shadow'].indexOf(S.character.id) >= 0)
      feed('Ability is visual-only online (server owns health/damage)');
    updateHUD();
  }
  function playEmote() {
    if (!S || !S.running || S.paused || !S.player.alive) return;
    S.emoteT = 2.4;
    window.VSAudio.emote();
  }
  function shoot() {
    var now = performance.now(), w = WEAPONS[S.weapon];
    var interval = w.interval * (S.character.id === 'blaze' && S.abilityT > 0 ? 0.75 : 1);
    if (!S.player.alive || S.paused || S.reloading || now - S.lastShot < interval) return;
    if (S.ammo[S.weapon] <= 0) { reload(); return; }
    S.lastShot = now; S.ammo[S.weapon]--; S.shots++;
    S.recoil = 1; S.emoteT = 0;
    window.VSAudio.shoot(S.weapon);
    // recoil
    S.pitch = clamp(S.pitch + (S.weapon === 'sniper' ? 0.035 : 0.008), -1.2, 1.2);
    var spread = w.spread * (S.character.aim || 1) * (S.crouching ? 0.7 : 1) *
      (S.character.id === 'phantom' && S.abilityT > 0 ? 0.3 : 1);
    var dir = new THREE.Vector3((Math.random() - 0.5) * 2 * spread,
                                (Math.random() - 0.5) * 2 * spread, 0.5).normalize();
    var ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(dir.x * 2, dir.y * 2), camera);
    ray.far = w.range;
    var targets = S.obstacleMeshes.concat([S.groundMesh]);
    S.bots.forEach(function (b) { if (b.alive) targets.push(b.hitbox); });
    Object.keys(S.remotes).forEach(function (id) {
      if (S.remotes[id].alive) targets.push(S.remotes[id].hitbox);
    });
    var hits = ray.intersectObjects(targets, false);
    var camToPlayer = camera.position.distanceTo(S.player.mesh.position) - 0.6;
    var hit = null;
    for (var i = 0; i < hits.length; i++) {
      if (hits[i].distance < camToPlayer && !hits[i].object.userData.bot && !hits[i].object.userData.remoteId) continue;
      hit = hits[i]; break;
    }
    var gunPos = S.player.mesh.position.clone().add(new THREE.Vector3(
      Math.sin(S.yaw) * 0.7, S.crouching ? 1.0 : 1.4, Math.cos(S.yaw) * 0.7));
    var endPoint = hit ? hit.point : ray.ray.at(w.range, new THREE.Vector3());
    tracer(gunPos, endPoint, S.weapon === 'sniper' ? 0xff5a4d : 0xffd23f);
    S.muzzle.intensity = 2.2; S.muzzle.position.copy(gunPos);
    if (hit && hit.object.userData.bot) {
      S.hits++;
      var headshot = hit.point.y > 1.55;
      var dmg = w.damage * (headshot ? 1.6 : 1) *
        (S.character.id === 'shadow' && S.abilityT > 0 ? 1.25 : 1);
      damageBot(hit.object.userData.bot, dmg, true, S.playerName);
    } else if (hit && hit.object.userData.remoteId) {
      S.hits++;
      hitmarker(false); window.VSAudio.hit();
      if (S.mp) S.mp.sendShoot(hit.object.userData.remoteId, S.weapon);
    } else if (hit) {
      burst(hit.point, 0xffc46b, 6);
    }
    if (S.ammo[S.weapon] === 0) setTimeout(reload, 250);
    updateHUD();
  }

  /* ---------------- bot AI ---------------- */
  function botShoot(bot, targetPos, targetBot) {
    var from = bot.mesh.position.clone().add(new THREE.Vector3(0, 1.4, 0));
    var dist = from.distanceTo(targetPos);
    bot.recoil = 1;
    var hitChance = clamp(0.62 - dist * 0.008, 0.16, 0.55);
    if (targetBot === null) {
      hitChance *= (S.character.stealth || 1);
      if (S.sprinting) hitChance *= 0.65;
      if (S.crouching) hitChance *= 0.85;
      if (S.character.id === 'ghost' && S.abilityT > 0) hitChance *= 0.55;
    }
    var hit = Math.random() < hitChance;
    var to = targetPos.clone();
    if (!hit) to.add(new THREE.Vector3(rand(-2.2, 2.2), rand(-0.6, 1.4), rand(-2.2, 2.2)));
    tracer(from, to, bot.team === 'ally' ? 0x7dd7ff : 0xff7a4d);
    if (dist < 55) window.VSAudio.enemyShoot();
    if (hit) {
      if (targetBot) damageBot(targetBot, bot.damage + rand(0, 4), false, bot.name);
      else damagePlayer(bot.damage + rand(0, 4), bot.name);
    }
  }
  function animateBot(bot, dt) {
    bot.recoil = Math.max(0, bot.recoil - dt * 7);
    bot.flinch = Math.max(0, bot.flinch - dt * 5);
    if (!bot.alive) {
      bot.deadT += dt;
      window.VSCharacters.animate(bot.rig,
        { state: 'defeat', deadT: Math.min(1, bot.deadT / 0.9), baseY: 0 }, dt);
      if (bot.deadT > 1.6 && S.mode !== 'tdm') bot.mesh.visible = false;
      return;
    }
    var state = bot.kind === 'target' ? 'idle' :
      bot.movingNow ? (bot.kind === 'zombie' ? 'run' : 'run') : 'idle';
    window.VSCharacters.animate(bot.rig, {
      state: state, speed: bot.movingNow ? bot.speed : 0,
      phaseAdvance: bot.movingNow ? dt * bot.speed * 2.3 : 0,
      aiming: bot.kind === 'shooter', recoil: bot.recoil + bot.flinch * 0.4,
      zombie: bot.kind === 'zombie'
    }, dt);
  }
  function updateBot(bot, dt) {
    bot.movingNow = false;
    if (!bot.alive) {
      animateBot(bot, dt);
      if (S.mode === 'tdm' && bot.respawnTimer > 0) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          var sp = bot.team === 'ally' ? SPAWNS[Math.floor(rand(0, 4))] : SPAWNS[4 + Math.floor(rand(0, 4))];
          bot.mesh.position.set(sp[0], 0, sp[1]);
          bot.mesh.rotation.x = 0; bot.deadT = 0;
          bot.hp = bot.maxHp; bot.alive = true; bot.mesh.visible = true;
          bot.hb.fg.scale.x = 1.18;
        }
      }
      return;
    }
    var pos = bot.mesh.position;
    if (bot.kind === 'target') {
      if (bot.moveAxis) {
        bot.phase += dt * 0.9;
        pos.x = bot.baseX + Math.sin(bot.phase) * bot.moveAxis;
        collide(pos, 0.5, 0);
      }
      bot.mesh.rotation.y += dt * 0.4;
      animateBot(bot, dt);
      return;
    }
    // choose target
    var targetPos = null, targetBot = null, best = 1e9;
    if (bot.team === 'ally') {
      S.bots.forEach(function (b) {
        if (b.team === 'enemy' && b.alive) {
          var d = pos.distanceTo(b.mesh.position);
          if (d < best) { best = d; targetBot = b; targetPos = b.mesh.position.clone().setY(1.2); }
        }
      });
    } else {
      if (S.player.alive) { targetPos = S.player.mesh.position.clone().setY(1.2); best = pos.distanceTo(S.player.mesh.position); }
      S.bots.forEach(function (b) {
        if (b.alive && b !== bot && (b.team === 'ally' || (S.mode === 'br' && b.team === 'enemy'))) {
          var d = pos.distanceTo(b.mesh.position);
          if (d < best) { best = d; targetBot = b; targetPos = b.mesh.position.clone().setY(1.2); }
        }
      });
    }
    if (!targetPos) { animateBot(bot, dt); return; }
    var dx = targetPos.x - pos.x, dz = targetPos.z - pos.z;
    var dist = Math.hypot(dx, dz) || 0.001;
    bot.yaw = Math.atan2(dx, dz);
    bot.mesh.rotation.y = bot.yaw;

    // movement goal
    var goalX = targetPos.x, goalZ = targetPos.z;
    if (S.mode === 'br') {
      var zd = Math.hypot(pos.x - S.zone.x, pos.z - S.zone.z);
      if (zd > S.zone.radius - 4) { goalX = S.zone.x; goalZ = S.zone.z; }
      // zone damage
      if (zd > S.zone.radius) {
        bot.zoneTick = (bot.zoneTick || 0) + dt;
        if (bot.zoneTick > 1) { bot.zoneTick = 0; damageBot(bot, 6, false, 'THE ZONE'); if (!bot.alive) return; }
      }
    }
    var desired = bot.kind === 'zombie' ? 1.35 : 16;
    var moveX = 0, moveZ = 0;
    var gdx = goalX - pos.x, gdz = goalZ - pos.z, gd = Math.hypot(gdx, gdz) || 0.001;
    if (bot.kind === 'zombie' || dist > desired + 3 || (S.mode === 'br' && goalX === S.zone.x)) {
      moveX = gdx / gd; moveZ = gdz / gd;
    } else if (dist < desired - 6 && bot.kind !== 'zombie') {
      moveX = -dx / dist; moveZ = -dz / dist;
    }
    bot.strafeTimer -= dt;
    if (bot.strafeTimer <= 0) { bot.strafeTimer = rand(0.8, 2.2); bot.strafeDir *= -1; }
    if (bot.kind !== 'zombie' && dist < 34) {
      moveX += (dz / dist) * bot.strafeDir * 0.55;
      moveZ += (-dx / dist) * bot.strafeDir * 0.55;
    }
    var ml = Math.hypot(moveX, moveZ);
    if (ml > 0.05) {
      pos.x += (moveX / ml) * bot.speed * dt;
      pos.z += (moveZ / ml) * bot.speed * dt;
      collide(pos, 0.5, 0);
      bot.movingNow = true;
    }

    // attack
    if (bot.kind === 'zombie') {
      bot.meleeTimer -= dt;
      if (dist < 1.9 && bot.meleeTimer <= 0) {
        bot.meleeTimer = 0.85;
        window.VSAudio.zombie();
        if (targetBot) damageBot(targetBot, bot.damage, false, 'ZOMBIE');
        else damagePlayer(bot.damage, 'ZOMBIE');
      }
    } else {
      bot.shootTimer -= dt;
      if (bot.shootTimer <= 0) {
        bot.shootTimer = rand(0.85, 1.7) * (S.mode === 'br' ? 1.15 : 1);
        if (dist < 52 && !losBlocked(pos.x, pos.z, targetPos.x, targetPos.z))
          botShoot(bot, targetPos, targetBot);
      }
    }
    animateBot(bot, dt);
  }

  /* ---------------- match flow ---------------- */
  function endMatch(won, subtitle) {
    if (!S || S.ended) return;
    S.ended = true; S.running = false;
    S.endWon = won; S.endT = 0;
    if (S.player.mesh) S.player.mesh.visible = true;
    firing = false;
    if (document.pointerLockElement) document.exitPointerLock();
    if (won) window.VSAudio.win(); else window.VSAudio.lose();
    var mins = Math.max(0, Math.round((performance.now() - S.startedAt) / 1000));
    var coins = S.kills * 15 + (won ? 100 : 30) +
      (S.mode === 'training' ? Math.floor(S.score / 20) : 0);
    var result = {
      mode: S.mode, won: won, kills: S.kills, deaths: S.deaths, coins: coins,
      score: S.mode === 'training' ? S.score : S.kills * 100 + (won ? 300 : 0),
      accuracy: S.shots ? Math.round(S.hits / S.shots * 100) : 0,
      wave: S.wave, seconds: mins
    };
    var t = $('endTitle');
    t.textContent = S.mode === 'training' ? 'TRAINING COMPLETE' : (won ? '🏆 VICTORY' : 'DEFEAT');
    t.className = won ? 'win' : 'lose';
    $('endSubtitle').textContent = subtitle || '';
    $('endStats').innerHTML =
      [['KILLS', result.kills], ['DEATHS', result.deaths],
       ['SCORE', result.score], ['ACCURACY', result.accuracy + '%'],
       ['TIME', mins + 's'], ['XP EARNED', '+' + (result.kills * 25 + (won ? 100 : 30))],
       ['COINS 🪙', '+' + coins]]
      .map(function (s) { return '<div class="stat-box"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>'; }).join('');
    var isMp = S.mode === 'multiplayer';
    $('rematchBtn').classList.toggle('hidden', !isMp);
    $('againBtn').classList.toggle('hidden', isMp);
    $('rematchStatus').classList.add('hidden');
    $('rematchBtn').disabled = false;
    $('rematchBtn').textContent = '⚔ REMATCH';
    $('endScreen').classList.remove('hidden');
    if (callbacks.onEnd) callbacks.onEnd(result);
  }

  function setupMode() {
    var mode = S.mode, i;
    if (mode === 'br') {
      for (i = 0; i < 7; i++) {
        var sp = SPAWNS[(i + 1) % SPAWNS.length];
        makeBot({ name: BOT_NAMES[i], team: 'enemy', kind: 'shooter',
          speed: rand(3.5, 4.5), damage: 6.5, x: sp[0], z: sp[1] });
      }
      S.zone = { x: 0, z: 0, radius: 62, target: 62, timer: 18 };
      var wall = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1, 26, 48, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xe10600, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
      wall.position.y = 13; scene.add(wall); S.zoneWall = wall;
      banner('BATTLE ROYALE — 8 FIGHTERS', 2400);
    } else if (mode === 'tdm') {
      for (i = 0; i < 3; i++)
        makeBot({ name: 'ALLY-' + BOT_NAMES[i], team: 'ally', kind: 'shooter',
          custom: { outfit: 'stealth', weaponSkin: 'frost' },
          speed: rand(3.8, 4.6), damage: 7,
          x: SPAWNS[i + 1][0], z: SPAWNS[i + 1][1] });
      for (i = 0; i < 4; i++)
        makeBot({ name: BOT_NAMES[i + 3], team: 'enemy', kind: 'shooter',
          custom: { outfit: 'crimson', weaponSkin: 'crimson' },
          speed: rand(3.6, 4.5), damage: 6.5,
          x: SPAWNS[4 + i][0], z: SPAWNS[4 + i][1] });
      banner('TEAM DEATHMATCH — FIRST TO 10', 2400);
    } else if (mode === 'survival' || mode === 'zombie') {
      S.wave = 1; spawnWave();
    } else if (mode === 'training') {
      S.timeLeft = 60;
      for (i = 0; i < 6; i++) spawnTarget();
      banner('TRAINING — 60 SECONDS', 2200);
    } else if (mode === 'multiplayer') {
      banner('ONLINE MATCH — FIRST TO 10 KILLS', 2400);
    }
  }

  function start(mode, opts) {
    stopLoop();
    var character = opts.character;
    S = {
      mode: mode, running: true, paused: false, ended: false,
      settings: opts.settings, playerName: opts.playerName || 'PLAYER',
      mp: opts.mp || null, bots: [], remotes: {}, effects: [],
      weapon: opts.startWeapon || 'ar',
      ammo: { ar: WEAPONS.ar.mag, smg: WEAPONS.smg.mag, sniper: WEAPONS.sniper.mag },
      reloading: false, lastShot: 0, shots: 0, hits: 0,
      kills: 0, deaths: 0, score: 0, teamScore: 0, enemyScore: 0,
      wave: 1, waveTimer: 0, timeLeft: 0, respawnTimer: 0,
      yaw: Math.PI, pitch: 0, vy: 0, grounded: true, sprinting: false,
      walkPhase: 0, stepTimer: 0, zone: { x: 0, z: 0, radius: 62 },
      startedAt: performance.now(), stateTimer: 0, minimapTimer: 0,
      character: character,
      customization: window.VSCharacters.normalizeCustom(opts.customization),
      crouching: false, crouchToggle: false, recoil: 0, reloadStart: 0, reloadDur: 1,
      abilityCd: 0, abilityT: 0, scanT: 0, healT: 0, shield: 0, dashT: 0,
      emoteT: 0, playerDeadT: 0, endWon: false, endT: 0, moveSpeedNow: 0,
      player: { hp: mode === 'multiplayer' ? 100 : character.hp,
                maxHp: mode === 'multiplayer' ? 100 : character.hp, alive: true,
                speed: 6.2 * character.speed, mesh: null, rig: null }
    };
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ canvas: $('gameCanvas'), antialias: true });
    }
    renderer.shadowMap.enabled = S.settings.quality === 'high';
    renderer.setPixelRatio(S.settings.quality === 'low' ? 1 :
      Math.min(window.devicePixelRatio || 1, S.settings.quality === 'high' ? 2 : 1.5));
    resize();
    camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 320);
    buildWorld(mode);

    charCycle = [];
    var rig = makeRig(character.id, S.customization, S.weapon);
    var mesh = rig.group;
    var spawn = mode === 'multiplayer' && opts.spawn ? opts.spawn : SPAWNS[0];
    mesh.position.set(spawn[0], 0, spawn[1]);
    mesh.add(textSprite(S.playerName, '#ffffff'));
    scene.add(mesh);
    S.player.mesh = mesh; S.player.rig = rig;
    S.yaw = Math.atan2(-spawn[0], -spawn[1]); // face arena centre
    S.muzzle = new THREE.PointLight(0xffa03d, 0, 14); scene.add(S.muzzle);

    setupMode();
    if (opts.remotes) opts.remotes.forEach(function (r) { addRemote(r); });

    $('hudMode').textContent = opts.modeLabel || mode.toUpperCase();
    $('hudName').textContent = S.playerName;
    $('weaponSlots').innerHTML = WEAPON_ORDER.map(function (id, i) {
      return '<span>' + (i + 1) + ' ' + WEAPONS[id].name.replace('VOID-', '') + '</span>';
    }).join('');
    $('killFeed').innerHTML = '';
    $('endScreen').classList.add('hidden');
    $('pauseMenu').classList.add('hidden');
    updateHUD(); drawMinimap();
    clock = new THREE.Clock();
    loop();
  }

  function addRemote(r) {
    if (!S || S.remotes[r.id]) return;
    var rig = makeRig(r.character || 'raven', r.custom, 'ar');
    var mesh = rig.group;
    mesh.position.set(r.x || 0, r.y || 0, r.z || 0);
    var hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.95),
      new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.y = 1.02; hitbox.userData.remoteId = r.id; mesh.add(hitbox);
    var hb = healthBarSprite(); mesh.add(hb.bg); mesh.add(hb.fg);
    mesh.add(textSprite(r.name || 'PLAYER', '#ffd23f'));
    scene.add(mesh);
    S.remotes[r.id] = { id: r.id, name: r.name, mesh: mesh, rig: rig, hitbox: hitbox, hb: hb,
      hp: r.hp != null ? r.hp : 100, alive: r.alive !== false, act: r.act || 0,
      recoil: 0, deadT: 0,
      target: { x: r.x || 0, y: r.y || 0, z: r.z || 0, ry: r.ry || 0 }, walkPhase: 0 };
  }

  /* ---------------- main loop ---------------- */
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!S || !scene) return;
    var dt = Math.min(clock.getDelta(), 0.05);
    if (S.running && !S.paused) update(dt);
    else if (S.ended) animateEnd(dt);
    renderer.render(scene, camera);
  }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  function animateEnd(dt) {
    S.endT += dt;
    var p = S.player, pos = p.mesh.position;
    p.mesh.visible = true;
    var won = S.endWon;
    window.VSCharacters.animate(p.rig, won ?
      { state: 'victory' } :
      { state: 'defeat', deadT: Math.min(1, S.endT / 0.9), baseY: pos.y }, dt);
    S.bots.forEach(function (b) { animateBot(b, dt); });
    var a = S.yaw + Math.PI + Math.sin(S.endT * 0.45) * 0.7;
    camera.position.set(pos.x + Math.sin(a) * 4.6, pos.y + 1.9, pos.z + Math.cos(a) * 4.6);
    camera.lookAt(pos.x, pos.y + 1.0, pos.z);
    if (Math.abs(camera.fov - 55) > 0.2) {
      camera.fov += (55 - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
  }
  function update(dt) {
    var p = S.player, pos = p.mesh.position;
    // movement input
    var fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joyVec.y;
    var strafe = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joyVec.x;
    // ability / emote timers
    if (S.abilityCd > 0) S.abilityCd = Math.max(0, S.abilityCd - dt);
    if (S.abilityT > 0) S.abilityT = Math.max(0, S.abilityT - dt);
    if (S.scanT > 0) S.scanT = Math.max(0, S.scanT - dt);
    if (S.emoteT > 0) S.emoteT = Math.max(0, S.emoteT - dt);
    if (S.healT > 0 && p.alive) {
      S.healT = Math.max(0, S.healT - dt);
      p.hp = Math.min(p.maxHp, p.hp + 6 * dt); // 30 HP over 5s
    }
    if (S.character.id === 'titan' && S.abilityT <= 0) S.shield = 0;
    S.crouching = p.alive && S.grounded &&
      (S.crouchToggle || keys.ControlLeft || keys.ControlRight);
    S.sprinting = !!(keys.ShiftLeft || keys.ShiftRight) && fwd > 0 && !aiming && !S.crouching;
    var speed = p.speed * (S.sprinting ? 1.45 : 1) * (aiming ? 0.55 : 1) *
      (S.crouching ? (S.character.id === 'shadow' ? 0.78 : 0.55) : 1) *
      (S.character.id === 'ghost' && S.abilityT > 0 ? 1.25 : 1) *
      (S.character.id === 'nova' && S.abilityT > 0 ? 1.20 : 1);
    S.moveSpeedNow = 0;
    if (p.alive && (fwd || strafe)) {
      if (Math.abs(fwd) > 0.25 || Math.abs(strafe) > 0.25) S.emoteT = 0;
      var len = Math.hypot(fwd, strafe) || 1;
      var fx = Math.sin(S.yaw), fz = Math.cos(S.yaw);
      var rx = -Math.cos(S.yaw), rz = Math.sin(S.yaw);
      pos.x += ((fx * fwd + rx * strafe) / len) * speed * dt;
      pos.z += ((fz * fwd + rz * strafe) / len) * speed * dt;
      collide(pos, 0.5, pos.y);
      S.moveSpeedNow = speed;
      if (S.grounded && !S.crouching) {
        S.stepTimer -= dt;
        if (S.stepTimer <= 0) { S.stepTimer = S.sprinting ? 0.3 : 0.42; window.VSAudio.footstep(); }
      }
    }
    if (p.alive && S.dashT > 0) { // NOVA void dash burst
      S.dashT = Math.max(0, S.dashT - dt);
      pos.x += Math.sin(S.yaw) * 17 * dt;
      pos.z += Math.cos(S.yaw) * 17 * dt;
      collide(pos, 0.5, pos.y);
      S.moveSpeedNow = Math.max(S.moveSpeedNow, 17);
      if (Math.random() < 0.7) burst(pos.clone().setY(0.9), 0xff6fa5, 3);
    }
    // jump / gravity
    if (!S.grounded || pos.y > 0) {
      S.vy -= 22 * dt; pos.y += S.vy * dt;
      if (pos.y <= 0) { pos.y = 0; S.vy = 0; S.grounded = true; }
    }
    p.mesh.rotation.y = S.yaw;
    p.mesh.visible = true;
    S.recoil = Math.max(0, S.recoil - dt * 8);
    if (!p.alive) {
      S.playerDeadT += dt;
      window.VSCharacters.animate(p.rig,
        { state: 'defeat', deadT: Math.min(1, S.playerDeadT / 0.9), baseY: pos.y }, dt);
    } else {
      var pState = !S.grounded ? 'jump' :
        S.emoteT > 0 ? 'emote' :
        S.moveSpeedNow > p.speed * 1.25 ? 'sprint' :
        S.moveSpeedNow > p.speed * 0.72 ? 'run' :
        S.moveSpeedNow > 0.4 ? 'walk' : 'idle';
      window.VSCharacters.animate(p.rig, {
        state: pState, speed: S.moveSpeedNow,
        phaseAdvance: S.moveSpeedNow > 0.4 ? dt * S.moveSpeedNow * 2.15 : 0,
        aiming: aiming, recoil: S.recoil, crouch: S.crouching,
        airborne: !S.grounded, emote: S.customization.emote,
        reloadT: S.reloading ? Math.min(1, (performance.now() - S.reloadStart) / S.reloadDur) : -1
      }, dt);
    }

    // camera (third person)
    var dist = aiming ? 2.1 : 5.2;
    var head = pos.clone().add(new THREE.Vector3(0, S.crouching ? 1.22 : 1.72, 0));
    var camOffset = new THREE.Vector3(
      -Math.sin(S.yaw) * Math.cos(S.pitch),
      -Math.sin(S.pitch) + 0.32,
      -Math.cos(S.yaw) * Math.cos(S.pitch)).multiplyScalar(dist);
    var right = new THREE.Vector3(-Math.cos(S.yaw), 0, Math.sin(S.yaw));
    camera.position.copy(head).add(camOffset).add(right.multiplyScalar(aiming ? 0.55 : 0.85));
    if (camera.position.y < 0.45) camera.position.y = 0.45;
    var look = head.clone().add(new THREE.Vector3(
      Math.sin(S.yaw) * Math.cos(S.pitch), Math.sin(S.pitch),
      Math.cos(S.yaw) * Math.cos(S.pitch)).multiplyScalar(12));
    camera.lookAt(look);
    var targetFov = aiming ? WEAPONS[S.weapon].zoom *
      (S.character.id === 'phantom' && S.abilityT > 0 ? 0.78 : 1) : 68;
    if (Math.abs(camera.fov - targetFov) > 0.2) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
      camera.updateProjectionMatrix();
    }
    S.muzzle.intensity = Math.max(0, S.muzzle.intensity - dt * 26);

    if (firing && p.alive) {
      shoot();
      if (!WEAPONS[S.weapon].auto) firing = false;
    }

    // bots + remotes
    S.bots.slice().forEach(function (b) { updateBot(b, dt); });
    Object.keys(S.remotes).forEach(function (id) {
      var r = S.remotes[id];
      var before = r.mesh.position.clone();
      r.mesh.position.x += (r.target.x - r.mesh.position.x) * Math.min(1, dt * 10);
      r.mesh.position.y += (r.target.y - r.mesh.position.y) * Math.min(1, dt * 10);
      r.mesh.position.z += (r.target.z - r.mesh.position.z) * Math.min(1, dt * 10);
      r.mesh.rotation.y = r.target.ry;
      r.mesh.visible = true;
      var moved = before.distanceTo(r.mesh.position);
      r.recoil = Math.max(0, r.recoil - dt * 7);
      if (!r.alive) {
        r.deadT += dt;
        window.VSCharacters.animate(r.rig,
          { state: 'defeat', deadT: Math.min(1, r.deadT / 0.9), baseY: r.mesh.position.y }, dt);
        if (r.deadT > 1.8) r.mesh.visible = false;
      } else {
        var rSpeed = dt > 0 ? moved / dt : 0;
        window.VSCharacters.animate(r.rig, {
          state: (r.act & 2) ? 'emote' : rSpeed > 8 ? 'sprint' : rSpeed > 4.5 ? 'run' :
                 rSpeed > 0.5 ? 'walk' : 'idle',
          speed: rSpeed, phaseAdvance: moved * 2.15,
          aiming: true, recoil: r.recoil, crouch: !!(r.act & 1),
          emote: (r.rig.custom && r.rig.custom.emote) || 'victory'
        }, dt);
      }
    });

    // effects
    S.effects = S.effects.filter(function (e) {
      e.life -= dt;
      if (e.kind === 'particles') {
        var arr = e.obj.geometry.attributes.position.array;
        for (var i = 0; i < e.vel.length; i++) {
          arr[i * 3] += e.vel[i][0] * dt;
          arr[i * 3 + 1] += e.vel[i][1] * dt;
          arr[i * 3 + 2] += e.vel[i][2] * dt;
          e.vel[i][1] -= 9 * dt;
        }
        e.obj.geometry.attributes.position.needsUpdate = true;
        e.obj.material.opacity = clamp(e.life / 0.7, 0, 1);
      } else if (e.obj.material) e.obj.material.opacity = clamp(e.life / 0.07, 0, 1);
      if (e.life <= 0) { scene.remove(e.obj); return false; }
      return true;
    });

    // mode timers
    if (S.mode === 'br' && p.alive) {
      var z = S.zone;
      z.timer -= dt;
      if (z.timer <= 0 && z.target > 12) {
        z.target = Math.max(12, z.target * 0.62);
        z.x = clamp(z.x + rand(-10, 10), -24, 24);
        z.z = clamp(z.z + rand(-10, 10), -24, 24);
        z.timer = 20;
        banner('⚠ ZONE SHRINKING', 2000);
      }
      z.radius += (z.target - z.radius) * Math.min(1, dt * 0.12);
      if (S.zoneWall) {
        S.zoneWall.scale.set(z.radius, 1, z.radius);
        S.zoneWall.position.x = z.x; S.zoneWall.position.z = z.z;
      }
      var pd = Math.hypot(pos.x - z.x, pos.z - z.z);
      if (pd > z.radius) {
        S.zoneTick = (S.zoneTick || 0) + dt;
        if (S.zoneTick > 1) { S.zoneTick = 0; banner('GET INSIDE THE ZONE!', 900); damagePlayer(6, 'THE ZONE'); }
      }
    }
    if ((S.mode === 'survival' || S.mode === 'zombie') && S.waveTimer > 0) {
      S.waveTimer -= dt;
      if (S.waveTimer <= 0) spawnWave();
    }
    if (S.mode === 'training') {
      S.timeLeft -= dt;
      if (S.timeLeft <= 0) { S.timeLeft = 0; endMatch(S.score >= 600, 'Score ' + S.score + ' · ' + S.kills + ' targets down'); }
    }
    if (S.respawnTimer > 0) {
      S.respawnTimer -= dt;
      if (S.respawnTimer <= 0 && S.mode === 'tdm') {
        p.hp = p.maxHp; p.alive = true; S.playerDeadT = 0;
        p.mesh.rotation.x = 0;
        pos.set(SPAWNS[0][0], 0, SPAWNS[0][1]);
        banner('BACK IN THE FIGHT', 1400);
        updateHUD();
      }
    }
    // multiplayer state sync (~15/s)
    if (S.mp) {
      S.stateTimer -= dt;
      if (S.stateTimer <= 0) {
        S.stateTimer = 0.066;
        var act = (S.crouching ? 1 : 0) | (S.emoteT > 0 ? 2 : 0) |
                  (S.abilityT > 0 ? 4 : 0) | (firing ? 8 : 0);
        S.mp.sendState(pos.x, pos.y, pos.z, S.yaw, act);
      }
    }
    S.minimapTimer -= dt;
    if (S.minimapTimer <= 0) {
      S.minimapTimer = 0.12; drawMinimap();
      $('hudObjective').textContent = objectiveText();
      updateAbilityHud();
      $('healthFill').style.width = clamp(p.hp / p.maxHp * 100, 0, 100) + '%';
      $('healthText').textContent = Math.max(0, Math.ceil(p.hp)) +
        (S.shield > 0 ? ' 🛡' + Math.ceil(S.shield) : '');
    }
  }

  function resize() {
    if (!renderer) return;
    renderer.setSize(innerWidth, innerHeight);
    if (camera) { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  }
  window.addEventListener('resize', resize);

  /* ---------------- input ---------------- */
  function isTouch() { return 'ontouchstart' in window || navigator.maxTouchPoints > 0; }
  function lockPointer() {
    try {
      var p = $('gameCanvas').requestPointerLock();
      if (p && p.catch) p.catch(function () { /* browser cooldown; click canvas to retry */ });
    } catch (e) { /* drag-look fallback still works */ }
  }
  function bindInput() {
    var canvas = $('gameCanvas');
    document.addEventListener('keydown', function (e) {
      keys[e.code] = true;
      if (!S || !S.running) return;
      if (e.code === 'Space') { e.preventDefault(); jump(); }
      if (e.code === 'KeyR') reload();
      if (e.code === 'KeyQ') activateAbility();
      if (e.code === 'KeyB') playEmote();
      if (e.code === 'KeyC' && !e.repeat) S.crouchToggle = !S.crouchToggle;
      if (e.code === 'Digit1') switchWeapon('ar');
      if (e.code === 'Digit2') switchWeapon('smg');
      if (e.code === 'Digit3') switchWeapon('sniper');
      if (e.code === 'KeyP') togglePause();
    });
    document.addEventListener('keyup', function (e) { keys[e.code] = false; });

    canvas.addEventListener('mousedown', function (e) {
      if (!S || !S.running || S.paused) return;
      if (e.button === 0) {
        if (!isTouch() && document.pointerLockElement !== canvas) {
          lockPointer();
        }
        firing = true;
      }
      if (e.button === 2) aiming = true;
      dragging = true; lastDrag = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener('mouseup', function (e) {
      if (e.button === 0) firing = false;
      if (e.button === 2) aiming = false;
      dragging = false;
    });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('mousemove', function (e) {
      if (!S || !S.running || S.paused) return;
      var dx, dy;
      if (document.pointerLockElement === canvas) { dx = e.movementX; dy = e.movementY; }
      else if (dragging && lastDrag) {
        dx = e.clientX - lastDrag.x; dy = e.clientY - lastDrag.y;
        lastDrag = { x: e.clientX, y: e.clientY };
      } else return;
      look(dx, dy);
    });
    document.addEventListener('pointerlockchange', function () {
      var locked = document.pointerLockElement === canvas;
      $('lockPrompt').classList.toggle('hidden', locked || isTouch() || !S || !S.running || S.paused);
      if (!locked && S && S.running && !S.paused && S.wasLocked && !S.ended) togglePause(true);
      S && (S.wasLocked = locked);
    });
    $('lockPrompt').addEventListener('click', function () {
      lockPointer();
    });

    // touch look (drag on canvas, right side mainly)
    canvas.addEventListener('touchstart', function (e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (t.clientX > innerWidth * 0.35 && !touchLook)
          touchLook = { id: t.identifier, x: t.clientX, y: t.clientY };
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (touchLook && t.identifier === touchLook.id) {
          look((t.clientX - touchLook.x) * 2.4, (t.clientY - touchLook.y) * 2.4);
          touchLook.x = t.clientX; touchLook.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    var endTouch = function (e) {
      for (var i = 0; i < e.changedTouches.length; i++)
        if (touchLook && e.changedTouches[i].identifier === touchLook.id) touchLook = null;
    };
    canvas.addEventListener('touchend', endTouch);
    canvas.addEventListener('touchcancel', endTouch);

    // joystick
    var joy = $('joystick'), knob = $('joystickKnob'), joyId = null;
    function joyMove(t) {
      var r = joy.getBoundingClientRect();
      var dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
      var d = Math.hypot(dx, dy), max = r.width / 2 - 8;
      if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      joyVec.x = dx / max; joyVec.y = dy / max;
    }
    joy.addEventListener('touchstart', function (e) {
      joyId = e.changedTouches[0].identifier; joyMove(e.changedTouches[0]); e.preventDefault();
    }, { passive: false });
    joy.addEventListener('touchmove', function (e) {
      for (var i = 0; i < e.changedTouches.length; i++)
        if (e.changedTouches[i].identifier === joyId) joyMove(e.changedTouches[i]);
      e.preventDefault();
    }, { passive: false });
    var joyEnd = function () {
      joyId = null; joyVec.x = 0; joyVec.y = 0;
      knob.style.transform = 'translate(-50%,-50%)';
    };
    joy.addEventListener('touchend', joyEnd); joy.addEventListener('touchcancel', joyEnd);

    function holdBtn(id, on, off) {
      var el = $(id);
      el.addEventListener('touchstart', function (e) { e.preventDefault(); el.classList.add('held'); on(); }, { passive: false });
      el.addEventListener('touchend', function (e) { e.preventDefault(); el.classList.remove('held'); if (off) off(); }, { passive: false });
      el.addEventListener('mousedown', function () { on(); });
      el.addEventListener('mouseup', function () { if (off) off(); });
    }
    holdBtn('btnShoot', function () { firing = true; }, function () { firing = false; });
    holdBtn('btnAim', function () { aiming = !aiming; $('btnAim').classList.toggle('held', aiming); });
    holdBtn('btnJump', function () { jump(); });
    holdBtn('btnReload', function () { if (S) reload(); });
    holdBtn('btnWeapon', function () {
      if (!S) return;
      var i = WEAPON_ORDER.indexOf(S.weapon);
      switchWeapon(WEAPON_ORDER[(i + 1) % WEAPON_ORDER.length]);
    });
    holdBtn('btnCrouch', function () {
      if (!S) return;
      S.crouchToggle = !S.crouchToggle;
      $('btnCrouch').classList.toggle('held', S.crouchToggle);
    });
    holdBtn('btnAbility', function () { activateAbility(); });
    holdBtn('btnEmote', function () { playEmote(); });

    $('pauseBtn').addEventListener('click', function () { togglePause(); });
    $('resumeBtn').addEventListener('click', function () { togglePause(false); });
    $('restartBtn').addEventListener('click', function () {
      if (callbacks.onRestart) callbacks.onRestart();
    });
    $('quitBtn').addEventListener('click', quit);
    $('againBtn').addEventListener('click', function () {
      if (callbacks.onRestart) callbacks.onRestart();
    });
    $('rematchBtn').addEventListener('click', function () {
      $('rematchBtn').disabled = true;
      $('rematchBtn').textContent = 'REMATCH VOTED ✓';
      var st = $('rematchStatus');
      st.textContent = 'Waiting for the whole squad to vote REMATCH…';
      st.classList.remove('hidden');
      if (callbacks.onRematch) callbacks.onRematch();
    });
    $('lobbyBtn').addEventListener('click', quit);
  }
  function look(dx, dy) {
    var sens = 0.0023 * (S.settings.sensitivity || 1);
    S.yaw -= dx * sens;
    S.pitch = clamp(S.pitch + (S.settings.invertY ? dy : -dy) * sens, -1.15, 1.15);
  }
  function jump() {
    if (!S || !S.running || S.paused || !S.player.alive || !S.grounded) return;
    S.vy = 8.6; S.grounded = false; S.crouchToggle = false; S.emoteT = 0;
    window.VSAudio.jump();
  }
  function togglePause(force) {
    if (!S || S.ended) return;
    S.paused = typeof force === 'boolean' ? force : !S.paused;
    firing = false;
    $('pauseMenu').classList.toggle('hidden', !S.paused);
    if (S.paused && document.pointerLockElement) document.exitPointerLock();
    if (!S.paused) {
      clock.getDelta();
      if (!isTouch()) lockPointer();
    }
  }
  function quit() {
    stopLoop();
    if (document.pointerLockElement) document.exitPointerLock();
    var wasMp = S && S.mode === 'multiplayer';
    S = null; firing = false; aiming = false; keys = {}; joyVec = { x: 0, y: 0 };
    var bc = $('btnCrouch'); if (bc) bc.classList.remove('held');
    if (callbacks.onQuit) callbacks.onQuit(wasMp);
  }

  window.VSGame = {
    WEAPONS: WEAPONS, OBSTACLES: OBSTACLES, ARENA: ARENA,
    init: function (cb) { callbacks = cb || {}; bindInput(); },
    start: start,
    isTouch: isTouch,
    requestLock: function () {
      if (!isTouch()) lockPointer(); else $('lockPrompt').classList.add('hidden');
    },
    /* multiplayer events (server-authoritative) */
    remoteJoined: function (r) { addRemote(r); feed('<b>' + esc(r.name) + '</b> joined the match'); },
    remoteLeft: function (id, name) {
      if (S && S.remotes[id]) { scene.remove(S.remotes[id].mesh); delete S.remotes[id]; }
      feed('<b>' + esc(name || 'PLAYER') + '</b> left');
    },
    remoteState: function (id, x, y, z, ry, act) {
      if (S && S.remotes[id]) {
        S.remotes[id].target = { x: x, y: y, z: z, ry: ry };
        S.remotes[id].act = act || 0;
        if (act & 8) S.remotes[id].recoil = 1;
      }
    },
    remoteHit: function (targetId, shooterId, hp, myId) {
      if (!S) return;
      if (targetId === myId) {
        S.player.hp = hp;
        var f = $('damageFlash'); f.style.opacity = '1';
        setTimeout(function () { f.style.opacity = '0'; }, 130);
        window.VSAudio.hurt(); updateHUD();
      } else if (S.remotes[targetId]) {
        var r = S.remotes[targetId]; r.hp = hp;
        r.hb.fg.scale.x = 1.18 * clamp(hp / 100, 0, 1);
        burst(r.mesh.position.clone().setY(1.3), 0xe10600, 10);
        if (shooterId === myId) hitmarker(false);
      }
    },
    remoteDeath: function (targetId, killerId, scores, myId, nameOf) {
      if (!S) return;
      feed('<b>' + esc(nameOf(killerId)) + '</b> ▸ ' + esc(nameOf(targetId)));
      if (scores && scores[myId]) { S.kills = scores[myId].kills; S.deaths = scores[myId].deaths; }
      if (targetId === myId) {
        S.player.alive = false; S.player.hp = 0; S.playerDeadT = 0;
        burst(S.player.mesh.position.clone().setY(1.2), 0xe10600, 36);
        banner('ELIMINATED — RESPAWNING…', 2800);
      } else if (S.remotes[targetId]) {
        var r = S.remotes[targetId]; r.alive = false; r.hp = 0; r.deadT = 0;
        burst(r.mesh.position.clone().setY(1.2), 0xe10600, 34);
        if (killerId === myId) { window.VSAudio.kill(); hitmarker(true); }
      }
      updateHUD();
      if (scores) {
        Object.keys(scores).forEach(function (id) {
          if (scores[id].kills >= 10 && !S.ended)
            endMatch(id === myId, id === myId ? 'You reached 10 kills first' : nameOf(id) + ' reached 10 kills first');
        });
      }
    },
    remoteRespawn: function (playerId, x, y, z, hp, myId) {
      if (!S) return;
      if (playerId === myId) {
        S.player.alive = true; S.player.hp = hp; S.playerDeadT = 0;
        S.player.mesh.rotation.x = 0;
        S.player.mesh.position.set(x, y, z);
        banner('BACK IN THE FIGHT', 1400);
      } else if (S.remotes[playerId]) {
        var r = S.remotes[playerId];
        r.alive = true; r.hp = hp; r.deadT = 0; r.mesh.rotation.x = 0;
        r.mesh.visible = true; r.hb.fg.scale.x = 1.18;
        r.mesh.position.set(x, y, z); r.target = { x: x, y: y, z: z, ry: r.target.ry };
      }
      updateHUD();
    }
  };
})();
