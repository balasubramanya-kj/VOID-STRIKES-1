/* VOID STRIKES X — operator roster, procedural 3D character models,
   customization and animation rig (v1.2 — redesigned Operators screen, smoother detailed rigs).
   All characters are ORIGINAL designs built in code from shaped Three.js
   parts (tapered cylinders, spheres, boxes, cones) with an articulated
   rig — stylized-realistic proportions, not photorealistic GLB scans and
   not copied from any existing game. Optional GLB preview hook: see
   models/README.md (window.VSGLTFLoader + models/<id>.glb). */
(function () {
  'use strict';

  /* ---------------- roster ----------------
     armor = fraction of incoming bot damage blocked (single-player)
     aim   = spread multiplier (lower = tighter)
     stealth = enemy bot accuracy multiplier against you (lower = harder to hit)
     reload = reload-time multiplier (lower = faster)                    */
  var CHARACTERS = [
    { id: 'ghost', name: 'GHOST', role: 'STEALTH ASSASSIN', price: 400,
      hp: 85, speed: 1.18, armor: 0.00, aim: 0.95, stealth: 0.70, reload: 1.0,
      css: '#5a7d99', accent: 0x5fb8d8, skin: 0xbd9276, hair: 'hood', hairColor: 0x1a1a20,
      build: { h: 0.99, shoulder: 0.88, torso: 0.86, hips: 0.90 },
      outfit: 'stealth', mask: 'visor', helmet: 'hood',
      desc: 'A shadow with a rifle. Fast, silent and almost impossible to track — but fragile if caught in the open.',
      ability: { name: 'PHANTOM STEP', cd: 22, dur: 4,
        desc: 'For 4s: +25% move speed and enemy bots are far less accurate against you.' },
      stance: { lean: 0.10, swing: 1.0, idle: 0.6 } },
    { id: 'raven', name: 'RAVEN', role: 'TACTICAL SOLDIER', price: 0,
      hp: 100, speed: 1.05, armor: 0.05, aim: 0.92, stealth: 0.90, reload: 0.90,
      css: '#c0271d', accent: 0xd81f14, skin: 0x9c6a48, hair: 'undercut', hairColor: 0x14100c,
      build: { h: 1.0, shoulder: 0.94, torso: 0.94, hips: 0.97 },
      outfit: 'void', mask: 'none', helmet: 'helmet',
      desc: 'The disciplined all-rounder of the VOID. Balanced stats, fast hands, and eyes on every enemy.',
      ability: { name: 'RECON PULSE', cd: 24, dur: 5,
        desc: 'For 5s: all enemies are revealed on your minimap. Passive: 10% faster reloads.' },
      stance: { lean: 0.05, swing: 1.0, idle: 1.0 } },
    { id: 'venom', name: 'VENOM', role: 'COMBAT SPECIALIST', price: 700,
      hp: 105, speed: 1.0, armor: 0.08, aim: 1.0, stealth: 0.95, reload: 1.0,
      css: '#4d9b2a', accent: 0x7ac74f, skin: 0x7d5133, hair: 'mohawk', hairColor: 0x2a4d14,
      build: { h: 1.0, shoulder: 1.0, torso: 0.98, hips: 0.97 },
      outfit: 'toxic', mask: 'fang', helmet: 'none',
      desc: 'Toxic-green brawler who shrugs off wounds mid-fight and keeps pushing when others fall back.',
      ability: { name: 'ADRENAL SURGE', cd: 26, dur: 5,
        desc: 'Regenerate 30 HP over 5 seconds. (Single-player only; visual online.)' },
      stance: { lean: 0.07, swing: 1.05, idle: 1.3 } },
    { id: 'phantom', name: 'PHANTOM', role: 'SNIPER EXPERT', price: 900,
      hp: 90, speed: 1.02, armor: 0.03, aim: 0.70, stealth: 0.75, reload: 1.05,
      css: '#6a5acd', accent: 0x9a86d8, skin: 0xd6b294, hair: 'long', hairColor: 0xd8d3c8,
      build: { h: 1.03, shoulder: 0.86, torso: 0.84, hips: 0.88 },
      outfit: 'royal', mask: 'half', helmet: 'hood',
      desc: 'One breath, one shot. The steadiest aim in the VOID and a scope that never wavers.',
      ability: { name: 'DEADEYE', cd: 24, dur: 5,
        desc: 'For 5s: near-zero weapon spread and deeper aim zoom.' },
      stance: { lean: 0.03, swing: 0.85, idle: 0.4 } },
    { id: 'titan', name: 'TITAN', role: 'HEAVY ARMOUR SOLDIER', price: 1000,
      hp: 150, speed: 0.85, armor: 0.18, aim: 1.05, stealth: 1.10, reload: 1.1,
      css: '#b57724', accent: 0xd98a2b, skin: 0x64401f, hair: 'baldbeard', hairColor: 0x2b1c10,
      build: { h: 1.07, shoulder: 1.24, torso: 1.26, hips: 1.15 },
      outfit: 'desert', mask: 'full', helmet: 'helmet',
      desc: 'A walking fortress in layered plate. Slow, loud, and almost impossible to bring down.',
      ability: { name: 'AEGIS SHIELD', cd: 28, dur: 5,
        desc: 'Gain a 50-point energy shield for 5s that absorbs damage first. (Single-player only; visual online.)' },
      stance: { lean: 0.04, swing: 0.7, idle: 0.7 } },
    { id: 'nova', name: 'NOVA', role: 'FEMALE COMMANDO', price: 600,
      hp: 95, speed: 1.12, armor: 0.04, aim: 0.90, stealth: 0.85, reload: 0.95,
      css: '#c2184f', accent: 0xc2184f, skin: 0xa56f4a, hair: 'ponytail', hairColor: 0x3a1408,
      build: { h: 0.97, shoulder: 0.82, torso: 0.80, hips: 1.02, female: true },
      outfit: 'crimson', mask: 'none', helmet: 'cap',
      desc: 'Lightning-fast commando with a void-dash that breaks any crossfire. Speed is her armour.',
      ability: { name: 'VOID DASH', cd: 18, dur: 2,
        desc: 'Dash forward in a burst of speed, then +20% move speed for 2s.' },
      stance: { lean: 0.08, swing: 1.15, idle: 1.4 } },
    { id: 'blaze', name: 'BLAZE', role: 'ASSAULT SPECIALIST', price: 500,
      hp: 110, speed: 1.08, armor: 0.06, aim: 1.02, stealth: 1.0, reload: 0.95,
      css: '#c24e02', accent: 0xd95d0f, skin: 0xc98a5e, hair: 'spiky', hairColor: 0x7a2d08,
      build: { h: 1.01, shoulder: 1.02, torso: 0.98, hips: 0.97 },
      outfit: 'ember', mask: 'half', helmet: 'none',
      desc: 'First through the door, last to stop firing. Overdrive turns his rifle into a flamethrower of bullets.',
      ability: { name: 'OVERDRIVE', cd: 24, dur: 5,
        desc: 'For 5s: 25% faster fire rate and 40% faster reloads.' },
      stance: { lean: 0.09, swing: 1.1, idle: 1.5 } },
    { id: 'wraith', name: 'WRAITH', role: 'VOID INFILTRATOR', price: 1100,
      hp: 88, speed: 1.16, armor: 0.02, aim: 0.86, stealth: 0.58, reload: 0.92,
      css: '#18b8a6', accent: 0x2ee6c8, skin: 0x6e4a35, hair: 'bun', hairColor: 0x06231f,
      build: { h: 1.0, shoulder: 0.84, torso: 0.80, hips: 0.88, female: true },
      outfit: 'wraith', mask: 'visor', helmet: 'hood',
      desc: 'A teal-lit infiltrator who slips through sightlines like smoke. Fragile, precise, and nearly invisible while her veil is up.',
      ability: { name: 'VOID VEIL', cd: 24, dur: 4,
        desc: 'For 4s: +18% move speed, enemy bots are far less accurate against you, and your footsteps go silent.' },
      stance: { lean: 0.13, swing: 1.05, idle: 0.45 } },
    { id: 'shadow', name: 'SHADOW', role: 'SILENT WARRIOR', price: 800,
      hp: 92, speed: 1.14, armor: 0.04, aim: 0.88, stealth: 0.65, reload: 1.0,
      css: '#3d4451', accent: 0xc40500, skin: 0x8f6242, hair: 'bun', hairColor: 0x0c0c10,
      build: { h: 0.98, shoulder: 0.90, torso: 0.86, hips: 0.92 },
      outfit: 'stealth', mask: 'full', helmet: 'none',
      desc: 'Crouch-walks at near-full speed and strikes from darkness. You will not hear the shot that ends you.',
      ability: { name: 'SHADOW STRIKE', cd: 26, dur: 5,
        desc: 'For 5s: +25% weapon damage. Passive: much faster crouch movement. (Damage bonus single-player only.)' },
      stance: { lean: 0.12, swing: 1.0, idle: 0.5 } }
  ];


  /* v1.2 showcase metadata: rarity, biography, signature weapon.
     Signature weapon is a recommendation mapped to the 3 real weapons;
     the player can override it on the Operators screen / Armory. */
  var RARITIES = {
    RARE:      { color: '#4db8ff', glow: 'rgba(77,184,255,.45)' },
    EPIC:      { color: '#b79cff', glow: 'rgba(183,156,255,.45)' },
    LEGENDARY: { color: '#ffb03d', glow: 'rgba(255,176,61,.5)' },
    MYTHIC:    { color: '#ff2a1f', glow: 'rgba(255,42,31,.55)' }
  };
  var META = {
    ghost:   { rarity: 'EPIC', weapon: 'smg',
      bio: 'A former signals interceptor who erased his own record before joining the VOID. GHOST crosses kill-zones unseen, strikes at arm\'s length with his SMG, and is gone before the echo fades. Catching him in the open is the only way to stop him — and he rarely allows it.' },
    raven:   { rarity: 'RARE', weapon: 'ar',
      bio: 'Squad leader material: disciplined, patient and impossible to panic. RAVEN\'s recon pulse paints every hostile on the minimap, turning ambushes into executions. The VOID trusts RAVEN to hold any line, on any map, with any team.' },
    venom:   { rarity: 'EPIC', weapon: 'smg',
      bio: 'A close-quarters brawler who treats wounds as a suggestion. VENOM\'s adrenal surge knits him back together mid-firefight while his SMG chews through cover. He does not retreat; the toxic green is a warning, not camouflage.' },
    phantom: { rarity: 'LEGENDARY', weapon: 'sniper',
      bio: 'Nobody has seen PHANTOM miss twice. A long-range duelist with a heartbeat like a metronome, she ends fights from ridges other operators cannot even see. When the Deadeye trance takes hold, the scope simply does not move.' },
    titan:   { rarity: 'MYTHIC', weapon: 'ar',
      bio: 'Seven feet of layered plate and stubbornness. TITAN walks through fire that would delete a squad, his aegis shield flaring as rounds spark off the armour. Slow and loud by design — the enemy is meant to look at him while his team flanks.' },
    nova:    { rarity: 'EPIC', weapon: 'smg',
      bio: 'The fastest commando in the VOID, NOVA treats crossfire as a suggestion. Her void-dash breaks tracking, angles and morale in a single burst. By the time a squad re-aims, she is already inside their formation with her SMG singing.' },
    blaze:   { rarity: 'RARE', weapon: 'ar',
      bio: 'First through the door, last to stop firing. BLAZE\'s overdrive rig spins his rifle and hands to a blur, turning every breach into a firestorm. Reckless on paper, surgical in practice — the scorch marks are always on the enemy side.' },
    wraith:  { rarity: 'MYTHIC', weapon: 'dmr',
      bio: 'WRAITH was a courier in the flooded districts who learned every blind corner by heart. Her void veil bends attention away from her silhouette while she repositions with a marksman rifle. Squads swear she teleports; she simply knows where nobody looks.' },
    shadow:  { rarity: 'LEGENDARY', weapon: 'sniper',
      bio: 'A silent warrior who crouch-walks at near-full speed and strikes from darkness. SHADOW\'s longshot speaks once, from nowhere, and the shadow strike that follows hits harder than any round should. You will not hear the shot that ends you.' }
  };
  CHARACTERS.forEach(function (c) {
    var m = META[c.id] || {};
    c.rarity = m.rarity || 'RARE';
    c.rarityColor = (RARITIES[c.rarity] || RARITIES.RARE).color;
    c.bio = m.bio || c.desc;
    c.weapon = m.weapon || 'ar';
  });

  var OUTFITS = {
    signature: { name: 'SIGNATURE' },
    void:    { name: 'VOID RED',    primary: 0x8a1a12, secondary: 0x232328, pants: 0x2c2c33, accent: 0xd81f14 },
    stealth: { name: 'STEALTH',     primary: 0x36444f, secondary: 0x1a2129, pants: 0x242e38, accent: 0x5fb8d8 },
    desert:  { name: 'DESERT',      primary: 0x8a6a3a, secondary: 0x52402a, pants: 0x6e5636, accent: 0xd98a2b },
    jungle:  { name: 'JUNGLE',      primary: 0x335733, secondary: 0x213021, pants: 0x2e452e, accent: 0x7ac74f },
    arctic:  { name: 'ARCTIC',      primary: 0xaab4be, secondary: 0x525c66, pants: 0x7c8690, accent: 0xd81f14 },
    toxic:   { name: 'TOXIC',       primary: 0x305214, secondary: 0x16220e, pants: 0x24351a, accent: 0x7ac74f },
    royal:   { name: 'VOID ROYAL',  primary: 0x43306b, secondary: 0x1d1733, pants: 0x2a2044, accent: 0x9a86d8 },
    crimson: { name: 'CRIMSON',     primary: 0x6e1220, secondary: 0x241016, pants: 0x30161e, accent: 0xb3122e },
    ember:   { name: 'EMBER',       primary: 0x6e2a10, secondary: 0x251812, pants: 0x2e2018, accent: 0xd95d0f },
    wraith:  { name: 'VOID VEIL',   primary: 0x0d3d3a, secondary: 0x0a1518, pants: 0x12262a, accent: 0x2ee6c8 }
  };
  var WEAPON_SKINS = {
    void:    { name: 'VOID STEEL', body: 0x2e3138, accent: 0x8f1d16, glow: 0xd81f14 },
    gold:    { name: 'LEGEND GOLD', body: 0x8a6d1f, accent: 0xffd23f, glow: 0xffe27a },
    crimson: { name: 'CRIMSON FANG', body: 0x401218, accent: 0x8f1d16, glow: 0xd81f14 },
    frost:   { name: 'FROSTBITE', body: 0x9fc6d8, accent: 0x2a7ab8, glow: 0x7dd7ff },
    toxic:   { name: 'TOXIC', body: 0x1e3310, accent: 0x59d13d, glow: 0x9dff57 },
    carbon:  { name: 'CARBON', body: 0x1a1a1e, accent: 0x3a3a42, glow: 0xffffff },
    /* Phase 4 coin-unlock skins (Armory) */
    neon:    { name: 'NEON PULSE', body: 0x14142a, accent: 0xff2a9d, glow: 0x00e5ff, price: 350 },
    magma:   { name: 'MAGMA CORE', body: 0x2a1008, accent: 0xff6a00, glow: 0xffb03d, price: 500 },
    royalvoid:{ name: 'ROYAL VOID', body: 0x2a1a4a, accent: 0x9a5cff, glow: 0xd0a8ff, price: 650 },
    spectre: { name: 'SPECTRE', body: 0xd8dce2, accent: 0x8a94a6, glow: 0xffffff, price: 800 }
  };
  var GEAR_COLORS = {
    black: { name: 'BLACK', hex: 0x222228 }, red: { name: 'VOID RED', hex: 0x8f1d16 },
    tan: { name: 'TAN', hex: 0x8a6b3d }, olive: { name: 'OLIVE', hex: 0x44512e },
    white: { name: 'WHITE', hex: 0xd8dce2 }, blue: { name: 'STEEL BLUE', hex: 0x2a4d6e }
  };
  var OPTIONS = {
    outfit: Object.keys(OUTFITS).map(function (k) { return [k, OUTFITS[k].name]; }),
    mask: [['default', 'SIGNATURE'], ['none', 'NO MASK'], ['half', 'HALF MASK'],
           ['full', 'FULL MASK'], ['visor', 'GLOW VISOR'], ['fang', 'FANG MASK']],
    helmet: [['default', 'SIGNATURE'], ['none', 'NONE'], ['cap', 'TACTICAL CAP'],
             ['helmet', 'HELMET'], ['hood', 'HOOD'], ['headset', 'HEADSET']],
    gloves: Object.keys(GEAR_COLORS).map(function (k) { return [k, GEAR_COLORS[k].name]; }),
    boots: Object.keys(GEAR_COLORS).map(function (k) { return [k, GEAR_COLORS[k].name]; }),
    backpack: [['default', 'SIGNATURE'], ['none', 'NONE'], ['small', 'SMALL PACK'], ['large', 'LARGE PACK']],
    vest: [['default', 'SIGNATURE'], ['light', 'LIGHT VEST'], ['heavy', 'HEAVY PLATE']],
    weaponSkin: Object.keys(WEAPON_SKINS).map(function (k) { return [k, WEAPON_SKINS[k].name]; }),
    emote: [['victory', 'VICTORY RAISE'], ['salute', 'SALUTE'], ['dance', 'VOID DANCE'], ['flex', 'VOID FLEX 🔒 PASS T7']]
  };
  var ANIMATION_STATES = ['idle', 'walk', 'run', 'sprint', 'jump', 'crouch',
                          'shoot', 'reload', 'victory', 'defeat', 'emote'];

  function byId(id) {
    for (var i = 0; i < CHARACTERS.length; i++) if (CHARACTERS[i].id === id) return CHARACTERS[i];
    return CHARACTERS[1]; // raven
  }
  function defaultCustom() {
    return { outfit: 'signature', mask: 'default', helmet: 'default', gloves: 'black',
             boots: 'black', backpack: 'default', vest: 'default',
             weaponSkin: 'void', emote: 'victory' };
  }
  function valid(table, v, fallback) { return table[v] ? v : fallback; }
  function validOpt(key, v, fallback) {
    var opts = OPTIONS[key];
    for (var i = 0; i < opts.length; i++) if (opts[i][0] === v) return v;
    return fallback;
  }
  function normalizeCustom(c) {
    c = c && typeof c === 'object' ? c : {};
    var d = defaultCustom();
    return {
      outfit: valid(OUTFITS, c.outfit, d.outfit),
      mask: validOpt('mask', c.mask, d.mask),
      helmet: validOpt('helmet', c.helmet, d.helmet),
      gloves: valid(GEAR_COLORS, c.gloves, d.gloves),
      boots: valid(GEAR_COLORS, c.boots, d.boots),
      backpack: validOpt('backpack', c.backpack, d.backpack),
      vest: validOpt('vest', c.vest, d.vest),
      weaponSkin: valid(WEAPON_SKINS, c.weaponSkin, d.weaponSkin),
      emote: validOpt('emote', c.emote, d.emote)
    };
  }

  /* ---------------- shared geometry / material caches ---------------- */
  var geoCache = {}, matCache = {};
  function geo(kind, a, b, c, d) {
    var key = kind + '|' + [a, b, c, d].map(function (v) {
      return typeof v === 'number' ? v.toFixed(3) : v;
    }).join('|');
    if (!geoCache[key]) {
      if (kind === 'box') geoCache[key] = new THREE.BoxGeometry(a, b, c);
      else if (kind === 'sph') geoCache[key] = new THREE.SphereGeometry(a, b || 22, c || 16);
      else if (kind === 'cyl') geoCache[key] = new THREE.CylinderGeometry(a, b, c, d || 20);
      else if (kind === 'cone') geoCache[key] = new THREE.ConeGeometry(a, b, c || 12);
      else if (kind === 'cap') geoCache[key] = new THREE.CapsuleGeometry(a, b, 6, 16);
      else if (kind === 'tor') geoCache[key] = new THREE.TorusGeometry(a, b, 8, 18);
    }
    return geoCache[key];
  }

  var fabricTex = null, fabricTried = false;
  function getFabricTex() {
    if (fabricTried) return fabricTex;
    fabricTried = true;
    try {
      var cv = document.createElement('canvas'); cv.width = cv.height = 128;
      var x = cv.getContext('2d');
      x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
      for (var i = 0; i < 128; i += 3) {
        x.fillStyle = i % 6 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.20)';
        x.fillRect(0, i, 128, 1); x.fillRect(i, 0, 1, 128);
      }
      for (var n = 0; n < 900; n++) {
        x.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.12)';
        x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
      }
      fabricTex = new THREE.CanvasTexture(cv);
      fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping;
      fabricTex.repeat.set(3, 3);
    } catch (e) { fabricTex = null; }
    return fabricTex;
  }
  function mat(color, rough, metal, emissive) {
    var key = color + '|' + (rough || 0.85) + '|' + (metal || 0.05) + '|' + (emissive || 0);
    if (!matCache[key]) {
      matCache[key] = new THREE.MeshStandardMaterial({
        color: color, roughness: rough == null ? 0.82 : rough,
        metalness: metal == null ? 0.08 : metal,
        emissive: emissive || 0x000000, emissiveIntensity: emissive ? 0.72 : 0,
        envMapIntensity: 0.85 // Phase 6 sheen under HD lighting
      });
      var ft = (rough == null || rough >= 0.8) ? getFabricTex() : null;
      if (ft) { matCache[key].bumpMap = ft; matCache[key].bumpScale = 0.06; }
    }
    return matCache[key];
  }
  function add(parent, geometry, material, x, y, z, rx, ry, rz, sx, sy, sz) {
    var m = new THREE.Mesh(geometry, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    if (sx != null) m.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  function group(parent, x, y, z) {
    var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0);
    parent.add(g); return g;
  }

  /* ---------------- weapon model ---------------- */
  function buildWeapon(weaponId, skinId) {
    var skin = WEAPON_SKINS[skinId] || WEAPON_SKINS.void;
    var body = mat(skin.body, 0.45, 0.55), dark = mat(0x0c0c0e, 0.5, 0.5);
    var accent = mat(skin.accent, 0.4, 0.4), glow = mat(skin.glow, 0.3, 0.1, skin.glow);
    var g = new THREE.Group();
    var L = weaponId === 'sniper' ? 1.25 : weaponId === 'dmr' ? 1.08 : weaponId === 'shotgun' ? 0.98 : weaponId === 'smg' ? 0.62 : 0.92;
    // receiver + stock + handguard (barrel points +Z, grip at origin)
    add(g, geo('box', 0.075, 0.13, L * 0.52), body, 0, 0.02, L * 0.10);
    add(g, geo('box', 0.07, 0.11, L * 0.30), dark, 0, 0.0, -L * 0.30, 0.10);
    add(g, geo('box', 0.085, 0.10, L * 0.34), body, 0, 0.01, L * 0.42);
    add(g, geo('box', 0.088, 0.018, L * 0.30), accent, 0, -0.028, L * 0.42); // thin accent stripe
    add(g, geo('cyl', 0.022, 0.022, L * 0.34), dark, 0, 0.035, L * 0.72, Math.PI / 2);
    add(g, geo('cyl', 0.038, 0.038, 0.09), dark, 0, 0.035, L * 0.90, Math.PI / 2); // muzzle
    add(g, geo('box', 0.06, 0.16, 0.075), dark, 0, -0.12, -L * 0.06, 0.35);        // grip
    var mag = add(g, geo('box', 0.055, weaponId === 'sniper' ? 0.16 : 0.24, 0.09),
                  dark, 0, -0.17, L * 0.16, 0.22);
    add(g, geo('box', 0.012, 0.014, L * 0.4), glow, 0, 0.092, L * 0.28);           // glow rail
    add(g, geo('box', 0.088, 0.012, 0.02), accent, 0.0, 0.02, L * 0.55);           // side stripe
    if (weaponId === 'shotgun') {
      // fat barrel + tube magazine + pump grip + shell rack + bead sight
      add(g, geo('cyl', 0.042, 0.042, L * 0.46), dark, 0, 0.045, L * 0.66, Math.PI / 2);
      add(g, geo('cyl', 0.052, 0.052, 0.10), accent, 0, 0.045, L * 0.90, Math.PI / 2);
      add(g, geo('cyl', 0.030, 0.030, L * 0.40), body, 0, -0.035, L * 0.60, Math.PI / 2);
      add(g, geo('box', 0.095, 0.085, 0.20), accent, 0, -0.045, L * 0.52); // pump
      for (var sh = 0; sh < 4; sh++)
        add(g, geo('cyl', 0.016, 0.016, 0.055), glow, 0.052, -0.01, -L * 0.02 + sh * 0.055, 0, 0, Math.PI / 2);
      add(g, geo('sph', 0.018), glow, 0, 0.105, L * 0.86); // bead
      mag.visible = false; // tube-fed, no box mag
    } else if (weaponId === 'dmr') {
      // marksman scope + long barrel + cheek riser + bipod
      add(g, geo('cyl', 0.030, 0.030, 0.34), dark, 0, 0.15, L * 0.10, Math.PI / 2);
      add(g, geo('cyl', 0.042, 0.042, 0.06), accent, 0, 0.15, L * 0.26, Math.PI / 2);
      add(g, geo('box', 0.03, 0.07, 0.03), dark, 0, 0.095, L * 0.02);
      add(g, geo('box', 0.075, 0.05, 0.24), accent, 0, 0.075, -L * 0.30); // cheek riser
      add(g, geo('cyl', 0.011, 0.011, 0.22), dark, -0.065, -0.13, L * 0.58, 0.5, 0, 0.5);
      add(g, geo('cyl', 0.011, 0.011, 0.22), dark, 0.065, -0.13, L * 0.58, 0.5, 0, -0.5);
      add(g, geo('box', 0.02, 0.05, 0.02), glow, 0, 0.10, L * 0.62);
    } else if (weaponId === 'sniper') {
      add(g, geo('cyl', 0.035, 0.035, 0.30), dark, 0, 0.14, L * 0.12, Math.PI / 2); // scope
      add(g, geo('cyl', 0.045, 0.045, 0.05), dark, 0, 0.14, L * 0.26, Math.PI / 2);
      add(g, geo('box', 0.03, 0.06, 0.03), dark, 0, 0.09, L * 0.05);
      add(g, geo('cyl', 0.012, 0.012, 0.24), dark, -0.07, -0.14, L * 0.62, 0.5, 0, 0.5); // bipod
      add(g, geo('cyl', 0.012, 0.012, 0.24), dark, 0.07, -0.14, L * 0.62, 0.5, 0, -0.5);
    } else {
      add(g, geo('box', 0.035, 0.09, 0.06), dark, 0, 0.13, L * 0.02);              // red-dot sight
      add(g, geo('box', 0.02, 0.045, 0.01), glow, 0, 0.135, L * 0.055);
      add(g, geo('box', 0.02, 0.07, 0.02), dark, 0, 0.10, L * 0.58);               // front post
    }
    if (weaponId === 'smg') add(g, geo('cyl', 0.045, 0.045, 0.16), dark, 0, 0.035, L * 0.82, Math.PI / 2);
    g.userData.mag = mag;
    g.userData.muzzleZ = L * 0.95;
    return g;
  }
  function setWeapon(rig, weaponId, skinId) {
    while (rig.weaponMount.children.length) rig.weaponMount.remove(rig.weaponMount.children[0]);
    var gun = buildWeapon(weaponId || 'ar', skinId || rig.custom.weaponSkin);
    rig.weaponMount.add(gun);
    rig.gun = gun; rig.magMesh = gun.userData.mag; rig.weaponId = weaponId || 'ar';
    return gun;
  }

  /* ---------------- character model ---------------- */
  function build(charId, custom, weaponId) {
    var ch = byId(charId);
    custom = normalizeCustom(custom);
    var scheme = custom.outfit === 'signature' ? OUTFITS[ch.outfit] : OUTFITS[custom.outfit];
    var primary = mat(scheme.primary, 0.9), secondary = mat(scheme.secondary, 0.92);
    var pants = mat(scheme.pants, 0.95), accent = mat(scheme.accent, 0.55, 0.2, scheme.accent);
    var accentPlain = mat(scheme.accent, 0.7);
    var skin = mat(ch.skin, 0.65), hairM = mat(ch.hairColor, 0.95);
    var dark = mat(0x141416, 0.8), strap = mat(0x0e0e10, 0.95);
    var gloveM = mat(GEAR_COLORS[custom.gloves].hex, 0.9);
    var bootM = mat(GEAR_COLORS[custom.boots].hex, 0.75);
    var b = ch.build;
    var root = new THREE.Group();
    var hipY = 1.01, hipW = 0.11 * b.hips, shoulderW = 0.255 * b.shoulder;

    /* legs */
    function leg(side) {
      var hip = group(root, side * hipW, hipY, 0);
      add(hip, geo('cap', 0.095 * b.hips, 0.30), pants, 0, -0.25, 0);                    // thigh (capsule)
      add(hip, geo('sph', 0.088 * b.hips), pants, 0, -0.06, 0.01, 0, 0, 0, 1, 1.3, 1); // quad volume
      add(hip, geo('box', 0.13, 0.20, 0.05), secondary, side * 0.09, -0.20, 0.02);      // thigh pouch
      add(hip, geo('tor', 0.095, 0.018), strap, 0, -0.38, 0, Math.PI / 2);              // leg strap
      var knee = group(hip, 0, -0.50, 0);
      add(knee, geo('sph', 0.085), secondary, 0, 0, 0.055, 0, 0, 0, 1, 1.15, 0.7);      // knee pad
      add(knee, geo('cap', 0.062, 0.29), pants, 0, -0.24, 0);                            // shin (capsule)
      add(knee, geo('sph', 0.066), pants, 0, -0.14, -0.032, 0, 0, 0, 0.95, 1.35, 0.95); // calf
      add(knee, geo('tor', 0.068, 0.016), strap, 0, -0.30, 0, Math.PI / 2);
      add(knee, geo('box', 0.11, 0.09, 0.22), bootM, 0, -0.475, 0.035);                // boot
      add(knee, geo('sph', 0.055), bootM, 0, -0.48, 0.145, 0, 0, 0, 0.98, 0.78, 1.15);  // rounded toe
      add(knee, geo('box', 0.10, 0.07, 0.05), bootM, 0, -0.485, -0.085);               // heel
      add(knee, geo('box', 0.115, 0.035, 0.28), dark, 0, -0.515, 0.06);                  // sole
      add(knee, geo('box', 0.115, 0.045, 0.10), accentPlain, 0, -0.45, -0.03);            // boot strap
      return { hip: hip, knee: knee };
    }
    var legL = leg(-1), legR = leg(1);

    /* hips + torso */
    var hips = group(root, 0, hipY, 0);
    add(hips, geo('sph', 0.19 * b.hips), pants, 0, 0.02, 0, 0, 0, 0, 1.2, 0.78, 0.86); // rounded pelvis
    add(hips, geo('box', 0.39 * b.hips, 0.09, 0.28), strap, 0, 0.13, 0);                // belt
    add(hips, geo('box', 0.10, 0.07, 0.03), accentPlain, 0, 0.13, 0.16);                // buckle
    [-0.16, 0.16].forEach(function (x) {
      add(hips, geo('box', 0.11, 0.14, 0.07), secondary, x * b.hips, 0.02, 0.14);       // belt pouches
    });
    add(hips, geo('box', 0.07, 0.22, 0.07), dark, 0.24 * b.hips, -0.02, 0.05, 0, 0, 0.12); // holster

    var torso = group(hips, 0, 0.14, 0);
    var chestR = 0.22 * b.torso;
    add(torso, geo('cyl', chestR, 0.175 * b.torso, 0.56), primary, 0, 0.28, 0, 0, 0, 0, 1.18, 1, 0.80); // jacket
    if (b.female) { // subtle chest shaping under the jacket
      add(torso, geo('sph', 0.085), primary, -0.095, 0.40, 0.13, 0, 0, 0, 1, 0.9, 0.75);
      add(torso, geo('sph', 0.085), primary, 0.095, 0.40, 0.13, 0, 0, 0, 1, 0.9, 0.75);
    }
    add(torso, geo('sph', chestR), primary, 0, 0.42, 0.01, 0, 0, 0, 1.20, 0.92, 0.84);  // rounded chest
    add(torso, geo('cap', 0.155 * b.torso, 0.22), primary, 0, 0.14, 0, 0, 0, 0, 1.14, 1, 0.80); // abdomen
    [-1, 1].forEach(function (sd) {
      add(torso, geo('sph', 0.105 * b.shoulder), primary, sd * shoulderW * 0.92, 0.53, 0, 0, 0, sd * -0.35, 1.25, 0.62, 1); // trapezius
    });
    add(torso, geo('box', 0.05, 0.52, 0.02), secondary, 0, 0.28, 0.185 * b.torso);      // zip line
    add(torso, geo('box', 0.34 * b.torso, 0.07, 0.26), secondary, 0, 0.545, 0);         // collar
    add(torso, geo('box', 0.40 * b.torso, 0.05, 0.30), accentPlain, 0, 0.035, 0);       // hem stripe

    /* vest */
    var vestStyle = custom.vest === 'default' ? (ch.id === 'titan' ? 'heavy' : 'light') : custom.vest;
    var vestW = (vestStyle === 'heavy' ? 0.47 : 0.41) * b.torso;
    add(torso, geo('box', vestW, vestStyle === 'heavy' ? 0.44 : 0.36, 0.13), secondary, 0, 0.33, 0.16);
    add(torso, geo('box', vestW * 0.8, 0.10, 0.03), accentPlain, 0, 0.47, 0.235);       // chest stripe
    var pouchN = vestStyle === 'heavy' ? 4 : 3;
    for (var i = 0; i < pouchN; i++) {
      var px = (i - (pouchN - 1) / 2) * 0.115;
      add(torso, geo('box', 0.095, 0.15, 0.06), primary, px, 0.20, 0.235);
      add(torso, geo('box', 0.095, 0.035, 0.065), strap, px, 0.285, 0.235);
    }
    add(torso, geo('sph', 0.13), dark, 0, 0.38, 0.20, 0, 0, 0, 1.15, 1.35, 0.42);        // rounded chest plate
    [-1, 1].forEach(function (sd) {
      add(torso, geo('box', 0.045, 0.30, 0.20), secondary, sd * vestW * 0.52, 0.30, 0.02); // side plate
    });
    add(torso, geo('sph', 0.028), accent, 0, 0.38, 0.255);                              // core light
    [-1, 1].forEach(function (s) {                                                      // shoulder straps
      add(torso, geo('box', 0.09, 0.30, 0.05), strap, s * 0.16 * b.torso, 0.48, 0.13, 0.5);
    });

    /* backpack */
    var packStyle = custom.backpack === 'default' ? (ch.id === 'titan' || ch.id === 'raven' ? 'large' : 'small')
                                                   : custom.backpack;
    if (packStyle !== 'none') {
      var big = packStyle === 'large';
      var pack = group(torso, 0, 0.32, -0.24);
      add(pack, geo('box', big ? 0.40 : 0.32, big ? 0.52 : 0.40, big ? 0.20 : 0.15), secondary, 0, 0, 0);
      add(pack, geo('box', big ? 0.30 : 0.24, 0.18, 0.06), primary, 0, -0.10, -0.12);
      add(pack, geo('box', big ? 0.42 : 0.34, 0.05, 0.16), accentPlain, 0, 0.20, -0.02);
      add(pack, geo('cyl', 0.055, 0.055, big ? 0.42 : 0.34), primary, 0, big ? 0.33 : 0.27, 0, 0, 0, Math.PI / 2); // bedroll
      add(pack, geo('cyl', 0.008, 0.008, 0.42), dark, 0.16, 0.42, 0, 0, 0, -0.12);     // antenna
      add(pack, geo('sph', 0.018), accent, 0.185, 0.63, 0);
    }

    /* arms */
    function arm(side) {
      var sh = group(torso, side * shoulderW, 0.50, 0);
      add(sh, geo('sph', vestStyle === 'heavy' ? 0.13 : 0.105), secondary, side * 0.03, 0.03, 0, 0, 0, 0, 1.15, 0.85, 1.15); // shoulder pad
      add(sh, geo('box', 0.16, 0.05, 0.16), accentPlain, side * 0.03, 0.10, 0);
      add(sh, geo('cap', 0.072 * b.shoulder, 0.20), primary, 0, -0.17, 0);               // upper arm (capsule)
      add(sh, geo('sph', 0.076 * b.shoulder), primary, 0, -0.10, 0.015, 0, 0, 0, 1, 1.4, 1); // bicep
      add(sh, geo('tor', 0.075, 0.018), strap, 0, -0.10, 0, Math.PI / 2);               // arm strap
      add(sh, geo('box', 0.05, 0.09, 0.02), accent, side * 0.085, -0.20, 0);            // arm light
      var el = group(sh, 0, -0.35, 0);
      add(el, geo('sph', 0.07), secondary, 0, 0, -0.04, 0, 0, 0, 1, 1, 0.8);            // elbow pad
      add(el, geo('cap', 0.058, 0.20), primary, 0, -0.16, 0);                            // forearm (capsule)
      add(el, geo('sph', 0.062), primary, 0, -0.08, 0, 0, 0, 0, 1, 1.4, 1);            // forearm muscle
      add(el, geo('cyl', 0.068, 0.06, 0.10), secondary, 0, -0.10, 0);                   // forearm guard
      add(el, geo('sph', 0.060), gloveM, 0, -0.345, 0.01, 0, 0, 0, 0.92, 1.18, 1);     // glove/hand
      [-0.036, -0.012, 0.012, 0.036].forEach(function (fx, fi) {                       // glove fingers
        add(el, geo('cap', 0.0115, 0.045 - Math.abs(fi - 1.5) * 0.008), gloveM, fx, -0.425, 0.035, 0.55);
      });
      add(el, geo('cap', 0.013, 0.04), gloveM, -side * 0.055, -0.38, 0.045, 0.5, 0, side * 0.7); // thumb
      add(el, geo('box', 0.09, 0.05, 0.10), gloveM, 0, -0.30, 0);                       // glove cuff
      return { shoulder: sh, elbow: el };
    }
    var armL = arm(-1), armR = arm(1);
    var weaponMount = group(armR.elbow, 0.01, -0.36, 0.03);

    /* head + face */
    var head = group(torso, 0, 0.60, 0);
    add(head, geo('cap', 0.062, 0.07), skin, 0, 0.0, 0);                               // neck
    add(head, geo('sph', 0.048), skin, 0, 0.042, 0.078, 0, 0, 0, 1.1, 0.8, 0.88);     // chin/jaw curve
    add(head, geo('sph', 0.132), skin, 0, 0.20, 0, 0, 0, 0, 0.90, 1.06, 0.96);          // skull/face
    add(head, geo('box', 0.145, 0.085, 0.13), skin, 0, 0.075, 0.028);                      // jaw
    add(head, geo('cone', 0.023, 0.06), skin, 0, 0.168, 0.132, Math.PI / 2.3);           // nose
    [-1, 1].forEach(function (s) {
      add(head, geo('sph', 0.028), skin, s * 0.122, 0.20, 0, 0, 0, 0, 0.5, 0.8, 0.7);  // ears
      add(head, geo('sph', 0.018), mat(0xd8d3cc, 0.4), s * 0.048, 0.222, 0.112, 0, 0, 0, 1.15, 0.68, 0.5); // eye white (small, muted)
      add(head, geo('sph', 0.0105), mat(0x1a120a, 0.3), s * 0.048, 0.222, 0.126);       // iris
      add(head, geo('box', 0.052, 0.016, 0.018), hairM, s * 0.05, 0.258, 0.118, 0, 0, s * -0.34); // brow (angled, serious)
      add(head, geo('sph', 0.032), skin, s * 0.075, 0.15, 0.082, 0, 0, 0, 0.8, 0.75, 0.55); // cheekbone (subtle)
      add(head, geo('box', 0.046, 0.010, 0.016), skin, s * 0.048, 0.238, 0.118, 0.15);  // eyelid
    });
    add(head, geo('box', 0.045, 0.008, 0.012), mat(0x5a332c, 0.7), 0, 0.092, 0.108);  // mouth (thin dark line)

    /* hair */
    var helmetStyle = custom.helmet === 'default' ? ch.helmet : custom.helmet;
    var hairHidden = helmetStyle === 'helmet' || helmetStyle === 'hood';
    var hair = group(head, 0, 0, 0);
    if (!hairHidden || ch.hair === 'ponytail' || ch.hair === 'long') {
      if (ch.hair === 'mohawk') {
        for (var mi = 0; mi < 6; mi++)
          add(hair, geo('box', 0.035, 0.13 - Math.abs(mi - 2.5) * 0.014, 0.07), hairM,
              0, 0.36, 0.10 - mi * 0.045, -0.25 + mi * 0.1);
        add(hair, geo('sph', 0.148), hairM, 0, 0.235, -0.01, 0, 0, 0, 0.94, 0.75, 1.0);
      } else if (ch.hair === 'ponytail') {
        add(hair, geo('sph', 0.152), hairM, 0, 0.24, -0.015, 0, 0, 0, 0.95, 0.92, 1.0);
        add(hair, geo('box', 0.20, 0.06, 0.05), hairM, 0, 0.30, 0.115, 0.25);           // fringe
        add(hair, geo('sph', 0.045), accentPlain, 0, 0.33, -0.145);                     // tie
        add(hair, geo('cyl', 0.045, 0.028, 0.52), hairM, 0, 0.06, -0.20, 0.18);         // ponytail
      } else if (ch.hair === 'long') {
        add(hair, geo('sph', 0.155), hairM, 0, 0.24, -0.02, 0, 0, 0, 0.96, 0.95, 1.02);
        add(hair, geo('box', 0.24, 0.55, 0.07), hairM, 0, -0.02, -0.15, 0.06);          // back hair
        [-1, 1].forEach(function (s) {
          add(hair, geo('box', 0.05, 0.34, 0.06), hairM, s * 0.135, 0.08, 0.05);
        });
      } else if (ch.hair === 'spiky') {
        add(hair, geo('sph', 0.138), hairM, 0, 0.24, -0.01, 0, 0, 0, 0.94, 0.78, 0.98);
        for (var si = 0; si < 7; si++) {
          var a = (si / 6 - 0.5) * 1.7;
          add(hair, geo('cone', 0.03, 0.105), hairM, Math.sin(a) * 0.082, 0.345, Math.cos(a) * 0.055 - 0.02,
              Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.45);
        }
      } else if (ch.hair === 'undercut') {
        add(hair, geo('sph', 0.15), hairM, 0, 0.255, -0.015, 0, 0, 0, 0.95, 0.78, 1.0);
        add(hair, geo('box', 0.19, 0.07, 0.09), hairM, 0, 0.325, 0.085, 0.3);
      } else if (ch.hair === 'bun') {
        add(hair, geo('sph', 0.15), hairM, 0, 0.245, -0.015, 0, 0, 0, 0.95, 0.88, 1.0);
        add(hair, geo('sph', 0.065), hairM, 0, 0.36, -0.10);
        add(hair, geo('tor', 0.05, 0.014), accentPlain, 0, 0.345, -0.085, 0.7);
      } else if (ch.hair === 'baldbeard') {
        add(hair, geo('cone', 0.115, 0.26), hairM, 0, -0.01, 0.075, Math.PI, 0, 0, 1, 1, 0.75); // beard
        add(hair, geo('box', 0.13, 0.03, 0.03), hairM, 0, 0.115, 0.135);                // moustache
      }
      // 'hood' hair style = covered by hood gear below
    }

    /* mask */
    var maskStyle = custom.mask === 'default' ? ch.mask : custom.mask;
    if (maskStyle === 'half' || maskStyle === 'fang') {
      add(head, geo('cyl', 0.122, 0.105, 0.14, 14), maskStyle === 'fang' ? mat(0xcac2b2, 0.7) : secondary,
          0, 0.105, 0.012, 0, 0, 0, 0.94, 1, 0.94);
      add(head, geo('box', 0.17, 0.018, 0.016), strap, 0, 0.172, 0.105);
      if (maskStyle === 'fang') {
        for (var fi = -2; fi <= 2; fi++)
          add(head, geo('cone', 0.014, 0.05), mat(0xffffff, 0.5), fi * 0.035, 0.085, 0.135, Math.PI);
      } else {
        add(head, geo('box', 0.08, 0.014, 0.016), accent, 0, 0.11, 0.126);
      }
    } else if (maskStyle === 'full') {
      add(head, geo('sph', 0.152), secondary, 0, 0.19, 0.02, 0, 0, 0, 0.94, 1.05, 0.92);
      add(head, geo('box', 0.19, 0.045, 0.03), accent, 0, 0.23, 0.135);                 // eye slit glow
      add(head, geo('box', 0.03, 0.16, 0.02), accentPlain, 0, 0.10, 0.145);
      [-1, 1].forEach(function (s) {
        add(head, geo('cyl', 0.035, 0.035, 0.05), dark, s * 0.09, 0.09, 0.10, Math.PI / 2.4, 0, s * 0.5); // filters
      });
    } else if (maskStyle === 'visor') {
      add(head, geo('box', 0.24, 0.075, 0.06), mat(0x0a141c, 0.25, 0.6), 0, 0.23, 0.115, 0.08);
      add(head, geo('box', 0.21, 0.028, 0.02), accent, 0, 0.23, 0.15);
      add(head, geo('cyl', 0.13, 0.11, 0.13, 14), secondary, 0, 0.105, 0.01, 0, 0, 0, 0.95, 1, 0.95);
    }

    /* helmet / headgear */
    if (helmetStyle === 'helmet') {
      add(head, geo('sph', 0.175), secondary, 0, 0.26, -0.01, 0, 0, 0, 1, 0.82, 1.05);
      add(head, geo('cyl', 0.185, 0.195, 0.05, 16), secondary, 0, 0.235, -0.01, 0, 0, 0, 1, 1, 1.05);
      add(head, geo('box', 0.20, 0.03, 0.10), secondary, 0, 0.26, 0.16, 0.15);          // brim
      add(head, geo('box', 0.05, 0.04, 0.24), accentPlain, 0, 0.375, -0.01);            // crest stripe
      add(head, geo('box', 0.16, 0.055, 0.04), mat(0x0a141c, 0.25, 0.6), 0, 0.30, 0.145); // goggles up
      add(head, geo('box', 0.13, 0.02, 0.015), accent, 0, 0.30, 0.168);
      [-1, 1].forEach(function (s) {
        add(head, geo('box', 0.04, 0.13, 0.12), secondary, s * 0.155, 0.17, 0);         // ear guards
      });
    } else if (helmetStyle === 'hood') {
      add(head, geo('sph', 0.20), primary, 0, 0.23, -0.045, 0, 0, 0, 1, 1.12, 1.05);
      add(head, geo('tor', 0.155, 0.035), secondary, 0, 0.21, 0.045, 0.25);             // hood rim
      add(head, geo('cone', 0.13, 0.30), primary, 0, 0.02, -0.17, -0.5);                // hood tail
      add(head, geo('box', 0.30, 0.10, 0.24), primary, 0, -0.03, -0.04);                // shoulders drape
    } else if (helmetStyle === 'cap') {
      add(head, geo('sph', 0.158), primary, 0, 0.27, -0.01, 0, 0, 0, 0.98, 0.72, 1.02);
      add(head, geo('box', 0.19, 0.025, 0.14), secondary, 0, 0.27, 0.17, 0.12);         // peak
      add(head, geo('box', 0.07, 0.035, 0.02), accent, 0, 0.30, 0.145);
      add(head, geo('tor', 0.145, 0.016), dark, 0, 0.24, 0, Math.PI / 2.15);            // headset band
      [-1, 1].forEach(function (s) {
        add(head, geo('cyl', 0.05, 0.05, 0.04), dark, s * 0.145, 0.20, 0, 0, 0, Math.PI / 2);
      });
      add(head, geo('cyl', 0.008, 0.008, 0.16), dark, 0.13, 0.13, 0.07, 1.1, 0, 0.7);   // mic boom
    } else if (helmetStyle === 'headset') {
      add(head, geo('tor', 0.155, 0.02), dark, 0, 0.24, 0, Math.PI / 2.1);
      [-1, 1].forEach(function (s) {
        add(head, geo('cyl', 0.058, 0.058, 0.045), secondary, s * 0.15, 0.20, 0, 0, 0, Math.PI / 2);
        add(head, geo('sph', 0.02), accent, s * 0.175, 0.20, 0);
      });
      add(head, geo('cyl', 0.008, 0.008, 0.17), dark, 0.135, 0.125, 0.075, 1.1, 0, 0.7);
      add(head, geo('sph', 0.018), dark, 0.075, 0.09, 0.135);
    }

    root.scale.setScalar(b.h);
    var rig = {
      group: root, hips: hips, torso: torso, head: head,
      armL: armL, armR: armR, legL: legL, legR: legR,
      weaponMount: weaponMount, gun: null, magMesh: null, weaponId: 'ar',
      char: ch, custom: custom, phase: Math.random() * 6.28, time: Math.random() * 10,
      hipY: hipY, stance: ch.stance
    };
    root.userData.rig = rig;
    setWeapon(rig, weaponId || 'ar', custom.weaponSkin);
    animate(rig, { state: 'idle' }, 0.016);
    return rig;
  }

  /* ---------------- animation rig ----------------
     opts: { state, speed (m/s), aiming, recoil 0..1, reloadT 0..1 (-1 off),
             emote, emoteT 0..1, crouch bool, airborne bool, zombie bool,
             deadT 0..1 (fall progress), phaseAdvance (radians this frame) }
     States: idle walk run sprint jump crouch shoot reload victory defeat emote skydive canopy downed revive */
  function damp(cur, target, dt, rate) {
    return cur + (target - cur) * (1 - Math.exp(-dt * (rate || 11)));
  }
  function animate(rig, opts, dt) {
    opts = opts || {};
    dt = Math.min(dt || 0.016, 0.05);
    rig.time += dt;
    var t = rig.time, st = rig.stance;
    var state = opts.state || 'idle';
    var speed = opts.speed || 0;
    if (opts.phaseAdvance != null) rig.phase += opts.phaseAdvance;
    else if (state === 'walk') rig.phase += dt * 6.2;
    else if (state === 'run') rig.phase += dt * 9.5;
    else if (state === 'sprint') rig.phase += dt * 12.5;
    var ph = rig.phase;
    var moving = state === 'walk' || state === 'run' || state === 'sprint' || speed > 0.4;
    var swingAmp = (state === 'sprint' ? 0.95 : state === 'run' ? 0.8 : 0.55) * st.swing;
    var crouch = !!opts.crouch || state === 'crouch';
    var recoil = opts.recoil || 0;
    var reloadT = opts.reloadT == null ? -1 : opts.reloadT;
    var zombie = !!opts.zombie;

    /* target pose */
    var P = {
      hipY: rig.hipY, hipRotX: 0, hipRotZ: 0, torsoX: st.lean, torsoY: 0, torsoZ: 0,
      headX: 0, headY: 0,
      shLx: -1.02, shLz: 0.38, elLx: -0.55,     // left arm to foregrip
      shRx: -1.18, shRz: -0.18, elRx: -0.38,    // right arm to grip
      legLx: 0, legRx: 0, kneeL: 0.06, kneeR: 0.06, legLz: 0.05, legRz: -0.05,
      gunTilt: 0
    };
    if (opts.aiming) { P.shLx = -1.28; P.shLz = 0.30; P.elLx = -0.30; P.shRx = -1.32; P.torsoY = -0.16; P.headX = 0.06; }
    if (rig.char.id === 'phantom' && opts.aiming) { P.headX = 0.10; P.torsoY = -0.22; }

    if (state === 'idle' || (!moving && state !== 'victory' && state !== 'defeat' && state !== 'emote')) {
      var br = Math.sin(t * 1.7 * st.idle) * 0.018;
      P.hipY += br; P.torsoX += br * 1.6;
      P.headY = Math.sin(t * 0.45 * st.idle) * 0.14;
      P.shLx += Math.sin(t * 1.7 * st.idle) * 0.03;
      P.shRx += Math.sin(t * 1.7 * st.idle + 0.4) * 0.03;
      if (st.idle > 1.2) P.hipY += Math.abs(Math.sin(t * 3.2)) * 0.012; // energetic bounce
    }
    if (moving) {
      var s = Math.sin(ph), c = Math.cos(ph);
      P.legLx = s * swingAmp; P.legRx = -s * swingAmp;
      P.kneeL = 0.12 + Math.max(0, -c) * (state === 'sprint' ? 1.25 : 0.85);
      P.kneeR = 0.12 + Math.max(0, c) * (state === 'sprint' ? 1.25 : 0.85);
      P.hipY += Math.abs(Math.cos(ph)) * (state === 'sprint' ? 0.055 : 0.035) - 0.02;
      P.torsoX += state === 'sprint' ? 0.30 : state === 'run' ? 0.16 : 0.07;
      P.torsoY = s * 0.10;
      P.hipRotZ = s * 0.05;
      if (state === 'sprint') { // gun lowered, left arm pumps
        P.shRx = -0.85; P.elRx = -0.75; P.shLx = -0.5 + s * 0.55; P.elLx = -0.9;
      } else {
        P.shLx += -s * 0.10; P.shRx += s * 0.06;
      }
      P.headX = -0.05;
    }
    if (state === 'skydive') {
      P.hipRotX = 1.15; P.torsoX = 0.55; P.headX = -0.55;
      P.shLx = -0.5; P.shLz = 1.25; P.elLx = -0.9;
      P.shRx = -0.5; P.shRz = -1.25; P.elRx = -0.9;
      P.legLx = -0.35; P.legRx = 0.25; P.kneeL = 0.75; P.kneeR = 0.95;
      P.legLz = 0.28; P.legRz = -0.28;
    } else if (state === 'canopy') {
      P.hipRotX = 0.18; P.torsoX = 0.08; P.headX = -0.12;
      P.shLx = -2.75; P.shLz = 0.55; P.elLx = -0.25;
      P.shRx = -2.75; P.shRz = -0.55; P.elRx = -0.25;
      P.legLx = -0.18 + Math.sin(t * 1.6) * 0.08; P.legRx = 0.14 - Math.sin(t * 1.6) * 0.08;
      P.kneeL = 0.35; P.kneeR = 0.42;
    } else if (state === 'downed') {
      P.hipY = rig.hipY * 0.34; P.hipRotX = 0.55; P.torsoX = 0.72; P.headX = 0.25;
      P.shLx = -1.15 + Math.sin(t * 2.4) * 0.22; P.shLz = 0.5; P.elLx = -0.5;
      P.shRx = -0.75 - Math.sin(t * 2.4) * 0.22; P.shRz = -0.65; P.elRx = -0.8;
      P.legLx = -1.25; P.legRx = -0.75; P.kneeL = 1.75; P.kneeR = 1.35;
    } else if (state === 'revive') {
      P.hipY = rig.hipY * 0.58; P.torsoX = 0.62; P.headX = 0.18;
      P.shLx = -1.35 + Math.sin(t * 7) * 0.07; P.elLx = -0.25;
      P.shRx = -1.35 - Math.sin(t * 7) * 0.07; P.elRx = -0.25;
      P.legLx = -1.2; P.legRx = 0.5; P.kneeL = 1.95; P.kneeR = 2.0;
    } else if (opts.airborne || state === 'jump') {
      P.legLx = -0.55; P.legRx = 0.35; P.kneeL = 1.15; P.kneeR = 0.75;
      P.shLx = -0.7; P.shLz = 0.85; P.elLx = -0.4;
      P.shRx = -1.0; P.shRz = -0.55; P.torsoX = 0.16; P.headX = -0.08;
    }
    if (crouch) {
      P.hipY = rig.hipY * 0.66;
      P.legLx = -1.15; P.legRx = 0.55; P.kneeL = 1.9; P.kneeR = 2.05;
      P.legLz = 0.16; P.legRz = -0.20;
      P.torsoX += 0.34; P.headX = -0.22;
      if (moving) { // crouch-walk shuffle
        var cs = Math.sin(ph) * 0.35;
        P.legLx += cs; P.legRx -= cs;
        P.hipY += Math.abs(Math.cos(ph)) * 0.02;
      }
    }
    if (zombie) {
      P.shLx = -1.45 + Math.sin(t * 2.1) * 0.14; P.shRx = -1.5 + Math.cos(t * 1.8) * 0.14;
      P.elLx = -0.12; P.elRx = -0.08; P.shLz = 0.22; P.shRz = -0.22;
      P.headX = 0.28; P.headY = Math.sin(t * 0.9) * 0.3;
      P.torsoX = 0.30; P.torsoZ = Math.sin(ph) * 0.10;
    }
    if (reloadT >= 0 || state === 'reload') {
      var rt = reloadT >= 0 ? reloadT : (t % 1.6) / 1.6;
      var dip = Math.sin(Math.min(1, rt) * Math.PI);
      P.shLx = -1.02 + dip * 0.75; P.elLx = -0.55 - dip * 0.85;  // left hand to magazine
      P.shRx = -1.05; P.gunTilt = dip * 0.5; P.headX = 0.30 * dip;
      if (rig.magMesh) rig.magMesh.position.y = -0.17 - dip * 0.13;
    } else if (rig.magMesh) rig.magMesh.position.y = -0.17;

    if (state === 'victory' || (state === 'emote' && opts.emote === 'victory')) {
      var bounce = Math.abs(Math.sin(t * 4.2)) * 0.09;
      P.hipY += bounce;
      P.shRx = -2.95; P.shRz = -0.35; P.elRx = -0.15;
      P.shLx = -2.75 + Math.sin(t * 4.2) * 0.18; P.shLz = 0.45; P.elLx = -0.3;
      P.headX = -0.22; P.torsoX = -0.06;
      P.legLx = Math.sin(t * 4.2) * 0.16; P.legRx = -Math.sin(t * 4.2) * 0.16;
    } else if (state === 'emote' && opts.emote === 'salute') {
      P.shRx = -1.15; P.shRz = -0.95; P.elRx = -2.35;  // hand to forehead
      P.shLx = -0.12; P.shLz = 0.16; P.elLx = -0.08;
      P.headX = -0.06; P.torsoX = 0.02;
    } else if (state === 'emote' && opts.emote === 'flex') {
      // VOID FLEX (Battle Pass tier 7): double bicep + chest pop
      var fp = Math.sin(t * 3.2);
      P.hipY += Math.abs(fp) * 0.04;
      P.shLx = -0.55; P.shLz = 1.25 + fp * 0.12; P.elLx = -2.45;
      P.shRx = -0.55; P.shRz = -1.25 - fp * 0.12; P.elRx = -2.45;
      P.torsoX = -0.10; P.torsoY = fp * 0.18; P.headX = -0.14;
      P.legLx = 0.18; P.legRx = -0.18; P.kneeL = 0.22; P.kneeR = 0.22;
    } else if (state === 'emote' && opts.emote === 'dance') {
      var dph = t * 6.5;
      P.hipY += Math.abs(Math.sin(dph)) * 0.07;
      P.hipRotZ = Math.sin(dph) * 0.16; P.torsoZ = Math.sin(dph) * 0.14;
      P.torsoY = Math.sin(dph * 0.5) * 0.4;
      P.shLx = -2.4 + Math.sin(dph) * 0.6; P.shLz = 0.7; P.elLx = -0.5;
      P.shRx = -2.4 + Math.cos(dph) * 0.6; P.shRz = -0.7; P.elRx = -0.5;
      P.legLx = Math.sin(dph) * 0.4; P.legRx = -Math.sin(dph) * 0.4;
      P.kneeL = 0.5 + Math.max(0, Math.cos(dph)) * 0.6;
      P.kneeR = 0.5 + Math.max(0, -Math.cos(dph)) * 0.6;
      P.headY = Math.sin(dph * 0.5) * 0.35;
    }
    if (state === 'defeat') {
      P.shLx = -0.4; P.shLz = 1.15; P.shRx = -0.3; P.shRz = -1.2;
      P.elLx = -0.3; P.elRx = -0.2; P.headX = 0.4; P.torsoX = 0.1;
      P.legLx = 0.18; P.legRx = -0.12; P.kneeL = 0.35; P.kneeR = 0.2;
    }
    // shooting recoil kick
    if (recoil > 0 || state === 'shoot') {
      var rk = state === 'shoot' && recoil === 0 ? Math.max(0, Math.sin(t * 26)) * 0.7 : recoil;
      P.shRx += rk * 0.22; P.torsoX -= rk * 0.07; P.headX -= rk * 0.05;
      rig.weaponMount.position.z = 0.03 - rk * 0.055;
    } else rig.weaponMount.position.z = 0.03;

    /* apply with damping (legs follow phase directly for crisp steps) */
    var hips = rig.hips, torso = rig.torso, head = rig.head;
    hips.position.y = damp(hips.position.y, P.hipY, dt, 12);
    hips.rotation.x = damp(hips.rotation.x, P.hipRotX, dt);
    hips.rotation.z = damp(hips.rotation.z, P.hipRotZ, dt);
    torso.rotation.x = damp(torso.rotation.x, P.torsoX, dt);
    torso.rotation.y = damp(torso.rotation.y, P.torsoY, dt);
    torso.rotation.z = damp(torso.rotation.z, P.torsoZ, dt);
    head.rotation.x = damp(head.rotation.x, P.headX, dt);
    head.rotation.y = damp(head.rotation.y, P.headY, dt);
    rig.armL.shoulder.rotation.x = damp(rig.armL.shoulder.rotation.x, P.shLx, dt, 16);
    rig.armL.shoulder.rotation.z = damp(rig.armL.shoulder.rotation.z, P.shLz, dt, 16);
    rig.armL.elbow.rotation.x = damp(rig.armL.elbow.rotation.x, P.elLx, dt, 16);
    rig.armR.shoulder.rotation.x = damp(rig.armR.shoulder.rotation.x, P.shRx, dt, 18);
    rig.armR.shoulder.rotation.z = damp(rig.armR.shoulder.rotation.z, P.shRz, dt, 16);
    rig.armR.elbow.rotation.x = damp(rig.armR.elbow.rotation.x, P.elRx, dt, 18);
    var legRate = moving || crouch ? 30 : 12;
    rig.legL.hip.rotation.x = damp(rig.legL.hip.rotation.x, P.legLx, dt, legRate);
    rig.legR.hip.rotation.x = damp(rig.legR.hip.rotation.x, P.legRx, dt, legRate);
    rig.legL.hip.rotation.z = damp(rig.legL.hip.rotation.z, P.legLz, dt);
    rig.legR.hip.rotation.z = damp(rig.legR.hip.rotation.z, P.legRz, dt);
    rig.legL.knee.rotation.x = damp(rig.legL.knee.rotation.x, P.kneeL, dt, legRate);
    rig.legR.knee.rotation.x = damp(rig.legR.knee.rotation.x, P.kneeR, dt, legRate);
    // keep the gun level whatever the arm pose; tilt only for reload
    rig.weaponMount.rotation.x = -(rig.armR.shoulder.rotation.x + rig.armR.elbow.rotation.x) + P.gunTilt;
    rig.weaponMount.rotation.z = -rig.armR.shoulder.rotation.z * 0.6;
    // defeat fall (whole body tips back)
    if (opts.deadT != null) {
      var d = Math.min(1, opts.deadT);
      var ease = 1 - Math.pow(1 - d, 2);
      rig.group.rotation.x = -ease * Math.PI / 2 * 0.96;
      rig.group.position.y = (opts.baseY || 0) + ease * 0.12;
    }
  }

  window.VSCharacters = {
    CHARACTERS: CHARACTERS, RARITIES: RARITIES, OUTFITS: OUTFITS, WEAPON_SKINS: WEAPON_SKINS,
    GEAR_COLORS: GEAR_COLORS, OPTIONS: OPTIONS, ANIMATION_STATES: ANIMATION_STATES,
    byId: byId, defaultCustom: defaultCustom, normalizeCustom: normalizeCustom,
    build: build, animate: animate, setWeapon: setWeapon, buildWeapon: buildWeapon
  };
})();
