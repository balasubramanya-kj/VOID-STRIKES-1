/* VOID STRIKES X — Three.js third-person shooter engine (v2.6 Phase 7: Clan/Friends, Spectator/Killcam, Gun Game)
   All geometry is procedural (primitives). No copyrighted assets.
   Modes: br | tdm | survival | zombie | training | gungame | multiplayer        */
(function () {
  'use strict';

  /* v1.6 ballistics table. AR/SMG = hitscan with range falloff;
     sniper = fast physical projectile (travel time + gravity drop,
     swept segment collision so it cannot tunnel). recoil[] is a
     learnable spray pattern: [pitchKick, yawKick] radians per shot,
     cycled; spread is the base cone (radians) before bloom/state. */
  var WEAPONS = {
    ar:     { id: 'ar', name: 'VOID-AR', damage: 18, interval: 115, mag: 30, reload: 1600,
              range: 95, spread: 0.010, zoom: 55, auto: true, kind: 'hitscan',
              falloffStart: 25, falloffEnd: 72, minDamage: 0.55, bloomPerShot: 0.0016, bloomMax: 0.016,
              recoil: [[.016,0],[.017,.001],[.018,-.001],[.019,.002],[.020,-.002],[.020,.003],[.019,-.003],[.018,.002],[.017,-.002],[.016,.001]] },
    smg:    { id: 'smg', name: 'VOID-SMG', damage: 11, interval: 68, mag: 40, reload: 1300,
              range: 65, spread: 0.024, zoom: 58, auto: true, kind: 'hitscan',
              falloffStart: 12, falloffEnd: 40, minDamage: 0.45, bloomPerShot: 0.0022, bloomMax: 0.026,
              recoil: [[.011,.001],[.012,-.002],[.013,.002],[.013,-.003],[.012,.003],[.011,-.002],[.012,.001],[.011,-.001]] },
    sniper: { id: 'sniper', name: 'VOID-LONGSHOT', damage: 85, interval: 1150, mag: 5, reload: 2400,
              range: 190, spread: 0.0006, zoom: 32, auto: false, kind: 'projectile',
              projectileSpeed: 150, gravity: 9.5,
              falloffStart: 120, falloffEnd: 190, minDamage: 0.85, bloomPerShot: 0.010, bloomMax: 0.010,
              recoil: [[.048,.001]] },
    shotgun: { id: 'shotgun', name: 'VOID-BREACHER', damage: 9, pellets: 8, interval: 850, mag: 6, reload: 2600,
              range: 42, spread: 0.052, zoom: 60, auto: false, kind: 'hitscan',
              falloffStart: 6, falloffEnd: 26, minDamage: 0.18, bloomPerShot: 0.012, bloomMax: 0.012,
              recoil: [[.042,-.004],[.044,.004],[.043,-.002],[.045,.002]] },
    dmr:    { id: 'dmr', name: 'VOID-MARKSMAN', damage: 42, interval: 360, mag: 10, reload: 1900,
              range: 150, spread: 0.0035, zoom: 42, auto: false, kind: 'hitscan',
              falloffStart: 55, falloffEnd: 130, minDamage: 0.62, bloomPerShot: 0.006, bloomMax: 0.012,
              recoil: [[.030,.001],[.031,-.001],[.032,.002],[.031,-.002]] }
  };
  /* Total damage if every shotgun pellet lands (pure, unit-tested). */
  function pelletDamage(weapon, dist, pelletsHit) {
    var w = typeof weapon === 'string' ? WEAPONS[weapon] : weapon;
    if (!w) return 0;
    var n = Math.max(0, Math.min(w.pellets || 1, pelletsHit == null ? (w.pellets || 1) : pelletsHit));
    return damageAtRange(w, dist) * n;
  }
  /* ---- v1.6 pure shooting math (unit-tested via _test) ---- */
  function damageAtRange(weapon, dist) {
    var w = typeof weapon === 'string' ? WEAPONS[weapon] : weapon;
    if (!w) return 0;
    if (dist <= w.falloffStart) return w.damage;
    if (dist >= w.falloffEnd) return w.damage * w.minDamage;
    var t = (dist - w.falloffStart) / (w.falloffEnd - w.falloffStart);
    return w.damage * (1 - (1 - w.minDamage) * t);
  }
  function recoilOffset(weapon, shotIndex) {
    var w = typeof weapon === 'string' ? WEAPONS[weapon] : weapon;
    var r = w.recoil[Math.abs(shotIndex | 0) % w.recoil.length];
    return { pitch: r[0], yaw: r[1] };
  }
  /* Spread cone (radians). First shot of a burst = base only (bloom 0).
     ADS/crouch tighten; moving widens; jumping widens most. */
  function spreadAngle(weapon, bloom, state) {
    var w = typeof weapon === 'string' ? WEAPONS[weapon] : weapon;
    state = state || {};
    var mult = 1;
    if (state.ads) mult *= 0.38;
    if (state.crouch) mult *= 0.72;
    if (state.moving) mult *= state.sprinting ? 1.9 : 1.45;
    if (state.airborne) mult *= 2.6;
    if (state.ability) mult *= 0.3;
    return (w.spread + Math.min(bloom || 0, w.bloomMax)) * mult;
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  /* Closest points between segments p1-q1 and p2-q2.
     Returns {dist, t1, t2} with t1/t2 in [0,1]. */
  function segmentSegment(p1, q1, p2, q2) {
    var d1 = { x: q1.x - p1.x, y: q1.y - p1.y, z: q1.z - p1.z };
    var d2 = { x: q2.x - p2.x, y: q2.y - p2.y, z: q2.z - p2.z };
    var r = { x: p1.x - p2.x, y: p1.y - p2.y, z: p1.z - p2.z };
    var a = d1.x*d1.x + d1.y*d1.y + d1.z*d1.z;
    var e = d2.x*d2.x + d2.y*d2.y + d2.z*d2.z;
    var f = d2.x*r.x + d2.y*r.y + d2.z*r.z;
    var s, t;
    if (a <= 1e-9 && e <= 1e-9) { s = 0; t = 0; }
    else if (a <= 1e-9) { s = 0; t = clamp01(f / e); }
    else {
      var c = d1.x*r.x + d1.y*r.y + d1.z*r.z;
      if (e <= 1e-9) { t = 0; s = clamp01(-c / a); }
      else {
        var b = d1.x*d2.x + d1.y*d2.y + d1.z*d2.z;
        var den = a * e - b * b;
        s = den > 1e-9 ? clamp01((b * f - c * e) / den) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = clamp01(-c / a); }
        else if (t > 1) { t = 1; s = clamp01((b - c) / a); }
      }
    }
    var cx = p1.x + d1.x * s - (p2.x + d2.x * t);
    var cy = p1.y + d1.y * s - (p2.y + d2.y * t);
    var cz = p1.z + d1.z * s - (p2.z + d2.z * t);
    return { dist: Math.hypot(cx, cy, cz), t1: s, t2: t };
  }
  /* Hit zones around a fighter standing at feet position pos facing yaw.
     Returns zone list; multipliers: head 1.8, torso 1, arms .8, legs .75. */
  function hitZones(pos, yaw, crouch) {
    var rx = -Math.cos(yaw || 0), rz = Math.sin(yaw || 0);
    var top = crouch ? 0.78 : 1;
    function pt(side, y) { return { x: pos.x + rx * side, y: pos.y + y * top, z: pos.z + rz * side }; }
    return [
      { zone: 'head', mult: 1.8, a: pt(0, 1.62), b: pt(0, 1.78), r: 0.27 },
      { zone: 'torso', mult: 1.0, a: pt(0, 0.92), b: pt(0, 1.48), r: 0.43 },
      { zone: 'arm', mult: 0.8, a: pt(0.5, 0.78), b: pt(0.5, 1.38), r: 0.19 },
      { zone: 'arm', mult: 0.8, a: pt(-0.5, 0.78), b: pt(-0.5, 1.38), r: 0.19 },
      { zone: 'legs', mult: 0.75, a: pt(0.18, 0.14), b: pt(0.18, 0.88), r: 0.21 },
      { zone: 'legs', mult: 0.75, a: pt(-0.18, 0.14), b: pt(-0.18, 0.88), r: 0.21 }
    ];
  }
  /* Ray (origin + dir*range) vs fighter zones. Nearest zone hit or null. */
  function rayVsFighter(origin, dir, range, pos, yaw, crouch, radiusBonus) {
    var end = { x: origin.x + dir.x * range, y: origin.y + dir.y * range, z: origin.z + dir.z * range };
    var zones = hitZones(pos, yaw, crouch), best = null;
    for (var i = 0; i < zones.length; i++) {
      var z = zones[i];
      var hit = segmentSegment(origin, end, z.a, z.b);
      if (hit.dist <= z.r + (radiusBonus || 0)) {
        var dist = hit.t1 * range;
        if (!best || dist < best.dist)
          best = { zone: z.zone, mult: z.mult, dist: dist,
                   point: { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist } };
      }
    }
    return best;
  }
  /* Swept projectile segment a->b vs fighter (same capsule test). */
  function segmentVsFighter(a, b, pos, yaw, crouch) {
    var len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 0.0001;
    var dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len };
    return rayVsFighter(a, dir, len, pos, yaw, crouch, 0);
  }
  /* Ray vs obstacle AABBs + ground. Returns nearest {dist, obstacle|null, point}. */
  function rayVsWorld(origin, dir, range, minDist) {
    var best = null;
    if (dir.y < -0.0001) {
      var gt = -origin.y / dir.y;
      if (gt > (minDist || 0) && gt < range) best = { dist: gt, obstacle: null,
        point: { x: origin.x + dir.x * gt, y: 0, z: origin.z + dir.z * gt } };
    }
    for (var i = 0; i < OBSTACLES.length; i++) {
      var o = OBSTACLES[i];
      var min = [o[0] - o[2] / 2, 0, o[1] - o[3] / 2];
      var max = [o[0] + o[2] / 2, o[4], o[1] + o[3] / 2];
      var org = [origin.x, origin.y, origin.z], dv = [dir.x, dir.y, dir.z];
      var tmin = 0, tmax = range, ok = true;
      for (var ax = 0; ax < 3; ax++) {
        if (Math.abs(dv[ax]) < 1e-9) {
          if (org[ax] < min[ax] || org[ax] > max[ax]) { ok = false; break; }
        } else {
          var inv = 1 / dv[ax];
          var t1 = (min[ax] - org[ax]) * inv, t2 = (max[ax] - org[ax]) * inv;
          if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) { ok = false; break; }
        }
      }
      if (ok && tmin > Math.max(0.01, minDist || 0) && (!best || tmin < best.dist)) {
        best = { dist: tmin, exitDist: tmax, obstacle: o,
          point: { x: origin.x + dir.x * tmin, y: origin.y + dir.y * tmin, z: origin.z + dir.z * tmin } };
      }
    }
    return best;
  }
  var WEAPON_ORDER = ['ar', 'smg', 'sniper', 'shotgun', 'dmr'];
  /* Phase 4: BR arena is ~2.25x the area (72 vs 48 half-extent);
     every other mode (incl. online) keeps the original 48 map. */
  var BASE_ARENA = 48, BR_ARENA = 72;
  var ARENA = BASE_ARENA; // playable half-extent (set per match)

  // x, z, width, depth, height, kind
  var BASE_OBSTACLES = [
    [0, -14, 12, 8, 10, 'building'], [-20, -20, 10, 10, 8, 'building'], [20, -22, 10, 8, 12, 'building'],
    [-22, 14, 12, 8, 9, 'building'], [22, 16, 10, 10, 7, 'building'], [0, 22, 14, 7, 11, 'building'],
    [-38, -2, 8, 12, 8, 'building'], [38, 0, 8, 12, 9, 'building'], [0, 2, 7, 7, 6, 'building'],
    [-10, -34, 3, 3, 1.2, 'crate'], [12, -8, 3, 3, 1.2, 'crate'], [-14, 28, 3, 3, 1.2, 'crate'],
    [14, 34, 3, 3, 1.2, 'crate'], [-32, 30, 3, 3, 1.2, 'crate'], [32, -34, 3, 3, 1.2, 'crate'],
    [-6, 12, 4, 2, 1.4, 'crate'], [8, -28, 4, 2, 1.4, 'crate'], [-30, -34, 4, 2, 1.4, 'crate'],
    [30, 30, 4, 2, 1.4, 'crate'], [-12, -4, 2, 6, 2.2, 'wall'], [12, 8, 2, 6, 2.2, 'wall']
  ];
  /* Phase 4 BR districts. Kinds: warehouse/ridge/rock/tree block shots
     (no penetration); crate/wall/step are thin cover. Trees + rocks are
     rendered as InstancedMeshes, so the bigger map stays phone-cheap. */
  var BR_DISTRICTS = [
    { name: 'CITY CENTRE', x: 0, z: 0 },
    { name: 'WAREHOUSE YARD', x: -52, z: -50 },
    { name: 'RIDGE HILL', x: 54, z: -52 },
    { name: 'VOID FOREST', x: -54, z: 50 },
    { name: 'RIVER BRIDGE', x: 52, z: 50 }
  ];
  var BR_EXTRA_OBSTACLES = [
    // warehouse yard (NW)
    [-58, -58, 16, 10, 7, 'warehouse'], [-40, -60, 12, 9, 6, 'warehouse'],
    [-62, -40, 10, 8, 5.5, 'warehouse'], [-48, -44, 4, 3, 1.4, 'crate'],
    [-36, -50, 3, 3, 1.2, 'crate'], [-54, -34, 6, 2, 2.2, 'wall'],
    [-34, -38, 2, 7, 2.2, 'wall'], [-66, -50, 3, 3, 1.2, 'crate'],
    // ridge hill (NE): stepped sniper perch + rocks
    [56, -56, 16, 12, 2.4, 'ridge'], [46.5, -56, 3, 8, 0.8, 'step'],
    [49.5, -56, 3, 8, 1.6, 'step'], [56, -56, 4, 3, 1.2, 'crate'],
    [62, -40, 3.4, 3, 2.2, 'rock'], [44, -44, 3, 2.6, 1.9, 'rock'],
    [66, -64, 4, 3.4, 2.6, 'rock'], [40, -62, 2.6, 2.4, 1.7, 'rock'],
    [58, -34, 5, 2, 2.2, 'wall'], [38, -52, 3, 3, 1.2, 'crate'],
    // void forest (SW) rocks + crates (trees added below)
    [-44, 42, 3.2, 2.8, 2.0, 'rock'], [-62, 60, 3.8, 3.2, 2.4, 'rock'],
    [-50, 58, 3, 3, 1.2, 'crate'], [-38, 56, 4, 2, 1.4, 'crate'],
    [-66, 36, 3, 3, 1.2, 'crate'],
    // river bridge (SE): bridge rails + banks cover
    [52, 45.6, 17, 0.7, 1.1, 'wall'], [52, 52.4, 17, 0.7, 1.1, 'wall'],
    [40, 40, 10, 8, 7, 'building'], [64, 62, 11, 9, 8, 'building'],
    [42, 60, 3, 3, 1.2, 'crate'], [62, 38, 4, 2, 1.4, 'crate'],
    [36, 50, 2.8, 2.6, 1.8, 'rock'], [68, 48, 3, 3, 1.2, 'crate'],
    // ring-road cover between districts
    [0, -58, 12, 8, 9, 'building'], [0, 60, 12, 8, 8, 'building'],
    [-60, 0, 8, 12, 8, 'building'], [60, 4, 8, 12, 9, 'building'],
    [-24, -52, 3, 3, 1.2, 'crate'], [24, -54, 4, 2, 1.4, 'crate'],
    [-26, 52, 4, 2, 1.4, 'crate'], [22, 56, 3, 3, 1.2, 'crate'],
    [-52, -18, 2, 7, 2.2, 'wall'], [52, 22, 2, 7, 2.2, 'wall'],
    [-18, 64, 6, 2, 2.2, 'wall'], [18, -64, 6, 2, 2.2, 'wall']
  ];
  [[-64,44],[-58,38],[-52,44],[-46,50],[-60,52],[-54,62],[-44,62],[-38,46],
   [-66,56],[-48,36],[-36,64],[-64,66],[-42,34],[46,-38],[64,-30],[-34,-62],
   [34,64],[66,28],[-68,-24],[30,-40]].forEach(function (t) {
    BR_EXTRA_OBSTACLES.push([t[0], t[1], 0.9, 0.9, 4.6, 'tree']);
  });
  var OBSTACLES = BASE_OBSTACLES;
  function setArenaForMode(mode, mpMode) {
    var big = mode === 'br' || isOnlineBrMode(mpMode);
    ARENA = big ? BR_ARENA : BASE_ARENA;
    OBSTACLES = big ? BASE_OBSTACLES.concat(BR_EXTRA_OBSTACLES)
                    : BASE_OBSTACLES;
    return ARENA;
  }
  /* River strip (SE). Wading slows you; the bridge deck does not. */
  var RIVER = { x0: 34, x1: 71, z0: 45.5, z1: 52.5,
                bridge: { x0: 43.5, x1: 60.5, z0: 45.5, z1: 52.5 } };
  function inRiver(x, z) {
    if (x < RIVER.x0 || x > RIVER.x1 || z < RIVER.z0 || z > RIVER.z1) return false;
    var b = RIVER.bridge;
    return !(x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
  }
  function districtAt(x, z) {
    var best = BR_DISTRICTS[0], bd = 1e9;
    BR_DISTRICTS.forEach(function (d) {
      var dd = Math.hypot(x - d.x, z - d.z);
      if (dd < bd) { bd = dd; best = d; }
    });
    return best.name;
  }
  var SPAWNS = [[-40, -40], [40, -40], [-40, 40], [40, 40], [0, -42], [0, 42], [-42, 0], [42, 0],
                [-28, -40], [28, 40], [-40, 24], [40, -24]];
  var BR_SPAWNS = [[-52, -36], [52, -36], [-52, 40], [52, 62], [0, -64], [0, 64],
                   [-64, -8], [64, 14], [-36, -64], [36, 64], [-64, 26], [64, -24]];
  var BOT_NAMES = ['RAVEN', 'VIPER', 'HAVOC', 'ONYX', 'JACKAL', 'SABLE', 'RAPTOR', 'COBRA', 'WRAITH', 'FALCON'];
  /* v1.5 bot difficulty: reaction delay, burst length, accuracy, damage,
     strafe strength, grenade use. */
  var DIFF = {
    easy:   { react: 1.05, burst: 2, burstGap: [1.25, 2.1], hit: 0.55, dmg: 0.72, strafe: 0.35, grenade: 0,    speed: 0.92 },
    normal: { react: 0.55, burst: 3, burstGap: [0.85, 1.6], hit: 1.0,  dmg: 1.0,  strafe: 0.55, grenade: 0.35, speed: 1.0 },
    hard:   { react: 0.28, burst: 5, burstGap: [0.6, 1.05], hit: 1.28, dmg: 1.22, strafe: 0.85, grenade: 0.7,  speed: 1.08 }
  };
  var BARREL_SPOTS = [[-8, -20], [16, 2], [-26, 4], [6, 14], [-4, 34], [28, -14]];
  var PICKUP_SPOTS = [[-16, -12, 'health'], [18, 26, 'health'], [0, -30, 'ammo'],
                      [-34, 18, 'ammo'], [34, 34, 'health'], [10, -2, 'ammo']];
  function diff() { return DIFF[(S && S.settings && S.settings.difficulty) || 'normal'] || DIFF.normal; }
  function dampF(rate, dt) { return 1 - Math.exp(-rate * dt); } // frame-rate independent
  function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function haptic(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
  /* Highest standable surface at (x,z): ground 0, or a crate/wall top
     (buildings are too tall to land on). Used for crate-top landing. */
  function groundHeightAt(x, z) {
    var gh = 0;
    for (var i = 0; i < OBSTACLES.length; i++) {
      var o = OBSTACLES[i];
      if (o[4] > 2.6) continue;
      if (Math.abs(x - o[0]) < o[2] / 2 && Math.abs(z - o[1]) < o[3] / 2)
        gh = Math.max(gh, o[4]);
    }
    return gh;
  }
  /* ---- VOID STRIKES X BR teams (pure, unit-tested) ---- */
  function brTeamPlan(kind) {
    if (kind === 'duo') return { kind: 'duo', teamSize: 2, allies: 1, enemyTeams: 3, total: 8 };
    if (kind === 'squad') return { kind: 'squad', teamSize: 4, allies: 3, enemyTeams: 1, total: 8 };
    return { kind: 'solo', teamSize: 1, allies: 0, enemyTeams: 7, total: 8 };
  }
  function sameTeam(a, b) { return a != null && b != null && a === b; }
  /* Phase 4: zone scaled for the 144m BR map (92 -> 64 -> 44 -> 28
     -> 16 -> 8), gentler early damage so district rotations survive. */
  function zonePhase(radius) {
    if (radius > 64) return { phase: 1, damage: 3, wait: 22 };
    if (radius > 44) return { phase: 2, damage: 5, wait: 20 };
    if (radius > 28) return { phase: 3, damage: 8, wait: 18 };
    if (radius > 16) return { phase: 4, damage: 12, wait: 15 };
    return { phase: 5, damage: 18, wait: 12 };
  }

  /* ---- VOID STRIKES X Phase 3 ranked (pure, unit-tested) ----
     RP lives in the localStorage profile (profile.rp). Every match pays
     placement/kills/win points minus a tier entry cost, so a poor finish
     at a high tier loses RP; Bronze entry is free so new players climb.
     RP is floored at 0. */
  var RANK_SEASON = 'SEASON 1 — VOID AWAKENING';
  var RANK_TIERS = [
    { name: 'Bronze',      min: 0,    icon: '🥉', color: '#c47b4a', entry: 0 },
    { name: 'Silver',      min: 500,  icon: '🥈', color: '#c9ced6', entry: 4 },
    { name: 'Gold',        min: 1200, icon: '🥇', color: '#ffd23f', entry: 8 },
    { name: 'Platinum',    min: 2200, icon: '💠', color: '#4dd8e6', entry: 14 },
    { name: 'Diamond',     min: 3500, icon: '💎', color: '#6bb8ff', entry: 22 },
    { name: 'Heroic',      min: 5200, icon: '🔥', color: '#ff6b35', entry: 32 },
    { name: 'Grandmaster', min: 7500, icon: '👑', color: '#ff2a5f', entry: 45 }
  ];
  var BR_PLACEMENT_POINTS = [45, 32, 24, 16, 10, 5, 2, 0]; // #1..#8
  function rankTier(rp) {
    rp = Math.max(0, Math.floor(rp || 0));
    var tier = RANK_TIERS[0], idx = 0;
    for (var i = 0; i < RANK_TIERS.length; i++)
      if (rp >= RANK_TIERS[i].min) { tier = RANK_TIERS[i]; idx = i; }
    var next = RANK_TIERS[idx + 1] || null;
    return { name: tier.name, icon: tier.icon, color: tier.color,
             min: tier.min, entry: tier.entry, index: idx, rp: rp,
             next: next ? { name: next.name, min: next.min,
                            toGo: next.min - rp } : null };
  }
  /* result: {mode, won, kills, placement}. currentRp decides entry cost.
     BR: placement points + 6/kill (cap 48) + 15 win bonus - entry.
     Other modes (incl. online): 5/kill (cap 40; training cap 30)
     + 25 win bonus - entry. Delta clamped to [-60, +90]. */
  function rpDelta(result, currentRp) {
    result = result || {};
    var kills = Math.max(0, Math.floor(result.kills || 0));
    var entry = rankTier(currentRp).entry;
    var points;
    if (result.mode === 'br' || result.onlineMode === 'br' || result.onlineMode === 'brduo') {
      var place = Math.max(1, Math.min(8, Math.floor(result.placement || (result.won ? 1 : 8))));
      points = BR_PLACEMENT_POINTS[place - 1] +
        Math.min(48, kills * 6) + (result.won ? 15 : 0);
    } else {
      points = Math.min(result.mode === 'training' ? 30 : 40, kills * 5) +
        (result.won ? 25 : 0);
    }
    return Math.max(-60, Math.min(90, Math.round(points - entry)));
  }
  function applyRp(currentRp, delta) {
    var before = Math.max(0, Math.floor(currentRp || 0));
    var after = Math.max(0, before + Math.round(delta || 0));
    return { before: before, after: after, delta: after - before,
             tierBefore: rankTier(before), tierAfter: rankTier(after) };
  }
  window.VSRanked = { SEASON: RANK_SEASON, TIERS: RANK_TIERS,
    BR_PLACEMENT_POINTS: BR_PLACEMENT_POINTS,
    tierFor: rankTier, rpDelta: rpDelta, applyRp: applyRp };


  /* ---- Phase 5 missions (pure, unit-tested) ----
     Daily/weekly boards live in the localStorage profile. Progress is
     fed from the match result stats; rewards are claimed in the lobby
     (coins + RP). Boards reset by local date / ISO-style Monday week. */
  var MISSION_DEFS = {
    daily: [
      { id: 'd_kills',    icon: '☠', name: 'Eliminate 10 fighters',        stat: 'kills',           target: 10,  coins: 120, rp: 15 },
      { id: 'd_head',     icon: '🎯', name: 'Land 5 headshot kills',        stat: 'headshots',       target: 5,   coins: 150, rp: 20 },
      { id: 'd_revive',   icon: '✚',  name: 'Revive 2 teammates',           stat: 'revives',         target: 2,   coins: 120, rp: 15 },
      { id: 'd_loot',     icon: '🎒', name: 'Pick up 8 loot items in BR',   stat: 'lootPickups',     target: 8,   coins: 100, rp: 10 },
      { id: 'd_drive',    icon: '🚙', name: 'Drive 600m in the VOID BUGGY', stat: 'vehicleDistance', target: 600, coins: 120, rp: 15, unit: 'm' }
    ],
    weekly: [
      { id: 'w_wins',     icon: '🏆', name: 'Win 3 matches',                stat: 'wins',            target: 3,    coins: 500, rp: 80 },
      { id: 'w_kills',    icon: '☠',  name: 'Eliminate 60 fighters',        stat: 'kills',           target: 60,   coins: 600, rp: 90 },
      { id: 'w_top3',     icon: '🪂', name: 'Finish top 3 in BR 3 times',  stat: 'brTop3',          target: 3,    coins: 500, rp: 80 },
      { id: 'w_head',     icon: '🎯', name: 'Land 25 headshot kills',       stat: 'headshots',       target: 25,   coins: 550, rp: 85 },
      { id: 'w_drive',    icon: '🚙', name: 'Drive 3000m in the VOID BUGGY',stat: 'vehicleDistance', target: 3000, coins: 450, rp: 70, unit: 'm' },
      { id: 'w_revive',   icon: '✚',  name: 'Revive 8 teammates',           stat: 'revives',         target: 8,    coins: 450, rp: 70 }
    ]
  };
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function missionDateKey(date) {
    var d = date ? new Date(date) : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function missionWeekKey(date) {
    var d = date ? new Date(date) : new Date();
    d.setHours(0, 0, 0, 0);
    var dow = (d.getDay() + 6) % 7; // Monday = 0
    d.setDate(d.getDate() - dow);
    return missionDateKey(d);
  }
  function freshMissionBoard(scope) {
    var board = {};
    MISSION_DEFS[scope].forEach(function (m) {
      board[m.id] = { progress: 0, claimed: false };
    });
    return board;
  }
  function ensureMissions(profile, now) {
    profile = profile || {};
    var m = profile.missions;
    if (!m || typeof m !== 'object') m = profile.missions = {};
    var dk = missionDateKey(now), wk = missionWeekKey(now);
    if (m.dailyKey !== dk || !m.daily) { m.dailyKey = dk; m.daily = freshMissionBoard('daily'); }
    if (m.weeklyKey !== wk || !m.weekly) { m.weeklyKey = wk; m.weekly = freshMissionBoard('weekly'); }
    ['daily', 'weekly'].forEach(function (scope) {
      MISSION_DEFS[scope].forEach(function (def) {
        var e = m[scope][def.id];
        if (!e || typeof e !== 'object') e = m[scope][def.id] = { progress: 0, claimed: false };
        e.progress = Math.max(0, Math.min(def.target, Math.floor(e.progress || 0)));
        e.claimed = !!e.claimed;
      });
    });
    return m;
  }
  /* result stats -> mission progress. Returns newly-completed defs. */
  function applyMissionResult(profile, result, now) {
    var m = ensureMissions(profile, now), done = [];
    result = result || {};
    var stats = {
      kills: Math.max(0, Math.floor(result.kills || 0)),
      wins: result.won ? 1 : 0,
      headshots: Math.max(0, Math.floor(result.headshots || 0)),
      revives: Math.max(0, Math.floor(result.revives || 0)),
      lootPickups: Math.max(0, Math.floor(result.lootPickups || 0)),
      vehicleDistance: Math.max(0, Math.floor(result.vehicleDistance || 0)),
      brTop3: ((result.mode === 'br' || result.onlineMode === 'br' || result.onlineMode === 'brduo') && result.placement && result.placement <= 3) ? 1 : 0
    };
    ['daily', 'weekly'].forEach(function (scope) {
      MISSION_DEFS[scope].forEach(function (def) {
        var e = m[scope][def.id], before = e.progress;
        e.progress = Math.min(def.target, e.progress + (stats[def.stat] || 0));
        if (before < def.target && e.progress >= def.target && !e.claimed)
          done.push({ scope: scope, id: def.id, name: def.name,
                      coins: def.coins, rp: def.rp });
      });
    });
    return done;
  }
  function claimMission(profile, scope, id, now) {
    var m = ensureMissions(profile, now);
    var def = null;
    (MISSION_DEFS[scope] || []).forEach(function (d) { if (d.id === id) def = d; });
    if (!def) return null;
    var e = m[scope][id];
    if (e.claimed || e.progress < def.target) return null;
    e.claimed = true;
    profile.coins = Math.max(0, Math.floor(profile.coins || 0)) + def.coins;
    profile.rp = Math.max(0, Math.floor(profile.rp || 0)) + def.rp;
    return { coins: def.coins, rp: def.rp, name: def.name };
  }
  window.VSMissions = { DEFS: MISSION_DEFS, dateKey: missionDateKey,
    weekKey: missionWeekKey, ensure: ensureMissions,
    applyResult: applyMissionResult, claim: claimMission };

  /* ---- Phase 6 performance profile (pure, unit-tested) ----
     One source of truth for draw-call / particle / LOD budgets.
     Auto quality is the default; HD glow is quality-gated and
     low on touch; Low-End mode is an explicit extra cut. */
  function perfProfile(settings, touch) {
    settings = settings || {};
    var gfx = settings.graphics || 'auto';
    var lowEnd = !!settings.lowEnd || gfx === 'low';
    var hdSetting = settings.hdEffects || 'auto';
    var hd = hdSetting === 'off' || lowEnd ? 0 :
             hdSetting === 'on' ? (touch ? 1 : 2) :
             touch ? (gfx === 'high' ? 1 : 1) : (gfx === 'medium' ? 1 : 2);
    if (touch && gfx === 'auto') hd = 1; // glow sprites only, no post chain
    var prof = {
      gfx: gfx, touch: !!touch, lowEnd: lowEnd, hd: hd,
      dprCap: touch ? (gfx === 'high' ? 1.2 : gfx === 'medium' ? 1.1 : 1.0)
                    : (gfx === 'high' ? 2 : gfx === 'medium' ? 1.5 : 1.5),
      particleCap: touch ? 14 : 42,
      detailDist: touch ? 7 : 26, midDist: touch ? 16 : 40,
      dynMin: touch ? 0.55 : 0.6, dynReact: 0.4,
      shadowSize: touch ? (gfx === 'high' ? 512 : 0)
                        : (gfx === 'high' ? 2048 : gfx === 'medium' ? 1024 : 1024),
      rainPoints: touch ? 260 : 700, stars: touch ? 120 : 420,
      windowSkip: touch ? 0.82 : 0.45, far: touch ? 125 : 185,
      hudMs: 100, groundTex: 512
    };
    if (lowEnd) {
      prof.dprCap = touch ? 0.75 : 1; prof.particleCap = touch ? 8 : 18;
      prof.detailDist = touch ? 5 : 14; prof.midDist = touch ? 11 : 24;
      prof.dynMin = 0.5; prof.dynReact = 0.3; prof.shadowSize = 0;
      prof.rainPoints = touch ? 140 : 300; prof.stars = touch ? 70 : 160;
      prof.windowSkip = touch ? 0.92 : 0.75; prof.far = touch ? 105 : 150;
      prof.hudMs = 150; prof.groundTex = 256; prof.hd = 0;
    }
    return prof;
  }
  /* Dynamic-resolution step: react in 0.4s (was 0.75s), bigger cut
     when badly over budget, slow climb back to avoid oscillation. */
  function dynStep(scale, frameMs, targetMs, dynMin) {
    var next = scale;
    if (frameMs > targetMs * 1.25) next -= 0.12;
    else if (frameMs > targetMs * 1.10) next -= 0.07;
    else if (frameMs < targetMs * 0.78) next += 0.04;
    return Math.max(dynMin == null ? 0.55 : dynMin, Math.min(1, next));
  }
  function frameStats(samples) {
    var a = (samples || []).filter(function (v) { return v > 0 && isFinite(v); })
      .slice().sort(function (x, y) { return x - y; });
    if (!a.length) return { avg: 0, p95: 0, max: 0, fps: 0, count: 0 };
    var sum = a.reduce(function (t, v) { return t + v; }, 0);
    var avg = sum / a.length;
    return { avg: avg, p95: a[Math.min(a.length - 1, Math.floor(a.length * 0.95))],
             max: a[a.length - 1], fps: avg ? 1000 / avg : 0, count: a.length };
  }
  window.VSPerf = { profile: perfProfile, dynStep: dynStep, frameStats: frameStats };

  /* ---- Phase 6 Battle Pass Season 1 (pure, unit-tested) ----
     20 free tiers, 100 XP each. XP from matches + mission claims.
     Rewards: coins, premium skins, FLEX emote, lobby titles.
     Persisted in profile.pass {xp, claimed[], title, emotes[]}. */
  var PASS_XP_PER_TIER = 100;
  var PASS_REWARDS = [
    { coins: 100 }, { coins: 150 }, { skin: 'neon', label: 'NEON PULSE skin' },
    { coins: 200 }, { title: 'VOID ROOKIE' }, { coins: 250 },
    { emote: 'flex', label: 'VOID FLEX emote' }, { coins: 300 },
    { skin: 'magma', label: 'MAGMA CORE skin' }, { title: 'VOID HUNTER', coins: 150 },
    { coins: 350 }, { coins: 400 }, { skin: 'royalvoid', label: 'ROYAL VOID skin' },
    { coins: 450 }, { title: 'VOID ELITE', coins: 200 }, { coins: 500 },
    { skin: 'spectre', label: 'SPECTRE skin' }, { coins: 650 },
    { coins: 800 }, { title: 'GRAND VOID', coins: 1000 }
  ].map(function (r, i) {
    r.tier = i + 1;
    r.label = r.label || (r.title ? '“' + r.title + '” title' +
      (r.coins ? ' + 🪙' + r.coins : '') : '🪙' + r.coins + ' coins');
    return r;
  });
  function ensurePass(profile) {
    profile = profile || {};
    var p = profile.pass;
    if (!p || typeof p !== 'object') p = profile.pass = {};
    p.xp = Math.max(0, Math.min(PASS_XP_PER_TIER * 20, Math.floor(p.xp || 0)));
    if (!Array.isArray(p.claimed)) p.claimed = [];
    p.claimed = p.claimed.filter(function (t, i, a) {
      return t >= 1 && t <= 20 && a.indexOf(t) === i;
    }).map(function (t) { return Math.floor(t); });
    if (!Array.isArray(p.emotes)) p.emotes = [];
    if (typeof p.title !== 'string') p.title = '';
    return p;
  }
  function passTier(xp) {
    return Math.max(0, Math.min(20, Math.floor(Math.max(0, xp || 0) / PASS_XP_PER_TIER)));
  }
  function passMatchXp(result) {
    result = result || {};
    var xp = 20 + Math.min(60, Math.max(0, Math.floor(result.kills || 0)) * 4) +
      (result.won ? 40 : 0) +
      Math.min(30, Math.max(0, Math.floor(result.headshots || 0)) * 3) +
      Math.min(20, Math.max(0, Math.floor(result.revives || 0)) * 10);
    if (result.mode === 'br' && result.placement)
      xp += Math.max(0, 9 - Math.min(8, result.placement)) * 5;
    return Math.min(180, xp);
  }
  function addPassXp(profile, amount) {
    var p = ensurePass(profile), before = passTier(p.xp);
    var gained = Math.max(0, Math.floor(amount || 0));
    p.xp = Math.min(PASS_XP_PER_TIER * 20, p.xp + gained);
    var after = passTier(p.xp);
    return { gained: gained, xp: p.xp, beforeTier: before, afterTier: after,
             claimable: claimablePassTiers(profile) };
  }
  function claimablePassTiers(profile) {
    var p = ensurePass(profile), tier = passTier(p.xp), out = [];
    for (var t = 1; t <= tier; t++) if (p.claimed.indexOf(t) < 0) out.push(t);
    return out;
  }
  function claimPass(profile, tier) {
    var p = ensurePass(profile);
    tier = Math.floor(tier || 0);
    if (tier < 1 || tier > 20 || tier > passTier(p.xp) ||
        p.claimed.indexOf(tier) >= 0) return null;
    var r = PASS_REWARDS[tier - 1];
    p.claimed.push(tier);
    if (r.coins) profile.coins = Math.max(0, Math.floor(profile.coins || 0)) + r.coins;
    if (r.skin) {
      if (!Array.isArray(profile.unlockedSkins)) profile.unlockedSkins = [];
      if (profile.unlockedSkins.indexOf(r.skin) < 0) profile.unlockedSkins.push(r.skin);
    }
    if (r.emote && p.emotes.indexOf(r.emote) < 0) p.emotes.push(r.emote);
    if (r.title) p.title = r.title;
    return { tier: tier, label: r.label, coins: r.coins || 0,
             skin: r.skin || null, emote: r.emote || null, title: r.title || null };
  }
  window.VSBattlePass = { XP_PER_TIER: PASS_XP_PER_TIER, REWARDS: PASS_REWARDS,
    ensure: ensurePass, tierFor: passTier, matchXp: passMatchXp,
    addXp: addPassXp, claimable: claimablePassTiers, claim: claimPass };

  /* ---- Phase 7 clan / friends lite (pure, unit-tested) ----
     Device-local only: there is no account database, so the friend
     list, clan identity and clan XP live in the localStorage profile.
     The clan tag is still shown in the lobby, on the in-game nameplate
     and on leaderboard submissions (server sanitizes + clamps). */
  var CLAN_COLORS = ['#ff2a1f', '#ffd23f', '#2ee6c8', '#4db8ff',
                     '#b46bff', '#5ee07a', '#ff6fa5', '#ffffff'];
  function cleanClanTag(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  }
  function cleanClanName(v) {
    return String(v || '').replace(/[<>&"']/g, '').replace(/\s+/g, ' ')
      .trim().slice(0, 24);
  }
  function cleanFriendName(v) {
    return String(v || '').replace(/[<>&"']/g, '').replace(/\s+/g, ' ')
      .trim().slice(0, 20);
  }
  /* Deterministic shareable code from a name, e.g. VOID-8F3K2. It is an
     identifier to exchange with friends, not an account lookup. */
  function friendCodeFor(name) {
    var n = cleanFriendName(name).toUpperCase() || 'PLAYER', h = 2166136261;
    for (var i = 0; i < n.length; i++) {
      h ^= n.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0;
    }
    var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = '';
    for (var j = 0; j < 5; j++) { code += alphabet[h % alphabet.length]; h = Math.floor(h / alphabet.length) + 97; }
    return 'VOID-' + code;
  }
  function ensureClan(profile) {
    profile = profile || {};
    var c = profile.clan;
    if (!c || typeof c !== 'object') c = profile.clan = {};
    c.tag = cleanClanTag(c.tag);
    c.name = cleanClanName(c.name);
    if (CLAN_COLORS.indexOf(c.color) < 0) c.color = CLAN_COLORS[0];
    c.xp = Math.max(0, Math.min(999999, Math.floor(c.xp || 0)));
    if (!Array.isArray(profile.friends)) profile.friends = [];
    var seen = {};
    profile.friends = profile.friends.map(function (f) {
      if (!f || typeof f !== 'object') return null;
      var name = cleanFriendName(f.name);
      if (!name) return null;
      var code = String(f.code || friendCodeFor(name)).toUpperCase()
        .replace(/[^A-Z0-9-]/g, '').slice(0, 12);
      var key = name.toUpperCase();
      if (seen[key]) return null; seen[key] = 1;
      f.name = name; f.code = code || friendCodeFor(name);
      f.tag = cleanClanTag(f.tag);
      return f;
    }).filter(Boolean).slice(0, 50);
    return c;
  }
  function clanLevel(xp) {
    xp = Math.max(0, Math.floor(xp || 0));
    var level = 1, need = 300, rest = xp;
    while (level < 30 && rest >= need) { rest -= need; level++; need = 300 + (level - 1) * 120; }
    return { level: level, xp: xp, intoLevel: rest,
             nextNeed: level >= 30 ? 0 : need,
             pct: level >= 30 ? 100 : Math.round(rest / need * 100) };
  }
  function clanXpForResult(result) {
    result = result || {};
    return Math.min(220, 25 + Math.min(80, Math.max(0, Math.floor(result.kills || 0)) * 8) +
      (result.won ? 60 : 0) +
      Math.min(30, Math.max(0, Math.floor(result.revives || 0)) * 15) +
      (result.mode === 'br' && result.placement && result.placement <= 3 ? 30 : 0));
  }
  function applyClanResult(profile, result) {
    var c = ensureClan(profile);
    if (!c.tag && !c.name) return { gained: 0, level: clanLevel(c.xp), leveledUp: false };
    var before = clanLevel(c.xp).level;
    var gained = clanXpForResult(result);
    c.xp = Math.min(999999, c.xp + gained);
    var after = clanLevel(c.xp);
    return { gained: gained, level: after, leveledUp: after.level > before };
  }
  function clanDisplayName(profile) {
    var c = ensureClan(profile || {});
    var name = cleanFriendName((profile || {}).name) || 'PLAYER';
    return c.tag ? '[' + c.tag + '] ' + name : name;
  }
  function addFriend(profile, input) {
    ensureClan(profile);
    var raw = String(input || '').trim();
    if (!raw) return null;
    var tag = '';
    var m = raw.match(/^\[([A-Za-z0-9]{1,5})\]\s*(.+)$/);
    if (m) { tag = cleanClanTag(m[1]); raw = m[2]; }
    var isCode = /^VOID-[A-Z0-9]{5}$/i.test(raw);
    var name = isCode ? raw.toUpperCase() : cleanFriendName(raw);
    if (!name) return null;
    var code = isCode ? raw.toUpperCase() : friendCodeFor(name);
    var existing = null;
    profile.friends.forEach(function (f) {
      if (f.name.toUpperCase() === name.toUpperCase() || f.code === code) existing = f;
    });
    if (existing) return existing;
    if (profile.friends.length >= 50) return null;
    var friend = { name: name, code: code, tag: tag };
    profile.friends.push(friend);
    return friend;
  }
  function removeFriend(profile, nameOrCode) {
    ensureClan(profile);
    var key = String(nameOrCode || '').toUpperCase(), before = profile.friends.length;
    profile.friends = profile.friends.filter(function (f) {
      return f.name.toUpperCase() !== key && f.code !== key;
    });
    return profile.friends.length < before;
  }
  window.VSClan = { COLORS: CLAN_COLORS, cleanTag: cleanClanTag,
    cleanName: cleanClanName, friendCodeFor: friendCodeFor,
    ensure: ensureClan, levelFor: clanLevel, xpForResult: clanXpForResult,
    applyResult: applyClanResult, displayName: clanDisplayName,
    addFriend: addFriend, removeFriend: removeFriend };

  /* ---- Phase 7 Gun Game (pure, unit-tested) ----
     Every kill advances the killer one weapon; a kill with the final
     weapon wins. Bots-only mode (online rooms keep their validated
     FFA/duo/squad rules), so progression is fully local + honest. */
  var GUN_GAME_ORDER = ['smg', 'shotgun', 'ar', 'dmr', 'sniper'];
  function gunGameWeapon(level) {
    level = Math.max(0, Math.min(GUN_GAME_ORDER.length - 1, Math.floor(level || 0)));
    return GUN_GAME_ORDER[level];
  }
  function gunGameAdvance(level) {
    level = Math.max(0, Math.floor(level || 0));
    if (level >= GUN_GAME_ORDER.length - 1)
      return { level: level, weapon: gunGameWeapon(level), finished: true, advanced: false };
    return { level: level + 1, weapon: gunGameWeapon(level + 1),
             finished: false, advanced: true };
  }
  function gunGameLeader(entries) {
    var best = null;
    (entries || []).forEach(function (e) {
      if (!best || (e.level || 0) > (best.level || 0) ||
          ((e.level || 0) === (best.level || 0) && (e.kills || 0) > (best.kills || 0)))
        best = e;
    });
    return best;
  }
  window.VSGunGame = { ORDER: GUN_GAME_ORDER, weaponFor: gunGameWeapon,
    advance: gunGameAdvance, leader: gunGameLeader };

  /* ---- Phase 7 spectator + killcam lite (pure, unit-tested) ----
     A 4-second ring buffer of positions (player + bots, 12.5Hz) feeds
     the killcam replay; spectator cycling skips dead fighters. */
  function pushKillcamSample(buffer, sample, maxAgeMs) {
    buffer = buffer || [];
    buffer.push(sample);
    var cutoff = sample.t - (maxAgeMs || 4000);
    while (buffer.length > 2 && buffer[0].t < cutoff) buffer.shift();
    return buffer;
  }
  function killcamSampleAt(buffer, t) {
    if (!buffer || !buffer.length) return null;
    if (t <= buffer[0].t) return buffer[0];
    if (t >= buffer[buffer.length - 1].t) return buffer[buffer.length - 1];
    for (var i = 1; i < buffer.length; i++) {
      if (buffer[i].t >= t) {
        var a = buffer[i - 1], b = buffer[i];
        var f = (t - a.t) / Math.max(1, b.t - a.t);
        var mix = function (u, v) { return u + (v - u) * f; };
        var out = { t: t, player: a.player && b.player ? {
          x: mix(a.player.x, b.player.x), y: mix(a.player.y, b.player.y),
          z: mix(a.player.z, b.player.z), yaw: a.player.yaw } : (b.player || a.player),
          bots: {} };
        var names = {};
        Object.keys(a.bots || {}).forEach(function (n) { names[n] = 1; });
        Object.keys(b.bots || {}).forEach(function (n) { names[n] = 1; });
        Object.keys(names).forEach(function (n) {
          var u = (a.bots || {})[n], v = (b.bots || {})[n];
          if (u && v) out.bots[n] = { x: mix(u.x, v.x), y: mix(u.y, v.y),
            z: mix(u.z, v.z), yaw: v.yaw, alive: v.alive, team: v.team };
          else out.bots[n] = v || u;
        });
        return out;
      }
    }
    return buffer[buffer.length - 1];
  }
  function spectatorCandidates(bots) {
    return (bots || []).filter(function (b) { return b && b.alive && !b.dropping; });
  }
  function nextSpectator(bots, currentName, dir) {
    var list = spectatorCandidates(bots);
    if (!list.length) return null;
    var idx = -1;
    list.forEach(function (b, i) { if (b.name === currentName) idx = i; });
    if (idx < 0) return dir && dir < 0 ? list[list.length - 1] : list[0];
    return list[(idx + (dir && dir < 0 ? -1 : 1) + list.length) % list.length];
  }
  window.VSSpectator = { pushSample: pushKillcamSample,
    sampleAt: killcamSampleAt, candidates: spectatorCandidates,
    next: nextSpectator };

  /* ---- Phase 7 training range / aim trainer (pure, unit-tested) ---- */
  function trainingHitScore(damage, headshot, dist, streak) {
    var base = Math.max(1, Math.round(damage || 0));
    var rangeBonus = dist > 42 ? 18 : dist > 28 ? 10 : dist > 16 ? 5 : 0;
    var streakBonus = Math.min(30, Math.max(0, Math.floor(streak || 0)) * 3);
    return base + rangeBonus + streakBonus + (headshot ? 35 : 0);
  }
  function trainingKillScore(headshot, dist, streak) {
    return 100 + (headshot ? 75 : 0) + (dist > 42 ? 60 : dist > 28 ? 35 : dist > 16 ? 15 : 0) +
      Math.min(50, Math.max(0, Math.floor(streak || 0)) * 5);
  }
  function trainingGrade(score, accuracy) {
    score = Math.max(0, Math.floor(score || 0));
    accuracy = Math.max(0, Math.min(100, accuracy || 0));
    if (score >= 2600 && accuracy >= 55) return 'S — VOID AIM';
    if (score >= 1900) return 'A — SHARPSHOOTER';
    if (score >= 1300) return 'B — MARKSMAN';
    if (score >= 800) return 'C — OPERATOR';
    if (score >= 400) return 'D — RECRUIT';
    return 'E — KEEP PRACTISING';
  }
  window.VSTraining = { hitScore: trainingHitScore,
    killScore: trainingKillScore, grade: trainingGrade };

  /* ---- Phase 8 radio quick-chat (pure, unit-tested) ----
     Preset messages only (no voice mic): keys 6-9 + touch RADIO menu.
     Online they are team-broadcast by the server; in squad modes an
     ally bot answers in context and reacts (regroup / rescue push). */
  var RADIO_MESSAGES = [
    { id: 'enemy',  icon: '⚠', text: 'Enemy spotted!', key: '6',
      reply: 'Copy — on your position!' },
    { id: 'help',   icon: '🆘', text: 'Need help!', key: '7',
      reply: 'Hang on — coming to you!' },
    { id: 'go',     icon: '➡', text: "Let's go!", key: '8',
      reply: 'Moving with you!' },
    { id: 'revive', icon: '✚', text: 'Revive me!', key: '9',
      reply: 'Stay down — I am coming!' },
    { id: 'loot',   icon: '🎒', text: 'Loot here!', key: '0',
      reply: 'Nice find — marking it!' },
    { id: 'zone',   icon: '🌀', text: 'Get to zone!', key: '-',
      reply: 'Copy — rotating to zone!' }
  ];
  function radioMessage(id) {
    var found = null;
    RADIO_MESSAGES.forEach(function (m) { if (m.id === id) found = m; });
    return found;
  }
  function radioReply(id, allyName) {
    var m = radioMessage(id);
    if (!m || !allyName) return null;
    return { from: allyName, text: m.reply, radio: id };
  }
  window.VSRadio = { MESSAGES: RADIO_MESSAGES, message: radioMessage,
    reply: radioReply };

  /* ---- Phase 8 achievements (pure, unit-tested) ----
     20 achievements, device-local profile. Cumulative stats feed from
     match results; profile totals (kills/wins/RP/unlocks/pass/clan)
     count retroactively. Unlock pays coins once + toast. */
  var ACHIEVEMENT_DEFS = [
    { id: 'first_blood', icon: '🩸', name: 'First Blood', stat: 'kills', target: 1, coins: 50, desc: 'Eliminate your first fighter' },
    { id: 'kills_50', icon: '☠', name: 'Void Reaper', stat: 'kills', target: 50, coins: 250, desc: '50 total eliminations' },
    { id: 'kills_250', icon: '💀', name: 'Grand Reaper', stat: 'kills', target: 250, coins: 800, desc: '250 total eliminations' },
    { id: 'win_1', icon: '🏆', name: 'Champion', stat: 'wins', target: 1, coins: 100, desc: 'Win your first match' },
    { id: 'win_10', icon: '👑', name: 'Void Royalty', stat: 'wins', target: 10, coins: 500, desc: 'Win 10 matches' },
    { id: 'matches_25', icon: '🎮', name: 'Regular', stat: 'matches', target: 25, coins: 200, desc: 'Play 25 matches' },
    { id: 'br_win', icon: '🪂', name: 'Last One Standing', stat: 'brWins', target: 1, coins: 300, desc: 'Win a Battle Royale' },
    { id: 'br_top3_5', icon: '🥉', name: 'Podium Regular', stat: 'brTop3', target: 5, coins: 300, desc: 'Finish BR top 3 five times' },
    { id: 'online_br_win', icon: '🌐', name: 'Online Legend', stat: 'onlineBrWins', target: 1, coins: 500, desc: 'Win an Online BR match' },
    { id: 'head_25', icon: '🎯', name: 'Headhunter', stat: 'headshots', target: 25, coins: 300, desc: '25 headshot kills' },
    { id: 'revive_10', icon: '✚', name: 'Lifeline', stat: 'revives', target: 10, coins: 300, desc: 'Revive 10 teammates' },
    { id: 'loot_50', icon: '🎒', name: 'Loot Goblin', stat: 'lootPickups', target: 50, coins: 250, desc: 'Pick up 50 loot items' },
    { id: 'drive_5k', icon: '🏍', name: 'Road Warrior', stat: 'vehicleDistance', target: 5000, coins: 350, desc: 'Drive 5000m (buggy + bike)' },
    { id: 'damage_5k', icon: '💥', name: 'Damage Dealer', stat: 'damageDealt', target: 5000, coins: 350, desc: 'Deal 5000 total damage' },
    { id: 'gungame_win', icon: '🔫', name: 'Gun Master', stat: 'gunGameWins', target: 1, coins: 300, desc: 'Win Gun Game' },
    { id: 'trainer_s', icon: '🎯', name: 'Void Aim', stat: 'trainerBest', target: 2600, coins: 400, desc: 'Score 2600+ in Aim Trainer' },
    { id: 'rp_gold', icon: '🥇', name: 'Golden', stat: 'rp', target: 1200, coins: 400, desc: 'Reach Gold rank (1200 RP)' },
    { id: 'operators_5', icon: '🥷', name: 'Squad Builder', stat: 'operators', target: 5, coins: 300, desc: 'Unlock 5 operators' },
    { id: 'pass_10', icon: '🎟', name: 'Pass Climber', stat: 'passTier', target: 10, coins: 300, desc: 'Reach Battle Pass tier 10' },
    { id: 'clan_5', icon: '🛡', name: 'Clan Pride', stat: 'clanLevel', target: 5, coins: 300, desc: 'Reach Clan level 5' }
  ];
  function ensureAchievements(profile) {
    profile = profile || {};
    if (!profile.achievements || typeof profile.achievements !== 'object' ||
        Array.isArray(profile.achievements)) profile.achievements = {};
    if (!profile.achStats || typeof profile.achStats !== 'object')
      profile.achStats = {};
    var valid = {};
    ACHIEVEMENT_DEFS.forEach(function (d) { valid[d.id] = 1; });
    Object.keys(profile.achievements).forEach(function (id) {
      if (!valid[id]) delete profile.achievements[id];
    });
    ['headshots','revives','lootPickups','vehicleDistance','damageDealt',
     'brWins','brTop3','onlineBrWins','gunGameWins','trainerBest']
      .forEach(function (k) {
        var v = Math.floor(profile.achStats[k] || 0);
        profile.achStats[k] = isFinite(v) && v > 0 ? v : 0;
      });
    return profile.achievements;
  }
  function achievementStats(profile) {
    ensureAchievements(profile);
    var st = profile.achStats;
    return {
      kills: Math.max(0, Math.floor(profile.kills || 0)),
      wins: Math.max(0, Math.floor(profile.wins || 0)),
      matches: Math.max(0, Math.floor(profile.matches || 0)),
      rp: Math.max(0, Math.floor(profile.rp || 0)),
      operators: Array.isArray(profile.unlocked) ? profile.unlocked.length : 1,
      passTier: profile.pass ? Math.min(20, Math.floor((profile.pass.xp || 0) / 100)) : 0,
      clanLevel: profile.clan && window.VSClan
        ? window.VSClan.levelFor(profile.clan.xp || 0).level : 1,
      headshots: st.headshots, revives: st.revives,
      lootPickups: st.lootPickups, vehicleDistance: st.vehicleDistance,
      damageDealt: st.damageDealt, brWins: st.brWins, brTop3: st.brTop3,
      onlineBrWins: st.onlineBrWins, gunGameWins: st.gunGameWins,
      trainerBest: st.trainerBest
    };
  }
  /* Feed one match result; returns newly unlocked defs (coins paid). */
  function applyAchievementResult(profile, result) {
    ensureAchievements(profile);
    result = result || {};
    var st = profile.achStats;
    st.headshots += Math.max(0, Math.floor(result.headshots || 0));
    st.revives += Math.max(0, Math.floor(result.revives || 0));
    st.lootPickups += Math.max(0, Math.floor(result.lootPickups || 0));
    st.vehicleDistance += Math.max(0, Math.floor(result.vehicleDistance || 0));
    st.damageDealt += Math.max(0, Math.floor(result.damageDealt || 0));
    var isBr = result.mode === 'br' || result.onlineMode === 'br' ||
               result.onlineMode === 'brduo';
    if (isBr && result.won) st.brWins++;
    if (isBr && result.placement && result.placement <= 3) st.brTop3++;
    if ((result.onlineMode === 'br' || result.onlineMode === 'brduo') && result.won)
      st.onlineBrWins++;
    if (result.mode === 'gungame' && result.won) st.gunGameWins++;
    if (result.mode === 'training')
      st.trainerBest = Math.max(st.trainerBest, Math.floor(result.score || 0));
    var stats = achievementStats(profile), unlockedNow = [];
    ACHIEVEMENT_DEFS.forEach(function (d) {
      if (!profile.achievements[d.id] && (stats[d.stat] || 0) >= d.target) {
        profile.achievements[d.id] = Date.now();
        profile.coins = Math.max(0, Math.floor(profile.coins || 0)) + d.coins;
        unlockedNow.push(d);
      }
    });
    return unlockedNow;
  }
  function achievementProgress(profile) {
    var stats = achievementStats(profile);
    return ACHIEVEMENT_DEFS.map(function (d) {
      var value = Math.min(d.target, stats[d.stat] || 0);
      return { def: d, value: value, target: d.target,
               unlocked: !!profile.achievements[d.id],
               pct: Math.round(value / d.target * 100) };
    });
  }
  window.VSAchievements = { DEFS: ACHIEVEMENT_DEFS,
    ensure: ensureAchievements, stats: achievementStats,
    applyResult: applyAchievementResult, progress: achievementProgress };

  /* ---- Phase 8 online BR lite + vehicles (pure, unit-tested) ---- */
  function isOnlineBrMode(mpMode) { return mpMode === 'br' || mpMode === 'brduo'; }
  function onlineBrAliveCount(players) {
    return (players || []).filter(function (p) { return p && p.alive; }).length;
  }
  function onlineBrWinner(players, mpMode) {
    var alive = (players || []).filter(function (p) { return p && p.alive; });
    if (mpMode === 'brduo') {
      var teams = {};
      alive.forEach(function (p) { if (p.team != null) teams[p.team] = 1; });
      var keys = Object.keys(teams);
      return keys.length <= 1
        ? { winnerTeam: keys.length ? Number(keys[0]) : null,
            winnerId: alive.length ? alive[0].id : null } : null;
    }
    return alive.length <= 1
      ? { winnerTeam: null, winnerId: alive.length ? alive[0].id : null } : null;
  }
  var VEHICLE_SPECS = {
    buggy: { name: 'VOID BUGGY', icon: '🚙', hp: 350, maxSpeed: 24,
             reverse: 8.5, accel: 13.5, brake: 21, turn: 1.5,
             radius: 1.45, seats: 2, lean: 0.06 },
    bike:  { name: 'VOID BIKE', icon: '🏍', hp: 150, maxSpeed: 34,
             reverse: 7, accel: 19, brake: 26, turn: 1.85,
             radius: 0.8, seats: 1, lean: 0.42 }
  };
  function vehicleSpec(kind) { return VEHICLE_SPECS[kind] || VEHICLE_SPECS.buggy; }
  function vehicleLean(kind, speed, steer) {
    var spec = vehicleSpec(kind);
    return (-Math.max(-1, Math.min(1, steer || 0)) *
      Math.min(1, Math.abs(speed || 0) / spec.maxSpeed) * spec.lean) || 0;
  }
  window.VSOnlineBr = { isOnlineBr: isOnlineBrMode,
    aliveCount: onlineBrAliveCount, winner: onlineBrWinner };

  /* ---- Phase 5 day/night + weather (pure, unit-tested) ---- */
  function weatherForRoll(r) {
    var x = clamp01(r == null ? Math.random() : r);
    return x < 0.55 ? 'clear' : x < 0.80 ? 'rain' : 'fog';
  }
  /* Keyframed sky cycle t in [0,1): day -> sunset -> night -> dawn.
     Colours are [r,g,b] 0..1; lamp 0..1 = how much lamps/headlights
     should glow. */
  var SKY_KEYS = [
    { t: 0.00, phase: 'DAY',    sun: 1.25, hemi: 0.95, lamp: 0.15, fog: [0.55, 0.62, 0.78], sky: [0.30, 0.48, 0.78], sunCol: [1.0, 0.95, 0.85] },
    { t: 0.42, phase: 'DAY',    sun: 1.20, hemi: 0.92, lamp: 0.20, fog: [0.52, 0.58, 0.74], sky: [0.28, 0.44, 0.74], sunCol: [1.0, 0.92, 0.80] },
    { t: 0.60, phase: 'SUNSET', sun: 0.75, hemi: 0.62, lamp: 0.65, fog: [0.45, 0.26, 0.24], sky: [0.38, 0.18, 0.24], sunCol: [1.0, 0.55, 0.30] },
    { t: 0.74, phase: 'NIGHT',  sun: 0.28, hemi: 0.42, lamp: 1.00, fog: [0.07, 0.07, 0.12], sky: [0.02, 0.02, 0.06], sunCol: [0.65, 0.72, 1.0] },
    { t: 0.90, phase: 'NIGHT',  sun: 0.26, hemi: 0.40, lamp: 1.00, fog: [0.06, 0.06, 0.11], sky: [0.02, 0.02, 0.05], sunCol: [0.62, 0.70, 1.0] },
    { t: 1.00, phase: 'DAY',    sun: 1.25, hemi: 0.95, lamp: 0.15, fog: [0.55, 0.62, 0.78], sky: [0.30, 0.48, 0.78], sunCol: [1.0, 0.95, 0.85] }
  ];
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpCol(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function dayNightAt(t) {
    t = ((t % 1) + 1) % 1;
    var a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
    for (var i = 0; i < SKY_KEYS.length - 1; i++)
      if (t >= SKY_KEYS[i].t && t <= SKY_KEYS[i + 1].t) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
    var f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    var sun = lerp(a.sun, b.sun, f);
    return { t: t, phase: f < 0.5 ? a.phase : b.phase, sun: sun,
             hemi: lerp(a.hemi, b.hemi, f), lamp: lerp(a.lamp, b.lamp, f),
             night: clamp01(1 - sun / 1.25),
             fog: lerpCol(a.fog, b.fog, f), sky: lerpCol(a.sky, b.sky, f),
             sunCol: lerpCol(a.sunCol, b.sunCol, f) };
  }
  /* Fog far-plane multiplier: rain/fog/night shrink visibility. */
  function weatherVisibility(weather, night) {
    var base = weather === 'fog' ? 0.42 : weather === 'rain' ? 0.68 : 1;
    return base * (1 - 0.22 * clamp01(night || 0));
  }
  /* ---- Phase 5 MVP + kill feed (pure, unit-tested) ---- */
  function mvpScore(e) {
    e = e || {};
    var acc = e.shots ? (e.hits || 0) / e.shots : 0;
    return (e.kills || 0) * 100 + Math.round(e.damage || 0) +
           Math.round(acc * 60) + (e.revives || 0) * 35;
  }
  function pickMvp(entries) {
    var best = null;
    (entries || []).forEach(function (e) {
      var score = mvpScore(e);
      if (!best || score > best.score ||
          (score === best.score && (e.kills || 0) > (best.kills || 0)))
        best = { name: e.name, kills: e.kills || 0, damage: Math.round(e.damage || 0),
                 accuracy: e.shots ? Math.round((e.hits || 0) / e.shots * 100) : 0,
                 revives: e.revives || 0, score: score };
    });
    return best;
  }
  var WEAPON_ICONS = { ar: '🔫', smg: '⚡', sniper: '🎯', shotgun: '💥', dmr: '🔭' };
  function killFeedKind(opts) {
    opts = opts || {};
    if (opts.headshot) return { icon: '🎯', label: 'HEADSHOT', cls: 'kf-head' };
    if (opts.vehicle) return { icon: '🚙', label: 'RUN OVER', cls: 'kf-vehicle' };
    if (opts.downed) return { icon: '⬇', label: 'DOWNED', cls: 'kf-down' };
    if (opts.revived) return { icon: '✚', label: 'REVIVED', cls: 'kf-revive' };
    return { icon: WEAPON_ICONS[opts.weapon] || '☠', label: 'ELIMINATED', cls: 'kf-kill' };
  }

  /* ---- VOID STRIKES X Phase 2 pure logic (unit-tested) ---- */
  var LOOT_DEFS = {
    weapon:  { name: 'WEAPON', icon: '🔫', rarity: 'rare', color: 0x4db8ff },
    ammo:    { name: 'AMMO BOX', icon: '🧰', rarity: 'common', color: 0xb8b8c0 },
    medkit:  { name: 'MEDKIT +50', icon: '✚', rarity: 'rare', color: 0x5ee07a },
    bandage: { name: 'BANDAGE +20', icon: '🩹', rarity: 'common', color: 0xd8d8de },
    shield:  { name: 'SHIELD CELL', icon: '🛡', rarity: 'epic', color: 0xb46bff },
    grenade: { name: 'FRAG GRENADE', icon: '💣', rarity: 'rare', color: 0xffb03d },
    scope:   { name: '4X SCOPE', icon: '🔭', rarity: 'epic', color: 0xb46bff },
    grip:    { name: 'VERTICAL GRIP', icon: '✊', rarity: 'rare', color: 0x4db8ff },
    extmag:  { name: 'EXTENDED MAG', icon: '▤', rarity: 'epic', color: 0xb46bff },
    helmet:  { name: 'HELMET', icon: '⛑', rarity: 'rare', color: 0x4db8ff },
    vest:    { name: 'VEST', icon: '🦺', rarity: 'rare', color: 0x4db8ff },
    airdrop: { name: 'AIRDROP', icon: '📦', rarity: 'legendary', color: 0xffd23f }
  };
  var LOOT_TABLE = [['ammo',22],['bandage',14],['weapon',12],['medkit',10],
    ['shield',9],['grenade',8],['scope',6],['grip',6],['extmag',5],
    ['helmet',4],['vest',4]];
  function lootRoll(r) {
    var total = 0, i;
    for (i = 0; i < LOOT_TABLE.length; i++) total += LOOT_TABLE[i][1];
    var x = clamp01(r == null ? Math.random() : r) * total;
    for (i = 0; i < LOOT_TABLE.length; i++) {
      x -= LOOT_TABLE[i][1];
      if (x < 0) return LOOT_TABLE[i][0];
    }
    return 'ammo';
  }
  /* Attachments change real stats: scope = deeper ADS zoom, grip =
     less recoil + tighter spread, extmag = +50% magazine. */
  function attachmentStats(weaponId, att) {
    var w = WEAPONS[weaponId] || WEAPONS.ar;
    att = att || {};
    return {
      mag: Math.round(w.mag * (att.extmag ? 1.5 : 1)),
      zoom: w.zoom * (att.scope ? 0.72 : 1),
      recoilMult: att.grip ? 0.72 : 1,
      spreadMult: (att.grip ? 0.82 : 1) * (att.scope ? 0.92 : 1)
    };
  }
  function armorReduction(helmetTier, vestTier) {
    return Math.min(0.30, (helmetTier || 0) * 0.04 + (vestTier || 0) * 0.06);
  }
  function healAmount(kind) {
    return kind === 'medkit' ? 50 : kind === 'bandage' ? 20 : kind === 'shield' ? 50 : 0;
  }
  /* Arcade buggy physics step. Forward = (sin yaw, cos yaw), same
     convention as the player. steer +1 = right (yaw decreases). */
  function vehicleStep(st, input, dt) {
    var spec = vehicleSpec(st.kind || input.kind);
    var throttle = Math.max(-1, Math.min(1, input.throttle || 0));
    var steer = Math.max(-1, Math.min(1, input.steer || 0));
    var speed = st.speed || 0, yaw = st.yaw || 0;
    if (throttle > 0) speed += spec.accel * throttle * dt;
    else if (throttle < 0) speed += (speed > 0.5 ? -spec.brake : -spec.reverse) * (-throttle) * dt;
    speed *= Math.exp(-(input.handbrake ? 1.9 : 0.24) * dt);
    if (input.handbrake && Math.abs(speed) < 0.35) speed = 0;
    speed = Math.max(-spec.reverse, Math.min(spec.maxSpeed, speed));
    var grip = Math.max(-1, Math.min(1, speed / 9));
    yaw -= steer * grip * spec.turn * (input.handbrake ? 1.35 : 1) * dt;
    return { x: st.x + Math.sin(yaw) * speed * dt,
             z: st.z + Math.cos(yaw) * speed * dt,
             yaw: yaw, speed: speed, steer: steer, kind: st.kind || input.kind };
  }
  function runOverDamage(speed) {
    var v = Math.abs(speed || 0);
    return v < 6 ? 0 : Math.min(95, 18 + v * 3.2);
  }
  function makeCanopy(color) {
    var g = new THREE.Group();
    var dome = new THREE.Mesh(new THREE.SphereGeometry(2.15, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
      new THREE.MeshStandardMaterial({ color: color || 0xe10600, roughness: 0.72,
        side: THREE.DoubleSide, emissive: 0x2a0200 }));
    dome.scale.y = 0.48; dome.position.y = 3.15; g.add(dome);
    var stripe = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.045, 6, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff }));
    stripe.rotation.x = Math.PI / 2; stripe.position.y = 3.13; g.add(stripe);
    var lineMat = new THREE.LineBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.75 });
    [[-1.9,0],[1.9,0],[0,-1.9],[0,1.9],[-1.35,-1.35],[1.35,1.35]].forEach(function (pt) {
      var geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(pt[0], 3.12, pt[1]), new THREE.Vector3(0, 1.55, 0)]);
      g.add(new THREE.Line(geo, lineMat));
    });
    g.visible = false;
    return g;
  }
  /* ---- gyro aim (v1.5) ----
     DeviceOrientation euler (alpha/beta/gamma, degrees) -> world forward
     vector. Because the euler angles are world-referenced, the forward
     vector is already landscape-correct: holding the phone sideways needs
     no axis swap. Yaw/pitch deltas between events are smoothed, deadzoned
     and applied in update(), so gyro combines with touch drag. */
  function gyroForward(alpha, beta, gamma) {
    var a = alpha * Math.PI / 180, b = beta * Math.PI / 180, g = gamma * Math.PI / 180;
    /* R = Rz(a) Rx(b) Ry(g); forward = R * (0,0,-1) in world (x east, y north, z up) */
    var fx = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
    var fy = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    var fz = -Math.cos(b) * Math.cos(g);
    return { yaw: Math.atan2(fx, fy), pitch: Math.asin(Math.max(-1, Math.min(1, fz))) };
  }
  var gyro = { listening: false, permitted: false, last: null,
               pendYaw: 0, pendPitch: 0 };
  function onOrientation(e) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    var cur = gyroForward(e.alpha, e.beta, e.gamma);
    if (!gyro.last) { gyro.last = cur; return; } // (re)calibration point
    var dYaw = wrapAngle(cur.yaw - gyro.last.yaw);
    var dPitch = cur.pitch - gyro.last.pitch;
    gyro.last = cur;
    if (!S || !S.running || S.paused || S.ended) return;
    var mode = S.settings.gyro || 'off';
    if (mode === 'off' || (mode === 'scope' && !aiming)) return;
    var sens = S.settings.gyroSens || 1;
    /* turning the phone right decreases compass-style yaw -> look right */
    if (Math.abs(dYaw) > 0.0007) gyro.pendYaw += -dYaw * sens;
    if (Math.abs(dPitch) > 0.0007)
      gyro.pendPitch += dPitch * sens * (S.settings.gyroInvertY ? -1 : 1);
  }
  function enableGyro() {
    return new Promise(function (resolve) {
      if (!('DeviceOrientationEvent' in window)) {
        resolve({ ok: false, reason: 'this device/browser has no orientation sensor.' });
        return;
      }
      var start = function () {
        if (!gyro.listening) {
          window.addEventListener('deviceorientation', onOrientation);
          gyro.listening = true;
        }
        gyro.permitted = true; gyro.last = null;
        resolve({ ok: true });
      };
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission().then(function (r) {
          if (r === 'granted') start();
          else resolve({ ok: false, reason: 'motion permission was denied.' });
        }).catch(function () {
          resolve({ ok: false, reason: 'motion permission request failed (needs a tap).' });
        });
      } else start();
    });
  }
  function calibrateGyro() { gyro.last = null; gyro.pendYaw = 0; gyro.pendPitch = 0; }

  var $ = function (id) { return document.getElementById(id); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var rand = function (a, b) { return a + Math.random() * (b - a); };

  var renderer = null, scene = null, camera = null, clock = null, raf = null;
  var S = null; // match state
  var keys = {}, firing = false, aiming = false, dragging = false, lastDrag = null;
  var joyVec = { x: 0, y: 0 };
  var touchLook = null;
  var callbacks = {};
  function isOnlineBr() { return !!(S && S.mode === 'multiplayer' && isOnlineBrMode(S.mpMode)); }
  function isBrMap() { return !!(S && (S.mode === 'br' || isOnlineBr())); }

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
  /* Mobile LOD: ~150-part operators x8 = >1000 draw calls. Tag tiny
     detail meshes (fingers, pouches, trims) once; hide them on distant
     bots/remotes or when auto-quality steps down. Player stays full. */
  function tagDetailMeshes(rig) {
    var details = [], mids = [];
    rig.group.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        var r = o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 1;
        var sc = Math.max(o.scale.x, o.scale.y, o.scale.z);
        var size = r * sc;
        if (size < 0.09) details.push(o);
        else if (size < 0.17) mids.push(o);
      }
    });
    rig._detailMeshes = details; rig._midMeshes = mids;
    return details.length;
  }
  /* v1.7 aggressive mobile LOD: detail off beyond 9m on touch (was 26m),
     mid parts off beyond 20m / when dynamic resolution steps down.
     Player rig is never LOD'd. */
  function applyLod(rig, dist) {
    if (!rig._detailMeshes) tagDetailMeshes(rig);
    var touch = isTouch(), step = S ? S.qualStep : 0;
    var perf = (S && S.perf) || perfProfile({}, touch);
    var hideDetail = dist > perf.detailDist || step >= 2 ||
      (step >= 1 && dist > perf.detailDist * 0.6);
    var hideMid = dist > perf.midDist || step >= 3 ||
      (step >= 2 && dist > perf.midDist * 0.6);
    var key = (hideDetail ? 1 : 0) + (hideMid ? 2 : 0);
    if (rig._lodKey === key) return;
    rig._lodKey = key;
    rig._detailMeshes.forEach(function (m) { m.visible = !hideDetail; });
    rig._midMeshes.forEach(function (m) { m.visible = !hideMid; });
  }

  var _glowTex = null;
  function glowTexture() {
    if (_glowTex) return _glowTex;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,220,170,.75)');
    g.addColorStop(0.6, 'rgba(255,140,60,.22)');
    g.addColorStop(1, 'rgba(255,80,20,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    _glowTex = new THREE.CanvasTexture(c);
    return _glowTex;
  }
  function glowSprite(color, scale, opacity) {
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(),
      color: color, transparent: true, opacity: opacity == null ? 0.8 : opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sp.scale.setScalar(scale);
    return sp;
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
    var c = document.createElement('canvas');
    c.width = c.height = (S && S.perf && S.perf.groundTex) || 512;
    var x = c.getContext('2d'); x.scale(c.width / 512, c.height / 512);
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
    var perf = S.perf || perfProfile(S.settings, isTouch()); S.perf = perf;
    scene.fog = new THREE.Fog(zombie ? 0x0d140d : 0x14101c, isTouch() ? 34 : 42, perf.far);
    /* gradient sky dome + stars (cheap, one draw call each) */
    (function () {
      var c = document.createElement('canvas'); c.width = 4; c.height = 256;
      var x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
      if (zombie) { gr.addColorStop(0, '#050a05'); gr.addColorStop(0.55, '#0d1a0c'); gr.addColorStop(1, '#1d3316'); }
      else { gr.addColorStop(0, '#05050e'); gr.addColorStop(0.38, '#101a38');
             gr.addColorStop(0.62, '#241536'); gr.addColorStop(0.85, '#4a1420');
             gr.addColorStop(1, '#6e1c16'); } // Phase 6 richer HD gradient
      x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
      var sky = new THREE.Mesh(new THREE.SphereGeometry(260, perf.lowEnd ? 12 : 24, perf.lowEnd ? 8 : 16),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide, fog: false }));
      scene.add(sky); S.skyMesh = sky;
      var n = perf.stars, pts = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        var th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42;
        pts[i * 3] = Math.cos(th) * Math.cos(ph) * 240;
        pts[i * 3 + 1] = Math.sin(ph) * 240 + 18;
        pts[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * 240;
      }
      var sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({
        color: zombie ? 0xbfff9a : 0xcfd8ff, size: 1.5, sizeAttenuation: false, fog: false })));
    })();
    S.hemiLight = new THREE.HemisphereLight(zombie ? 0x9fd08a : 0xbdd0ff, 0x201014, 0.85);
    scene.add(S.hemiLight);
    var sun = new THREE.DirectionalLight(zombie ? 0xbfff9a : 0xffe2d0, 1.15);
    sun.position.set(40, 60, 25);
    if (perf.shadowSize > 0) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(perf.shadowSize, perf.shadowSize);
      sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
      sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
    }
    scene.add(sun); S.sunLight = sun;
    var redGlow = new THREE.PointLight(0xe10600, 0.9, 90); redGlow.position.set(0, 18, 0); scene.add(redGlow);

    var ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320),
      new THREE.MeshLambertMaterial({ map: groundTexture(zombie) }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    ground.userData.isGround = true; scene.add(ground); S.groundMesh = ground;

    // moon + perimeter
    var moon = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 20),
      new THREE.MeshBasicMaterial({ color: zombie ? 0xc6ffb0 : 0xffd9d4 }));
    moon.position.set(-70, 62, -110); scene.add(moon);
    if (perf.hd > 0) {
      var moonGlow = glowSprite(zombie ? 0x9dff7a : 0xffb59a, 34, 0.5);
      moonGlow.position.copy(moon.position); scene.add(moonGlow);
      S.sunGlow = glowSprite(0xffc98a, perf.hd > 1 ? 58 : 40, 0.75);
      S.sunGlow.position.set(120, 95, 55); scene.add(S.sunGlow);
    } else S.sunGlow = null;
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
    var windowXforms = [], treeSpots = [], rockSpots = [], trimXforms = [];
    OBSTACLES.forEach(function (o, i) {
      var kind = o[5];
      if (kind === 'tree') { treeSpots.push(o); return; } // instanced below
      if (kind === 'rock') { rockSpots.push(o); return; }
      var color = kind === 'building' ? (i % 2 ? 0x23232b : 0x2b2b33) :
        kind === 'warehouse' ? (i % 2 ? 0x2e2620 : 0x38302a) :
        kind === 'ridge' || kind === 'step' ? 0x3d3833 :
        kind === 'crate' ? 0x4a3421 : 0x2e2e36;
      var m = new THREE.Mesh(new THREE.BoxGeometry(o[2], o[4], o[3]),
        new THREE.MeshLambertMaterial({ color: color }));
      m.position.set(o[0], o[4] / 2, o[1]);
      m.castShadow = true; m.receiveShadow = true;
      m.userData.obstacle = o; scene.add(m); S.obstacleMeshes.push(m);
      if (kind === 'building' || kind === 'warehouse') { // lit windows + roof trim (instanced below)
        if (!perf.lowEnd) trimXforms.push([o[0], o[4] + 0.1, o[1], o[2] + 0.15, 0.22, o[3] + 0.15]);
        for (var wy = 2; wy < o[4] - 1; wy += 2.2) {
          for (var wx = -o[2] / 2 + 1.4; wx < o[2] / 2 - 0.6; wx += 2.4) {
            if (Math.random() < perf.windowSkip) continue;
            windowXforms.push([o[0] + wx, wy, o[1] + o[3] / 2 + 0.03, 0]);
            if (Math.random() < 0.6)
              windowXforms.push([o[0] + wx, wy, o[1] - o[3] / 2 - 0.03, Math.PI]);
          }
        }
      }
      if (kind === 'crate' && !perf.lowEnd) // hazard trim (instanced)
        trimXforms.push([o[0], o[4] - 0.05, o[1], o[2] + 0.08, 0.1, o[3] + 0.08]);
    });
    /* Phase 6: ALL roof/crate trims = ONE InstancedMesh */
    if (trimXforms.length) {
      var trimInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), trimMat, trimXforms.length);
      var tm4 = new THREE.Matrix4(), tq = new THREE.Quaternion(),
          ts = new THREE.Vector3(), tp = new THREE.Vector3();
      trimXforms.forEach(function (t, ti) {
        tp.set(t[0], t[1], t[2]); ts.set(t[3], t[4], t[5]);
        tm4.compose(tp, tq, ts); trimInst.setMatrixAt(ti, tm4);
      });
      trimInst.instanceMatrix.needsUpdate = true; scene.add(trimInst);
    }
    /* v1.7: ALL lit windows = ONE InstancedMesh (was 60-140 draw calls) */
    if (windowXforms.length) {
      var winInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.8, 1.0),
        new THREE.MeshBasicMaterial({ color: zombie ? 0x7dff5e : 0xffc46b }),
        windowXforms.length);
      var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
          eu = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
      windowXforms.forEach(function (w, wi) {
        eu.set(0, w[3], 0); q.setFromEuler(eu); pv.set(w[0], w[1], w[2]);
        m4.compose(pv, q, one); winInst.setMatrixAt(wi, m4);
      });
      winInst.instanceMatrix.needsUpdate = true;
      scene.add(winInst); S.windowInst = winInst;
    }
    /* Phase 4 nature: trees/rocks as 3 InstancedMeshes total */
    if (treeSpots.length) {
      var trunkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7),
        new THREE.MeshLambertMaterial({ color: 0x3a2a1a }), treeSpots.length);
      var canopyI = new THREE.InstancedMesh(new THREE.ConeGeometry(1.55, 3.4, 9),
        new THREE.MeshLambertMaterial({ color: zombie ? 0x2a4d1e : 0x1e3d24 }), treeSpots.length);
      var tm = new THREE.Matrix4();
      treeSpots.forEach(function (o, ti) {
        tm.makeTranslation(o[0], 1.3, o[1]); trunkI.setMatrixAt(ti, tm);
        tm.makeTranslation(o[0], 4.1, o[1]); canopyI.setMatrixAt(ti, tm);
      });
      scene.add(trunkI); scene.add(canopyI);
    }
    if (rockSpots.length) {
      var rockI = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0),
        new THREE.MeshLambertMaterial({ color: 0x4a4642 }), rockSpots.length);
      var rm = new THREE.Matrix4(), rq = new THREE.Quaternion(),
          re = new THREE.Euler(), rs = new THREE.Vector3(), rp = new THREE.Vector3();
      rockSpots.forEach(function (o, ri) {
        re.set(0, ri * 1.37, 0); rq.setFromEuler(re);
        rs.set(o[2] / 1.6, o[4] / 1.5, o[3] / 1.6); rp.set(o[0], o[4] / 2.4, o[1]);
        rm.compose(rp, rq, rs); rockI.setMatrixAt(ri, rm);
      });
      scene.add(rockI);
    }
    if (mode === 'br' || isOnlineBrMode(S.mpMode)) {
      /* ring roads + river + bridge deck + district signs (flat, cheap) */
      var roadMat = new THREE.MeshLambertMaterial({ color: 0x1b1b20 });
      var roadList = [[0, -52, 118, 7], [0, 52, 118, 7], [-52, 0, 7, 118], [52, 0, 7, 118],
       [0, 0, 118, 6], [0, 0, 6, 118]];
      var roadInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), roadMat, roadList.length);
      var rm4 = new THREE.Matrix4(), rq2 = new THREE.Quaternion()
          .setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
          rs2 = new THREE.Vector3(), rp2 = new THREE.Vector3();
      roadList.forEach(function (r, ri) {
        rp2.set(r[0], 0.02, r[1]); rs2.set(r[2], r[3], 1);
        rm4.compose(rp2, rq2, rs2); roadInst.setMatrixAt(ri, rm4);
      });
      roadInst.instanceMatrix.needsUpdate = true; scene.add(roadInst);
      var river = new THREE.Mesh(new THREE.PlaneGeometry(RIVER.x1 - RIVER.x0, RIVER.z1 - RIVER.z0),
        new THREE.MeshLambertMaterial({ color: 0x14425e, emissive: 0x0a2a44, emissiveIntensity: 0.7,
          transparent: true, opacity: 0.92 }));
      river.rotation.x = -Math.PI / 2;
      river.position.set((RIVER.x0 + RIVER.x1) / 2, 0.04, (RIVER.z0 + RIVER.z1) / 2);
      scene.add(river); S.riverMesh = river;
      /* Phase 6 fake river reflection: additive glint strips (1 mesh) */
      if (perf.hd > 0) {
        var glintGeo = new THREE.BufferGeometry(), gp = [];
        for (var gi = 0; gi < 26; gi++)
          gp.push(RIVER.x0 + 2 + (gi * 1.37) % (RIVER.x1 - RIVER.x0 - 4),
                  0.09, RIVER.z0 + 0.7 + (gi * 0.83) % (RIVER.z1 - RIVER.z0 - 1.4));
        glintGeo.setAttribute('position',
          new THREE.BufferAttribute(new Float32Array(gp), 3));
        S.riverGlints = new THREE.Points(glintGeo, new THREE.PointsMaterial({
          map: glowTexture(), color: 0x9fd8ff, size: 1.6, transparent: true,
          opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
        scene.add(S.riverGlints);
      } else S.riverGlints = null;
      var deck = new THREE.Mesh(new THREE.BoxGeometry(17, 0.14, 6.4),
        new THREE.MeshLambertMaterial({ color: 0x4a3421 }));
      deck.position.set(52, 0.07, 49); scene.add(deck);
      BR_DISTRICTS.forEach(function (d) {
        if (d.x === 0 && d.z === 0) return;
        if (perf.lowEnd) return; // fewer props/textures on low-end
        var sign = textSprite(d.name, '#ffd23f');
        sign.scale.set(11, 2.6, 1); sign.position.set(d.x, 9.5, d.z);
        scene.add(sign);
      });
    }
    /* street lamps: 2 InstancedMeshes (was 16 draw calls), no point lights */
    var lampSpots = (mode === 'br' || isOnlineBrMode(S.mpMode)) ? [[-16,-26],[16,-26],[-16,22],[16,22],[-52,-44],[52,-44],[-52,40],[52,40],[0,-58],[0,58],[-58,0],[58,0]] : [[-16, -26], [16, -26], [-16, 22], [16, 22], [-34, -14], [34, 12], [0, -40], [0, 40]];
    var poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 5.4, 6),
      new THREE.MeshLambertMaterial({ color: 0x1c1c22 }), lampSpots.length);
    var headInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8),
      new THREE.MeshBasicMaterial({ color: zombie ? 0x7dff5e : 0xffc46b }), lampSpots.length);
    var lm = new THREE.Matrix4();
    lampSpots.forEach(function (lp, li) {
      lm.makeTranslation(lp[0], 2.7, lp[1]); poleInst.setMatrixAt(li, lm);
      lm.makeTranslation(lp[0], 5.5, lp[1]); headInst.setMatrixAt(li, lm);
    });
    scene.add(poleInst); scene.add(headInst); S.lampHeads = headInst;
    if (perf.hd > 0) { // bloom-like lamp glow: ONE additive Points draw
      var lp2 = new Float32Array(lampSpots.length * 3);
      lampSpots.forEach(function (lp, li) {
        lp2[li * 3] = lp[0]; lp2[li * 3 + 1] = 5.5; lp2[li * 3 + 2] = lp[1];
      });
      var lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(lp2, 3));
      S.lampGlow = new THREE.Points(lg, new THREE.PointsMaterial({
        map: glowTexture(), color: zombie ? 0x7dff5e : 0xffc46b,
        size: perf.hd > 1 ? 4.2 : 3.0, transparent: true, opacity: 0.4,
        blending: THREE.AdditiveBlending, depthWrite: false }));
      scene.add(S.lampGlow);
    } else S.lampGlow = null;
  }

  /* ---- Phase 5 day/night + weather runtime (BR only) ----
     Cycle: 300s, starts in daylight, sunset ~2min in, night after.
     Rain = ONE capped Points cloud recycled around the camera
     (touch 350 / desktop 700 points, single draw call). Settings
     weatherCycle=false pins clear daylight (perf / visibility). */
  function initWeather() {
    var on = S.mode === 'br' && S.settings.weatherCycle !== false;
    S.weather = on ? weatherForRoll(Math.random()) : 'clear';
    S.dayT = on ? 0.10 : 0.10;         // start in daylight
    S.dayCycleOn = on;
    S.weatherT = 0; S.thunderT = rand(14, 30);
    S.rainPts = null;
    if (on && S.weather === 'rain') {
      var n = (S.perf && S.perf.rainPoints) || (isTouch() ? 260 : 700);
      var pts = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        pts[i * 3] = rand(-26, 26); pts[i * 3 + 1] = rand(0, 24); pts[i * 3 + 2] = rand(-26, 26);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      S.rainPts = new THREE.Points(g, new THREE.PointsMaterial({
        color: 0xaecbe8, size: 0.14, transparent: true, opacity: 0.55 }));
      S.rainPts.frustumCulled = false;
      scene.add(S.rainPts);
    }
    if (window.VSAudio.rain) window.VSAudio.rain(on && S.weather === 'rain' ? 0.8 : 0);
    applySky(0);
    if (on) setTimeout(function () {
      if (S && S.running) banner(S.weather === 'rain' ? '🌧 RAIN OVER VOID CITY — VISIBILITY DOWN'
        : S.weather === 'fog' ? '🌫 FOG ROLLING IN — STAY SHARP'
        : '☀ CLEAR SKIES — SUNSET IN ~2 MIN', 2600);
    }, 900);
  }
  function applySky(dt) {
    if (!scene || !S) return;
    var dn = dayNightAt(S.dayCycleOn ? S.dayT : 0.10);
    S.skyNow = dn;
    var vis = weatherVisibility(S.weather, dn.night);
    var baseFar = (S.perf && S.perf.far) || (isTouch() ? 125 : 185);
    if (scene.fog) {
      scene.fog.color.setRGB(dn.fog[0], dn.fog[1], dn.fog[2]);
      if (S.weather === 'fog') scene.fog.color.lerp(new THREE.Color(0x8a929c), 0.45);
      scene.fog.near = (isTouch() ? 34 : 42) * (S.weather === 'fog' ? 0.35 : 1);
      scene.fog.far = Math.max(38, baseFar * vis);
    }
    if (scene.background && scene.background.setRGB)
      scene.background.setRGB(dn.sky[0], dn.sky[1], dn.sky[2]);
    if (S.skyMesh) S.skyMesh.material.color.setRGB(
      0.25 + dn.sky[0] * 2.2, 0.25 + dn.sky[1] * 2.2, 0.3 + dn.sky[2] * 2.2);
    if (S.sunLight) {
      S.sunLight.intensity = dn.sun;
      S.sunLight.color.setRGB(dn.sunCol[0], dn.sunCol[1], dn.sunCol[2]);
      var ang = S.dayT * Math.PI * 2;
      S.sunLight.position.set(Math.cos(ang) * 70, 18 + Math.max(0, Math.sin(ang)) * 55, 30);
    }
    if (S.hemiLight) S.hemiLight.intensity = dn.hemi;
    /* lamps + windows glow harder at night (material colour only) */
    if (S.lampHeads) S.lampHeads.material.color.setRGB(
      0.45 + dn.lamp * 0.55, 0.36 + dn.lamp * 0.42, 0.22 + dn.lamp * 0.2);
    if (S.windowInst) S.windowInst.material.color.setRGB(
      0.5 + dn.lamp * 0.75, 0.38 + dn.lamp * 0.55, 0.2 + dn.lamp * 0.3); // emissive pop at night
    if (S.lampGlow) S.lampGlow.material.opacity = 0.12 + dn.lamp * 0.5;
    if (S.sunGlow) {
      var sang = S.dayT * Math.PI * 2;
      S.sunGlow.position.set(Math.cos(sang) * 190, 25 + Math.max(0, Math.sin(sang)) * 130, 80);
      S.sunGlow.material.opacity = 0.18 + dn.sun * 0.45;
      S.sunGlow.material.color.setRGB(dn.sunCol[0], dn.sunCol[1] * 0.82, dn.sunCol[2] * 0.55);
    }
    if (S.riverGlints) S.riverGlints.material.opacity =
      0.16 + dn.lamp * 0.3 + 0.08 * Math.sin(performance.now() / 420);
    /* buggy headlights matter at night / fog */
    (S.vehicles || []).forEach(function (v) {
      if (v.alive && S.driving === v)
        v.headlight.intensity = 1.1 + dn.lamp * 2.6 + (S.weather === 'fog' ? 1.2 : 0);
    });
    var el = $('weatherHud');
    if (el) {
      var icon = S.weather === 'rain' ? '🌧' : S.weather === 'fog' ? '🌫'
        : dn.phase === 'NIGHT' ? '🌙' : dn.phase === 'SUNSET' ? '🌇' : '☀';
      el.textContent = S.mode === 'br'
        ? icon + ' ' + dn.phase + (S.weather !== 'clear' ? ' · ' + S.weather.toUpperCase() : '')
        : '';
      el.classList.toggle('hidden', S.mode !== 'br');
    }
  }
  function updateWeather(dt) {
    if (!S.dayCycleOn) return;
    var prevPhase = S.skyNow ? S.skyNow.phase : 'DAY';
    S.dayT = (S.dayT + dt / 300) % 1;   // 5-minute full cycle
    /* weather can shift once mid-match */
    S.weatherT += dt;
    if (S.weatherT > 150 && !S.weatherShifted) {
      S.weatherShifted = true;
      var next = weatherForRoll(Math.random());
      if (next !== S.weather) {
        S.weather = next;
        banner(next === 'rain' ? '🌧 RAIN MOVING IN' : next === 'fog' ? '🌫 FOG MOVING IN' : '☀ WEATHER CLEARING', 2400);
        if (window.VSAudio.rain) window.VSAudio.rain(next === 'rain' ? 0.8 : 0);
        if (next === 'rain' && !S.rainPts) initRainOnly();
      }
    }
    applySky(dt);
    if (S.skyNow && S.skyNow.phase !== prevPhase) {
      if (S.skyNow.phase === 'SUNSET') banner('🌇 SUNSET — LAMPS ON, STAY VISIBLE', 2400);
      if (S.skyNow.phase === 'NIGHT') banner('🌙 NIGHT FALLS — HEADLIGHTS + LAMPS MATTER', 2600);
    }
    if (S.rainPts && S.weather === 'rain') {
      var pos = S.player.mesh.position;
      S.rainPts.position.set(pos.x, pos.y, pos.z);
      var arr = S.rainPts.geometry.attributes.position.array;
      for (var i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 17; arr[i] += dt * 2.4;   // fall + slant
        if (arr[i + 1] < 0) { arr[i + 1] = 24; arr[i] = rand(-26, 26); arr[i + 2] = rand(-26, 26); }
        if (arr[i] > 26) arr[i] = -26;
      }
      S.rainPts.geometry.attributes.position.needsUpdate = true;
      S.thunderT -= dt;
      if (S.thunderT <= 0) {
        S.thunderT = rand(16, 38);
        if (window.VSAudio.thunder) window.VSAudio.thunder();
        if (S.muzzle) { S.muzzle.intensity = 2.2; S.muzzle.position.copy(pos).y += 18; }
      }
    }
  }
  function initRainOnly() {
    var n = (S.perf && S.perf.rainPoints) || (isTouch() ? 260 : 700), pts = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      pts[i * 3] = rand(-26, 26); pts[i * 3 + 1] = rand(0, 24); pts[i * 3 + 2] = rand(-26, 26);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    S.rainPts = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xaecbe8, size: 0.14, transparent: true, opacity: 0.55 }));
    S.rainPts.frustumCulled = false; scene.add(S.rainPts);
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
  function botWeaponRoll(r) {
    var x = r == null ? Math.random() : r;
    return x < 0.34 ? 'ar' : x < 0.58 ? 'smg' : x < 0.74 ? 'shotgun' :
           x < 0.90 ? 'dmr' : 'sniper';
  }
  function makeBot(opts) {
    var charId = opts.charId || nextBotCharacter();
    var ch = window.VSCharacters.byId(charId);
    var botWeapon = opts.weapon ||
      ((opts.kind || 'shooter') === 'shooter' ? botWeaponRoll() : 'ar');
    var rig = makeRig(charId, opts.custom, botWeapon); tagDetailMeshes(rig);
    var mesh = rig.group;
    mesh.position.set(opts.x, opts.y || 0, opts.z);
    var hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.95),
      new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.y = 1.02; mesh.add(hitbox);
    var hb = healthBarSprite(); mesh.add(hb.bg); mesh.add(hb.fg);
    if (opts.name) mesh.add(textSprite(opts.name, opts.team === 'ally' ? '#7dd7ff' : '#ffb3ad'));
    var canopy = makeCanopy(opts.team === 'ally' ? 0x1769d6 : 0xe10600); mesh.add(canopy);
    scene.add(mesh);
    var hp = opts.hp || ch.hp;
    var bot = {
      id: opts.id || ('bot' + Math.random().toString(36).slice(2, 8)),
      name: opts.name || ch.name, team: opts.team || 'enemy', teamId: opts.teamId != null ? opts.teamId : (opts.team === 'ally' ? 0 : 1), kind: opts.kind || 'shooter',
      charId: charId, character: ch, rig: rig,
      mesh: mesh, hitbox: hitbox, hb: hb, hp: hp, maxHp: hp,
      speed: (opts.speed || rand(3.4, 4.4)) * (opts.kind === 'zombie' ? 1 : ch.speed),
      yaw: rand(0, 6.28), alive: true,
      shootTimer: rand(0.6, 1.8), strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: rand(1, 2.5), walkPhase: rand(0, 6), meleeTimer: 0,
      moveAxis: opts.moveAxis || 0, baseX: opts.x, baseZ: opts.z, phase: rand(0, 6),
      damage: opts.damage || 7, weapon: botWeapon, respawnTimer: 0,
      recoil: 0, flinch: 0, deadT: 0, movingNow: false, reloadAnimT: -1,
      vy: 0, airborne: false, jumpTimer: rand(2.5, 7), burstLeft: 0,
      reactT: 0, hadLos: false, grenadeCd: rand(7, 14),
      downed: false, bleedT: 0, downedHp: 50, reviveT: 0, reviving: null,
      dropping: !!opts.dropping, chute: false, dropVx: 0, dropVz: 0,
      landX: opts.landX != null ? opts.landX : opts.x,
      landZ: opts.landZ != null ? opts.landZ : opts.z, canopy: canopy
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
    if (S.effects.length > ((S.perf && S.perf.particleCap) || 42)) return; // perf cap
    if (isTouch()) n = Math.max(4, Math.round(n * (S.qualStep >= 1 ? 0.45 : 0.7)));
    var geo = new THREE.BufferGeometry();
    var pts = new Float32Array(n * 3), vel = [];
    for (var i = 0; i < n; i++) {
      pts[i * 3] = pos.x; pts[i * 3 + 1] = pos.y; pts[i * 3 + 2] = pos.z;
      vel.push([rand(-4, 4), rand(1, 6), rand(-4, 4)]);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    var hdFx = S.perf && S.perf.hd > 0;
    var p = new THREE.Points(geo, new THREE.PointsMaterial({ color: color,
      size: hdFx ? 0.24 : 0.16, transparent: true,
      map: hdFx ? glowTexture() : null,
      blending: hdFx ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !hdFx }));
    scene.add(p);
    S.effects.push({ obj: p, vel: vel, life: 0.7, kind: 'particles' });
  }
  var tracerPool = [];
  function tracer(from, to, color) {
    var line = null;
    for (var i = 0; i < tracerPool.length; i++)
      if (!tracerPool[i].visible) { line = tracerPool[i]; break; }
    if (!line) {
      if (tracerPool.length >= 36) return;
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      line = new THREE.Line(geo, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.95 }));
      line.frustumCulled = false;
      tracerPool.push(line);
    }
    if (line.parent !== scene) scene.add(line);
    var arr = line.geometry.attributes.position.array;
    arr[0] = from.x; arr[1] = from.y; arr[2] = from.z;
    arr[3] = to.x; arr[4] = to.y; arr[5] = to.z;
    line.geometry.attributes.position.needsUpdate = true;
    line.material.color.setHex(color || 0xffd23f);
    line.material.opacity = 0.95; line.visible = true;
    S.effects.push({ obj: line, life: 0.07, kind: 'tracer' });
  }
  var casingPool = [];
  function ejectCasing(pos, yaw) {
    var m = null;
    for (var i = 0; i < casingPool.length; i++)
      if (!casingPool[i].mesh.visible) { m = casingPool[i]; break; }
    if (!m) {
      if (casingPool.length >= 24) return;
      m = { mesh: new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.09),
            new THREE.MeshBasicMaterial({ color: 0xffc46b })), vel: null, life: 0 };
      casingPool.push(m);
    }
    if (m.mesh.parent !== scene) scene.add(m.mesh);
    m.mesh.position.copy(pos); m.mesh.visible = true; m.life = 0.55;
    var rx = -Math.cos(yaw), rz = Math.sin(yaw); // eject to the right
    m.vel = new THREE.Vector3(rx * rand(1.2, 1.9), rand(1.8, 2.6), rz * rand(1.2, 1.9));
    S.casings.push(m);
  }

  /* ---------------- HUD ---------------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function feed(html, cls) {
    var el = $('killFeed'), d = document.createElement('div');
    d.className = 'kf' + (cls ? ' ' + cls : ''); d.innerHTML = html; el.appendChild(d);
    while (el.children.length > 6) el.removeChild(el.firstChild);
    setTimeout(function () { d.classList.add('kf-out'); }, 3600);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 4200);
  }
  /* Phase 5 polished kill feed: icon + weapon + headshot/down/revive */
  function feedKill(killer, victim, opts) {
    var k = killFeedKind(opts || {});
    var mine = killer === S.playerName;
    feed('<span class="kf-icon">' + k.icon + '</span> <b' + (mine ? ' class="kf-me"' : '') + '>' +
      esc(killer) + '</b> <span class="kf-label">' + k.label + '</span> ' + esc(victim) +
      (opts && opts.weapon && WEAPONS[opts.weapon]
        ? ' <span class="kf-weapon">' + WEAPONS[opts.weapon].name + '</span>' : ''),
      k.cls + (mine ? ' kf-mine' : ''));
  }
  /* Phase 5 match stats for missions + MVP */
  function mvpEntry(name) {
    if (!S.mvpStats) S.mvpStats = {};
    if (!S.mvpStats[name])
      S.mvpStats[name] = { name: name, kills: 0, damage: 0, shots: 0, hits: 0, revives: 0 };
    return S.mvpStats[name];
  }
  function recordDamage(name, amount) {
    if (!name || !amount) return;
    mvpEntry(name).damage += amount;
    if (name === S.playerName && S.stats) S.stats.damageDealt += amount;
  }
  function recordKill(name) { if (name) mvpEntry(name).kills++; }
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
  function dmgNumber(text, cls) {
    var box = $('dmgNumbers'); if (!box) return;
    while (box.children.length > 7) box.removeChild(box.firstChild);
    var d = document.createElement('div');
    d.className = 'dmg-num' + (cls ? ' ' + cls : '');
    d.textContent = text;
    d.style.left = rand(-46, 46) + 'px'; d.style.top = rand(-14, 20) + 'px';
    box.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 780);
  }
  function damageDirection(srcPos) {
    if (!srcPos || !S) return;
    var p = S.player.mesh.position;
    var ang = Math.atan2(srcPos.x - p.x, srcPos.z - p.z);
    var rel = wrapAngle(ang - S.yaw); // 0 = ahead, + = to the... rotate arrow
    var el = $('dmgDir'); if (!el) return;
    el.style.transform = 'rotate(' + (-rel * 180 / Math.PI) + 'deg)';
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.opacity = '0'; }, 650);
  }
  function buildCompass() {
    var strip = $('compassStrip'); if (!strip || strip.children.length) return;
    var html = '';
    for (var rep = 0; rep < 2; rep++)
      for (var d = 0; d < 360; d += 15) {
        var label = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' :
          (d % 45 === 0 ? String(d) : '·');
        html += '<span' + (d % 90 === 0 ? ' class="card"' : '') + '>' + label + '</span>';
      }
    strip.innerHTML = html;
  }
  function updateCompass() {
    var strip = $('compassStrip'); if (!strip) return;
    var heading = ((180 - S.yaw * 180 / Math.PI) % 360 + 360) % 360;
    /* each 15-degree tick is 30px; strip starts centred via left:50% */
    strip.style.transform = 'translateX(' + (-(heading / 15) * 30 - 15) + 'px)';
  }
  function objectiveText() {
    var m = S.mode;
    if (m === 'br') {
      var teams = {};
      if (S.player.alive || S.player.downed) teams[0] = 1;
      S.bots.forEach(function (b) { if (b.alive) teams[b.teamId] = 1; });
      return (S.brTeam || 'solo').toUpperCase() + ' · Teams ' + Object.keys(teams).length +
        ' · Alive ' + (S.bots.filter(function (b) { return b.alive; }).length + (S.player.alive ? 1 : 0)) +
        ' · Zone P' + zonePhase(S.zone.radius).phase + ' ' + Math.round(S.zone.radius) + 'm';
    }
    if (m === 'tdm') return 'Your team ' + S.teamScore + ' — ' + S.enemyScore + ' Enemy · First to 10';
    if (m === 'survival' || m === 'zombie') return 'Wave ' + S.wave + ' / 5 · Enemies left: ' + S.bots.filter(function (b) { return b.alive; }).length;
    if (m === 'training') return '🎯 AIM TRAINER · ' + Math.ceil(S.timeLeft) + 's · Score ' + S.score +
      ' · Streak ' + (S.trainStreak || 0) + ' · Acc ' +
      (S.shots ? Math.round(S.hits / S.shots * 100) : 0) + '%';
    if (m === 'gungame') {
      var lead = gunGameLeader(S.bots.map(function (b) {
        return { name: b.name, level: b.ggLevel || 0, kills: b.ggKills || 0 }; })
        .concat([{ name: S.playerName, level: S.ggLevel || 0, kills: S.kills }]));
      return '🔫 GUN GAME · Weapon ' + ((S.ggLevel || 0) + 1) + '/5 ' +
        WEAPONS[gunGameWeapon(S.ggLevel)].name + ' · Leader ' +
        (lead ? lead.name + ' (' + (lead.level + 1) + '/5)' : '—');
    }
    if (m === 'multiplayer') {
      if (isOnlineBr()) {
        var aliveN = (S.player.alive ? 1 : 0) + Object.keys(S.remotes)
          .filter(function (id) { return S.remotes[id].alive; }).length;
        return (S.mpMode === 'brduo' ? 'ONLINE BR DUO' : 'ONLINE BR') +
          ' · Alive ' + aliveN + ' · Zone P' + (S.zone.phase || 1) + ' ' +
          Math.round(S.zone.radius) + 'm' +
          (S.zone.timer != null ? ' · ' + Math.ceil(S.zone.timer) + 's' : '') +
          ' · loot is client-side';
      }
      if (S.mpMode && S.mpMode !== 'ffa') {
        var mine = S.myTeam === 1 ? 1 : 0;
        return (S.mpMode === 'duo' ? 'DUO 2v2' : 'SQUAD 4v4') + ' · Your team ' +
          S.teamScores[mine] + ' — ' + S.teamScores[1 - mine] + ' Enemy · First to 10';
      }
      return 'Online FFA · First to 10 kills · Kills ' + S.kills;
    }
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
    var ah = $('abilityHud'); if (ah) ah.classList.toggle('ready', ready);
  }
  function updateSquadHud() {
    var el = $('squadHud'); if (!el) return;
    var mates = S.mode === 'br' ? S.bots.filter(function (b) { return b.team === 'ally'; }) :
      (isOnlineBr() && S.mpMode === 'brduo') ? Object.keys(S.remotes)
        .map(function (id) { return S.remotes[id]; })
        .filter(function (r) { return r.team != null && r.team === S.myTeam; })
        .map(function (r) { return { name: r.name, alive: r.alive, downed: false,
          hp: r.hp, maxHp: 100, bleedT: 0, dropping: r.mesh.position.y > 25 }; }) : [];
    el.classList.toggle('hidden', !mates.length);
    if (!mates.length) { el.innerHTML = ''; return; }
    el.innerHTML = mates.map(function (b) {
      var pct = b.downed ? Math.max(0, b.bleedT / 25 * 100) : clamp(b.hp / b.maxHp * 100, 0, 100);
      var state = !b.alive ? 'ELIMINATED' : b.downed ? 'DOWNED ' + Math.ceil(b.bleedT) + 's' :
        b.dropping ? 'DROPPING' : Math.ceil(b.hp) + ' HP';
      return '<div class="squad-member' + (b.downed ? ' downed' : !b.alive ? ' dead' : '') + '">' +
        esc(b.name) + ' · ' + state + '<div class="sm-bar"><div class="sm-fill" style="width:' + pct + '%"></div></div></div>';
    }).join('');
  }
  var lastHudAt = 0, hudDirty = false;
  function updateHUD(force) {
    /* v1.7: HUD DOM writes throttled to ~15Hz (was on every event/frame);
       the minimap tick flushes pending updates. */
    var now = performance.now();
    if (!force && now - lastHudAt < 66) { hudDirty = true; return; }
    lastHudAt = now; hudDirty = false;
    var p = S.player, w = WEAPONS[S.weapon];
    $('healthFill').style.width = clamp(p.hp / p.maxHp * 100, 0, 100) + '%';
    $('healthText').textContent = Math.max(0, Math.ceil(p.hp)) +
      (shieldTotal() > 0 ? ' 🛡' + Math.ceil(shieldTotal()) : '');
    $('ammoText').innerHTML = S.ammo[S.weapon] + ' <span>/ ' +
      (isBrMap() ? S.reserve[S.weapon] : '∞') + '</span>';
    var attNow = S.attachments[S.weapon];
    $('weaponName').textContent = w.name +
      ((attNow.scope ? ' 🔭' : '') + (attNow.grip ? ' ✊' : '') +
       (attNow.extmag ? ' ▤' : '')) + (S.reloading ? ' · RELOADING…' : '');
    var invEl = $('invHud');
    if (invEl) invEl.textContent = '✚' + S.inventory.medkit + ' 🩹' +
      S.inventory.bandage + ' 🛡' + S.inventory.shield +
      (S.gear.helmet || S.gear.vest
        ? ' · ⛑LV' + S.gear.helmet + ' 🦺LV' + S.gear.vest : '') +
      (isTouch() ? '' : ' · TAB bag');
    $('reloadHint').classList.toggle('hidden', !(S.ammo[S.weapon] === 0 && !S.reloading));
    $('hudScore').textContent = S.mode === 'training' ? 'SCORE ' + S.score : S.mode === 'gungame' ? 'WEAPON ' + ((S.ggLevel || 0) + 1) + '/5 · KILLS ' + S.kills : 'KILLS ' + S.kills;
    $('hudObjective').textContent = objectiveText();
    updateAbilityHud(); updateSquadHud();
    var gc = $('grenadeCount');
    if (gc) {
      gc.textContent = S.mode === 'multiplayer' ? '—' : S.grenades;
      $('grenadeHud').classList.toggle('empty', S.mode !== 'multiplayer' && S.grenades <= 0);
      $('grenadeKey').textContent = S.mode === 'multiplayer' ? 'OFFLINE ONLY' : (isTouch() ? '' : 'G');
    }
    var slots = $('weaponSlots').children;
    for (var i = 0; i < slots.length; i++)
      slots[i].classList.toggle('active', WEAPON_ORDER[i] === S.weapon);
  }
  function drawMinimap() {
    var c = $('minimap'), x = c.getContext('2d'), W = c.width;
    var toMap = function (v) { return (v + ARENA) / (ARENA * 2) * W; };
    x.fillStyle = 'rgba(8,8,10,.9)'; x.fillRect(0, 0, W, W);
    if (isBrMap()) { // river strip
      x.fillStyle = 'rgba(40,110,160,.75)';
      x.fillRect(toMap(RIVER.x0), toMap(RIVER.z0),
                 (RIVER.x1 - RIVER.x0) / (ARENA * 2) * W, (RIVER.z1 - RIVER.z0) / (ARENA * 2) * W);
    }
    OBSTACLES.forEach(function (o) {
      x.fillStyle = o[5] === 'tree' ? '#2e6b34' : o[5] === 'rock' || o[5] === 'ridge' ? '#6b6259' :
        o[5] === 'warehouse' ? '#5a4a38' : '#3a3a42';
      x.fillRect(toMap(o[0] - o[2] / 2), toMap(o[1] - o[3] / 2),
                 o[2] / (ARENA * 2) * W, o[3] / (ARENA * 2) * W);
    });
    if (isBrMap()) {
      x.fillStyle = 'rgba(255,210,63,.9)'; x.font = '900 7px Arial'; x.textAlign = 'center';
      BR_DISTRICTS.forEach(function (d) {
        x.fillText(d.name, toMap(d.x), toMap(d.z) - 4);
      });
      x.strokeStyle = '#ff2a1f'; x.lineWidth = 2; x.beginPath();
      x.arc(toMap(S.zone.x), toMap(S.zone.z), S.zone.radius / (ARENA * 2) * W, 0, 6.29); x.stroke();
    }
    S.bots.forEach(function (b) {
      if (!b.alive || b.team === 'target') return;
      if (b.team === 'enemy' && S.scanT <= 0 &&
          b.mesh.position.distanceTo(S.player.mesh.position) > (b.kind === 'zombie' ? 26 : 20)) return;
      x.fillStyle = b.downed ? '#ffd23f' : b.team === 'ally' ? '#4db8ff' : '#ff2a1f';
      x.beginPath(); x.arc(toMap(b.mesh.position.x), toMap(b.mesh.position.z), 3, 0, 6.29); x.fill();
    });
    Object.keys(S.remotes).forEach(function (id) {
      var r = S.remotes[id]; if (!r.alive) return;
      x.fillStyle = (S.mpMode && S.mpMode !== 'ffa' && S.mpMode !== 'br')
        ? (r.team === S.myTeam ? '#5ee07a' : '#ff2a1f') : '#ffd23f';
      x.beginPath();
      x.arc(toMap(r.mesh.position.x), toMap(r.mesh.position.z), 3.5, 0, 6.29); x.fill();
    });
    (S.vehicles || []).forEach(function (v) {
      if (!v.alive) return;
      x.fillStyle = S.driving === v ? '#5ee07a' : '#ffd23f';
      x.fillRect(toMap(v.mesh.position.x) - 3.5, toMap(v.mesh.position.z) - 3.5, 7, 7);
      x.fillStyle = '#111'; x.font = '900 7px Arial'; x.textAlign = 'center';
      x.fillText(v.kind === 'bike' ? '🏍' : '🚙', toMap(v.mesh.position.x), toMap(v.mesh.position.z) + 2.5);
    });
    if (S.airdrop && !S.airdrop.taken) {
      x.fillStyle = '#b46bff'; x.beginPath();
      x.arc(toMap(S.airdrop.x), toMap(S.airdrop.z), 5, 0, 6.29); x.fill();
      x.fillStyle = '#fff'; x.font = '900 8px Arial'; x.textAlign = 'center';
      x.fillText('📦', toMap(S.airdrop.x), toMap(S.airdrop.z) + 3);
    }
    var p = S.player.mesh.position;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(toMap(p.x), toMap(p.z), 4, 0, 6.29); x.fill();
    x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(toMap(p.x), toMap(p.z));
    x.lineTo(toMap(p.x + Math.sin(S.yaw) * 6), toMap(p.z + Math.cos(S.yaw) * 6)); x.stroke();
  }

  /* ---------------- combat ---------------- */
  function livingTeammates(teamId, exceptBot) {
    var n = 0;
    if (teamId === 0 && S.player.alive && !S.player.downed) n++;
    S.bots.forEach(function (b) {
      if (b !== exceptBot && b.teamId === teamId && b.alive && !b.downed && !b.dropping) n++;
    });
    return n;
  }
  function reviveBot(bot, reviverName) {
    if (!bot.alive || !bot.downed) return;
    bot.downed = false; bot.bleedT = 0; bot.reviveT = 0;
    bot.hp = Math.round(bot.maxHp * 0.45); bot.hb.fg.scale.x = 1.18 * 0.45;
    feedKill(reviverName || 'TEAMMATE', bot.name, { revived: true });
    mvpEntry(reviverName || 'TEAMMATE').revives++;
    if (reviverName === S.playerName && S.stats) S.stats.revives++;
    if (bot.team === 'ally') { banner('✚ ' + bot.name + ' IS BACK UP', 1600); window.VSAudio.revive(); }
    updateHUD();
  }
  function revivePlayer(reviverName) {
    var p = S.player;
    if (!p.downed) return;
    p.downed = false; p.alive = true; p.bleedT = 0; p.reviveT = 0;
    p.hp = Math.round(p.maxHp * 0.45); S.playerDeadT = 0;
    banner('✚ REVIVED BY ' + (reviverName || 'TEAMMATE'), 2000);
    window.VSAudio.revive(); updateHUD();
  }
  function damagePlayer(amount, sourceName, srcPos) {
    if ((!S.player.alive && !S.player.downed) || S.mode === 'training' || S.mode === 'multiplayer' || S.drop.active) return;
    S.lastHurtAt = performance.now();
    if (sourceName) recordDamage(sourceName, amount);
    if (S.healCast) { // healing interrupted by damage
      S.healCast = null;
      var chEl2 = $('castHud'); if (chEl2) chEl2.classList.add('hidden');
      banner('⚠ HEAL INTERRUPTED', 1100);
    }
    if (S.driving && S.driving.alive) { // bodywork eats damage (bike less)
      damageVehicle(S.driving, amount * 1.5, false);
      amount *= S.driving.kind === 'bike' ? 0.65 : 0.35;
      if (!S.driving) { updateHUD(); return; } // exploded under you
    }
    amount *= (1 - (S.character.armor || 0));
    amount *= (1 - armorReduction(S.gear.helmet, S.gear.vest));
    if (shieldTotal() > 0) {
      var absorbed = Math.min(shieldTotal(), amount);
      var fromAbility = Math.min(S.abilityShield || 0, absorbed);
      S.abilityShield -= fromAbility;
      S.shield -= (absorbed - fromAbility);
      amount -= absorbed;
      if (amount <= 0) { updateHUD(); return; }
    }
    if (S.player.downed) {
      S.player.bleedT -= amount * 0.22; // finishing damage speeds bleed-out
      window.VSAudio.hurt(); haptic(30); damageDirection(srcPos);
      if (S.player.bleedT <= 0) {
        S.player.downed = false; S.deaths++;
        if (!brDeathToSpectator(sourceName))
          endMatch(false, sourceName ? 'Finished by ' + sourceName : 'You bled out');
      }
      updateHUD(); return;
    }
    S.player.hp -= amount;
    window.VSAudio.hurt(); haptic(35); damageDirection(srcPos);
    var f = $('damageFlash'); f.style.opacity = '1';
    setTimeout(function () { f.style.opacity = '0'; }, 130);
    if (S.player.hp <= 0) {
      S.player.hp = 0; S.playerDeadT = 0;
      burst(S.player.mesh.position.clone().setY(1.2), 0xe10600, 36);
      if (S.driving) exitVehicle(true);
      if (S.mode === 'br' && livingTeammates(0, null) > 0) {
        S.player.alive = false; S.player.downed = true; S.player.bleedT = 25;
        firing = false; window.VSAudio.downed(); haptic(80);
        banner('⚠ YOU ARE DOWN — TEAMMATE COMING', 2600);
        feedKill(sourceName || 'ENEMY', 'YOU', { downed: true });
        updateHUD(); return;
      }
      S.player.alive = false; S.deaths++;
      window.VSAudio.explosion();
      if (S.mode === 'tdm') {
        S.enemyScore++; recordKill(sourceName || 'ENEMY');
        feedKill(sourceName || 'ENEMY', 'YOU', {});
        banner('ELIMINATED — RESPAWNING…', 2600);
        S.respawnTimer = 3; updateHUD(); checkTdmEnd();
      } else if (S.mode === 'gungame') {
        recordKill(sourceName || 'ENEMY');
        feedKill(sourceName || 'ENEMY', 'YOU', {});
        banner('ELIMINATED — RESPAWNING…', 2200);
        S.respawnTimer = 2.5; updateHUD();
        gunGameKiller(sourceName, false);
      } else if (!brDeathToSpectator(sourceName)) {
        endMatch(false, sourceName ? 'Eliminated by ' + sourceName : 'You were eliminated');
      }
    }
    updateHUD();
  }
  function killBot(bot, byPlayer, killerName, headshot, weapon) {
    bot.alive = false; bot.downed = false; bot.bleedT = 0; bot.hp = 0; bot.deadT = 0; if (bot.canopy) bot.canopy.visible = false;
    burst(bot.mesh.position.clone().setY(1.2), bot.kind === 'zombie' ? 0x59d13d : 0xe10600, 34);
    if (byPlayer) { S.kills++; window.VSAudio.kill(); hitmarker(true); haptic(30);
      dmgNumber(headshot ? '🎯 HEADSHOT' : '☠ ELIMINATED', 'kill');
      if (headshot && S.stats) S.stats.headshots++; }
    recordKill(killerName || S.playerName);
    feedKill(killerName || S.playerName, bot.name,
      { headshot: !!headshot, weapon: weapon || (byPlayer ? S.weapon : bot.weapon),
        vehicle: /^[🚙🏍]/.test(String(killerName || '')) });
    if (S.mode === 'tdm') {
      if (bot.team === 'enemy') S.teamScore++; else S.enemyScore++;
      bot.respawnTimer = 3;
      updateHUD(); checkTdmEnd();
    } else if (S.mode === 'gungame') {
      bot.respawnTimer = 2.5;
      gunGameKiller(killerName || S.playerName, !!byPlayer);
    } else if (S.mode === 'training') {
      var kDist = bot.mesh.position.distanceTo(S.player.mesh.position);
      S.score += trainingKillScore(headshot, kDist, S.trainStreak || 0);
      banner('🎯 TARGET DOWN · SCORE ' + S.score, 900);
      var match = S;
      setTimeout(function () { if (S === match && S.running) { removeBot(bot); spawnTarget(); } }, 1100);
    } else {
      if (S.mode === 'br') checkBrEnd();
      if ((S.mode === 'survival' || S.mode === 'zombie') &&
          S.bots.filter(function (b) { return b.alive; }).length === 0) nextWave();
    }
    updateHUD();
  }
  function damageBot(bot, amount, byPlayer, killerName, headshot) {
    if (!bot.alive || bot.dropping) return;
    if (byPlayer && bot.team === 'ally') return; // no friendly fire
    if (bot.downed) {
      bot.downedHp -= amount; bot.flinch = 1;
      if (byPlayer) { window.VSAudio.hit(); hitmarker(false); dmgNumber(String(Math.round(amount)), ''); }
      recordDamage(killerName || (byPlayer ? S.playerName : null), amount);
      if (bot.downedHp <= 0) killBot(bot, byPlayer, killerName, headshot);
      updateHUD(); return;
    }
    bot.hp -= amount; bot.flinch = 1;
    recordDamage(killerName || (byPlayer ? S.playerName : null), amount);
    bot.hb.fg.scale.x = 1.18 * clamp(bot.hp / bot.maxHp, 0, 1);
    if (byPlayer) {
      if (headshot) window.VSAudio.headshot(); else window.VSAudio.hit();
      hitmarker(false); haptic(8);
      dmgNumber(String(Math.round(amount)), headshot ? 'head' : '');
      if (S.mode === 'training') {
        var tDist = bot.mesh.position.distanceTo(S.player.mesh.position);
        S.trainStreak = (S.trainStreak || 0) + 1;
        S.trainBestStreak = Math.max(S.trainBestStreak || 0, S.trainStreak);
        var gained = trainingHitScore(amount, headshot, tDist, S.trainStreak);
        S.score += gained;
        dmgNumber('+' + gained + (S.trainStreak > 2 ? ' 🔥x' + S.trainStreak : ''), headshot ? 'head' : '');
      }
    }
    if (bot.hp <= 0) {
      if (S.mode === 'br' && livingTeammates(bot.teamId, bot) > 0) {
        bot.hp = 0; bot.downed = true; bot.bleedT = 25; bot.downedHp = 50; bot.reviveT = 0;
        feedKill(killerName || S.playerName, bot.name, { downed: true, weapon: byPlayer ? S.weapon : null });
        if (byPlayer && headshot && S.stats) S.stats.headshots++;
        if (byPlayer) { window.VSAudio.kill(); hitmarker(true); dmgNumber('⬇ DOWNED', 'kill'); }
        if (bot.team === 'ally') banner('⚠ ' + bot.name + ' IS DOWN — HOLD E NEAR THEM', 2400);
        checkBrEnd();
      } else killBot(bot, byPlayer, killerName, headshot);
    }
    updateHUD();
  }
  /* ---- Phase 7 Gun Game progression ---- */
  function gunGameAdvancePlayer() {
    var adv = gunGameAdvance(S.ggLevel || 0);
    if (adv.finished) {
      endMatch(true, '🔫 GUN GAME CHAMPION — all 5 weapons cleared. NO MERCY.');
      return;
    }
    S.ggLevel = adv.level;
    S.weapon = adv.weapon; S.reloading = false; S.switchT = 0.42; S.switchDur = 0.42;
    S.ammo[S.weapon] = magSize(S.weapon);
    if (S.player.rig) window.VSCharacters.setWeapon(S.player.rig, S.weapon, S.customization.weaponSkin);
    banner('🔫 WEAPON ' + (S.ggLevel + 1) + '/5 — ' + WEAPONS[S.weapon].name, 2100);
    window.VSAudio.ability(); updateHUD(true);
  }
  function gunGameAdvanceBot(bot) {
    if (!bot) return;
    bot.ggKills = (bot.ggKills || 0) + 1;
    var adv = gunGameAdvance(bot.ggLevel || 0);
    if (adv.finished) {
      endMatch(false, '🔫 ' + bot.name + ' cleared all 5 weapons first');
      return;
    }
    bot.ggLevel = adv.level; bot.weapon = adv.weapon;
    if (bot.rig) window.VSCharacters.setWeapon(bot.rig, bot.weapon, 'crimson');
    feed('🔫 <b>' + esc(bot.name) + '</b> advanced to ' + WEAPONS[bot.weapon].name +
      ' (' + (bot.ggLevel + 1) + '/5)');
    updateHUD();
  }
  function gunGameKiller(name, byPlayer) {
    if (S.mode !== 'gungame' || S.ended) return;
    if (byPlayer) { gunGameAdvancePlayer(); return; }
    var bot = null;
    S.bots.forEach(function (b) { if (b.name === name) bot = b; });
    if (bot) gunGameAdvanceBot(bot);
  }

  /* ---- Phase 7 spectator + killcam lite (BR) ---- */
  function recordKillcamSample() {
    if (!S || (S.mode !== 'br' && !isOnlineBr()) || S.ended) return;
    var now = performance.now();
    if (S._kcLast && now - S._kcLast < 80) return;
    S._kcLast = now;
    var pos = S.player.mesh.position, bots = {};
    S.bots.forEach(function (b) {
      bots[b.name] = { x: b.mesh.position.x, y: b.mesh.position.y,
        z: b.mesh.position.z, yaw: b.yaw, alive: b.alive, team: b.team };
    });
    Object.keys(S.remotes || {}).forEach(function (id) {
      var r = S.remotes[id];
      bots[r.name] = { x: r.mesh.position.x, y: r.mesh.position.y,
        z: r.mesh.position.z, yaw: r.mesh.rotation.y, alive: r.alive,
        team: r.team != null && r.team === S.myTeam ? 'ally' : 'enemy' };
    });
    S.killcamBuffer = pushKillcamSample(S.killcamBuffer || [],
      { t: now, player: { x: pos.x, y: pos.y, z: pos.z, yaw: S.yaw }, bots: bots }, 4000);
  }
  function spectateHud() {
    var el = $('spectateHud'); if (!el) return;
    var show = !!(S && (S.spectating || (S.killcam && S.killcam.active)));
    el.classList.toggle('hidden', !show);
    if (!show) return;
    var label = $('spectateLabel');
    if (label) label.textContent = S.killcam && S.killcam.active
      ? '🎬 KILLCAM — ' + (S.killcam.killer || 'ENEMY') + ' eliminated you'
      : '👁 SPECTATING ' + (S.spectateName || '—') +
        ' · Q/E or ◀ ▶ cycle · match still running';
    var kcBtn = $('btnKillcam');
    if (kcBtn) kcBtn.textContent = S.killcam && S.killcam.active ? '⏭ SKIP KILLCAM' : '🎬 KILLCAM';
  }
  function setSpectateTarget(bot) {
    if (!bot) { S.spectateName = null; spectateHud(); return; }
    S.spectateName = bot.name;
    banner('👁 SPECTATING ' + bot.name + (bot.team === 'ally' ? ' (TEAMMATE)' : ''), 1500);
    spectateHud(); updateHUD(true);
  }
  function cycleSpectator(dir) {
    if (!S || !S.spectating) return;
    if (isOnlineBr()) {
      var list = remoteSpectateList();
      if (!list.length) { S.spectateName = null; spectateHud(); return; }
      var idx = -1;
      list.forEach(function (r, i) { if (r.id === S.spectateRemoteId) idx = i; });
      var next = list[(idx + (dir || 1) + list.length) % list.length];
      S.spectateName = next.name; S.spectateRemoteId = next.id;
      banner('👁 SPECTATING ' + next.name + (next.team === 'ally' ? ' (TEAMMATE)' : ''), 1300);
      spectateHud(); updateHUD(true);
      return;
    }
    setSpectateTarget(nextSpectator(S.bots, S.spectateName, dir || 1));
  }
  function startKillcam(killerName) {
    var frames = (S.killcamBuffer || []).slice();
    var hasKiller = frames.some(function (f) { return f.bots && f.bots[killerName]; });
    if (!frames.length || !hasKiller) return false;
    S.killcam = { active: true, killer: killerName, frames: frames,
      startedAt: performance.now(),
      from: frames[0].t, to: frames[frames.length - 1].t };
    spectateHud();
    return true;
  }
  function stopKillcam() {
    if (S.killcam) S.killcam.active = false;
    spectateHud();
  }
  function enterSpectator(killerName) {
    S.spectating = true; firing = false; aiming = false;
    if (document.pointerLockElement) document.exitPointerLock();
    var allies = spectatorCandidates(S.bots).filter(function (b) { return b.team === 'ally'; });
    var first = allies[0] || nextSpectator(S.bots, killerName, 1) ||
      spectatorCandidates(S.bots)[0] || null;
    // Prefer watching the killer first when there is no teammate left.
    if (!allies.length) {
      S.bots.forEach(function (b) { if (b.name === killerName && b.alive) first = b; });
    }
    setSpectateTarget(first);
    if (!startKillcam(killerName))
      banner('👁 ELIMINATED — SPECTATING. Q/E cycle fighters', 2600);
    spectateHud(); updateHUD(true);
  }
  function remoteSpectateList() {
    return Object.keys(S.remotes || {}).map(function (id) {
      var r = S.remotes[id];
      return { id: id, name: r.name, alive: r.alive, mesh: r.mesh,
               yaw: r.mesh.rotation.y,
               team: r.team != null && r.team === S.myTeam ? 'ally' : 'enemy' };
    }).filter(function (r) { return r.alive; });
  }
  function startRemoteSpectate(killerId) {
    S.spectating = true; firing = false; aiming = false;
    if (document.pointerLockElement) document.exitPointerLock();
    var list = remoteSpectateList();
    var mates = list.filter(function (r) { return r.team === 'ally'; });
    var first = mates[0] || list.filter(function (r) { return r.id === killerId; })[0] || list[0];
    if (first) { S.spectateName = first.name; S.spectateRemoteId = first.id; }
    var killer = killerId && S.remotes[killerId];
    if (!killer || !startKillcam(killer.name))
      banner('👁 SPECTATING — Q/E cycle fighters · END MATCH anytime', 2800);
    spectateHud(); updateHUD(true);
  }
  function finishSpectating() {
    if (!S || S.ended) return;
    if (isOnlineBr()) {
      endMatch(false, 'Eliminated' + (S.placement ? ' — placed #' + S.placement : '') +
        ' (left spectator mode)');
      return;
    }
    var ownAlive = S.bots.some(function (b) { return b.alive && b.teamId === 0; });
    endMatch(ownAlive, ownAlive ? 'Your squad won while you spectated'
      : 'Eliminated — you left spectator mode');
  }
  /* Returns true when death was diverted into killcam/spectator. */
  function brDeathToSpectator(killerName) {
    if (S.mode !== 'br' || S.ended) return false;
    var living = spectatorCandidates(S.bots);
    if (!living.length) return false;
    enterSpectator(killerName);
    return true;
  }
  function updateKillcam(dt) {
    var kc = S.killcam;
    if (!kc || !kc.active) return false;
    var span = Math.max(600, kc.to - kc.from);
    var elapsed = performance.now() - kc.startedAt;
    var t = kc.from + Math.min(1, elapsed / span) * span;
    var frame = killcamSampleAt(kc.frames, t);
    if (frame) {
      var k = frame.bots && frame.bots[kc.killer];
      var victim = frame.player;
      if (k && victim) {
        var yaw = Math.atan2(victim.x - k.x, victim.z - k.z);
        camera.position.set(k.x - Math.sin(yaw) * 4.6, k.y + 2.5,
                            k.z - Math.cos(yaw) * 4.6);
        camera.lookAt(victim.x, victim.y + 1.15, victim.z);
        if (Math.abs(camera.fov - 58) > 0.2) { camera.fov = 58; camera.updateProjectionMatrix(); }
      }
    }
    if (elapsed >= span + 250) stopKillcam();
    return true;
  }

  function checkBrEnd() {
    if (S.mode !== 'br' || S.ended) return;
    var enemyAlive = S.bots.some(function (b) { return b.alive && b.teamId !== 0; });
    var ownAlive = (S.player.alive || S.player.downed) ||
      S.bots.some(function (b) { return b.alive && b.teamId === 0; });
    if (S.spectating) {
      // Keep spectating until one team remains (solo: until a winner).
      var teams = {};
      S.bots.forEach(function (b) { if (b.alive) teams[b.teamId] = 1; });
      var teamCount = Object.keys(teams).length;
      if (teamCount <= 1) {
        var ownWon = !!teams[0];
        endMatch(ownWon, ownWon ? 'Your squad — last team standing. NO MERCY.'
          : 'Match over — ' + (S.spectateName || 'the last fighter') + ' takes the Void');
      } else if (!spectatorCandidates(S.bots).some(function (b) { return b.name === S.spectateName; })) {
        cycleSpectator(1);
      }
      return;
    }
    if (!enemyAlive && ownAlive)
      endMatch(true, (S.brTeam || 'solo').toUpperCase() + ' — last team standing. NO MERCY.');
    else if (!ownAlive) endMatch(false, 'Your team was eliminated');
  }
  function checkTdmEnd() {
    if (S.teamScore >= 10) endMatch(true, 'Your squad reached 10 eliminations first');
    else if (S.enemyScore >= 10) endMatch(false, 'Enemy squad reached 10 eliminations first');
  }
  function spawnTarget() {
    var moving = Math.random() < 0.68;
    var far = Math.random() < 0.38;
    makeBot({ name: far ? 'TARGET · LONG' : 'TARGET', team: 'target', kind: 'target',
      hp: S.score > 1500 ? 85 : 60,
      custom: { outfit: 'desert', weaponSkin: 'gold' }, speed: 0,
      x: rand(-36, 36), z: far ? rand(-44, -30) : rand(-34, 12),
      moveAxis: moving ? rand(4, S.score > 1200 ? 12 : 9) : 0 });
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

  /* ---- v1.5 explosives & pickups (single-player; server owns online dmg) ---- */
  function explode(pos, radius, maxDmg, byPlayer, label) {
    burst(pos.clone(), 0xff7a2a, 42); burst(pos.clone(), 0xffd23f, 22);
    burst(pos.clone().setY(Math.max(0.3, pos.y - 0.4)), 0x8a7a66, 18);
    S.muzzle.intensity = 4; S.muzzle.position.copy(pos);
    window.VSAudio.explosion();
    var pd = S.player.mesh.position.distanceTo(pos);
    if (pd < radius + 7) { S.shake = Math.max(S.shake, clamp(1 - pd / (radius + 7), 0, 1) * 0.5); haptic(50); }
    S.bots.slice().forEach(function (b) {
      if (!b.alive) return;
      var d = b.mesh.position.clone().setY(1).distanceTo(pos);
      if (d < radius + 0.5)
        damageBot(b, maxDmg * clamp(1 - d / (radius + 0.5), 0.15, 1), byPlayer, label || S.playerName);
    });
    if (S.player.alive && pd < radius)
      damagePlayer(maxDmg * 0.45 * clamp(1 - pd / radius, 0.1, 1), label || 'EXPLOSION', pos);
    S.barrels.forEach(function (bar) {
      if (bar.alive && bar.mesh.position.distanceTo(pos) < radius + 0.6 && !bar.chainT)
        bar.chainT = rand(0.12, 0.3);
    });
    (S.vehicles || []).slice().forEach(function (v) {
      if (!v.alive) return;
      var vd = v.mesh.position.clone().setY(0.9).distanceTo(pos);
      if (vd < radius + 1.5)
        damageVehicle(v, maxDmg * 1.6 * clamp(1 - vd / (radius + 1.5), 0.15, 1), byPlayer);
    });
  }
  function throwGrenade(fromBot) {
    if (!S || !S.running || S.paused || S.ended || (!fromBot && (S.drop.active || S.driving || S.inventoryOpen))) return;
    if (S.mode === 'multiplayer') {
      if (!fromBot) feed('Grenades are single-player (server owns online damage)');
      return;
    }
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshLambertMaterial({ color: 0x2e4a22, emissive: 0xe10600, emissiveIntensity: 0.25 }));
    var vel, fuse = 1.6, byPlayer = !fromBot;
    if (fromBot) {
      var bp = fromBot.mesh.position, tp = S.player.mesh.position;
      mesh.position.set(bp.x, bp.y + 1.7, bp.z);
      var dx = tp.x - bp.x, dz = tp.z - bp.z, dist = Math.hypot(dx, dz) || 1;
      var flight = clamp(dist / 15, 0.7, 1.6);
      vel = new THREE.Vector3(dx / flight + rand(-1.2, 1.2),
        (0.5 * 20 * flight * flight - 1.7) / flight + 1.2,
        dz / flight + rand(-1.2, 1.2));
      fuse = flight + 0.55; // telegraphed: beeps + blinking before it pops
      fromBot.recoil = 1;
      window.VSAudio.grenadeWarn();
      feed('<b>' + esc(fromBot.name) + '</b> threw a grenade!');
    } else {
      if (!S.player.alive || S.grenades <= 0) {
        if (S.grenades <= 0) { banner('NO GRENADES — FIND AN AMMO PICKUP', 1300); window.VSAudio.click(); }
        return;
      }
      S.grenades--; updateHUD();
      var pos = S.player.mesh.position;
      mesh.position.set(pos.x + Math.sin(S.yaw) * 0.5, pos.y + 1.6, pos.z + Math.cos(S.yaw) * 0.5);
      var cp = Math.cos(S.pitch);
      vel = new THREE.Vector3(Math.sin(S.yaw) * cp, Math.sin(S.pitch) + 0.42,
        Math.cos(S.yaw) * cp).multiplyScalar(16.5).add(S.vel.clone().multiplyScalar(0.6));
      window.VSAudio.grenadeThrow(); haptic(12);
    }
    scene.add(mesh);
    S.grenadeProjectiles.push({ mesh: mesh, vel: vel, fuse: fuse, byPlayer: byPlayer,
      label: fromBot ? fromBot.name : S.playerName, beepT: 0.3 });
  }
  function spawnBarrelsAndPickups() {
    S.barrels = []; S.pickups = [];
    if (S.mode === 'multiplayer') return;
    (S.mode === 'br' ? BARREL_SPOTS.concat([[-48,-42],[48,-42],[-48,44],[58,58],[0,-52],[0,52]]) : BARREL_SPOTS).forEach(function (sp) {
      var mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.25, 14),
        new THREE.MeshLambertMaterial({ color: 0xb00500 }));
      mesh.position.set(sp[0], 0.63, sp[1]); mesh.castShadow = true;
      var band = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.16, 14),
        new THREE.MeshBasicMaterial({ color: 0xffd23f }));
      band.position.y = 0.25; mesh.add(band);
      scene.add(mesh);
      var bar = { mesh: mesh, hp: 30, alive: true, respawnT: 0, chainT: 0, x: sp[0], z: sp[1] };
      mesh.userData.barrel = bar; S.barrels.push(bar);
    });
    (S.mode === 'br' ? PICKUP_SPOTS.concat([[-56,-52,'health'],[56,-48,'ammo'],[-56,54,'ammo'],[56,64,'health']]) : PICKUP_SPOTS).forEach(function (sp) {
      var health = sp[2] === 'health';
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62),
        new THREE.MeshLambertMaterial({ color: health ? 0x14551f : 0x6b3d05,
          emissive: health ? 0x1d7a35 : 0xb96a00, emissiveIntensity: 0.55 }));
      mesh.position.set(sp[0], 0.85, sp[1]);
      var cross = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.66),
        new THREE.MeshBasicMaterial({ color: health ? 0x5ee07a : 0xffb03d }));
      mesh.add(cross);
      var cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.66),
        cross.material);
      mesh.add(cross2);
      scene.add(mesh);
      S.pickups.push({ mesh: mesh, kind: sp[2], alive: true, respawnT: 0, phase: rand(0, 6) });
    });
  }
  function updateExplosives(dt) {
    for (var i = S.grenadeProjectiles.length - 1; i >= 0; i--) {
      var g = S.grenadeProjectiles[i];
      g.fuse -= dt; g.beepT -= dt;
      if (g.beepT <= 0) {
        g.beepT = g.fuse < 0.5 ? 0.12 : 0.3;
        g.mesh.material.emissiveIntensity = g.mesh.material.emissiveIntensity > 0.6 ? 0.15 : 1.4;
        if (!g.byPlayer || g.fuse < 0.6) window.VSAudio.grenadeWarn();
      }
      g.vel.y -= 20 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      var gh = groundHeightAt(g.mesh.position.x, g.mesh.position.z);
      if (g.mesh.position.y < gh + 0.14) {
        g.mesh.position.y = gh + 0.14;
        if (Math.abs(g.vel.y) > 2.2) { g.vel.y *= -0.42; g.vel.x *= 0.7; g.vel.z *= 0.7; }
        else { g.vel.y = 0; g.vel.x *= (1 - dt * 4); g.vel.z *= (1 - dt * 4); }
      }
      collide(g.mesh.position, 0.15, g.mesh.position.y);
      if (g.fuse <= 0) {
        explode(g.mesh.position.clone().setY(g.mesh.position.y + 0.4), 6.5, 88, g.byPlayer, g.label);
        scene.remove(g.mesh); S.grenadeProjectiles.splice(i, 1);
      }
    }
    S.barrels.forEach(function (bar) {
      if (!bar.alive) {
        bar.respawnT -= dt;
        if (bar.respawnT <= 0) { bar.alive = true; bar.hp = 30; bar.mesh.visible = true; }
        return;
      }
      if (bar.chainT > 0) {
        bar.chainT -= dt;
        if (bar.chainT <= 0 && bar.alive) {
          bar.alive = false; bar.mesh.visible = false; bar.respawnT = 22;
          explode(bar.mesh.position.clone().setY(0.8), 7.5, 95, true, 'BARREL');
        }
      }
    });
    var p = S.player, pos = p.mesh.position;
    S.pickups.forEach(function (pk) {
      if (!pk.alive) {
        pk.respawnT -= dt;
        if (pk.respawnT <= 0) { pk.alive = true; pk.mesh.visible = true; }
        return;
      }
      pk.phase += dt * 2.4;
      pk.mesh.rotation.y += dt * 1.8;
      pk.mesh.position.y = 0.85 + Math.sin(pk.phase) * 0.14;
      if (!p.alive || S.mode === 'training' && pk.kind === 'health') return;
      if (Math.hypot(pos.x - pk.mesh.position.x, pos.z - pk.mesh.position.z) < 1.7 &&
          Math.abs(pos.y - 0) < 2.2) {
        if (pk.kind === 'health') {
          if (p.hp >= p.maxHp) return;
          p.hp = Math.min(p.maxHp, p.hp + 45);
          banner('+45 HP', 1100);
        } else {
          WEAPON_ORDER.forEach(function (id) { S.ammo[id] = magSize(id); });
          S.grenades = Math.min(3, S.grenades + 1);
          banner('AMMO + GRENADE REFILLED', 1100);
        }
        pk.alive = false; pk.mesh.visible = false; pk.respawnT = 16;
        window.VSAudio.pickup(); haptic(15); updateHUD();
      }
    });
    for (var c = S.casings.length - 1; c >= 0; c--) {
      var cs = S.casings[c];
      cs.life -= dt; cs.vel.y -= 12 * dt;
      cs.mesh.position.addScaledVector(cs.vel, dt);
      cs.mesh.rotation.x += dt * 14; cs.mesh.rotation.z += dt * 9;
      if (cs.life <= 0) { cs.mesh.visible = false; S.casings.splice(c, 1); }
    }
  }

  /* ================= Phase 2: vehicle + loot + inventory =================
     Single-player only (BR / TDM / Survival): online stays server-fair,
     exactly like grenades/barrels/pickups. Inventory is in-match only —
     it never touches the saved profile economy. */
  function shieldTotal() { return (S.shield || 0) + (S.abilityShield || 0); }
  function statsFor(id) {
    return attachmentStats(id, S.attachments && S.attachments[id]);
  }
  function magSize(id) { return statsFor(id).mag; }
  function pointBlocked(x, z, pad) {
    for (var i = 0; i < OBSTACLES.length; i++) {
      var o = OBSTACLES[i];
      if (Math.abs(x - o[0]) < o[2] / 2 + pad && Math.abs(z - o[1]) < o[3] / 2 + pad)
        return true;
    }
    return false;
  }

  /* ---------- loot ---------- */
  function lootLabel(item) {
    var d = LOOT_DEFS[item.kind];
    if (item.kind === 'weapon') return WEAPONS[item.weapon].name;
    if (item.kind === 'helmet') return 'HELMET LV' + item.tier +
      ' (-' + Math.round(item.tier * 4) + '% dmg)';
    if (item.kind === 'vest') return 'VEST LV' + item.tier +
      ' (-' + Math.round(item.tier * 6) + '% dmg)';
    if (item.kind === 'scope') return '4X SCOPE (zoom+)';
    if (item.kind === 'grip') return 'VERTICAL GRIP (recoil-28%)';
    if (item.kind === 'extmag') return 'EXTENDED MAG (+50%)';
    return d.name;
  }
  function makeLootMesh(item) {
    var d = LOOT_DEFS[item.kind];
    var g = new THREE.Group();
    var base = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.34, 0.78),
      new THREE.MeshLambertMaterial({ color: 0x1a1a20, emissive: d.color,
        emissiveIntensity: 0.34 }));
    base.position.y = 0.2; g.add(base);
    var top;
    if (item.kind === 'weapon') {
      top = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 1.05),
        new THREE.MeshLambertMaterial({ color: 0x2c2c34, emissive: d.color, emissiveIntensity: 0.25 }));
      top.position.y = 0.52; top.rotation.y = 0.6;
    } else if (item.kind === 'medkit' || item.kind === 'bandage') {
      top = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.52),
        new THREE.MeshLambertMaterial({ color: 0xf2f2f2, emissive: 0x1d7a35, emissiveIntensity: 0.3 }));
      top.position.y = 0.55;
      var cross = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.54),
        new THREE.MeshBasicMaterial({ color: 0xe10600 }));
      cross.position.y = 0.02; top.add(cross);
    } else if (item.kind === 'helmet') {
      top = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshLambertMaterial({ color: 0x3a4a3a, emissive: d.color, emissiveIntensity: 0.22 }));
      top.position.y = 0.42;
    } else if (item.kind === 'vest') {
      top = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.62, 0.3),
        new THREE.MeshLambertMaterial({ color: 0x2e3a2e, emissive: d.color, emissiveIntensity: 0.22 }));
      top.position.y = 0.62;
    } else {
      top = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44),
        new THREE.MeshLambertMaterial({ color: d.color, emissive: d.color, emissiveIntensity: 0.45 }));
      top.position.y = 0.58; top.rotation.y = 0.5;
    }
    g.add(top); item.topMesh = top;
    if (d.rarity !== 'common') { // loot beam for rare+ finds
      var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 3.4, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: d.color, transparent: true,
          opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 1.9; g.add(beam);
    }
    var icon = textSprite(d.icon, '#ffffff');
    icon.scale.set(1.15, 0.52, 1); icon.position.y = 1.25; g.add(icon);
    g.position.set(item.x, 0, item.z);
    scene.add(g);
    return g;
  }
  function spawnLootItem(kind, x, z, extra) {
    var item = { kind: kind, x: x, z: z, taken: false, phase: rand(0, 6) };
    if (extra) for (var k in extra) item[k] = extra[k];
    if (kind === 'weapon' && !item.weapon)
      item.weapon = WEAPON_ORDER[Math.floor(Math.random() * WEAPON_ORDER.length)];
    if ((kind === 'helmet' || kind === 'vest') && !item.tier)
      item.tier = 1 + Math.floor(Math.random() * 3);
    item.mesh = makeLootMesh(item);
    S.loot.push(item);
    return item;
  }
  var LOOT_SPOTS = [[-34,-34],[-16,-36],[6,-36],[30,-28],[40,-12],[34,8],
    [26,28],[8,38],[-12,36],[-32,24],[-40,8],[-36,-16],[-8,-24],[14,-18],
    [16,4],[-16,2],[-4,16],[10,26],[-26,-8],[24,-4],[0,-6],[-20,34],
    [38,36],[-42,-30],[42,22],[4,10],
    // Phase 4 districts
    [-52,-48],[-44,-56],[-62,-38],[-38,-44],[54,-50],[62,-62],[44,-40],
    [-54,48],[-62,58],[-44,58],[-38,40],[52,62],[62,58],[40,58],[58,36],
    [0,-60],[0,60],[-60,0],[60,12],[-24,58],[24,-58]];
  function spawnLoot() {
    S.loot = [];
    if (!isBrMap()) return;
    var guaranteed = [
      ['weapon',{weapon:'smg'}],['weapon',{weapon:'sniper'}],
      ['weapon',{weapon:'ar'}],['weapon',{weapon:'sniper'}],
      ['weapon',{weapon:'shotgun'}],['weapon',{weapon:'dmr'}],
      ['weapon',{weapon:'shotgun'}],['weapon',{weapon:'dmr'}],
      ['scope',{}],['grip',{}],['extmag',{}],['grip',{}],
      ['helmet',{tier:2}],['vest',{tier:2}],['helmet',{tier:3}],['vest',{tier:1}],
      ['medkit',{}],['medkit',{}],['shield',{}],['shield',{}],
      ['ammo',{}],['ammo',{}],['grenade',{}],['bandage',{}],['bandage',{}]
    ];
    var spots = LOOT_SPOTS.slice();
    for (var i = spots.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = spots[i]; spots[i] = spots[j]; spots[j] = t;
    }
    guaranteed.forEach(function (g, idx) {
      var sp = spots[idx % spots.length];
      var x = clamp(sp[0] + rand(-2.5, 2.5), -ARENA + 2, ARENA - 2);
      var z = clamp(sp[1] + rand(-2.5, 2.5), -ARENA + 2, ARENA - 2);
      if (pointBlocked(x, z, 1.2)) { x = sp[0]; z = sp[1]; }
      spawnLootItem(g[0], x, z, g[1]);
    });
    for (var n = 0; n < 16; n++) { // rolled bonus loot (bigger map)
      var sp2 = spots[(guaranteed.length + n) % spots.length];
      spawnLootItem(lootRoll(Math.random()),
        clamp(sp2[0] + rand(-3, 3), -ARENA + 2, ARENA - 2),
        clamp(sp2[1] + rand(-3, 3), -ARENA + 2, ARENA - 2), {});
    }
  }
  function nearestLoot() {
    if (!S.loot || !isBrMap()) return null;
    var pos = S.player.mesh.position, best = null, bd = 2.6;
    S.loot.forEach(function (it) {
      if (it.taken) return;
      var d = Math.hypot(pos.x - it.x, pos.z - it.z);
      if (d < bd && Math.abs(pos.y) < 2.4) { bd = d; best = it; }
    });
    if (S.airdrop && S.airdrop.landed && !S.airdrop.taken) {
      var ad = Math.hypot(pos.x - S.airdrop.x, pos.z - S.airdrop.z);
      if (ad < 3.2) best = S.airdrop;
    }
    return best;
  }
  function pickupLoot(item) {
    if (!item || item.taken || !S.player.alive || S.driving || S.drop.active) return;
    var inv = S.inventory, msg = '';
    if (item.kind === 'airdrop') { openAirdrop(item); return; }
    if (isOnlineBr() && (item.kind === 'shield' || item.kind === 'grenade' ||
        item.kind === 'helmet' || item.kind === 'vest')) {
      /* server owns HP/damage online: convert to a medkit so the pickup
         is real, never a fake shield/armour/grenade effect */
      if (inv.medkit >= 5) { banner('MEDKITS FULL', 1100); return; }
      inv.medkit++;
      item.taken = true;
      if (S.stats) S.stats.lootPickups++;
      if (item.mesh) scene.remove(item.mesh);
      banner('🎒 ' + LOOT_DEFS[item.kind].name + ' → MEDKIT ×' + inv.medkit +
             ' (online: server owns HP)', 2100);
      window.VSAudio.pickup(); haptic(15); updateHUD(true);
      if (S.inventoryOpen) renderInventory();
      return;
    }
    if (item.kind === 'weapon') {
      S.reserve[item.weapon] += WEAPONS[item.weapon].mag * 2;
      msg = WEAPONS[item.weapon].name + ' +' + (WEAPONS[item.weapon].mag * 2) + ' ammo';
      if (S.weapon !== item.weapon) switchWeapon(item.weapon);
    } else if (item.kind === 'ammo') {
      S.reserve.ar += 60; S.reserve.smg += 80; S.reserve.sniper += 10;
      S.reserve.shotgun += 18; S.reserve.dmr += 24;
      msg = 'AMMO +60 AR / +80 SMG / +18 SHELLS / +24 DMR / +10 SNIPER';
    } else if (item.kind === 'medkit' || item.kind === 'bandage' || item.kind === 'shield') {
      var cap = item.kind === 'bandage' ? 8 : 5;
      if (inv[item.kind] >= cap) { banner(LOOT_DEFS[item.kind].name + ' FULL', 1100); return; }
      inv[item.kind]++;
      msg = LOOT_DEFS[item.kind].name + ' ×' + inv[item.kind] +
        (item.kind === 'medkit' ? ' (H to use)' : '');
    } else if (item.kind === 'grenade') {
      if (S.grenades >= 5) { banner('GRENADES FULL', 1100); return; }
      S.grenades++; msg = 'FRAG GRENADE ×' + S.grenades;
    } else if (item.kind === 'scope' || item.kind === 'grip' || item.kind === 'extmag') {
      var order = [S.weapon].concat(WEAPON_ORDER.filter(function (w) { return w !== S.weapon; }));
      var fitted = null;
      for (var i = 0; i < order.length; i++)
        if (!S.attachments[order[i]][item.kind]) { fitted = order[i]; break; }
      if (!fitted) { banner('ALL WEAPONS ALREADY HAVE ' + LOOT_DEFS[item.kind].name, 1400); return; }
      var before = statsFor(fitted);
      S.attachments[fitted][item.kind] = true;
      var after = statsFor(fitted);
      if (item.kind === 'extmag') S.ammo[fitted] += (after.mag - before.mag);
      msg = WEAPONS[fitted].name + ' + ' + LOOT_DEFS[item.kind].name +
        (item.kind === 'extmag' ? ' (mag ' + before.mag + '→' + after.mag + ')' :
         item.kind === 'scope' ? ' (ADS zoom deeper)' : ' (recoil -28%)');
    } else if (item.kind === 'helmet' || item.kind === 'vest') {
      if (item.tier <= S.gear[item.kind]) {
        banner('YOUR ' + item.kind.toUpperCase() + ' LV' + S.gear[item.kind] + ' IS BETTER', 1300);
        return;
      }
      S.gear[item.kind] = item.tier;
      msg = lootLabel(item) + ' EQUIPPED · total armor -' +
        Math.round(armorReduction(S.gear.helmet, S.gear.vest) * 100) + '%';
    }
    item.taken = true;
    if (S.stats) S.stats.lootPickups++;
    if (item.mesh) scene.remove(item.mesh);
    banner('🎒 ' + msg, 1900);
    feed('<b>LOOT</b> ' + esc(msg));
    window.VSAudio.pickup(); haptic(15);
    updateHUD(true);
    if (S.inventoryOpen) renderInventory();
  }
  function openAirdrop(drop) {
    drop.taken = true;
    if (S.stats) S.stats.lootPickups++;
    scene.remove(drop.mesh);
    S.inventory.medkit = Math.min(5, S.inventory.medkit + 1);
    if (isOnlineBr()) S.inventory.bandage = Math.min(8, S.inventory.bandage + 2);
    else {
      S.inventory.shield = Math.min(5, S.inventory.shield + 1);
      S.grenades = Math.min(5, S.grenades + 1);
      if (S.gear.vest < 3) S.gear.vest = 3;
      if (S.gear.helmet < 2) S.gear.helmet = 2;
    }
    S.reserve.ar += 60; S.reserve.smg += 80; S.reserve.sniper += 10;
    S.reserve.shotgun += 18; S.reserve.dmr += 24;
    var att = !S.attachments[S.weapon].extmag ? 'extmag' :
              !S.attachments[S.weapon].scope ? 'scope' : null;
    if (att) {
      var before = statsFor(S.weapon);
      S.attachments[S.weapon][att] = true;
      if (att === 'extmag') S.ammo[S.weapon] += (statsFor(S.weapon).mag - before.mag);
    }
    banner(isOnlineBr()
      ? '📦 AIRDROP LOOTED — MEDKIT, BANDAGES, AMMO' + (att ? ', ' + LOOT_DEFS[att].name : '') + ' (client-side loot)'
      : '📦 AIRDROP LOOTED — MEDKIT, SHIELD, LV3 VEST' +
        (att ? ', ' + LOOT_DEFS[att].name : ''), 2800);
    window.VSAudio.pickup(); haptic(30);
    updateHUD(true);
  }
  function spawnAirdrop() {
    var x = clamp(S.zone.x + rand(-14, 14), -ARENA + 4, ARENA - 4);
    var z = clamp(S.zone.z + rand(-14, 14), -ARENA + 4, ARENA - 4);
    if (pointBlocked(x, z, 2)) { x = clamp(x + 8, -ARENA + 4, ARENA - 4); }
    var g = new THREE.Group();
    var crate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.3, 1.7),
      new THREE.MeshLambertMaterial({ color: 0x2a2a12, emissive: 0xffd23f, emissiveIntensity: 0.32 }));
    crate.position.y = 0.65; g.add(crate);
    var lid = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.22, 1.85),
      new THREE.MeshBasicMaterial({ color: 0xe10600 }));
    lid.position.y = 1.38; g.add(lid);
    var canopy = makeCanopy(0xffd23f); canopy.position.y = 0.4; canopy.visible = true;
    g.add(canopy);
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 46, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true,
        opacity: 0.20, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 23; g.add(beam);
    var flare = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff5a2a,
      transparent: true, opacity: 0.9, depthWrite: false }));
    flare.scale.setScalar(2.6); flare.position.y = 2.1; g.add(flare);
    var icon = textSprite('📦 AIRDROP', '#ffd23f');
    icon.position.y = 3.1; g.add(icon);
    g.position.set(x, 55, z);
    scene.add(g);
    S.airdrop = { kind: 'airdrop', x: x, z: z, mesh: g, canopy: canopy,
                  landed: false, taken: false };
    banner('📦 AIRDROP INCOMING — CHECK THE MINIMAP', 2800);
    feed('<b>AIRDROP</b> dropping near the zone centre');
    if (window.VSAudio.airdrop) window.VSAudio.airdrop();
  }

  /* ---------- consumables / inventory ---------- */
  function useConsumable(kind) {
    if (!S || !S.player.alive || S.driving || S.drop.active || S.healCast) return;
    if (S.inventory[kind] <= 0) {
      banner('NO ' + LOOT_DEFS[kind].name + ' — LOOT ONE IN BR', 1400);
      window.VSAudio.click(); return;
    }
    if ((kind === 'medkit' || kind === 'bandage') && S.player.hp >= S.player.maxHp) {
      banner('HP FULL', 1000); return;
    }
    if (kind === 'shield' && S.shield >= 50) { banner('SHIELD FULL', 1000); return; }
    if (kind === 'shield' && S.mode === 'multiplayer') {
      banner('SHIELD IS SINGLE-PLAYER — SERVER OWNS ONLINE HP', 1600); return;
    }
    S.inventory[kind]--;
    var dur = kind === 'medkit' ? 3 : kind === 'shield' ? 2 : 1.5;
    S.healCast = { kind: kind, t: 0, dur: dur };
    firing = false;
    if (window.VSAudio.heal) window.VSAudio.heal();
    updateHUD(true);
  }
  function updateHealCast(dt) {
    var el = $('castHud');
    if (!S.healCast) { if (el) el.classList.add('hidden'); return; }
    S.healCast.t += dt;
    if (el) {
      el.classList.remove('hidden');
      $('castText').textContent = (S.healCast.kind === 'shield' ? 'CHARGING SHIELD…' :
        'HEALING…') + ' ' + Math.max(0, S.healCast.dur - S.healCast.t).toFixed(1) + 's';
      $('castFill').style.width = clamp(S.healCast.t / S.healCast.dur * 100, 0, 100) + '%';
    }
    if (S.healCast.t >= S.healCast.dur) {
      var kind = S.healCast.kind;
      S.healCast = null;
      if (el) el.classList.add('hidden');
      if (kind === 'shield') {
        S.shield = Math.min(50, S.shield + healAmount('shield'));
        banner('🛡 SHIELD ' + Math.ceil(S.shield), 1300);
      } else if (isOnlineBr()) {
        if (callbacks.onHeal) callbacks.onHeal(kind);
        banner('✚ HEAL SENT — server confirms HP', 1300);
      } else {
        S.player.hp = Math.min(S.player.maxHp, S.player.hp + healAmount(kind));
        banner('✚ +' + healAmount(kind) + ' HP', 1300);
      }
      window.VSAudio.pickup(); haptic(18);
      updateHUD(true);
    }
  }
  function dropItem(kind) {
    if (!S.player.alive || S.driving || S.drop.active) return;
    var pos = S.player.mesh.position;
    var x = clamp(pos.x + Math.sin(S.yaw) * 1.6, -ARENA + 1, ARENA - 1);
    var z = clamp(pos.z + Math.cos(S.yaw) * 1.6, -ARENA + 1, ARENA - 1);
    if (kind === 'grenade') {
      if (S.grenades <= 0) return;
      S.grenades--;
    } else if (kind === 'ammo') {
      if (S.reserve[S.weapon] < 10) return;
      S.reserve[S.weapon] -= Math.min(30, S.reserve[S.weapon]);
    } else {
      if (S.inventory[kind] <= 0) return;
      S.inventory[kind]--;
    }
    spawnLootItem(kind, x, z, {});
    banner('DROPPED ' + LOOT_DEFS[kind].name, 1100);
    updateHUD(true); renderInventory();
  }
  function renderInventory() {
    var grid = $('invGrid'); if (!grid || !S) return;
    var inv = S.inventory;
    var rows = [];
    WEAPON_ORDER.forEach(function (id) {
      var st = statsFor(id), att = S.attachments[id];
      var attTxt = [att.scope ? '🔭SCOPE' : '', att.grip ? '✊GRIP' : '',
                    att.extmag ? '▤EXTMAG' : ''].filter(Boolean).join(' ') || 'no attachments';
      rows.push('<div class="inv-item' + (S.weapon === id ? ' active' : '') + '">' +
        '<b>🔫 ' + WEAPONS[id].name + '</b><span>mag ' + st.mag +
        ' · reserve ' + (isBrMap() ? S.reserve[id] : '∞') + '</span>' +
        '<span>' + attTxt + '</span>' +
        '<div class="inv-btns"><button data-inv="equip" data-kind="' + id + '">EQUIP</button></div></div>');
    });
    [['medkit', inv.medkit, 'H'], ['bandage', inv.bandage, ''],
     ['shield', inv.shield, 'X']].forEach(function (r) {
      rows.push('<div class="inv-item"><b>' + LOOT_DEFS[r[0]].icon + ' ' +
        LOOT_DEFS[r[0]].name + '</b><span>×' + r[1] + (r[2] ? ' · key ' + r[2] : '') + '</span>' +
        '<div class="inv-btns"><button data-inv="use" data-kind="' + r[0] + '">USE</button>' +
        '<button data-inv="drop" data-kind="' + r[0] + '">DROP</button></div></div>');
    });
    rows.push('<div class="inv-item"><b>💣 FRAG GRENADE</b><span>×' + S.grenades +
      ' · key G</span><div class="inv-btns"><button data-inv="drop" data-kind="grenade">DROP</button></div></div>');
    rows.push('<div class="inv-item"><b>🧰 AMMO (current)</b><span>' +
      (isBrMap() ? S.reserve[S.weapon] + ' reserve' : '∞') +
      '</span><div class="inv-btns"><button data-inv="drop" data-kind="ammo">DROP 30</button></div></div>');
    rows.push('<div class="inv-item"><b>⛑ HELMET LV' + S.gear.helmet +
      ' · 🦺 VEST LV' + S.gear.vest + '</b><span>armor -' +
      Math.round(armorReduction(S.gear.helmet, S.gear.vest) * 100) +
      '% damage taken</span></div>');
    grid.innerHTML = rows.join('');
    var sub = $('invSub');
    if (sub) sub.textContent = isOnlineBr()
      ? 'Online BR loot is client-side (weapons/ammo/attachments); medkits heal via server cap. In-match only.'
      : S.mode === 'br'
      ? 'Loot from the city + airdrops. In-match only — resets next match.'
      : 'Consumables and loot drop in Battle Royale. Vehicles spawn in BR / TDM / Survival.';
  }
  function toggleInventory(force) {
    if (!S || S.ended) return;
    var open = typeof force === 'boolean' ? force : !S.inventoryOpen;
    if (open && (!S.running || S.paused)) return;
    S.inventoryOpen = open;
    firing = false;
    var el = $('inventoryMenu');
    if (el) el.classList.toggle('hidden', !open);
    if (open) {
      renderInventory();
      if (document.pointerLockElement) {
        S.suppressPause = true;
        document.exitPointerLock();
      }
    } else if (!isTouch() && S.running && !S.paused) lockPointer();
  }

  /* ---------- vehicle: original procedural buggy ---------- */
  function makeVehicleMesh() {
    var g = new THREE.Group();
    var bodyMat = new THREE.MeshLambertMaterial({ color: 0x8f0a04 });
    var dark = new THREE.MeshLambertMaterial({ color: 0x17171c });
    var steel = new THREE.MeshLambertMaterial({ color: 0x3d3d46 });
    function box(w, h, d, mat, x, y, z, rx) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (rx) m.rotation.x = rx;
      m.castShadow = true; g.add(m); return m;
    }
    box(1.9, 0.42, 3.7, bodyMat, 0, 0.62, 0);              // chassis
    box(1.7, 0.34, 1.25, bodyMat, 0, 0.92, 1.18, -0.10);  // hood (front +z)
    box(1.86, 0.5, 0.28, dark, 0, 0.55, 1.92);            // front bumper
    box(1.86, 0.5, 0.28, dark, 0, 0.55, -1.92);           // rear bumper
    box(1.7, 0.16, 1.7, dark, 0, 0.88, -0.45);            // cabin floor
    box(0.62, 0.72, 0.18, dark, -0.45, 1.25, -0.95);      // seats
    box(0.62, 0.72, 0.18, dark, 0.45, 1.25, -0.95);
    box(1.66, 0.42, 0.16, steel, 0, 1.18, 0.42);          // dash
    box(1.8, 0.12, 0.9, bodyMat, 0, 0.98, -1.55);         // rear deck
    var wheel = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 8, 18), dark);
    wheel.position.set(-0.45, 1.32, 0.28); wheel.rotation.x = -0.5; g.add(wheel);
    // roll cage
    [[-0.82, 0.35], [0.82, 0.35], [-0.82, -1.15], [0.82, -1.15]].forEach(function (pt) {
      var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.15, 8), steel);
      bar.position.set(pt[0], 1.45, pt[1]); g.add(bar);
    });
    box(1.72, 0.09, 1.62, steel, 0, 2.02, -0.4);           // cage roof frame
    box(0.16, 0.14, 3.9, new THREE.MeshBasicMaterial({ color: 0xe10600 }), 0, 0.86, 0); // stripe
    var wheels = [];
    [[-0.98, 1.28, true], [0.98, 1.28, true], [-0.98, -1.28, false], [0.98, -1.28, false]]
      .forEach(function (pt) {
        var pivot = new THREE.Group();
        pivot.position.set(pt[0], 0.44, pt[1]);
        var tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.34, 16), dark);
        tyre.rotation.z = Math.PI / 2; tyre.castShadow = true;
        var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.37, 10),
          new THREE.MeshBasicMaterial({ color: 0xe10600 }));
        hub.rotation.z = Math.PI / 2;
        pivot.add(tyre); pivot.add(hub); g.add(pivot);
        wheels.push({ pivot: pivot, tyre: tyre, hub: hub, front: pt[2] });
      });
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xffe9b0 });
    [-0.62, 0.62].forEach(function (x) {
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lampMat);
      lamp.position.set(x, 0.92, 1.86); g.add(lamp);
      var tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.06),
        new THREE.MeshBasicMaterial({ color: 0xff2a1f }));
      tail.position.set(x, 0.82, -2.02); g.add(tail);
    });
    var head = new THREE.SpotLight(0xffe2b0, 0, 46, 0.52, 0.45, 1.1);
    head.position.set(0, 1.0, 1.9);
    head.target.position.set(0, 0.2, 16);
    g.add(head); g.add(head.target);
    return { group: g, wheels: wheels, bodyMat: bodyMat, headlight: head };
  }
  /* Phase 8 motorbike: original procedural 2-wheeler, fast + fragile,
     leans into steering. Same vehicle object shape as the buggy. */
  function makeBikeMesh() {
    var g = new THREE.Group();
    var bodyMat = new THREE.MeshLambertMaterial({ color: 0x0e4d5c });
    var dark = new THREE.MeshLambertMaterial({ color: 0x141418 });
    var steel = new THREE.MeshLambertMaterial({ color: 0x4a4a54 });
    function box(w, h, d, mat, x, y, z, rx) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (rx) m.rotation.x = rx;
      m.castShadow = true; g.add(m); return m;
    }
    box(0.34, 0.30, 1.55, bodyMat, 0, 0.72, 0.05, -0.06);   // tank/body
    box(0.40, 0.16, 0.85, dark, 0, 0.92, -0.42);            // seat
    box(0.30, 0.42, 0.55, steel, 0, 0.48, 0.05);            // engine
    box(0.08, 0.08, 0.95, steel, 0.22, 0.38, -0.45);        // exhaust
    box(0.46, 0.30, 0.10, bodyMat, 0, 1.02, 0.82, -0.35);   // front fairing
    var bars = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8), steel);
    bars.rotation.z = Math.PI / 2; bars.position.set(0, 1.12, 0.62); g.add(bars);
    var fork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.05, 8), steel);
    fork.position.set(0, 0.72, 0.88); fork.rotation.x = 0.42; g.add(fork);
    box(0.10, 0.10, 2.0, new THREE.MeshBasicMaterial({ color: 0x2ee6c8 }), 0, 0.86, 0); // stripe
    var wheels = [];
    [[0.95, true], [-0.92, false]].forEach(function (pt) {
      var pivot = new THREE.Group();
      pivot.position.set(0, 0.42, pt[0]);
      var tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 18), dark);
      tyre.rotation.z = Math.PI / 2; tyre.castShadow = true;
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.19, 10),
        new THREE.MeshBasicMaterial({ color: 0x2ee6c8 }));
      hub.rotation.z = Math.PI / 2;
      pivot.add(tyre); pivot.add(hub); g.add(pivot);
      wheels.push({ pivot: pivot, tyre: tyre, hub: hub, front: pt[1] });
    });
    var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe9b0 }));
    lamp.position.set(0, 0.98, 0.98); g.add(lamp);
    var tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xff2a1f }));
    tail.position.set(0, 0.92, -0.92); g.add(tail);
    var head = new THREE.SpotLight(0xffe2b0, 0, 46, 0.48, 0.45, 1.1);
    head.position.set(0, 1.0, 1.0); head.target.position.set(0, 0.2, 16);
    g.add(head); g.add(head.target);
    return { group: g, wheels: wheels, bodyMat: bodyMat, headlight: head };
  }
  var VEHICLE_SPOTS = [[-15, 2, 0.6], [16, -15, -0.8], [0, 36, 3.1]];
  var BR_VEHICLE_SPOTS = [[-15, 2, 0.6], [16, -15, -0.8], [0, 36, 3.1],
                          [-46, -34, 1.2], [46, 34, -2.2], [-46, 34, 0.4]];
  var BIKE_SPOTS = [[-8, -8, 1.1], [24, 22, -0.4], [-30, 30, 2.4]];
  var BR_BIKE_SPOTS = [[-8, -8, 1.1], [24, 22, -0.4], [-30, 30, 2.4],
                       [-56, -44, 0.8], [56, -44, -1.6], [-56, 44, 2.8], [44, 58, 0.2]];
  function spawnVehicles() {
    S.vehicles = [];
    if (['br', 'tdm', 'survival'].indexOf(S.mode) < 0) return;
    function addVehicle(kind, sp) {
      var built = kind === 'bike' ? makeBikeMesh() : makeVehicleMesh();
      var spec = vehicleSpec(kind);
      built.group.position.set(sp[0], 0, sp[1]);
      built.group.rotation.y = sp[2];
      scene.add(built.group);
      S.vehicles.push({ kind: kind, mesh: built.group, wheels: built.wheels,
        bodyMat: built.bodyMat, headlight: built.headlight,
        yaw: sp[2], speed: 0, steer: 0, hp: spec.hp, maxHp: spec.hp,
        alive: true, exploded: false, smokeT: 0, passenger: null });
    }
    (S.mode === 'br' ? BR_VEHICLE_SPOTS : VEHICLE_SPOTS)
      .forEach(function (sp) { addVehicle('buggy', sp); });
    (S.mode === 'br' ? BR_BIKE_SPOTS : BIKE_SPOTS)
      .forEach(function (sp) { addVehicle('bike', sp); });
  }
  /* Buggy passenger seat: nearest living ally boards when you drive,
     rides in the right seat, shoots at enemies, exits with you. */
  function boardPassenger(v) {
    if (!v || v.kind !== 'buggy' || v.passenger) return;
    var best = null, bd = 20;
    S.bots.forEach(function (b) {
      if (b.team !== 'ally' || !b.alive || b.downed || b.dropping || b.passengerIn) return;
      var d = b.mesh.position.distanceTo(v.mesh.position);
      if (d < bd) { bd = d; best = b; }
    });
    if (best) {
      v.passenger = best; best.passengerIn = v; best.shootTimer = 0.4;
      banner('🪑 ' + best.name + ' riding shotgun!', 1800);
      feed('<b>' + esc(best.name) + '</b> took the passenger seat');
    }
  }
  function seatPassenger(v) {
    var b = v.passenger;
    if (!b) return;
    if (!b.alive || b.downed) { exitPassenger(v, true); return; }
    b.mesh.position.set(v.mesh.position.x + Math.cos(v.yaw) * 0.45, 0.62,
                        v.mesh.position.z - Math.sin(v.yaw) * 0.45);
    b.mesh.rotation.y = v.yaw; b.yaw = v.yaw; b.movingNow = false;
  }
  function exitPassenger(v, forced) {
    var b = v && v.passenger;
    if (!b) return;
    v.passenger = null; b.passengerIn = null;
    b.mesh.position.set(v.mesh.position.x + Math.cos(v.yaw) * (forced ? 2.8 : 2.2), 0,
                        v.mesh.position.z - Math.sin(v.yaw) * (forced ? 2.8 : 2.2));
    collide(b.mesh.position, 0.5, 0);
    b.mesh.position.y = groundHeightAt(b.mesh.position.x, b.mesh.position.z);
  }
  function nearestVehicle() {
    if (!S.vehicles) return null;
    var pos = S.player.mesh.position, best = null, bd = 3.6;
    S.vehicles.forEach(function (v) {
      if (!v.alive) return;
      var d = Math.hypot(pos.x - v.mesh.position.x, pos.z - v.mesh.position.z);
      if (d < bd) { bd = d; best = v; }
    });
    return best;
  }
  function damageVehicle(v, amount, byPlayer) {
    if (!v || !v.alive) return;
    v.hp -= amount;
    if (v.hp <= 0) explodeVehicle(v, byPlayer);
    updateHUD(true);
  }
  function explodeVehicle(v, byPlayer) {
    if (v.exploded) return;
    v.exploded = true; v.alive = false; v.hp = 0;
    v.headlight.intensity = 0;
    v.bodyMat.color.setHex(0x141414);
    exitPassenger(v, true);
    if (S.driving === v) exitVehicle(true);
    if (window.VSAudio.engine) window.VSAudio.engine(0);
    explode(v.mesh.position.clone().setY(0.9), 7.5, 92, byPlayer,
            vehicleSpec(v.kind).name);
    banner('🔥 ' + vehicleSpec(v.kind).name + ' DESTROYED', 1800);
  }
  function enterVehicle(v) {
    if (!v || !v.alive || S.driving || !S.player.alive || S.drop.active) return;
    S.driving = v;
    firing = false; aiming = false; S.healCast = null;
    v.headlight.intensity = 2.4;
    S.yaw = v.yaw;
    boardPassenger(v);
    banner(vehicleSpec(v.kind).icon + ' ' + vehicleSpec(v.kind).name +
      ' — WASD drive · SPACE handbrake · H horn · F exit' +
      (v.kind === 'bike' ? ' · fast but fragile!' : ''), 2600);
    if (window.VSAudio.engine) window.VSAudio.engine(0.18);
    haptic(20); updateHUD(true);
  }
  function exitVehicle(forced) {
    var v = S.driving;
    if (!v) return;
    exitPassenger(v, forced);
    S.driving = null;
    v.headlight.intensity = 0;
    var pos = S.player.mesh.position;
    var side = forced ? 2.6 : 2.1;
    pos.set(v.mesh.position.x - Math.cos(v.yaw) * side, 0,
            v.mesh.position.z + Math.sin(v.yaw) * side);
    collide(pos, 0.5, 0);
    pos.y = groundHeightAt(pos.x, pos.z);
    S.vel.set(0, 0, 0); S.grounded = true; S.vy = 0;
    if (window.VSAudio.engine) window.VSAudio.engine(0);
    if (!forced) banner(vehicleSpec(v.kind).icon + ' EXITED — squad regrouping on you', 1400);
    updateHUD(true);
  }
  function toggleVehicle() {
    if (!S || !S.running || S.paused || S.inventoryOpen) return;
    if (S.driving) exitVehicle(false);
    else {
      var v = nearestVehicle();
      if (v) enterVehicle(v);
    }
  }
  function vehicleHit(origin, dir, range) {
    if (!S.vehicles) return null;
    var best = null;
    S.vehicles.forEach(function (v) {
      if (!v.alive) return;
      var c = v.mesh.position;
      var fx2 = Math.sin(v.yaw), fz2 = Math.cos(v.yaw);
      var hit = segmentSegment(origin,
        { x: origin.x + dir.x * range, y: origin.y + dir.y * range, z: origin.z + dir.z * range },
        { x: c.x - fx2 * 1.25, y: 0.85, z: c.z - fz2 * 1.25 },
        { x: c.x + fx2 * 1.25, y: 0.85, z: c.z + fz2 * 1.25 });
      if (hit.dist <= (v.kind === 'bike' ? 0.62 : 1.05)) {
        var dist = hit.t1 * range;
        if (!best || dist < best.dist) best = { vehicle: v, dist: dist,
          point: { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist } };
      }
    });
    return best;
  }
  function updateDriving(dt, fwd, strafe) {
    var v = S.driving;
    if (!v) return;
    var throttle = clamp(fwd, -1, 1);
    if (S.touchDrive.gas) throttle = 1;
    if (S.touchDrive.brake) throttle = -1;
    var steer = clamp(strafe, -1, 1);
    var handbrake = !!(keys.Space || S.touchDrive.handbrake);
    var prevX = v.mesh.position.x, prevZ = v.mesh.position.z;
    var next = vehicleStep({ x: prevX, z: prevZ, yaw: v.yaw, speed: v.speed, kind: v.kind },
      { throttle: throttle, steer: steer, handbrake: handbrake }, dt);
    v.yaw = next.yaw; v.speed = next.speed; v.steer = next.steer;
    v.mesh.position.x = clamp(next.x, -ARENA + 1, ARENA - 1);
    v.mesh.position.z = clamp(next.z, -ARENA + 1, ARENA - 1);
    var preCollideX = v.mesh.position.x, preCollideZ = v.mesh.position.z;
    collide(v.mesh.position, vehicleSpec(v.kind).radius, 0);
    var pushed = Math.hypot(v.mesh.position.x - preCollideX,
                            v.mesh.position.z - preCollideZ);
    if (pushed > 0.04 && Math.abs(v.speed) > 3) {
      var impact = Math.abs(v.speed);
      if (impact > 7) {
        damageVehicle(v, (impact - 6) * 2.4, false);
        S.shake = Math.max(S.shake, 0.35); haptic(45);
        if (window.VSAudio.crash) window.VSAudio.crash();
        burst(v.mesh.position.clone().setY(0.8), 0xffc46b, 14);
      }
      v.speed = impact > 10 ? -v.speed * 0.22 : v.speed * 0.35;
    }
    if (S.stats) S.stats.vehicleDistance +=
      Math.hypot(v.mesh.position.x - prevX, v.mesh.position.z - prevZ);
    v.mesh.rotation.y = v.yaw;
    v.mesh.rotation.z = vehicleLean(v.kind, v.speed, v.steer);
    v.mesh.rotation.x = clamp((throttle > 0 ? -0.02 : throttle < 0 ? 0.025 : 0), -0.03, 0.03);
    v.wheels.forEach(function (w) {
      w.tyre.rotation.x += v.speed * dt / 0.44;
      w.hub.rotation.x += v.speed * dt / 0.44;
      if (w.front) w.pivot.rotation.y = -v.steer * 0.42;
    });
    /* seat the player: buggy left seat, bike centre saddle */
    var pos = S.player.mesh.position;
    if (v.kind === 'bike') pos.set(v.mesh.position.x, 0.72, v.mesh.position.z);
    else pos.set(v.mesh.position.x - Math.cos(v.yaw) * 0.45, 0.62,
                 v.mesh.position.z + Math.sin(v.yaw) * 0.45);
    seatPassenger(v);
    S.player.mesh.rotation.y = v.yaw;
    S.vel.set(0, 0, 0); S.grounded = true; S.vy = 0;
    S.moveSpeedNow = Math.abs(v.speed);
    if (window.VSAudio.engine)
      window.VSAudio.engine(clamp(Math.abs(v.speed) / vehicleSpec(v.kind).maxSpeed + Math.abs(throttle) * 0.22, 0.12, 1));
    /* run-over: enemies only, allies get nudged aside */
    var dmg = runOverDamage(v.speed);
    S.bots.forEach(function (b) {
      if (!b.alive || b.dropping || b.passengerIn === v) return;
      var d = Math.hypot(b.mesh.position.x - v.mesh.position.x,
                         b.mesh.position.z - v.mesh.position.z);
      if (d > 2.1) return;
      if (b.team === 'ally') {
        b.mesh.position.x += (b.mesh.position.x - v.mesh.position.x) * dt * 3;
        b.mesh.position.z += (b.mesh.position.z - v.mesh.position.z) * dt * 3;
        collide(b.mesh.position, 0.5, b.mesh.position.y);
        return;
      }
      if (dmg > 0 && performance.now() - (b.runOverAt || 0) > 900) {
        b.runOverAt = performance.now();
        damageBot(b, dmg, true, vehicleSpec(v.kind).icon + ' ' + S.playerName);
        v.speed *= 0.82; S.shake = Math.max(S.shake, 0.25); haptic(40);
        if (window.VSAudio.crash) window.VSAudio.crash();
        banner(vehicleSpec(v.kind).icon + ' RUN OVER! +' + Math.round(dmg), 1200);
      }
    });
    if (Math.abs(v.speed) > 9 && Math.random() < 0.5)
      burst(v.mesh.position.clone().setY(0.25), 0x9a8a76, 2);
  }
  function updatePhase2(dt) {
    /* parked vehicles roll to a stop + smoke when hurt */
    (S.vehicles || []).forEach(function (v) {
      if (S.driving !== v && Math.abs(v.speed) > 0.05) {
        var next = vehicleStep({ x: v.mesh.position.x, z: v.mesh.position.z,
          yaw: v.yaw, speed: v.speed, kind: v.kind }, { throttle: 0, steer: 0 }, dt);
        v.speed = next.speed;
        v.mesh.position.x = clamp(next.x, -ARENA + 1, ARENA - 1);
        v.mesh.position.z = clamp(next.z, -ARENA + 1, ARENA - 1);
        collide(v.mesh.position, vehicleSpec(v.kind).radius, 0);
        v.mesh.rotation.y = v.yaw; v.mesh.rotation.z *= 0.9;
      }
      if (v.alive && v.hp < v.maxHp * 0.38) {
        v.smokeT -= dt;
        if (v.smokeT <= 0) {
          v.smokeT = v.hp < v.maxHp * 0.18 ? 0.08 : 0.2;
          burst(v.mesh.position.clone().setY(1.1), v.hp < v.maxHp * 0.18 ? 0xff7a2a : 0x555560, 3);
        }
      }
    });
    /* loot bob/spin */
    (S.loot || []).forEach(function (it) {
      if (it.taken || !it.mesh) return;
      it.phase += dt * 2.2;
      if (it.topMesh) {
        it.topMesh.position.y = (it.kind === 'helmet' ? 0.42 :
          it.kind === 'vest' ? 0.62 : 0.55) + Math.sin(it.phase) * 0.07;
        it.topMesh.rotation.y += dt * 1.4;
      }
    });
    /* airdrop timer + fall (BR, after the player lands) */
    if (isBrMap() && !S.airdrop && !S.drop.active && S.player.alive) {
      S.airdropT -= dt;
      if (S.airdropT <= 0) spawnAirdrop();
    }
    if (S.airdrop && !S.airdrop.landed && !S.airdrop.taken) {
      var ad = S.airdrop;
      ad.mesh.position.y -= 4.6 * dt;
      ad.mesh.rotation.y += dt * 0.35;
      if (ad.mesh.position.y <= 0) {
        ad.mesh.position.y = 0; ad.landed = true;
        if (ad.canopy) ad.canopy.visible = false;
        burst(ad.mesh.position.clone().setY(0.5), 0xffd23f, 22);
        banner('📦 AIRDROP LANDED — LOOT IT BEFORE THE ENEMY', 2400);
        window.VSAudio.land(true);
      }
    }
    updateHealCast(dt);
    updateInteractPrompt();
  }
  function updateInteractPrompt() {
    var el = $('interactHud'), btn = $('btnInteract');
    var text = '', btnText = '';
    if (S.player.alive && !S.drop.active && !S.inventoryOpen) {
      if (S.driving) {
        text = (isTouch() ? '' : 'F ') + 'EXIT ' + vehicleSpec(S.driving.kind).name + ' · H horn · SPACE handbrake';
        btnText = 'EXIT';
      } else {
        var loot = nearestLoot();
        var veh = nearestVehicle();
        var pos = S.player.mesh.position;
        var lootD = loot ? Math.hypot(pos.x - loot.x, pos.z - loot.z) : 1e9;
        var vehD = veh ? Math.hypot(pos.x - veh.mesh.position.x,
                                    pos.z - veh.mesh.position.z) : 1e9;
        if (loot && lootD <= vehD) {
          text = (isTouch() ? 'TAP PICK: ' : 'E ') + 'PICK UP ' + lootLabel(loot);
          btnText = 'PICK';
        } else if (veh) {
          text = (isTouch() ? 'TAP DRIVE: ' : 'F ') + 'DRIVE ' +
            vehicleSpec(veh.kind).name + ' (' + Math.ceil(veh.hp) + ' HP)';
          btnText = 'DRIVE';
        }
      }
    }
    if (el && el.textContent !== text) {
      el.textContent = text;
      el.classList.toggle('hidden', !text);
    }
    if (btn) {
      btn.classList.toggle('hidden', !btnText);
      if (btnText && btn.textContent !== btnText) btn.textContent = btnText;
    }
    var gas = $('btnGas'), brake = $('btnBrake'), horn = $('btnHorn');
    if (gas) gas.classList.toggle('hidden', !S.driving);
    if (brake) brake.classList.toggle('hidden', !S.driving);
    if (horn) horn.classList.toggle('hidden', !S.driving);
    var vh = $('vehicleHud');
    if (vh) {
      vh.classList.toggle('hidden', !S.driving);
      if (S.driving) {
        $('speedText').textContent = Math.round(Math.abs(S.driving.speed) * 3.6);
        $('vehicleHpFill').style.width =
          clamp(S.driving.hp / S.driving.maxHp * 100, 0, 100) + '%';
        var vn = $('vehicleName');
        if (vn) vn.textContent = vehicleSpec(S.driving.kind).name +
          (S.driving.passenger ? ' · 🪑 ' + S.driving.passenger.name : '');
      }
    }
  }
  function interactAction() {
    if (!S || !S.player.alive || S.drop.active || S.inventoryOpen) return;
    if (S.driving) { exitVehicle(false); return; }
    var loot = nearestLoot(), veh = nearestVehicle();
    var pos = S.player.mesh.position;
    var lootD = loot ? Math.hypot(pos.x - loot.x, pos.z - loot.z) : 1e9;
    var vehD = veh ? Math.hypot(pos.x - veh.mesh.position.x,
                                pos.z - veh.mesh.position.z) : 1e9;
    if (loot && lootD <= vehD) pickupLoot(loot);
    else if (veh) enterVehicle(veh);
  }

  function reload() {
    var w = WEAPONS[S.weapon];
    if (S.reloading || S.ammo[S.weapon] >= magSize(S.weapon) || !S.player.alive ||
        S.drop.active || S.driving || S.inventoryOpen) return;
    if (isBrMap() && S.reserve[S.weapon] <= 0) {
      banner('NO RESERVE AMMO — LOOT AN AMMO BOX', 1500);
      window.VSAudio.click(); return;
    }
    var dur = w.reload * (S.character.reload || 1) *
      (S.character.id === 'blaze' && S.abilityT > 0 ? 0.6 : 1);
    S.reloading = true; S.reloadStart = performance.now(); S.reloadDur = dur;
    window.VSAudio.reload(S.weapon); updateHUD();
    var match = S, weapon = S.weapon;
    setTimeout(function () {
      if (S !== match) return;
      var want = magSize(weapon) - S.ammo[weapon];
      if (isBrMap()) {
        var take = Math.min(want, S.reserve[weapon]);
        S.reserve[weapon] -= take; S.ammo[weapon] += take;
      } else S.ammo[weapon] = magSize(weapon);
      S.reloading = false; updateHUD();
    }, dur);
  }
  function switchWeapon(id) {
    if (!S || S.weapon === id || !WEAPONS[id] || S.switchT > 0 || S.drop.active || S.driving || S.mode === 'gungame' || S.spectating) return;
    S.weapon = id; S.reloading = false;
    S.switchDur = id === 'shotgun' ? 0.52 : id === 'dmr' ? 0.46 : id === 'sniper' ? 0.5 : 0.38;
    S.switchT = S.switchDur; S.recoil = 0.65; // raise/lower anim, can't fire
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
    if (S.character.id === 'titan' && !online) S.abilityShield = 50;
    if (S.character.id === 'nova') S.dashT = 0.30;
    if (S.character.id === 'wraith')
      burst(S.player.mesh.position.clone().setY(S.player.mesh.position.y + 1.1), 0x2ee6c8, 26);
    if (online && ['venom', 'titan', 'shadow'].indexOf(S.character.id) >= 0)
      feed('Ability is visual-only online (server owns health/damage)');
    updateHUD();
  }
  /* Phase 8 radio quick-chat */
  function showRadio(fromName, msg, mine) {
    var el = $('radioToast');
    if (el) {
      el.innerHTML = '<b>' + esc(fromName) + '</b> 📻 ' + msg.icon + ' ' + esc(msg.text);
      el.classList.remove('hidden');
      el.classList.toggle('mine', !!mine);
      clearTimeout(showRadio._t);
      showRadio._t = setTimeout(function () { el.classList.add('hidden'); }, 3200);
    }
    feed('📻 <b>' + esc(fromName) + '</b> ' + esc(msg.text));
    if (window.VSAudio.radio) window.VSAudio.radio();
  }
  function sendRadio(id) {
    if (!S || !S.running || S.paused || S.ended) return;
    var msg = radioMessage(id);
    if (!msg) return;
    var now = performance.now();
    if (now - (S.radioAt || 0) < 1200) return;
    S.radioAt = now;
    if (S.stats) S.stats.radioUsed = (S.stats.radioUsed || 0) + 1;
    toggleRadioMenu(false);
    if (S.mode === 'multiplayer') {
      if (callbacks.onRadio) callbacks.onRadio(id);
      showRadio(S.playerName, msg, true);
      return;
    }
    showRadio(S.playerName, msg, true);
    var allies = S.bots.filter(function (b) {
      return b.team === 'ally' && b.alive && !b.downed && !b.dropping;
    });
    if (!allies.length) return;
    if (id === 'enemy' || id === 'help' || id === 'revive' || id === 'go')
      S.allyBoostT = 6;
    var ally = allies[0], match = S;
    allies.forEach(function (b) {
      if (b.mesh.position.distanceTo(S.player.mesh.position) <
          ally.mesh.position.distanceTo(S.player.mesh.position)) ally = b;
    });
    setTimeout(function () {
      if (S !== match || !S.running || !ally.alive) return;
      var r = radioReply(id, ally.name);
      if (r) { showRadio(r.from, msg, false);
        feed('↩ <b>' + esc(r.from) + '</b> ' + esc(r.text)); }
    }, 650);
  }
  function receiveRadio(data) {
    if (!S || !data) return;
    var msg = radioMessage(data.radio);
    if (!msg) return;
    showRadio(data.from || data.name || 'TEAM', msg, false);
  }
  function toggleRadioMenu(force) {
    var menu = $('radioMenu');
    if (!menu) return;
    var open = force != null ? force : menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    if (open) {
      menu.innerHTML = RADIO_MESSAGES.map(function (m) {
        return '<button type="button" class="radio-opt" data-radio="' + m.id + '">' +
          m.icon + ' ' + m.text + '<small>' + m.key + '</small></button>';
      }).join('');
      menu.querySelectorAll('[data-radio]').forEach(function (btn) {
        btn.addEventListener('click', function () { sendRadio(btn.dataset.radio); });
      });
    }
  }
  function playEmote() {
    if (!S || !S.running || S.paused || !S.player.alive) return;
    S.emoteT = 2.4;
    window.VSAudio.emote();
  }
  function muzzlePos() {
    var pos = S.player.mesh.position;
    return new THREE.Vector3(pos.x + Math.sin(S.yaw) * 0.72,
      pos.y + (S.crouching ? 1.02 : 1.42), pos.z + Math.cos(S.yaw) * 0.72);
  }
  function predictedHitmarker() {
    var h = $('hitmarker');
    h.style.color = '#ffd23f'; // predicted (client) — white/red = server-confirmed
    h.classList.add('show');
    clearTimeout(h._t); h._t = setTimeout(function () { h.classList.remove('show'); }, 130);
  }
  /* Apply a resolved shot hit. zoneMult/falloff/penetration already in dmg. */
  function applyShotHit(hitInfo, dmg, headshot) {
    if (!hitInfo) return;
    S._shotHit = true;
    if (hitInfo.bot) {
      S.hits++;
      damageBot(hitInfo.bot, dmg, true, S.playerName, headshot);
    } else if (hitInfo.remote) {
      S.hits++;
      predictedHitmarker(); window.VSAudio.hit(); haptic(8);
      dmgNumber(String(Math.round(dmg)), headshot ? 'head' : '');
      if (S.mp) S.mp.sendShoot(hitInfo.claim);
    } else if (hitInfo.vehicle) {
      S.hits++;
      hitmarker(false); dmgNumber(String(Math.round(dmg)), '');
      burst(new THREE.Vector3(hitInfo.point.x, hitInfo.point.y, hitInfo.point.z), 0xffc46b, 8);
      damageVehicle(hitInfo.vehicle, dmg * 1.6, true);
    } else if (hitInfo.barrel) {
      var bar = hitInfo.barrel;
      bar.hp -= dmg; hitmarker(false); dmgNumber(String(Math.round(dmg)), '');
      burst(new THREE.Vector3(hitInfo.point.x, hitInfo.point.y, hitInfo.point.z), 0xff7a2a, 8);
      if (bar.hp <= 0 && bar.alive) {
        bar.alive = false; bar.mesh.visible = false; bar.respawnT = 22;
        explode(bar.mesh.position.clone().setY(0.8), 7.5, 95, true, S.playerName);
      }
    }
  }
  function barrelHit(origin, dir, range) {
    var best = null;
    S.barrels.forEach(function (bar) {
      if (!bar.alive) return;
      var c = bar.mesh.position;
      var hit = segmentSegment(origin,
        { x: origin.x + dir.x * range, y: origin.y + dir.y * range, z: origin.z + dir.z * range },
        { x: c.x, y: 0.1, z: c.z }, { x: c.x, y: 1.25, z: c.z });
      if (hit.dist <= 0.58) {
        var dist = hit.t1 * range;
        if (!best || dist < best.dist) best = { barrel: bar, dist: dist,
          point: { x: origin.x + dir.x * dist, y: origin.y + dir.y * dist, z: origin.z + dir.z * dist } };
      }
    });
    return best;
  }
  /* v1.6 shooting pipeline:
     1) camera-centre ray (crosshair truth) with recoil-pattern offset +
        spread/bloom cone -> target point
     2) muzzle convergence: tracer/projectile leaves the gun toward that
        exact point, so shots land on the crosshair
     3) analytic head/torso/arm/leg capsule hitboxes, obstacle occlusion,
        thin-crate penetration at reduced damage, range falloff
     4) AR/SMG hitscan instant; sniper = physical projectile (swept)
     5) online: immediate local prediction (sound/flash/recoil/tracer/
        yellow predicted hitmarker); server rewinds + confirms. */
  function shoot() {
    var now = performance.now(), w = WEAPONS[S.weapon];
    var interval = w.interval * (S.character.id === 'blaze' && S.abilityT > 0 ? 0.75 : 1);
    if (!S.player.alive || S.drop.active || S.paused || S.reloading || S.switchT > 0 || S.driving || S.inventoryOpen || S.healCast || now - S.lastShot < interval) return;
    if (S.ammo[S.weapon] <= 0) { reload(); return; }
    if (now - S.lastShot > 420) { S.shotIndex = 0; S.bloomRad = 0; } // burst reset: first-shot accuracy
    S.lastShot = now; S.ammo[S.weapon]--; S.shots++; S._shotHit = false;
    S.recoil = 1; S.emoteT = 0;
    window.VSAudio.shoot(S.weapon); haptic(S.weapon === 'sniper' || S.weapon === 'shotgun' ? 30 : S.weapon === 'dmr' ? 16 : 6);

    /* recoil pattern (learnable) + smooth recovery in update() */
    var pat = recoilOffset(w, S.shotIndex);
    var attStats = statsFor(S.weapon);
    pat = { pitch: pat.pitch * attStats.recoilMult, yaw: pat.yaw * attStats.recoilMult };
    var adsMult = aiming ? 0.72 : 1;
    S.recoilPitch = clamp(S.recoilPitch + pat.pitch * adsMult, 0, 0.17);
    S.recoilYaw = clamp(S.recoilYaw + pat.yaw * adsMult, -0.06, 0.06);
    S.pitch = clamp(S.pitch + pat.pitch * 0.22, -1.2, 1.2); // slight permanent climb
    S.shotIndex++;

    /* spread cone for THIS shot (bloom from previous shots), then bloom grows */
    var spread = spreadAngle(w, S.bloomRad, {
      ads: aiming, crouch: S.crouching, airborne: !S.grounded,
      moving: S.moveSpeedNow > 1.4, sprinting: S.sprinting,
      ability: S.character.id === 'phantom' && S.abilityT > 0 }) * attStats.spreadMult;
    S.bloomRad = Math.min(w.bloomMax, S.bloomRad + w.bloomPerShot);
    S.bloom = S.bloomRad * 900; // crosshair px (update() refines)

    /* camera-centre ray */
    camera.updateMatrixWorld();
    var camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    var right = new THREE.Vector3().crossVectors(camDir, camera.up).normalize();
    var up = new THREE.Vector3().crossVectors(right, camDir).normalize();
    var gauss = function () { return (Math.random() + Math.random() + Math.random()) / 1.5 - 1; };
    var pellets = w.pellets || 1;
    for (var pelletI = 0; pelletI < pellets; pelletI++) {
    var dir = camDir.clone()
      .addScaledVector(right, gauss() * spread)
      .addScaledVector(up, gauss() * spread).normalize();
    var origin = camera.position.clone();
    var camToPlayer = Math.max(0, origin.distanceTo(
      S.player.mesh.position.clone().setY(S.player.mesh.position.y + 1.4)) - 0.7);

    var world = rayVsWorld(origin, dir, w.range, camToPlayer);
    var fighter = null;
    S.bots.forEach(function (b) {
      if (!b.alive || b.team === 'ally' || b.dropping) return;
      var h = rayVsFighter(origin, dir, w.range, b.mesh.position, b.yaw, false, 0);
      if (h && h.dist > camToPlayer && (!fighter || h.dist < fighter.dist))
        fighter = { bot: b, dist: h.dist, zone: h.zone, mult: h.mult, point: h.point };
    });
    Object.keys(S.remotes).forEach(function (id) {
      var r = S.remotes[id];
      if (!r.alive || (S.mpMode !== 'ffa' && r.team != null && r.team === S.myTeam)) return;
      var h = rayVsFighter(origin, dir, w.range, r.mesh.position, r.mesh.rotation.y, !!(r.act & 1), 0);
      if (h && h.dist > camToPlayer && (!fighter || h.dist < fighter.dist))
        fighter = { remote: r, dist: h.dist, zone: h.zone, mult: h.mult, point: h.point };
    });
    var barrel = barrelHit(origin, dir, w.range);
    if (barrel && barrel.dist <= camToPlayer) barrel = null;
    var vehicle = S.mode === 'multiplayer' ? null : vehicleHit(origin, dir, w.range);
    if (vehicle && vehicle.dist <= camToPlayer) vehicle = null;

    var gunPos = muzzlePos();
    S.muzzle.intensity = 2.6; S.muzzle.position.copy(gunPos);
    ejectCasing(gunPos, S.yaw);
    if (S.flash) {
      S.flash.position.copy(gunPos); S.flash.visible = true;
      S.flash.material.opacity = 0.95;
      S.flash.scale.setScalar(S.weapon === 'sniper' ? 1.5 : S.weapon === 'shotgun' ? 1.35 : S.weapon === 'dmr' ? 1.1 : 0.85);
      S.flashT = 0.045;
    }

    if (w.kind === 'projectile') {
      /* target point from camera ray (nearest surface), muzzle converges */
      var tDist = Math.min(world ? world.dist : w.range,
                           fighter ? fighter.dist : w.range, w.range);
      var target = origin.clone().addScaledVector(dir, tDist);
      var vel = target.sub(gunPos).normalize().multiplyScalar(w.projectileSpeed);
      var mesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xff5a4d }));
      mesh.position.copy(gunPos); scene.add(mesh);
      S.projectiles.push({ mesh: mesh, pos: gunPos.clone(), vel: vel,
        origin: origin.clone(), dir: dir.clone(), weapon: S.weapon,
        firedAt: now, travelled: 0, claimSent: false });
      if (S.ammo[S.weapon] === 0) setTimeout(reload, 250);
      updateHUD();
      return;
    }

    /* hitscan resolution with occlusion + thin-cover penetration */
    var hitInfo = null, penFactor = 1, endPoint = null;
    var candidates = [];
    if (fighter) candidates.push(fighter);
    if (barrel) candidates.push(barrel);
    if (vehicle) candidates.push(vehicle);
    candidates.sort(function (a, b) { return a.dist - b.dist; });
    var first = candidates[0] || null;
    if (first && (!world || first.dist < world.dist)) {
      hitInfo = first;
      endPoint = new THREE.Vector3(first.point.x, first.point.y, first.point.z);
    } else if (world) {
      endPoint = new THREE.Vector3(world.point.x, world.point.y, world.point.z);
      burst(endPoint, 0xffc46b, 6);
      var o = world.obstacle;
      var thickness = (world.exitDist || world.dist) - world.dist;
      if (first && o && ['building','warehouse','ridge','rock','tree'].indexOf(o[5]) < 0 && thickness < 2.6 &&
          first.dist > world.dist && first.dist < world.dist + 14) {
        hitInfo = first; penFactor = 0.55; // through crate/wall: reduced damage
        endPoint = new THREE.Vector3(first.point.x, first.point.y, first.point.z);
        feed('Penetrated cover — reduced damage');
      }
    } else {
      endPoint = origin.clone().addScaledVector(dir, w.range);
    }
    tracer(gunPos, endPoint, 0xffd23f);
    if (hitInfo) {
      var headshot = hitInfo.zone === 'head';
      var dmg = damageAtRange(w, hitInfo.dist) * (hitInfo.mult || 1) * penFactor *
        (S.character.id === 'shadow' && S.abilityT > 0 && S.mode !== 'multiplayer' ? 1.25 : 1);
      if (hitInfo.remote) {
        hitInfo.claim = { targetId: hitInfo.remote.id, weapon: S.weapon,
          origin: [origin.x, origin.y, origin.z], dir: [dir.x, dir.y, dir.z],
          zone: hitInfo.zone, pen: penFactor < 1, shotAt: now };
      }
      applyShotHit(hitInfo, dmg, headshot);
    }
    } // pellets
    if (S.mode === 'training' && !S._shotHit) S.trainStreak = 0;
    if (S.ammo[S.weapon] === 0) setTimeout(reload, 250);
    updateHUD();
  }
  /* Sniper projectile: swept segment each tick (substepped), gravity drop. */
  function updateProjectiles(dt) {
    if (!S.projectiles || !S.projectiles.length) return;
    for (var i = S.projectiles.length - 1; i >= 0; i--) {
      var pr = S.projectiles[i], w = WEAPONS[pr.weapon];
      var steps = 3, dead = false;
      for (var st = 0; st < steps && !dead; st++) {
        var prev = pr.pos.clone();
        pr.vel.y -= w.gravity * dt / steps;
        pr.pos.addScaledVector(pr.vel, dt / steps);
        pr.travelled += prev.distanceTo(pr.pos);
        var segDir = pr.pos.clone().sub(prev);
        var segLen = segDir.length() || 0.0001; segDir.normalize();
        var world = rayVsWorld(prev, segDir, segLen, 0);
        var fighter = null;
        S.bots.forEach(function (b) {
          if (!b.alive || dead || b.team === 'ally' || b.dropping) return;
          var h = segmentVsFighter(prev, pr.pos, b.mesh.position, b.yaw, false);
          if (h && (!fighter || h.dist < fighter.dist))
            fighter = { bot: b, dist: h.dist, zone: h.zone, mult: h.mult, point: h.point };
        });
        Object.keys(S.remotes).forEach(function (id) {
          var r = S.remotes[id];
          if (!r.alive || (S.mpMode !== 'ffa' && r.team != null && r.team === S.myTeam)) return;
          var h = segmentVsFighter(prev, pr.pos, r.mesh.position, r.mesh.rotation.y, !!(r.act & 1));
          if (h && (!fighter || h.dist < fighter.dist))
            fighter = { remote: r, dist: h.dist, zone: h.zone, mult: h.mult, point: h.point };
        });
        var barrel = barrelHit(prev, segDir, segLen);
        var veh = S.mode === 'multiplayer' ? null : vehicleHit(prev, segDir, segLen);
        var first = [fighter, barrel, veh].filter(Boolean)
          .sort(function (a, b) { return a.dist - b.dist; })[0] || null;
        if (first && (!world || first.dist <= world.dist)) {
          var dmg = damageAtRange(w, pr.travelled) * (first.mult || 1);
          if (first.remote) first.claim = { targetId: first.remote.id, weapon: pr.weapon,
            origin: [pr.origin.x, pr.origin.y, pr.origin.z],
            dir: [pr.dir.x, pr.dir.y, pr.dir.z], zone: first.zone,
            pen: false, shotAt: pr.firedAt,
            travelMs: performance.now() - pr.firedAt };
          tracer(prev, new THREE.Vector3(first.point.x, first.point.y, first.point.z), 0xff5a4d);
          applyShotHit(first, dmg, first.zone === 'head');
          dead = true;
        } else if (world) {
          tracer(prev, new THREE.Vector3(world.point.x, world.point.y, world.point.z), 0xff5a4d);
          burst(new THREE.Vector3(world.point.x, world.point.y, world.point.z), 0xffc46b, 8);
          dead = true;
        }
      }
      if (!dead) {
        tracer(pr.pos.clone().addScaledVector(pr.vel, -0.012), pr.pos, 0xff5a4d);
        pr.mesh.position.copy(pr.pos);
        if (pr.travelled > w.range || pr.pos.y < -2) dead = true;
      }
      if (dead) { scene.remove(pr.mesh); S.projectiles.splice(i, 1); }
    }
  }

  /* ---------------- bot AI ---------------- */
  function botShoot(bot, targetPos, targetBot) {
    var from = bot.mesh.position.clone().add(new THREE.Vector3(0, 1.4, 0));
    var dist = from.distanceTo(targetPos);
    bot.recoil = 1;
    var hitChance = clamp(0.62 - dist * 0.008, 0.16, 0.55) * diff().hit;
    if (targetBot === null) {
      hitChance *= (S.character.stealth || 1);
      if (S.sprinting) hitChance *= 0.65;
      if (S.sliding) hitChance *= 0.6;
      if (!S.grounded) hitChance *= 0.8;
      if (S.crouching) hitChance *= 0.85;
      if (S.driving) hitChance *= clamp(1 - Math.abs(S.driving.speed) / 34, 0.3, 0.85);
      if (S.character.id === 'ghost' && S.abilityT > 0) hitChance *= 0.55;
      if (S.character.id === 'wraith' && S.abilityT > 0) hitChance *= 0.42;
    }
    var bw = WEAPONS[bot.weapon || 'ar'];
    if (bot.weapon === 'shotgun') hitChance = clamp(hitChance * (dist < 12 ? 1.5 : 0.45), 0.03, 0.8);
    if (bot.weapon === 'dmr' || bot.weapon === 'sniper') hitChance *= 0.82;
    var hit = Math.random() < hitChance;
    var to = targetPos.clone();
    if (!hit) to.add(new THREE.Vector3(rand(-2.2, 2.2), rand(-0.6, 1.4), rand(-2.2, 2.2)));
    tracer(from, to, bot.team === 'ally' ? 0x7dd7ff : 0xff7a4d);
    if (bot.weapon === 'shotgun') // pellet spread tracers
      for (var pi = 0; pi < 4; pi++)
        tracer(from, to.clone().add(new THREE.Vector3(rand(-1.4, 1.4), rand(-0.7, 0.7), rand(-1.4, 1.4))), 0xffb03d);
    if (dist < 70) window.VSAudio.enemyShoot();
    if (hit) {
      var weaponMult = bot.weapon === 'shotgun'
        ? pelletDamage('shotgun', dist, dist < 8 ? 5 : dist < 15 ? 3 : 1) / 18
        : bot.weapon === 'dmr' ? (damageAtRange('dmr', dist) / 42) * 1.9
        : bot.weapon === 'sniper' ? 2.6
        : damageAtRange(bot.weapon || 'ar', dist) / 18;
      var bdmg = (bot.damage + rand(0, 4)) * diff().dmg * weaponMult;
      if (targetBot) damageBot(targetBot, bdmg, false, bot.name);
      else damagePlayer(bdmg, bot.name, bot.mesh.position);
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
      bot.downed ? 'downed' :
      bot.reviving ? 'revive' :
      bot.dropping ? (bot.chute ? 'canopy' : 'skydive') :
      bot.airborne ? 'jump' :
      bot.movingNow ? 'run' : 'idle';
    window.VSCharacters.animate(bot.rig, {
      state: state, airborne: !!bot.airborne,
      speed: bot.movingNow ? bot.speed : 0,
      phaseAdvance: bot.movingNow ? dt * bot.speed * 2.3 : 0,
      aiming: bot.kind === 'shooter' && !bot.downed && !bot.dropping && !bot.reviving, recoil: bot.recoil + bot.flinch * 0.4,
      zombie: bot.kind === 'zombie'
    }, dt);
  }
  function updateBot(bot, dt) {
    bot.movingNow = false;
    if (!bot.alive) {
      animateBot(bot, dt);
      if ((S.mode === 'tdm' || S.mode === 'gungame') && bot.respawnTimer > 0) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          var sp = S.mode === 'gungame'
            ? SPAWNS[Math.floor(rand(0, SPAWNS.length))]
            : bot.team === 'ally' ? SPAWNS[Math.floor(rand(0, 4))] : SPAWNS[4 + Math.floor(rand(0, 4))];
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
    /* parachute drop: steer to landing spot, canopy under 34m */
    if (bot.dropping) {
      var ddx = bot.landX - pos.x, ddz = bot.landZ - pos.z;
      var dd = Math.hypot(ddx, ddz) || 0.001;
      bot.yaw = Math.atan2(ddx, ddz); bot.mesh.rotation.y = bot.yaw;
      if (!bot.chute && pos.y < 42) { bot.chute = true; if (bot.canopy) bot.canopy.visible = true; }
      var fall = bot.chute ? 5.6 : 17;
      var steer = bot.chute ? 6.5 : 10;
      pos.x += (ddx / dd) * Math.min(steer, dd * 0.55) * dt;
      pos.z += (ddz / dd) * Math.min(steer, dd * 0.55) * dt;
      pos.y -= fall * dt;
      collide(pos, 0.5, pos.y);
      var lgh = groundHeightAt(pos.x, pos.z);
      if (pos.y <= lgh) {
        pos.y = lgh; bot.dropping = false; bot.chute = false;
        if (bot.canopy) bot.canopy.visible = false;
        burst(pos.clone().setY(pos.y + 0.15), 0x9a8a76, 8);
      }
      bot.movingNow = true; animateBot(bot, dt); return;
    }
    /* downed: bleed out unless a teammate revives */
    if (bot.downed) {
      bot.bleedT -= dt; bot.movingNow = false;
      if (bot.bleedT <= 0) { killBot(bot, false, 'BLEED OUT'); return; }
      animateBot(bot, dt); return;
    }
    /* buggy passenger: rides, aims + shoots from the seat, no walking */
    if (bot.passengerIn) {
      var pv = bot.passengerIn;
      if (!pv.alive || S.driving !== pv) exitPassenger(pv, true);
      else {
        seatPassenger(pv);
        var pTarget = null, pBest = 52;
        S.bots.forEach(function (b) {
          if (b.alive && !b.downed && !b.dropping && b.teamId !== bot.teamId) {
            var d = pos.distanceTo(b.mesh.position);
            if (d < pBest) { pBest = d; pTarget = b; }
          }
        });
        bot.shootTimer -= dt;
        if (pTarget) {
          bot.yaw = Math.atan2(pTarget.mesh.position.x - pos.x,
                               pTarget.mesh.position.z - pos.z);
          bot.mesh.rotation.y = bot.yaw;
          if (bot.shootTimer <= 0 &&
              !losBlocked(pos.x, pos.z, pTarget.mesh.position.x, pTarget.mesh.position.z)) {
            botShoot(bot, pTarget.mesh.position.clone()
              .setY(pTarget.mesh.position.y + 1.2), pTarget);
            bot.shootTimer = rand(0.55, 1.0);
          }
        }
        bot.movingNow = false; bot.shootAnimT = Math.max(0, (bot.shootAnimT || 0) - dt);
        animateBot(bot, dt); return;
      }
    }
    /* revive a downed teammate (player included) before fighting */
    var rescue = null, rescueDist = 1e9, rescuePlayer = false;
    if (S.mode === 'br') {
      if (bot.teamId === 0 && S.player.downed) {
        rescueDist = pos.distanceTo(S.player.mesh.position); rescuePlayer = true;
      }
      S.bots.forEach(function (b) {
        if (b !== bot && b.alive && b.downed && b.teamId === bot.teamId) {
          var rd = pos.distanceTo(b.mesh.position);
          if (rd < rescueDist) { rescueDist = rd; rescue = b; rescuePlayer = false; }
        }
      });
    }
    if (rescue || rescuePlayer) {
      var rp = rescuePlayer ? S.player.mesh.position : rescue.mesh.position;
      var rdx = rp.x - pos.x, rdz = rp.z - pos.z, rd2 = Math.hypot(rdx, rdz) || 0.001;
      bot.yaw = Math.atan2(rdx, rdz); bot.mesh.rotation.y = bot.yaw;
      if (rd2 > 2.1) {
        bot.reviving = null;
        pos.x += rdx / rd2 * bot.speed * 1.18 * dt;
        pos.z += rdz / rd2 * bot.speed * 1.18 * dt;
        collide(pos, 0.5, pos.y); bot.movingNow = true;
      } else {
        bot.reviving = rescuePlayer ? 'player' : rescue;
        bot.reviveT += dt; bot.movingNow = false;
        if (bot.reviveT >= 3) {
          bot.reviveT = 0; bot.reviving = null;
          if (rescuePlayer) revivePlayer(bot.name); else reviveBot(rescue, bot.name);
        }
      }
      animateBot(bot, dt); return;
    }
    bot.reviving = null; bot.reviveT = 0;
    // choose target: nearest living opponent from another team
    var targetPos = null, targetBot = null, best = 1e9;
    if (bot.teamId !== 0 && (S.player.alive || S.player.downed)) {
      targetPos = S.player.mesh.position.clone().setY(S.player.mesh.position.y + 1.2);
      best = pos.distanceTo(S.player.mesh.position);
    }
    S.bots.forEach(function (b) {
      if (b.alive && b !== bot && !b.dropping && b.teamId !== bot.teamId &&
          (S.mode === 'br' || S.mode === 'gungame' || b.team !== bot.team)) {
        var d = pos.distanceTo(b.mesh.position);
        if (d < best) { best = d; targetBot = b;
          targetPos = b.mesh.position.clone().setY(b.mesh.position.y + 1.2); }
      }
    });
    if (!targetPos) {
      if (bot.team === 'ally' && S.player.alive) {
        targetPos = S.player.mesh.position.clone().setY(1.2); best = pos.distanceTo(S.player.mesh.position);
      } else { animateBot(bot, dt); return; }
    }
    var dx = targetPos.x - pos.x, dz = targetPos.z - pos.z;
    var dist = Math.hypot(dx, dz) || 0.001;
    bot.yaw = Math.atan2(dx, dz);
    bot.mesh.rotation.y = bot.yaw;

    // movement goal
    var goalX = targetPos.x, goalZ = targetPos.z;
    var followPlayer = false;
    if (bot.team === 'ally' && S.mode === 'br') {
      var pd0 = pos.distanceTo(S.player.mesh.position);
      var foeNear = targetBot && best < 42;
      if (!foeNear || pd0 > 26) {
        followPlayer = true;
        var slot = S.bots.filter(function (b) { return b.team === 'ally'; }).indexOf(bot);
        var ang = S.yaw + Math.PI + (slot - 1) * 0.75;
        goalX = S.player.mesh.position.x + Math.sin(ang) * 4.2;
        goalZ = S.player.mesh.position.z + Math.cos(ang) * 4.2;
      }
    }
    if (S.mode === 'br') {
      var zd = Math.hypot(pos.x - S.zone.x, pos.z - S.zone.z);
      if (zd > S.zone.radius - 4) { goalX = S.zone.x; goalZ = S.zone.z; }
      // zone damage
      if (zd > S.zone.radius) {
        bot.zoneTick = (bot.zoneTick || 0) + dt;
        if (bot.zoneTick > 1) { bot.zoneTick = 0; damageBot(bot, zonePhase(S.zone.radius).damage, false, 'THE ZONE'); if (!bot.alive) return; }
      }
    }
    var desired = bot.kind === 'zombie' ? 1.35 : bot.weapon === 'shotgun' ? 7 : bot.weapon === 'smg' ? 12 : bot.weapon === 'dmr' ? 26 : bot.weapon === 'sniper' ? 34 : 16;
    var moveX = 0, moveZ = 0;
    var gdx = goalX - pos.x, gdz = goalZ - pos.z, gd = Math.hypot(gdx, gdz) || 0.001;
    if (followPlayer || bot.kind === 'zombie' || dist > desired + 3 || (S.mode === 'br' && goalX === S.zone.x)) {
      moveX = gdx / gd; moveZ = gdz / gd;
    } else if (dist < desired - 6 && bot.kind !== 'zombie') {
      moveX = -dx / dist; moveZ = -dz / dist;
    }
    bot.strafeTimer -= dt;
    if (bot.strafeTimer <= 0) { bot.strafeTimer = rand(0.8, 2.2); bot.strafeDir *= -1; }
    if (bot.kind !== 'zombie' && dist < 34) {
      var sf = diff().strafe;
      moveX += (dz / dist) * bot.strafeDir * sf;
      moveZ += (-dx / dist) * bot.strafeDir * sf;
    }
    /* bots occasionally jump while fighting (harder = more often) */
    if (bot.kind !== 'zombie') {
      bot.jumpTimer -= dt;
      if (bot.jumpTimer <= 0 && !bot.airborne && dist < 26) {
        bot.jumpTimer = rand(3, 8) / (S.settings.difficulty === 'hard' ? 1.7 : 1);
        bot.vy = 8.4; bot.airborne = true;
      }
    }
    if (bot.airborne) {
      bot.vy -= 22 * dt; pos.y += bot.vy * dt;
      var bgh = groundHeightAt(pos.x, pos.z);
      if (pos.y <= bgh) { pos.y = bgh; bot.vy = 0; bot.airborne = false; }
    } else {
      var ghNow = groundHeightAt(pos.x, pos.z);
      if (pos.y > ghNow + 0.02) { bot.airborne = true; bot.vy = 0; }
      else pos.y = ghNow;
    }
    var ml = Math.hypot(moveX, moveZ);
    if (ml > 0.05) {
      var catchUp = 1;
      if (bot.team === 'ally') {
        var pdAlly = pos.distanceTo(S.player.mesh.position);
        if (pdAlly > 62 && !bot.dropping && S.mode === 'br' && !S.spectating && S.player.alive) {
          pos.x = clamp(S.player.mesh.position.x + rand(-5, 5), -ARENA + 2, ARENA - 2);
          pos.z = clamp(S.player.mesh.position.z + rand(-5, 5), -ARENA + 2, ARENA - 2);
          collide(pos, 0.5, pos.y);
        } else if (pdAlly > 24) catchUp = S.allyBoostT > 0 ? 2.3 : 1.85; // sprint to regroup
      }
      pos.x += (moveX / ml) * bot.speed * catchUp * dt;
      pos.z += (moveZ / ml) * bot.speed * catchUp * dt;
      collide(pos, 0.5, pos.y);
      bot.movingNow = true;
    }

    // attack
    if (bot.kind === 'zombie') {
      bot.meleeTimer -= dt;
      if (dist < 1.9 && bot.meleeTimer <= 0) {
        bot.meleeTimer = 0.85;
        window.VSAudio.zombie();
        if (targetBot) damageBot(targetBot, bot.damage, false, 'ZOMBIE');
        else damagePlayer(bot.damage * diff().dmg, 'ZOMBIE', bot.mesh.position);
      }
    } else {
      var losRange = bot.weapon === 'dmr' || bot.weapon === 'sniper' ? 78 : bot.weapon === 'shotgun' ? 30 : 52;
      var los = !followPlayer && dist < losRange && !losBlocked(pos.x, pos.z, targetPos.x, targetPos.z) && (bot.team !== 'ally' || !!targetBot);
      if (los && !bot.hadLos) bot.reactT = diff().react * rand(0.75, 1.3); // reaction time
      bot.hadLos = los;
      if (bot.reactT > 0) bot.reactT -= dt;
      bot.shootTimer -= dt;
      if (bot.shootTimer <= 0 && bot.reactT <= 0) {
        if (los) {
          botShoot(bot, targetPos, targetBot);
          if (bot.weapon === 'shotgun') { bot.burstLeft = 0; bot.shootTimer = rand(0.95, 1.5); }
          else if (bot.weapon === 'dmr') { bot.burstLeft = 0; bot.shootTimer = rand(0.75, 1.25); }
          else if (bot.weapon === 'sniper') { bot.burstLeft = 0; bot.shootTimer = rand(1.6, 2.4); }
          else if (bot.burstLeft > 0) { bot.burstLeft--; bot.shootTimer = bot.weapon === 'smg' ? 0.09 : 0.14; }
          else {
            bot.burstLeft = diff().burst - 1;
            bot.shootTimer = rand(diff().burstGap[0], diff().burstGap[1]) *
              (S.mode === 'br' ? 1.15 : 1);
          }
        } else bot.shootTimer = 0.25;
      }
      /* telegraphed frag grenades (Normal/Hard, not at point blank) */
      bot.grenadeCd -= dt;
      if (bot.grenadeCd <= 0) {
        bot.grenadeCd = rand(9, 16);
        if (bot.team === 'enemy' && !targetBot && dist > 11 && dist < 27 && los &&
            Math.random() < diff().grenade)
          throwGrenade(bot);
      }
    }
    animateBot(bot, dt);
  }

  /* ---------------- match flow ---------------- */
  function endMatch(won, subtitle) {
    if (!S || S.ended) return;
    S.ended = true; S.running = false; S.spectating = false;
    if (S.killcam) S.killcam.active = false;
    var specEl = $('spectateHud'); if (specEl) specEl.classList.add('hidden');
    S.endWon = won; S.endT = 0;
    if (S.driving) exitVehicle(true);
    if (S.inventoryOpen) toggleInventory(false);
    if (window.VSAudio.engine) window.VSAudio.engine(0);
    if (window.VSAudio.rain) window.VSAudio.rain(0);
    if (S.player.mesh) S.player.mesh.visible = true;
    firing = false;
    if (document.pointerLockElement) document.exitPointerLock();
    if (won) window.VSAudio.win(); else window.VSAudio.lose();
    var mins = Math.max(0, Math.round((performance.now() - S.startedAt) / 1000));
    var coins = S.kills * 15 + (won ? 100 : 30) +
      (S.mode === 'training' ? Math.floor(S.score / 20) : 0);
    var placement = S.placement || null;
    if (isOnlineBr() && won) placement = 1;
    if (S.mode === 'br') {
      if (won) placement = 1;
      else {
        var enemyTeams = {};
        S.bots.forEach(function (b) { if (b.alive && b.teamId !== 0) enemyTeams[b.teamId] = 1; });
        placement = Object.keys(enemyTeams).length + 1;
      }
    }
    var result = {
      mode: S.mode, won: won, kills: S.kills, deaths: S.deaths, coins: coins,
      placement: placement, onlineMode: S.mpMode || null,
      team: (S.myTeam != null ? S.myTeam : null),
      score: S.mode === 'training' ? S.score : S.kills * 100 + (won ? 300 : 0),
      accuracy: S.shots ? Math.round(S.hits / S.shots * 100) : 0,
      wave: S.wave, seconds: mins,
      headshots: S.stats ? S.stats.headshots : 0,
      revives: S.stats ? S.stats.revives : 0,
      lootPickups: S.stats ? S.stats.lootPickups : 0,
      vehicleDistance: S.stats ? Math.round(S.stats.vehicleDistance) : 0,
      damageDealt: S.stats ? Math.round(S.stats.damageDealt) : 0,
      ggLevel: S.ggLevel || 0, trainBestStreak: S.trainBestStreak || 0,
      radioUsed: S.stats ? (S.stats.radioUsed || 0) : 0,
      trainGrade: S.mode === 'training'
        ? trainingGrade(S.score, S.shots ? Math.round(S.hits / S.shots * 100) : 0) : null,
      weather: S.weather || 'clear',
      dayPhase: S.skyNow ? S.skyNow.phase : 'DAY'
    };
    /* MVP: player entry uses real shots/hits; bots/remotes tracked live */
    var meEntry = mvpEntry(S.playerName);
    meEntry.kills = Math.max(meEntry.kills, S.kills);
    meEntry.shots = S.shots; meEntry.hits = S.hits;
    meEntry.revives = Math.max(meEntry.revives, result.revives);
    result.mvp = pickMvp(Object.keys(S.mvpStats || {}).map(function (k) { return S.mvpStats[k]; }));
    var t = $('endTitle');
    t.textContent = S.mode === 'training' ? '🎯 AIM TRAINER COMPLETE' : S.mode === 'gungame' ? (won ? '🔫 GUN GAME CHAMPION' : 'DEFEAT') : (won ? '🏆 VICTORY' : 'DEFEAT');
    t.className = won ? 'win' : 'lose';
    $('endSubtitle').textContent = subtitle || '';
    $('endStats').innerHTML =
      [['KILLS', result.kills], ['DEATHS', result.deaths],
       ['SCORE', result.score], ['ACCURACY', result.accuracy + '%'],
       ['TIME', mins + 's'], ['XP EARNED', '+' + (result.kills * 25 + (won ? 100 : 30))],
       ['COINS 🪙', '+' + coins]]
      .map(function (s) { return '<div class="stat-box"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>'; }).join('') +
      (result.mvp ? '<div class="stat-box mvp-box"><b>👑 ' + esc(result.mvp.name) + '</b>' +
        '<span>MATCH MVP · ' + result.mvp.kills + ' KILLS · ' + result.mvp.damage + ' DMG' +
        (result.mvp.accuracy ? ' · ' + result.mvp.accuracy + '% ACC' : '') +
        (result.mvp.revives ? ' · ' + result.mvp.revives + ' REVIVES' : '') + '</span></div>' : '') +
      (S.mode === 'training' ? '<div class="stat-box mvp-box"><b>' + esc(result.trainGrade || '') +
        '</b><span>AIM GRADE · BEST STREAK x' + result.trainBestStreak + '</span></div>' : '') +
      (S.mode === 'gungame' ? '<div class="stat-box mvp-box"><b>' + (result.ggLevel + 1) + ' / 5</b>' +
        '<span>WEAPONS CLEARED · ' + WEAPONS[gunGameWeapon(result.ggLevel)].name + '</span></div>' : '') +
      '<div class="stat-box"><b>' + result.damageDealt + '</b><span>DAMAGE DEALT</span></div>' +
      '<div class="stat-box"><b>' + result.headshots + '</b><span>HEADSHOT KILLS</span></div>';
    var isMp = S.mode === 'multiplayer';
    $('rematchBtn').classList.toggle('hidden', !isMp);
    $('againBtn').classList.toggle('hidden', isMp);
    $('rematchStatus').classList.add('hidden');
    $('rematchBtn').disabled = false;
    $('rematchBtn').textContent = '⚔ REMATCH';
    $('endScreen').classList.remove('hidden');
    if (callbacks.onEnd) callbacks.onEnd(result);
  }

  function makeZoneWall() {
    var wall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 26, 48, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xe10600, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    wall.position.y = 13; scene.add(wall); S.zoneWall = wall;
    syncZoneWall();
  }
  function syncZoneWall() {
    if (!S || !S.zoneWall || !S.zone) return;
    S.zoneWall.scale.set(S.zone.radius, 1, S.zone.radius);
    S.zoneWall.position.x = S.zone.x; S.zoneWall.position.z = S.zone.z;
  }
  function setupMode() {
    var mode = S.mode, i;
    if (mode === 'br') {
      var plan = brTeamPlan(S.brTeam);
      var nameI = 0;
      var dropSpot = function (cx, cz) {
        return [clamp(cx + rand(-7, 7), -ARENA + 3, ARENA - 3),
                clamp(cz + rand(-7, 7), -ARENA + 3, ARENA - 3)];
      };
      // AI teammates drop near the player
      for (i = 0; i < plan.allies; i++) {
        var asp = dropSpot(S.player.mesh.position.x, S.player.mesh.position.z);
        makeBot({ name: 'ALLY-' + BOT_NAMES[nameI++], team: 'ally', teamId: 0, kind: 'shooter',
          custom: { outfit: 'stealth', weaponSkin: 'frost' },
          speed: rand(4.0, 4.7), damage: 7,
          x: asp[0] + rand(-8, 8), z: asp[1] + rand(-8, 8), y: rand(108, 124),
          landX: asp[0], landZ: asp[1], dropping: true });
      }
      // enemy teams scattered across the districts (away from player)
      var farSpawns = BR_SPAWNS.filter(function (sp) {
        return Math.hypot(sp[0] - S.player.mesh.position.x,
                          sp[1] - S.player.mesh.position.z) > 38;
      });
      for (var t = 0; t < plan.enemyTeams; t++) {
        var base = farSpawns[t % farSpawns.length] || BR_SPAWNS[(t + 1) % BR_SPAWNS.length];
        for (var m = 0; m < plan.teamSize; m++) {
          var esp = dropSpot(base[0], base[1]);
          makeBot({ name: BOT_NAMES[nameI++ % BOT_NAMES.length], team: 'enemy',
            teamId: t + 1, kind: 'shooter',
            speed: rand(3.5, 4.5), damage: 6.5,
            x: esp[0] + rand(-9, 9), z: esp[1] + rand(-9, 9), y: rand(104, 128),
            landX: esp[0], landZ: esp[1], dropping: true });
        }
      }
      S.zone = { x: 0, z: 0, radius: 92, target: 92, timer: 24, phase: 1 };
      makeZoneWall();
      banner('🪂 BATTLE ROYALE ' + plan.kind.toUpperCase() + ' — 5 DISTRICTS, DROP!', 2600);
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
      banner('🎯 AIM TRAINER — 60s · headshots + streaks = big score', 2600);
    } else if (mode === 'gungame') {
      for (i = 0; i < 7; i++) {
        var ggBot = makeBot({ name: BOT_NAMES[i % BOT_NAMES.length], team: 'enemy',
          teamId: i + 1, kind: 'shooter', weapon: gunGameWeapon(0),
          custom: { outfit: 'crimson', weaponSkin: 'crimson' },
          speed: rand(3.6, 4.5), damage: 6.5,
          x: SPAWNS[(i + 1) % SPAWNS.length][0], z: SPAWNS[(i + 1) % SPAWNS.length][1] });
        ggBot.ggLevel = 0; ggBot.ggKills = 0;
      }
      banner('🔫 GUN GAME — every kill = next weapon. Clear all 5 to win!', 2800);
    } else if (mode === 'multiplayer') {
      if (isOnlineBr()) {
        makeZoneWall();
        banner('🪂 ONLINE BR ' + (S.mpMode === 'brduo' ? 'DUO' : 'SOLO') +
          ' — server zone, no respawns, last ' +
          (S.mpMode === 'brduo' ? 'team' : 'player') + ' wins!', 3000);
      } else banner(S.mpMode === 'duo' ? 'DUO 2v2 — FIRST TEAM TO 10'
        : S.mpMode === 'squad' ? 'SQUAD 4v4 — FIRST TEAM TO 10'
        : 'ONLINE FFA — FIRST TO 10 KILLS', 2400);
    }
  }

  function disposeScene() {
    if (!scene) return;
    scene.traverse(function (o) {
      if (o.geometry && o.geometry.dispose) o.geometry.dispose();
      var mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      mats.forEach(function (m) {
        if (m.map && m.map !== _glowTex && m.map.dispose) m.map.dispose();
        if (m.dispose) m.dispose();
      });
    });
    scene = null; tracerPool = []; // pooled lines belonged to old scene
  }
  function start(mode, opts) {
    stopLoop(); disposeScene(); // free GPU buffers from previous match
    setArenaForMode(mode, opts.mpMode); // BR + Online BR get the big map
    var character = opts.character;
    S = {
      mode: mode, brTeam: opts.brTeam || 'solo', running: true, paused: false, ended: false,
      mpMode: opts.mpMode || 'ffa', myTeam: (opts.myTeam != null ? opts.myTeam : null),
      teamScores: opts.teamScores ? opts.teamScores.slice() : [0, 0],
      drop: { active: false, chute: false, vy: 0, vx: 0, vz: 0, flare: false }, reviveHold: false,
      settings: opts.settings, playerName: opts.playerName || 'PLAYER',
      mp: opts.mp || null, bots: [], remotes: {}, effects: [],
      weapon: mode === 'gungame' ? gunGameWeapon(0) : (opts.startWeapon || 'ar'),
      ggLevel: 0, trainStreak: 0, trainBestStreak: 0,
      spectating: false, spectateName: null, killcam: null, killcamBuffer: [],
      ammo: { ar: WEAPONS.ar.mag, smg: WEAPONS.smg.mag, sniper: WEAPONS.sniper.mag,
              shotgun: WEAPONS.shotgun.mag, dmr: WEAPONS.dmr.mag },
      reloading: false, lastShot: 0, shots: 0, hits: 0,
      kills: 0, deaths: 0, score: 0, teamScore: 0, enemyScore: 0,
      wave: 1, waveTimer: 0, timeLeft: 0, respawnTimer: 0,
      yaw: Math.PI, pitch: 0, vy: 0, grounded: true, sprinting: false,
      placement: null, radioReply: null, radioAt: 0, allyBoostT: 0,
      spectateRemoteId: null,
      walkPhase: 0, stepTimer: 0,
      zone: opts.zone ? { x: opts.zone.x || 0, z: opts.zone.z || 0,
        radius: opts.zone.radius || 92, target: opts.zone.target || 92,
        timer: opts.zone.timer, phase: opts.zone.phase || 1, dps: opts.zone.dps || 0 }
        : { x: 0, z: 0, radius: 92, target: 92, timer: 24, phase: 1 },
      switchDur: 0.38,
      startedAt: performance.now(), stateTimer: 0, minimapTimer: 0,
      character: character,
      customization: window.VSCharacters.normalizeCustom(opts.customization),
      crouching: false, crouchToggle: false, recoil: 0, reloadStart: 0, reloadDur: 1,
      abilityCd: 0, abilityT: 0, scanT: 0, healT: 0, shield: 0, dashT: 0,
      emoteT: 0, playerDeadT: 0, endWon: false, endT: 0, moveSpeedNow: 0,
      vel: null, coyoteT: 0, jumpBufferT: 0, jumpHeld: false, landDip: 0,
      bobPhase: 0, sliding: false, slideT: 0, slideCd: 0, prevCrouch: false,
      recoilPitch: 0, recoilYaw: 0, bloom: 0, bloomRad: 0, shotIndex: 0, projectiles: [], switchT: 0, adsAmt: 0, shake: 0,
      grenades: 2, grenadeProjectiles: [], barrels: [], pickups: [], casings: [],
      /* Phase 2 in-match inventory / loot / vehicle state */
      inventory: { medkit: 0, bandage: 1, shield: 0 },
      reserve: { ar: 90, smg: 120, sniper: 15, shotgun: 24, dmr: 40 },
      attachments: { ar: {}, smg: {}, sniper: {}, shotgun: {}, dmr: {} },
      gear: { helmet: 0, vest: 0 },
      loot: [], vehicles: [], driving: null, airdrop: null, airdropT: 42,
      healCast: null, inventoryOpen: false, suppressPause: false,
      touchDrive: { gas: false, brake: false, handbrake: false },
      abilityShield: 0,
      stats: { headshots: 0, revives: 0, lootPickups: 0, vehicleDistance: 0, damageDealt: 0, radioUsed: 0 },
      mvpStats: {}, weather: 'clear', dayT: 0.10, dayCycleOn: false, skyNow: null,
      lastHurtAt: 0, fpsEma: 60, frameMsEma: 16.7, fpsT: 0, qualT: 0, qualStep: 0, flashT: 0,
      frameSamples: [], perf: null,
      dynScale: 1, lastFrameAt: 0, frameAcc: 0,
      player: { downed: false, bleedT: 0, reviveT: 0, hp: mode === 'multiplayer' ? 100 : character.hp,
                maxHp: mode === 'multiplayer' ? 100 : character.hp, alive: true,
                speed: 6.2 * character.speed, mesh: null, rig: null }
    };
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ canvas: $('gameCanvas'),
        antialias: !isTouch(), powerPreference: 'high-performance',
        stencil: false, depth: true });
    }
    /* v1.7 graphics: Auto starts LOW-MEDIUM on touch (DPR 1.0) and
       dynamic resolution scales 0.6-1.0 by frame time to hold FPS. */
    var gfx = S.settings.graphics || 'auto';
    S.gfx = gfx;
    S.perf = perfProfile(S.settings, isTouch());
    renderer.shadowMap.enabled = S.perf.shadowSize > 0;
    renderer.shadowMap.type = S.perf.hd > 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (THREE.ACESFilmicToneMapping != null) {
      renderer.toneMapping = S.perf.hd > 0 ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      renderer.toneMappingExposure = 1.06;
    }
    var dprCap = S.perf.dprCap;
    var resScale = clamp(S.settings.resolution || 100, 50, 100) / 100;
    S.basePixelRatio = Math.min(window.devicePixelRatio || 1, dprCap) * resScale;
    S.dynScale = 1;
    renderer.setPixelRatio(S.basePixelRatio);
    S.vel = new THREE.Vector3();
    resize();
    camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, S.perf.far + 90);
    buildWorld(mode);

    charCycle = [];
    var rig = makeRig(character.id, S.customization, S.weapon);
    var mesh = rig.group;
    var spawn = mode === 'multiplayer' && opts.spawn ? opts.spawn :
      mode === 'br' ? BR_SPAWNS[Math.floor(Math.random() * BR_SPAWNS.length)] : SPAWNS[0];
    mesh.position.set(spawn[0], opts.spawnY || 0, spawn[1]);
    mesh.add(textSprite(S.playerName, opts.clanColor || '#ffffff'));
    scene.add(mesh);
    S.player.mesh = mesh; S.player.rig = rig;
    S.player.canopy = makeCanopy(0xe10600); mesh.add(S.player.canopy);
    if (mode === 'br' || isOnlineBr()) {
      if (mode === 'br') mesh.position.y = 120; // higher drop, big map
      else if (!mesh.position.y) mesh.position.y = 100; // server parachute spawn
      S.drop.active = true; S.drop.chute = false; S.drop.vy = -6;
      S.grounded = false; S.pitch = -0.28;
    }
    S.yaw = Math.atan2(-spawn[0], -spawn[1]); // face arena centre
    S.muzzle = new THREE.PointLight(0xffa03d, 0, 14); scene.add(S.muzzle);
    S.flash = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffc46b,
      map: S.perf.hd > 0 ? glowTexture() : null,
      blending: S.perf.hd > 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
      transparent: true, opacity: 0, depthWrite: false }));
    S.flash.scale.setScalar(S.perf.hd > 1 ? 1.25 : S.perf.hd > 0 ? 1.05 : 0.85); S.flash.visible = false; scene.add(S.flash);
    spawnBarrelsAndPickups();
    spawnVehicles();
    spawnLoot();
    initWeather();
    calibrateGyro();
    buildCompass(); updateCompass();
    var fc = $('fpsCounter');
    /* FPS meter defaults ON for touch so players can see smoothness */
    if (fc) fc.classList.toggle('hidden',
      !(S.settings.showFps || (isTouch() && S.settings.showFps !== false)));
    var bg = $('btnGrenade');
    if (bg) bg.style.display = mode === 'multiplayer' ? 'none' : '';

    setupMode();
    if (opts.remotes) opts.remotes.forEach(function (r) { addRemote(r); });

    $('hudMode').textContent = opts.modeLabel || mode.toUpperCase();
    $('hudName').textContent = S.playerName;
    $('weaponSlots').innerHTML = WEAPON_ORDER.map(function (id, i) {
      return '<span>' + (i + 1) + ' ' + WEAPONS[id].name.replace('VOID-', '') + '</span>';
    }).join('');
    $('killFeed').innerHTML = '';
    var dh = $('dropHud'); if (dh) dh.classList.toggle('hidden', !isBrMap());
    var db = $('btnDeploy'); if (db) db.classList.toggle('hidden', !isBrMap());
    var sh = $('squadHud'); if (sh) sh.classList.add('hidden');
    var rh = $('reviveHud'); if (rh) rh.classList.add('hidden');
    ['interactHud','vehicleHud','castHud','inventoryMenu','spectateHud'].forEach(function (id) {
      var e = $(id); if (e) e.classList.add('hidden');
    });
    if (window.VSAudio.engine) window.VSAudio.engine(0);
    $('endScreen').classList.add('hidden');
    $('pauseMenu').classList.add('hidden');
    updateHUD(true); drawMinimap();
    clock = new THREE.Clock();
    loop();
  }

  function addRemote(r) {
    if (!S || S.remotes[r.id]) return;
    var rig = makeRig(r.character || 'raven', r.custom, 'ar'); tagDetailMeshes(rig);
    var mesh = rig.group;
    mesh.position.set(r.x || 0, r.y || 0, r.z || 0);
    var hitbox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.95),
      new THREE.MeshBasicMaterial({ visible: false }));
    hitbox.position.y = 1.02; hitbox.userData.remoteId = r.id; mesh.add(hitbox);
    var hb = healthBarSprite(); mesh.add(hb.bg); mesh.add(hb.fg);
    var teammate = S.mpMode && S.mpMode !== 'ffa' && r.team != null && r.team === S.myTeam;
    var enemyTeam = S.mpMode && S.mpMode !== 'ffa' && r.team != null && r.team !== S.myTeam;
    mesh.add(textSprite((teammate ? '◆ ' : '') + (r.name || 'PLAYER'),
      teammate ? '#5ee07a' : enemyTeam ? '#ff6b61' : '#ffd23f'));
    var canopy = makeCanopy(0xe10600); canopy.visible = false; mesh.add(canopy);
    scene.add(mesh);
    S.remotes[r.id] = { id: r.id, name: r.name, team: (r.team != null ? r.team : null),
      mesh: mesh, rig: rig, hitbox: hitbox, hb: hb, canopy: canopy,
      hp: r.hp != null ? r.hp : 100, alive: r.alive !== false, act: r.act || 0,
      recoil: 0, deadT: 0, buffer: [{ t: performance.now(), x: r.x || 0, y: r.y || 0, z: r.z || 0, ry: r.ry || 0, act: r.act || 0 }],
      target: { x: r.x || 0, y: r.y || 0, z: r.z || 0, ry: r.ry || 0 }, walkPhase: 0 };
  }

  /* ---------------- main loop ---------------- */
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!S || !scene) return;
    var rawDt = clock.getDelta();
    /* FPS target cap (30/60/120): accumulate so physics dt stays true */
    var target = S.settings.fpsTarget || 60;
    S.frameAcc += rawDt;
    if (target < 120 && S.frameAcc < 1 / target - 0.0015) return;
    var dt = Math.min(S.frameAcc, 0.05);
    if (S.frameSamples) { S.frameSamples.push(S.frameAcc * 1000);
      if (S.frameSamples.length > 90) S.frameSamples.shift(); }
    S.frameAcc = 0;
    if (dt > 0) S.frameMsEma += (dt * 1000 - S.frameMsEma) * 0.06;
    if (S.running && !S.paused && !S.inventoryOpen) update(dt);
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
    if (S.killcam && S.killcam.active) { updateKillcam(dt); return; }
    recordKillcamSample();
    // movement input
    var fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joyVec.y;
    var strafe = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joyVec.x;
    // ability / emote timers
    if (S.abilityCd > 0) S.abilityCd = Math.max(0, S.abilityCd - dt);
    if (S.abilityT > 0) S.abilityT = Math.max(0, S.abilityT - dt);
    if (S.scanT > 0) S.scanT = Math.max(0, S.scanT - dt);
    if (S.allyBoostT > 0) S.allyBoostT -= dt;
    if (S.emoteT > 0) S.emoteT = Math.max(0, S.emoteT - dt);
    if (S.healT > 0 && p.alive) {
      S.healT = Math.max(0, S.healT - dt);
      p.hp = Math.min(p.maxHp, p.hp + 6 * dt); // 30 HP over 5s
    }
    if (S.character.id === 'titan' && S.abilityT <= 0) S.abilityShield = 0;
    /* ---- v1.5 movement: accel/friction, slide, coyote+buffer jump ---- */
    if (S.switchT > 0) S.switchT = Math.max(0, S.switchT - dt);
    if (S.slideCd > 0) S.slideCd -= dt;
    if (S.driving) {
      updateDriving(dt, fwd, strafe);
      fwd = 0; strafe = 0; // on-foot movement is parked while driving
    }
    var crouchInput = !S.driving &&
      !!(S.crouchToggle || keys.ControlLeft || keys.ControlRight);
    var joyMag = Math.hypot(joyVec.x, joyVec.y);
    var wantSprint = (!!(keys.ShiftLeft || keys.ShiftRight) || joyMag > 0.93) &&
      fwd > 0.25 && !aiming;
    /* crouch-slide: sprint + crouch press */
    if (p.alive && S.grounded && !S.sliding && S.slideCd <= 0 &&
        crouchInput && !S.prevCrouch && wantSprint &&
        Math.hypot(S.vel.x, S.vel.z) > p.speed * 1.05) {
      S.sliding = true; S.slideT = 0.72; S.slideCd = 1.1;
      var sv = Math.hypot(S.vel.x, S.vel.z) || 1;
      S.vel.x = S.vel.x / sv * 11.5; S.vel.z = S.vel.z / sv * 11.5;
      S.crouchToggle = false;
      window.VSAudio.slide(); haptic(18);
      burst(pos.clone().setY(pos.y + 0.15), 0x9a8a76, 10);
    }
    S.prevCrouch = crouchInput;
    if (S.sliding) {
      S.slideT -= dt;
      if (S.slideT <= 0 || !S.grounded) S.sliding = false;
      else if (Math.random() < 0.55) burst(pos.clone().setY(pos.y + 0.12), 0x9a8a76, 2);
    }
    S.crouching = p.alive && S.grounded && !S.drop.active && (crouchInput || S.sliding);
    S.sprinting = wantSprint && !S.crouching && p.alive;
    var speed = S.driving ? 0 : S.healCast ? p.speed * 0.32 :
      S.drop.active ? (S.drop.chute ? 8.5 : 14) : p.downed ? 1.7 : p.speed * (S.sprinting ? 1.45 : 1) * (aiming ? 0.55 : 1) *
      (S.crouching && !S.sliding ? (S.character.id === 'shadow' ? 0.78 : 0.55) : 1) *
      (S.character.id === 'ghost' && S.abilityT > 0 ? 1.25 : 1) *
      (S.character.id === 'nova' && S.abilityT > 0 ? 1.20 : 1) *
      (S.character.id === 'wraith' && S.abilityT > 0 ? 1.18 : 1) *
      (isBrMap() && S.grounded && inRiver(pos.x, pos.z) ? 0.55 : 1); // wading
    var fx = Math.sin(S.yaw), fz = Math.cos(S.yaw);
    var rx = -Math.cos(S.yaw), rz = Math.sin(S.yaw);
    var inLen = Math.hypot(fwd, strafe);
    var tx = 0, tz = 0;
    if ((p.alive || p.downed) && inLen > 0.03) {
      var mag = Math.min(1, inLen);
      tx = (fx * fwd + rx * strafe) / (inLen || 1) * speed * mag;
      tz = (fz * fwd + rz * strafe) / (inLen || 1) * speed * mag;
      if (Math.abs(fwd) > 0.25 || Math.abs(strafe) > 0.25) S.emoteT = 0;
    }
    if (!p.alive && !p.downed) { tx = 0; tz = 0; }
    if (S.sliding) {
      var decay = Math.exp(-2.1 * dt); // slide friction, keeps direction
      S.vel.x *= decay; S.vel.z *= decay;
    } else {
      /* grounded: snappy accel + friction; air: weak control, momentum kept */
      var rate = S.drop.active ? 2.6 : S.grounded ? (inLen > 0.03 ? 11 : 9) : 1.7;
      var k = dampF(rate, dt);
      S.vel.x += (tx - S.vel.x) * k;
      S.vel.z += (tz - S.vel.z) * k;
    }
    if (p.alive && S.dashT > 0) { // NOVA void dash burst
      S.dashT = Math.max(0, S.dashT - dt);
      S.vel.x = fx * 17; S.vel.z = fz * 17;
      if (Math.random() < 0.7) burst(pos.clone().setY(pos.y + 0.9), 0xff6fa5, 3);
    }
    if (!S.driving) {
      pos.x += S.vel.x * dt; pos.z += S.vel.z * dt;
      collide(pos, 0.5, pos.y);
    }
    S.moveSpeedNow = Math.hypot(S.vel.x, S.vel.z);
    if (S.grounded && S.moveSpeedNow > 1.2 && !S.crouching) {
      S.stepTimer -= dt * (S.moveSpeedNow / p.speed);
      if (S.stepTimer <= 0) { S.stepTimer = 0.42;
        if (!(S.character.id === 'wraith' && S.abilityT > 0)) window.VSAudio.footstep(); }
      S.bobPhase += dt * S.moveSpeedNow * 1.55;
    }
    /* jump: buffer + coyote, variable height, crate-top landing */
    if (S.jumpBufferT > 0) S.jumpBufferT -= dt;
    if (S.grounded) S.coyoteT = 0.12; else if (S.coyoteT > 0) S.coyoteT -= dt;
    if (p.alive && !S.drop.active && !S.driving && S.jumpBufferT > 0 && (S.grounded || S.coyoteT > 0)) {
      S.jumpBufferT = 0; S.coyoteT = 0;
      S.vy = 8.8; S.grounded = false; S.sliding = false;
      S.crouchToggle = false; S.emoteT = 0;
      window.VSAudio.jump(); haptic(10);
      burst(pos.clone().setY(pos.y + 0.1), 0x9a8a76, 6);
    }
    var gh = groundHeightAt(pos.x, pos.z);
    if (S.driving) {
      /* seat height handled by updateDriving */
    } else if (S.drop.active) {
      var diving = !!(keys.ShiftLeft || keys.ShiftRight);
      var targetVy = S.drop.chute ? (S.drop.flare ? -3.1 : -5.8) : (diving ? -30 : -17);
      S.drop.vy += (targetVy - S.drop.vy) * dampF(S.drop.chute ? 2.2 : 1.4, dt);
      if (!S.drop.chute && pos.y < 23) deployChute(); // safety auto-deploy
      pos.y += S.drop.vy * dt;
      window.VSAudio.wind(clamp(Math.abs(S.drop.vy) / 30, 0.12, 1));
      if (pos.y <= gh) {
        pos.y = gh; S.drop.active = false; S.drop.chute = false; S.drop.flare = false;
        S.grounded = true; S.vy = 0; S.landDip = 0.22;
        if (p.canopy) p.canopy.visible = false;
        window.VSAudio.wind(0); window.VSAudio.land(false); haptic(35);
        burst(pos.clone().setY(pos.y + 0.15), 0x9a8a76, 16);
        banner('🪂 LANDED — NO MERCY. NO LIMITS. ONLY SURVIVAL.', 2200);
        var dh2 = $('dropHud'); if (dh2) dh2.classList.add('hidden');
        var db2 = $('btnDeploy'); if (db2) db2.classList.add('hidden');
      }
    } else if (!S.grounded) {
      var fallBefore = S.vy;
      S.vy -= 22 * dt; pos.y += S.vy * dt;
      if (S.vy <= 0 && pos.y <= gh) {
        pos.y = gh; S.grounded = true;
        var impact = Math.abs(fallBefore);
        S.landDip = clamp(impact / 26, 0.05, 0.34);
        window.VSAudio.land(impact > 11);
        if (impact > 11) haptic(22);
        burst(pos.clone().setY(pos.y + 0.12), 0x9a8a76, impact > 11 ? 14 : 7);
        S.vy = 0;
      }
    } else if (pos.y > gh + 0.02) {
      S.grounded = false; S.vy = 0; // walked off a crate edge (coyote applies)
    } else pos.y = gh;
    S.landDip = Math.max(0, S.landDip - dt * 1.5);
    /* HP regen after 5s out of fire (single-player; pickups also heal) */
    S.regenNow = false;
    if (p.alive && S.mode !== 'multiplayer' && S.mode !== 'training' &&
        p.hp < p.maxHp && performance.now() - S.lastHurtAt > 5000 && S.lastHurtAt > 0) {
      p.hp = Math.min(p.maxHp, p.hp + 9 * dt); S.regenNow = true;
    }
    /* downed bleed-out + player reviving a teammate (hold E / REVIVE) */
    if (p.downed) {
      p.bleedT -= dt;
      if (p.bleedT <= 0 && !S.ended) {
        p.downed = false; S.deaths++;
        if (!brDeathToSpectator(null)) endMatch(false, 'You bled out — squad eliminated');
      }
    }
    var reviveTarget = null;
    if (p.alive && !S.drop.active && !S.driving && S.mode === 'br') {
      S.bots.forEach(function (b) {
        if (b.alive && b.downed && b.teamId === 0 &&
            b.mesh.position.distanceTo(pos) < 2.8) reviveTarget = b;
      });
    }
    var reviveEl = $('reviveHud'), reviveBtn = $('btnRevive');
    if (reviveBtn) reviveBtn.classList.toggle('hidden', !reviveTarget);
    if (reviveTarget) {
      var holding = !!(keys.KeyE || S.reviveHold);
      if (holding) {
        reviveTarget.reviveT += dt;
        if (reviveTarget.reviveT >= 3) reviveBot(reviveTarget, S.playerName);
      } else reviveTarget.reviveT = Math.max(0, reviveTarget.reviveT - dt * 1.5);
      if (reviveEl) {
        reviveEl.classList.remove('hidden');
        $('reviveText').textContent = (holding ? 'REVIVING ' : 'Hold E to revive ') + reviveTarget.name;
        $('reviveFill').style.width = clamp(reviveTarget.reviveT / 3 * 100, 0, 100) + '%';
      }
    } else if (reviveEl) reviveEl.classList.add('hidden');
    S.revivingNow = !!(reviveTarget && (keys.KeyE || S.reviveHold));
    /* gyro pending deltas, smoothed + frame-rate independent */
    if (gyro.pendYaw || gyro.pendPitch) {
      var gk = dampF(20, dt);
      S.yaw += gyro.pendYaw * gk;
      S.pitch = clamp(S.pitch + gyro.pendPitch * gk, -1.15, 1.15);
      gyro.pendYaw *= (1 - gk); gyro.pendPitch *= (1 - gk);
      if (Math.abs(gyro.pendYaw) < 0.00005) gyro.pendYaw = 0;
      if (Math.abs(gyro.pendPitch) < 0.00005) gyro.pendPitch = 0;
    }
    p.mesh.rotation.y = S.yaw;
    p.mesh.visible = true;
    S.recoil = Math.max(0, S.recoil - dt * 8);
    if (p.downed) {
      window.VSCharacters.animate(p.rig, { state: 'downed' }, dt);
    } else if (!p.alive) {
      S.playerDeadT += dt;
      window.VSCharacters.animate(p.rig,
        { state: 'defeat', deadT: Math.min(1, S.playerDeadT / 0.9), baseY: pos.y }, dt);
    } else {
      var pState = S.driving ? 'idle' :
        S.drop.active ? (S.drop.chute ? 'canopy' : 'skydive') : S.revivingNow ? 'revive' : !S.grounded ? 'jump' :
        S.emoteT > 0 ? 'emote' :
        S.moveSpeedNow > p.speed * 1.25 ? 'sprint' :
        S.moveSpeedNow > p.speed * 0.72 ? 'run' :
        S.moveSpeedNow > 0.4 ? 'walk' : 'idle';
      window.VSCharacters.animate(p.rig, {
        state: pState, speed: S.moveSpeedNow,
        phaseAdvance: S.moveSpeedNow > 0.4 ? dt * S.moveSpeedNow * 2.15 : 0,
        aiming: aiming && !S.driving, recoil: Math.max(S.recoil, S.switchT > 0 ? Math.sin(S.switchT / (S.switchDur || 0.38) * Math.PI) * 0.9 : 0), crouch: S.crouching || !!S.driving,
        airborne: !S.grounded, emote: S.customization.emote,
        reloadT: S.reloading ? Math.min(1, (performance.now() - S.reloadStart) / S.reloadDur) : -1
      }, dt);
    }

    // camera (third person): smooth ADS, head bob, land dip, shake,
    // sprint/slide FOV kick, recoil pitch/yaw that recovers
    S.adsAmt += ((aiming ? 1 : 0) - S.adsAmt) * dampF(11, dt);
    S.recoilPitch = Math.max(0, S.recoilPitch - dt * 0.34);
    S.recoilYaw *= Math.exp(-7 * dt);
    S.bloomRad = Math.max(0, S.bloomRad - dt * WEAPONS[S.weapon].bloomMax * 2.4);
    S.bloom = spreadAngle(WEAPONS[S.weapon], S.bloomRad, {
      ads: aiming, crouch: S.crouching, airborne: !S.grounded,
      moving: S.moveSpeedNow > 1.4, sprinting: S.sprinting }) * 900;
    var bloomPx = Math.round(clamp(S.bloom, 0, 26) * 2) / 2;
    if (bloomPx !== S._bloomPx) {
      S._bloomPx = bloomPx;
      var chEl = $('crosshair');
      if (chEl) chEl.style.setProperty('--bloom', bloomPx + 'px');
    }
    var camYaw = S.yaw + S.recoilYaw;
    var camPitch = clamp(S.pitch + S.recoilPitch, -1.25, 1.25);
    var dist = S.driving ? 9.2 : S.drop.active ? 8.6 : 5.2 + (2.1 - 5.2) * S.adsAmt;
    var bobAmt = S.grounded && !aiming ? clamp(S.moveSpeedNow / p.speed, 0, 1.5) : 0;
    var headY = (S.driving ? 2.1 : p.downed ? 0.75 : S.sliding ? 0.95 : S.crouching ? 1.22 : 1.72) +
      Math.sin(S.bobPhase * 2) * 0.035 * bobAmt - S.landDip;
    if (!S._tmpHead) { S._tmpHead = new THREE.Vector3(); S._tmpOff = new THREE.Vector3();
      S._tmpRight = new THREE.Vector3(); S._tmpLook = new THREE.Vector3(); }
    var head = S._tmpHead.set(pos.x + Math.cos(S.bobPhase) * 0.02 * bobAmt,
      pos.y + headY, pos.z);
    var camOffset = S._tmpOff.set(
      -Math.sin(camYaw) * Math.cos(camPitch),
      -Math.sin(camPitch) + 0.32,
      -Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(dist);
    var right = S._tmpRight.set(-Math.cos(camYaw), 0, Math.sin(camYaw));
    camera.position.copy(head).add(camOffset)
      .add(right.multiplyScalar(0.85 + (0.55 - 0.85) * S.adsAmt));
    if (S.shake > 0.003) {
      camera.position.x += rand(-1, 1) * S.shake * 0.14;
      camera.position.y += rand(-1, 1) * S.shake * 0.14;
      S.shake *= Math.exp(-6 * dt);
    }
    if (camera.position.y < 0.45) camera.position.y = 0.45;
    var look = S._tmpLook.copy(head).add(S._tmpOff.set(
      Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch),
      Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(12));
    camera.lookAt(look);
    var targetFov = S.driving
      ? 68 + clamp(Math.abs(S.driving.speed) / vehicleSpec(S.driving.kind).maxSpeed, 0, 1) * 10
      : aiming ? statsFor(S.weapon).zoom *
        (S.character.id === 'phantom' && S.abilityT > 0 ? 0.78 : 1)
      : 68 + (S.sprinting && S.moveSpeedNow > p.speed ? 7 : 0) + (S.sliding ? 9 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.15) {
      camera.fov += (targetFov - camera.fov) * dampF(9, dt);
      camera.updateProjectionMatrix();
    }
    if (S.spectating) {
      var specBot = null;
      S.bots.forEach(function (b) { if (b.name === S.spectateName && b.alive) specBot = b; });
      if (!specBot && S.spectateRemoteId && S.remotes[S.spectateRemoteId] &&
          S.remotes[S.spectateRemoteId].alive) {
        var sr = S.remotes[S.spectateRemoteId];
        specBot = { mesh: sr.mesh, yaw: sr.mesh.rotation.y };
      }
      if (!specBot) { cycleSpectator(1);
        S.bots.forEach(function (b) { if (b.name === S.spectateName && b.alive) specBot = b; });
        if (!specBot && S.spectateRemoteId && S.remotes[S.spectateRemoteId] &&
            S.remotes[S.spectateRemoteId].alive) {
          var sr2 = S.remotes[S.spectateRemoteId];
          specBot = { mesh: sr2.mesh, yaw: sr2.mesh.rotation.y };
        } }
      if (specBot) {
        var sp2 = specBot.mesh.position;
        var orbitYaw = specBot.yaw + S.yaw * 0.0; // follow behind fighter
        camera.position.set(sp2.x - Math.sin(orbitYaw) * 6.2, sp2.y + 3.1,
                            sp2.z - Math.cos(orbitYaw) * 6.2);
        camera.lookAt(sp2.x + Math.sin(orbitYaw) * 8, sp2.y + 1.25,
                      sp2.z + Math.cos(orbitYaw) * 8);
        if (Math.abs(camera.fov - 64) > 0.2) { camera.fov = 64; camera.updateProjectionMatrix(); }
      }
    }
    if (S.flashT > 0) {
      S.flashT -= dt;
      if (S.flashT <= 0 && S.flash) S.flash.visible = false;
    }
    S.muzzle.intensity = Math.max(0, S.muzzle.intensity - dt * 26);

    /* mobile soft aim assist + optional auto-fire (single-player only,
       so online stays fair). Pulls aim gently toward a near-crosshair foe. */
    var assistTarget = null, assistAngle = 1e9;
    if (isTouch() && p.alive && !S.driving && S.mode !== 'multiplayer' && (aiming || firing || S.settings.autoFire)) {
      var fwdV = new THREE.Vector3(Math.sin(S.yaw) * Math.cos(S.pitch),
        Math.sin(S.pitch), Math.cos(S.yaw) * Math.cos(S.pitch));
      S.bots.forEach(function (b) {
        if (!b.alive || b.team === 'ally' || b.team === 'target' && S.mode !== 'training') return;
        var to = b.mesh.position.clone().setY(b.mesh.position.y + 1.25).sub(
          pos.clone().setY(pos.y + 1.6));
        var d = to.length();
        if (d > WEAPONS[S.weapon].range || d < 1) return;
        var ang = fwdV.angleTo(to.normalize());
        if (ang < assistAngle) { assistAngle = ang; assistTarget = b; }
      });
      if (assistTarget && assistAngle < 0.085 &&
          !losBlocked(pos.x, pos.z, assistTarget.mesh.position.x, assistTarget.mesh.position.z)) {
        var tp = assistTarget.mesh.position;
        var wantYaw = Math.atan2(tp.x - pos.x, tp.z - pos.z);
        var wantPitch = Math.atan2((tp.y + 1.25) - (pos.y + 1.6),
          Math.hypot(tp.x - pos.x, tp.z - pos.z));
        var pull = dampF(aiming ? 7 : 4.5, dt) * clamp(1 - assistAngle / 0.085, 0.15, 1);
        S.yaw += wrapAngle(wantYaw - S.yaw) * pull;
        S.pitch = clamp(S.pitch + (wantPitch - S.pitch) * pull, -1.15, 1.15);
      } else assistTarget = null;
    }
    var autoFiring = !!(S.settings.autoFire && isTouch() && assistTarget &&
      assistAngle < 0.05 && p.alive && S.mode !== 'multiplayer');
    if ((firing || autoFiring) && p.alive) {
      shoot();
      if (!WEAPONS[S.weapon].auto && firing) firing = false;
    }

    // bots + remotes
    S.bots.slice().forEach(function (b) {
      updateBot(b, dt);
      applyLod(b.rig, b.mesh.position.distanceTo(pos));
      var far = b.mesh.position.distanceTo(pos) > 46;
      if (b.hb) { b.hb.bg.visible = !far; b.hb.fg.visible = !far; }
    });
    Object.keys(S.remotes).forEach(function (id) {
      var r = S.remotes[id];
      var before = r.mesh.position.clone();
      /* 100ms interpolation buffer: render remotes slightly in the past,
         interpolating between snapshots (extrapolate max 60ms). This is
         what the server rewinds to when validating your shots. */
      var renderT = performance.now() - 100;
      var buf = r.buffer || [];
      while (buf.length > 2 && buf[1].t <= renderT) buf.shift();
      if (buf.length >= 2 && buf[0].t <= renderT) {
        var a = buf[0], b = buf[1];
        var span = Math.max(1, b.t - a.t);
        var tt = clamp((renderT - a.t) / span, 0, 1.6); // <=60ms extrapolation at 20Hz
        r.mesh.position.set(a.x + (b.x - a.x) * tt, a.y + (b.y - a.y) * tt, a.z + (b.z - a.z) * tt);
        r.mesh.rotation.y = a.ry + wrapAngle(b.ry - a.ry) * clamp(tt, 0, 1);
        r.act = tt < 1 ? a.act : b.act;
      } else if (buf.length) {
        var last = buf[buf.length - 1];
        r.mesh.position.set(last.x, last.y, last.z);
        r.mesh.rotation.y = last.ry; r.act = last.act;
      }
      applyLod(r.rig, r.mesh.position.distanceTo(pos));
      r.mesh.visible = true;
      if (r.canopy) r.canopy.visible = r.alive && r.mesh.position.y > 18;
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
          state: (r.act & 2) ? 'emote' :
                 r.mesh.position.y > 18 ? 'canopy' :
                 ((r.act & 16) || r.mesh.position.y > 0.18) ? 'jump' :
                 rSpeed > 8 ? 'sprint' : rSpeed > 4.5 ? 'run' :
                 rSpeed > 0.5 ? 'walk' : 'idle',
          airborne: !!((r.act & 16) || r.mesh.position.y > 0.18),
          speed: rSpeed, phaseAdvance: moved * 2.15,
          aiming: true, recoil: r.recoil, crouch: !!(r.act & 1),
          emote: (r.rig.custom && r.rig.custom.emote) || 'victory'
        }, dt);
      }
    });

    // effects (in-place compaction, no per-frame array allocation)
    var fxWrite = 0;
    for (var fxI = 0; fxI < S.effects.length; fxI++) {
      var e = S.effects[fxI];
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
      if (e.life <= 0) {
        if (e.kind === 'tracer') e.obj.visible = false; // back to pool
        else { scene.remove(e.obj); if (e.obj.geometry) e.obj.geometry.dispose();
               if (e.obj.material) e.obj.material.dispose(); }
      } else S.effects[fxWrite++] = e;
    }
    S.effects.length = fxWrite;

    updateExplosives(dt);
    updateProjectiles(dt);
    updatePhase2(dt);
    updateWeather(dt);
    /* FPS meter + DYNAMIC RESOLUTION: scale render res 0.6-1.0 by frame
       time to hold the FPS target; qualStep drives LOD/particles. */
    if (dt > 0) S.fpsEma += ((1 / dt) - S.fpsEma) * 0.05;
    S.fpsT -= dt;
    if (S.fpsT <= 0) {
      S.fpsT = 0.5;
      var fEl = $('fpsCounter');
      if (fEl && !fEl.classList.contains('hidden'))
        fEl.textContent = Math.round(S.fpsEma) + ' FPS · ' +
          (S.gfx === 'auto' ? 'AUTO ' + Math.round(S.dynScale * 100) + '%' : S.gfx.toUpperCase());
    }
    S.qualT += dt;
    if (S.qualT > ((S.perf && S.perf.dynReact) || 0.4)) {
      S.qualT = 0;
      var targetMs = 1000 / (S.settings.fpsTarget || 60);
      var changed = false;
      if (S.gfx === 'auto' || (S.perf && S.perf.lowEnd)) {
        var nd = dynStep(S.dynScale, S.frameMsEma, targetMs,
                         S.perf ? S.perf.dynMin : 0.55);
        if (nd !== S.dynScale) { S.dynScale = nd; changed = true; }
      }
      S.qualStep = S.dynScale <= 0.7 ? 3 : S.dynScale <= 0.8 ? 2 :
                   S.dynScale <= 0.9 ? 1 : 0;
      if (S.gfx === 'low' || (S.perf && S.perf.lowEnd)) S.qualStep = Math.max(S.qualStep, 2);
      if (changed) {
        renderer.setPixelRatio(Math.max(0.5, S.basePixelRatio * S.dynScale));
        resize();
      }
    }

    // mode timers
    if (isOnlineBr()) {
      if (S.zone.timer != null && S.zone.timer > 0) S.zone.timer -= dt;
      syncZoneWall();
      var ozd = Math.hypot(pos.x - S.zone.x, pos.z - S.zone.z);
      if (p.alive && !S.drop.active && ozd > S.zone.radius) {
        S.zoneTick = (S.zoneTick || 0) + dt;
        if (S.zoneTick > 1) { S.zoneTick = 0; banner('⚠ GET INSIDE THE ZONE!', 900); }
      }
    }
    if (S.mode === 'br' && (p.alive || p.downed || S.spectating)) {
      var z = S.zone;
      if (!S.drop.active) z.timer -= dt;
      if (z.timer <= 0 && z.target > 8) {
        z.target = z.target > 64 ? 64 : z.target > 44 ? 44 : z.target > 28 ? 28 : z.target > 16 ? 16 : 8;
        z.phase = zonePhase(z.target).phase;
        z.x = clamp(z.x + rand(-12, 12), -30, 30);
        z.z = clamp(z.z + rand(-12, 12), -30, 30);
        z.timer = zonePhase(z.target).wait;
        banner('⚠ ZONE PHASE ' + z.phase + ' — SHRINKING', 2200);
        window.VSAudio.grenadeWarn();
      }
      z.radius += (z.target - z.radius) * Math.min(1, dt * 0.12);
      if (S.zoneWall) {
        S.zoneWall.scale.set(z.radius, 1, z.radius);
        S.zoneWall.position.x = z.x; S.zoneWall.position.z = z.z;
      }
      var pd = Math.hypot(pos.x - z.x, pos.z - z.z);
      if (pd > z.radius) {
        S.zoneTick = (S.zoneTick || 0) + dt;
        if (S.zoneTick > 1) { S.zoneTick = 0; if (p.alive || p.downed) { banner('GET INSIDE THE ZONE!', 900); damagePlayer(zonePhase(z.radius).damage, 'THE ZONE'); } }
      }
    }
    if ((S.mode === 'survival' || S.mode === 'zombie') && S.waveTimer > 0) {
      S.waveTimer -= dt;
      if (S.waveTimer <= 0) spawnWave();
    }
    if (S.mode === 'training') {
      S.timeLeft -= dt;
      if (S.timeLeft <= 0) { S.timeLeft = 0; var accNow = S.shots ? Math.round(S.hits / S.shots * 100) : 0; endMatch(S.score >= 800, '🎯 ' + trainingGrade(S.score, accNow) + ' · Score ' + S.score + ' · ' + S.kills + ' targets · best streak x' + (S.trainBestStreak || 0)); }
    }
    if (S.respawnTimer > 0) {
      S.respawnTimer -= dt;
      if (S.respawnTimer <= 0 && (S.mode === 'tdm' || S.mode === 'gungame')) {
        if (S.driving) exitVehicle(true);
        p.hp = p.maxHp; p.alive = true; S.playerDeadT = 0;
        p.mesh.rotation.x = 0; S.grenades = 2; S.vel.set(0, 0, 0);
        var rsp = S.mode === 'gungame' ? SPAWNS[Math.floor(rand(0, SPAWNS.length))] : SPAWNS[0];
        pos.set(rsp[0], 0, rsp[1]);
        if (S.mode === 'gungame') S.ammo[S.weapon] = magSize(S.weapon);
        banner('BACK IN THE FIGHT', 1400);
        updateHUD();
      }
    }
    // multiplayer state sync (~15/s)
    if (S.mp) {
      S.stateTimer -= dt;
      if (S.stateTimer <= 0) {
        S.stateTimer = 0.05; // 20Hz
        var act = (S.crouching ? 1 : 0) | (S.emoteT > 0 ? 2 : 0) |
                  (S.abilityT > 0 ? 4 : 0) | (firing ? 8 : 0) |
                  (!S.grounded ? 16 : 0); // airborne: remote jump anim + y sync
        var last = S.lastSentState;
        var changed = !last || Math.abs(last.x - pos.x) > 0.02 ||
          Math.abs(last.y - pos.y) > 0.02 || Math.abs(last.z - pos.z) > 0.02 ||
          Math.abs(wrapAngle(last.ry - S.yaw)) > 0.02 || last.act !== act;
        S.stateHeartbeat = (S.stateHeartbeat || 0) + 0.05;
        if (changed || S.stateHeartbeat >= 0.25) {
          S.stateHeartbeat = 0;
          S.lastSentState = { x: pos.x, y: pos.y, z: pos.z, ry: S.yaw, act: act };
          S.mp.sendState(pos.x, pos.y, pos.z, S.yaw, act);
        }
      }
    }
    S.minimapTimer -= dt;
    if (S.minimapTimer <= 0) {
      S.minimapTimer = ((S.perf && S.perf.hudMs) || 100) / 1000; drawMinimap();
      if (hudDirty) updateHUD(true);
      $('hudObjective').textContent = objectiveText();
      updateAbilityHud();
      $('healthFill').style.width = clamp(p.hp / p.maxHp * 100, 0, 100) + '%';
      $('healthText').textContent = Math.max(0, Math.ceil(p.hp)) +
        (shieldTotal() > 0 ? ' 🛡' + Math.ceil(shieldTotal()) : '') + (S.regenNow ? ' +' : '');
      updateCompass(); updateSquadHud();
      if (S.spectating) checkBrEnd();
      if (S.drop.active) {
        var da = $('dropAlt'), ds = $('dropSpeed');
        if (da) da.textContent = Math.max(0, Math.round(pos.y)) + 'm';
        if (ds) ds.textContent = Math.round(Math.abs(S.drop.vy) * 3.6) + ' km/h' +
          (S.drop.chute ? ' · CANOPY' : ' · FREEFALL');
      }
      var lh = $('lowHp');
      if (lh) lh.style.opacity = p.alive && p.hp < p.maxHp * 0.35
        ? String(0.45 + 0.3 * Math.sin(performance.now() / 280)) : '0';
      var hb = document.querySelector('.health-bar');
      if (hb) hb.classList.toggle('regen', !!S.regenNow);
    }
  }

  function resize() {
    if (!renderer) return;
    var w = window.visualViewport ? window.visualViewport.width : innerWidth;
    var h = window.visualViewport ? window.visualViewport.height : innerHeight;
    renderer.setSize(w, h);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 60); setTimeout(resize, 300); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

  /* ---------------- input ---------------- */
  function isTouch() {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    return 'ontouchstart' in window && navigator.maxTouchPoints > 0 &&
      !(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  }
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
      if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) toggleInventory(); return; }
      if (S.inventoryOpen) {
        if (e.code === 'KeyI' || e.code === 'Escape') toggleInventory(false);
        return;
      }
      if (S.spectating) {
        if (e.code === 'KeyQ' || e.code === 'ArrowLeft') { cycleSpectator(-1); return; }
        if (e.code === 'KeyE' || e.code === 'ArrowRight') { cycleSpectator(1); return; }
        if (e.code === 'KeyK') {
          if (S.killcam && S.killcam.active) stopKillcam();
          else if (S.killcam) { S.killcam.startedAt = performance.now(); S.killcam.active = true; spectateHud(); }
          return;
        }
      }
      if (e.code === 'Space') { e.preventDefault();
        if (S.drop.active) { if (!S.drop.chute) deployChute(); S.drop.flare = true; }
        else if (!e.repeat && !S.driving) jump(); }
      if (e.code === 'KeyF' && !e.repeat) {
        if (S.drop.active) fastDrop(); else toggleVehicle();
      }
      if (e.code === 'KeyE' && !e.repeat && !S.driving) {
        var lootNear = nearestLoot();
        var allyDown = S.bots.some(function (b) {
          return b.alive && b.downed && b.teamId === 0 &&
            b.mesh.position.distanceTo(S.player.mesh.position) < 2.8;
        });
        if (lootNear && !allyDown) pickupLoot(lootNear); // revive keeps E priority
      }
      if (e.code === 'KeyH' && !e.repeat) {
        if (S.driving) { if (window.VSAudio.horn) window.VSAudio.horn(); }
        else if (S.inventory.medkit > 0) useConsumable('medkit');
        else useConsumable('bandage');
      }
      if (e.code === 'KeyX' && !e.repeat && !S.driving) useConsumable('shield');
      if (e.code === 'KeyI' && !e.repeat) toggleInventory();
      if (e.code === 'KeyR') reload();
      if (e.code === 'KeyG' && !e.repeat) throwGrenade(null);
      if (e.code === 'KeyQ') activateAbility();
      if (e.code === 'KeyB') playEmote();
      if (e.code === 'KeyC' && !e.repeat) S.crouchToggle = !S.crouchToggle;
      if (e.code === 'Digit1') switchWeapon('ar');
      if (e.code === 'Digit2') switchWeapon('smg');
      if (e.code === 'Digit3') switchWeapon('sniper');
      if (e.code === 'Digit4') switchWeapon('shotgun');
      if (e.code === 'Digit5') switchWeapon('dmr');
      if (e.code === 'Digit6') sendRadio('enemy');
      if (e.code === 'Digit7') sendRadio('help');
      if (e.code === 'Digit8') sendRadio('go');
      if (e.code === 'Digit9') sendRadio('revive');
      if (e.code === 'Digit0') sendRadio('loot');
      if (e.code === 'Minus') sendRadio('zone');
      if (e.code === 'KeyV') toggleRadioMenu();
      if (e.code === 'KeyP') togglePause();
    });
    document.addEventListener('keyup', function (e) {
      keys[e.code] = false;
      if (e.code === 'Space') { if (S && S.drop.active) S.drop.flare = false; else jumpRelease(); }
    });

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
      if (!locked && S && S.suppressPause) { S.suppressPause = false; }
      else if (!locked && S && S.running && !S.paused && !S.inventoryOpen && S.wasLocked && !S.ended) togglePause(true);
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
          look((t.clientX - touchLook.x) * 1.7, (t.clientY - touchLook.y) * 1.7);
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

    // dynamic joystick: base appears where the thumb lands (left zone,
    // or right zone in left-hand mode); full push = sprint
    var joy = $('joystick'), knob = $('joystickKnob'), joyId = null;
    var joyBase = null;
    function joyPlace(t) {
      var r = (joy.offsetWidth || 128) / 2;
      var cx = clamp(t.clientX, r + 6, innerWidth - r - 6);
      var cy = clamp(t.clientY, r + 6, innerHeight - r - 6);
      joyBase = { x: cx, y: cy };
      joy.style.left = (cx - r) + 'px'; joy.style.right = 'auto';
      joy.style.top = (cy - r) + 'px'; joy.style.bottom = 'auto';
    }
    function joyMove(t) {
      if (!joyBase) joyPlace(t);
      var dx = t.clientX - joyBase.x, dy = t.clientY - joyBase.y;
      var d = Math.hypot(dx, dy), max = Math.max(34, (joy.offsetWidth || 128) / 2 - 10);
      if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      var dead = 0.10, mag = Math.min(1, d / max);
      if (mag < dead) { joyVec.x = 0; joyVec.y = 0; }
      else {
        var scaled = (mag - dead) / (1 - dead); // radial deadzone, smooth ramp
        joyVec.x = (dx / (d || 1)) * scaled;
        joyVec.y = (dy / (d || 1)) * scaled;
      }
    }
    function joyStart(e) {
      if (joyId !== null) return;
      var t = e.changedTouches[0];
      joyId = t.identifier; joyPlace(t); joyMove(t); e.preventDefault();
    }
    function joyTrack(e) {
      for (var i = 0; i < e.changedTouches.length; i++)
        if (e.changedTouches[i].identifier === joyId) joyMove(e.changedTouches[i]);
      e.preventDefault();
    }
    var joyEnd = function (e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier !== joyId) continue;
        joyId = null; joyBase = null; joyVec.x = 0; joyVec.y = 0;
        knob.style.transform = 'translate(-50%,-50%)';
        joy.style.left = ''; joy.style.right = ''; joy.style.top = ''; joy.style.bottom = '';
      }
    };
    var zone = $('joystickZone');
    zone.addEventListener('touchstart', joyStart, { passive: false });
    zone.addEventListener('touchmove', joyTrack, { passive: false });
    zone.addEventListener('touchend', joyEnd);
    zone.addEventListener('touchcancel', joyEnd);

    var lastTouchAt = 0;
    function holdBtn(id, on, off) {
      var el = $(id); if (!el) return;
      var myTouch = null;
      el.addEventListener('touchstart', function (e) {
        e.preventDefault(); e.stopPropagation();
        lastTouchAt = performance.now();
        if (myTouch !== null) return;
        myTouch = e.changedTouches[0].identifier;
        el.classList.add('held'); on();
      }, { passive: false });
      var end = function (e) {
        for (var i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier !== myTouch) continue;
          e.preventDefault(); myTouch = null;
          el.classList.remove('held'); if (off) off();
        }
      };
      el.addEventListener('touchend', function (e) { lastTouchAt = performance.now(); end(e); }, { passive: false });
      el.addEventListener('touchcancel', function (e) { lastTouchAt = performance.now(); end(e); }, { passive: false });
      /* ignore compatibility mouse events fired after a touch (double-toggle bug) */
      el.addEventListener('mousedown', function (e) {
        if (performance.now() - lastTouchAt < 800) return;
        e.preventDefault(); el.classList.add('held'); on();
      });
      el.addEventListener('mouseup', function () {
        if (performance.now() - lastTouchAt < 800) return;
        el.classList.remove('held'); if (off) off();
      });
      el.addEventListener('mouseleave', function () {
        if (myTouch === null && off) { el.classList.remove('held'); off(); }
      });
    }
    holdBtn('btnShoot', function () { firing = true; }, function () { firing = false; });
    holdBtn('btnAim', function () { aiming = !aiming; },
      function () { $('btnAim').classList.toggle('held', aiming); });
    holdBtn('btnJump', function () {
      if (S && S.drop.active) { if (!S.drop.chute) deployChute(); S.drop.flare = true; }
      else jump();
    }, function () {
      if (S && S.drop.active) S.drop.flare = false; else jumpRelease();
    });
    holdBtn('btnDeploy', function () {
      if (S && S.drop.active) { if (!S.drop.chute) deployChute(); S.drop.flare = true; }
    }, function () { if (S) S.drop.flare = false; });
    holdBtn('btnRevive', function () { if (S) S.reviveHold = true; },
      function () { if (S) S.reviveHold = false; });
    holdBtn('btnGrenade', function () { throwGrenade(null); });
    holdBtn('btnReload', function () { if (S) reload(); });
    holdBtn('btnWeapon', function () {
      if (!S) return;
      var i = WEAPON_ORDER.indexOf(S.weapon);
      switchWeapon(WEAPON_ORDER[(i + 1) % WEAPON_ORDER.length]);
    });
    holdBtn('btnCrouch', function () {
      if (!S) return;
      S.crouchToggle = true; // hold to crouch; sprint+hold = slide
    }, function () {
      if (!S) return;
      S.crouchToggle = false;
      $('btnCrouch').classList.remove('held');
    });
    holdBtn('btnAbility', function () { activateAbility(); });
    holdBtn('btnEmote', function () { playEmote(); });
    holdBtn('btnRadio', function () { toggleRadioMenu(); });
    holdBtn('btnInteract', function () { interactAction(); });
    holdBtn('btnBag', function () { toggleInventory(); });
    holdBtn('btnHeal', function () {
      if (!S) return;
      if (S.inventory.medkit > 0) useConsumable('medkit');
      else useConsumable('bandage');
    });
    holdBtn('btnGas', function () { if (S) S.touchDrive.gas = true; },
      function () { if (S) S.touchDrive.gas = false; });
    holdBtn('btnBrake', function () { if (S) S.touchDrive.brake = true; },
      function () { if (S) S.touchDrive.brake = false; });
    holdBtn('btnHorn', function () { if (window.VSAudio.horn) window.VSAudio.horn(); });
    var invGrid = $('invGrid');
    if (invGrid) invGrid.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-inv]') : null;
      if (!btn || !S) return;
      var act = btn.getAttribute('data-inv'), kind = btn.getAttribute('data-kind');
      if (act === 'equip') { switchWeapon(kind); renderInventory(); }
      else if (act === 'use') { toggleInventory(false); useConsumable(kind); }
      else if (act === 'drop') dropItem(kind);
    });
    var invClose = $('invCloseBtn');
    if (invClose) invClose.addEventListener('click', function () { toggleInventory(false); });

    $('pauseBtn').addEventListener('click', function () { togglePause(); });
    var specPrev = $('btnSpecPrev'), specNext = $('btnSpecNext'),
        specKc = $('btnKillcam'), specEnd = $('btnSpecEnd');
    if (specPrev) specPrev.addEventListener('click', function () { cycleSpectator(-1); });
    if (specNext) specNext.addEventListener('click', function () { cycleSpectator(1); });
    if (specKc) specKc.addEventListener('click', function () {
      if (!S) return;
      if (S.killcam && S.killcam.active) stopKillcam();
      else if (S.killcam) { S.killcam.startedAt = performance.now(); S.killcam.active = true; spectateHud(); }
    });
    if (specEnd) specEnd.addEventListener('click', function () { finishSpectating(); });
    var resetInputs = function () {
      firing = false; touchLook = null; joyVec.x = 0; joyVec.y = 0; keys = {};
      if (S) { S.jumpHeld = false;
        S.touchDrive = { gas: false, brake: false, handbrake: false }; }
    };
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { resetInputs(); if (S && S.running && !S.ended) togglePause(true); }
    });
    window.addEventListener('blur', resetInputs);
    var gw = $('gameWrap');
    if (gw) {
      gw.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      gw.addEventListener('gesturestart', function (e) { e.preventDefault(); });
      gw.addEventListener('touchmove', function (e) {
        if (S && S.running) e.preventDefault(); // no scroll / pull-refresh in game
      }, { passive: false });
    }
    var grb = $('gyroRecenterBtn');
    if (grb) grb.addEventListener('click', function () {
      if (!S || (S.settings.gyro || 'off') === 'off') {
        banner('GYRO AIM IS OFF — ENABLE IT IN SETTINGS', 1800); return;
      }
      enableGyro().then(function (res) {
        calibrateGyro();
        banner(res.ok ? '🎯 GYRO RECENTERED' : 'GYRO UNAVAILABLE ON THIS DEVICE', 1500);
        if (res.ok) window.VSAudio.uiConfirm();
      });
    });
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
  function deployChute() {
    if (!S || !S.drop.active || S.drop.chute) return;
    S.drop.chute = true; S.drop.vy = Math.max(S.drop.vy, -7);
    if (S.player.canopy) S.player.canopy.visible = true;
    window.VSAudio.deploy(); haptic(25);
    banner('🪂 PARACHUTE DEPLOYED', 1300);
    var b = $('btnDeploy'); if (b) b.textContent = '🪂 FLARE';
    var h = $('dropHint'); if (h) h.textContent = 'Hold SPACE to flare · WASD / joystick steer · F fast-drop';
  }
  function fastDrop() {
    if (!S || !S.drop.active) return;
    var pos = S.player.mesh.position;
    if (pos.y > 24) pos.y = 24; // skip the long fall
    deployChute();
  }
  function jump() {
    if (!S || !S.running || S.paused || S.driving || S.inventoryOpen || !S.player.alive) return;
    S.jumpBufferT = 0.14; // fires on landing / within coyote window
    S.jumpHeld = true;
  }
  function jumpRelease() {
    if (!S) return;
    S.jumpHeld = false;
    if (!S.grounded && S.vy > 3.4) S.vy = 3.4; // tap = short hop
  }
  function drawFrameGraph() {
    var cv = $('frameGraph'); if (!cv || !S) return;
    var x = cv.getContext('2d'), W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(0, 0, W, H);
    var targetMs = 1000 / (S.settings.fpsTarget || 60);
    var yT = H - Math.min(H - 4, targetMs / 50 * H);
    x.strokeStyle = '#2ee6c8'; x.beginPath(); x.moveTo(0, yT); x.lineTo(W, yT); x.stroke();
    var a = S.frameSamples || [], bw = Math.max(2, W / 90);
    a.forEach(function (ms, i) {
      var h = Math.min(H - 2, ms / 50 * H);
      x.fillStyle = ms > targetMs * 1.5 ? '#ff2a5f' : ms > targetMs ? '#ffd23f' : '#5ee07a';
      x.fillRect(i * bw, H - h, bw - 1, h);
    });
    x.fillStyle = '#fff'; x.font = '700 11px Arial';
    x.fillText('FRAME TIME (ms) · teal = ' + targetMs.toFixed(1) + 'ms target', 8, 14);
  }
  function togglePause(force) {
    if (!S || S.ended) return;
    if (S.inventoryOpen && force !== true) { toggleInventory(false); return; }
    S.paused = typeof force === 'boolean' ? force : !S.paused;
    firing = false;
    if (S.paused && window.VSAudio.engine) window.VSAudio.engine(0);
    $('pauseMenu').classList.toggle('hidden', !S.paused);
    var pp = $('pausePerf');
    if (pp && S.paused) {
      var fs = frameStats(S.frameSamples);
      pp.textContent = Math.round(S.fpsEma) + ' FPS · frame avg ' + fs.avg.toFixed(1) +
        'ms · p95 ' + fs.p95.toFixed(1) + 'ms · Graphics ' +
        (S.gfx || 'auto').toUpperCase() + (S.perf && S.perf.lowEnd ? ' · LOW-END' : '') +
        ' · HD ' + (S.perf ? S.perf.hd : 0) + ' · Resolution ' +
        Math.round(S.dynScale * 100) + '% · Target ' + (S.settings.fpsTarget || 60) + ' FPS';
      drawFrameGraph();
    }
    if (S.paused && document.pointerLockElement) document.exitPointerLock();
    if (!S.paused) {
      clock.getDelta();
      if (!isTouch()) lockPointer();
    }
  }
  function quit() {
    stopLoop(); disposeScene();
    if (window.VSAudio.wind) window.VSAudio.wind(0);
    if (window.VSAudio.engine) window.VSAudio.engine(0);
    if (window.VSAudio.rain) window.VSAudio.rain(0);
    var invEl2 = $('inventoryMenu'); if (invEl2) invEl2.classList.add('hidden');
    var specEl2 = $('spectateHud'); if (specEl2) specEl2.classList.add('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    var wasMp = S && S.mode === 'multiplayer';
    S = null; firing = false; aiming = false; keys = {}; joyVec = { x: 0, y: 0 };
    var bc = $('btnCrouch'); if (bc) bc.classList.remove('held');
    var ba = $('btnAim'); if (ba) ba.classList.remove('held');
    var lh = $('lowHp'); if (lh) lh.style.opacity = '0';
    if (callbacks.onQuit) callbacks.onQuit(wasMp);
  }

  window.VSGame = {
    WEAPONS: WEAPONS, WEAPON_ORDER: WEAPON_ORDER,
    get OBSTACLES() { return OBSTACLES; },
    get ARENA() { return ARENA; },
    BASE_OBSTACLES: BASE_OBSTACLES, BR_EXTRA_OBSTACLES: BR_EXTRA_OBSTACLES,
    BR_DISTRICTS: BR_DISTRICTS, BR_ARENA: BR_ARENA, BASE_ARENA: BASE_ARENA,
    init: function (cb) { callbacks = cb || {}; bindInput(); },
    start: start,
    isTouch: isTouch,
    enableGyro: enableGyro,
    calibrateGyro: calibrateGyro,
    throwGrenade: function () { throwGrenade(null); },
    _test: { gyroForward: gyroForward, groundHeightAt: groundHeightAt,
             wrapAngle: wrapAngle, DIFF: DIFF, WEAPONS: WEAPONS,
             damageAtRange: damageAtRange, recoilOffset: recoilOffset,
             spreadAngle: spreadAngle, rayVsFighter: rayVsFighter,
             segmentVsFighter: segmentVsFighter, rayVsWorld: rayVsWorld,
             segmentSegment: segmentSegment, hitZones: hitZones,
             brTeamPlan: brTeamPlan, zonePhase: zonePhase, sameTeam: sameTeam,
             lootRoll: lootRoll, LOOT_TABLE: LOOT_TABLE, LOOT_DEFS: LOOT_DEFS,
             attachmentStats: attachmentStats, armorReduction: armorReduction,
             healAmount: healAmount, vehicleStep: vehicleStep,
             runOverDamage: runOverDamage,
             ranked: window.VSRanked, rankTier: rankTier,
             rpDelta: rpDelta, applyRp: applyRp,
             pelletDamage: pelletDamage, botWeaponRoll: botWeaponRoll,
             setArenaForMode: setArenaForMode, inRiver: inRiver,
             districtAt: districtAt, BR_DISTRICTS: BR_DISTRICTS,
             BR_SPAWNS: BR_SPAWNS, LOOT_SPOTS: LOOT_SPOTS,
             missions: window.VSMissions, weatherForRoll: weatherForRoll,
             dayNightAt: dayNightAt, weatherVisibility: weatherVisibility,
             pickMvp: pickMvp, mvpScore: mvpScore, killFeedKind: killFeedKind,
             perf: window.VSPerf, perfProfile: perfProfile, dynStep: dynStep,
             frameStats: frameStats, battlePass: window.VSBattlePass,
             clan: window.VSClan, gunGame: window.VSGunGame,
             spectator: window.VSSpectator, training: window.VSTraining,
             radio: window.VSRadio, achievements: window.VSAchievements,
             onlineBr: window.VSOnlineBr, vehicleSpec: vehicleSpec,
             vehicleLean: vehicleLean, VEHICLE_SPECS: VEHICLE_SPECS,
             getArena: function () { return ARENA; },
             getObstacles: function () { return OBSTACLES; } }, 
    requestLock: function () {
      if (!isTouch()) lockPointer(); else $('lockPrompt').classList.add('hidden');
    },
    /* multiplayer events (server-authoritative) */
    receiveRadio: receiveRadio,
    setHp: function (hp) {
      if (!S) return;
      S.player.hp = hp;
      banner('✚ HP ' + Math.ceil(hp) + ' (server)', 1200);
      updateHUD(true);
    },
    setZone: function (zone, alive) {
      if (!S || !zone) return;
      S.zone = { x: zone.x || 0, z: zone.z || 0, radius: zone.radius || 92,
                 target: zone.target || zone.radius || 92, timer: zone.timer,
                 phase: zone.phase || 1, dps: zone.dps || 0 };
      if (alive != null) S.onlineAlive = alive;
      syncZoneWall(); updateHUD();
    },
    remoteJoined: function (r) { addRemote(r); feed('<b>' + esc(r.name) + '</b> joined the match'); },
    remoteLeft: function (id, name) {
      if (S && S.remotes[id]) { scene.remove(S.remotes[id].mesh); delete S.remotes[id]; }
      feed('<b>' + esc(name || 'PLAYER') + '</b> left');
    },
    remoteState: function (id, x, y, z, ry, act) {
      if (S && S.remotes[id]) {
        var r = S.remotes[id];
        r.target = { x: x, y: y, z: z, ry: ry };
        if (!r.buffer) r.buffer = [];
        r.buffer.push({ t: performance.now(), x: x, y: y, z: z, ry: ry, act: act || 0 });
        var cutoff = performance.now() - 600;
        while (r.buffer.length > 2 && r.buffer[0].t < cutoff) r.buffer.shift();
        if (act & 8) r.recoil = 1;
      }
    },
    setPing: function (ms) {
      var el = $('pingHud');
      if (el) {
        el.textContent = Math.round(ms) + ' ms';
        el.style.color = ms < 80 ? '#5ee07a' : ms < 160 ? '#ffd23f' : '#ff6b61';
        el.classList.remove('hidden');
      }
      if (S) S.pingMs = ms;
    },
    remoteHit: function (targetId, shooterId, hp, myId, damage, zone) {
      if (!S) return;
      if (targetId === myId) {
        S.player.hp = hp; S.lastHurtAt = performance.now();
        var f = $('damageFlash'); f.style.opacity = '1';
        setTimeout(function () { f.style.opacity = '0'; }, 130);
        if (S.remotes[shooterId]) damageDirection(S.remotes[shooterId].mesh.position);
        window.VSAudio.hurt(); haptic(35); updateHUD();
      } else if (S.remotes[targetId]) {
        var r = S.remotes[targetId]; r.hp = hp;
        r.hb.fg.scale.x = 1.18 * clamp(hp / 100, 0, 1);
        burst(r.mesh.position.clone().setY(1.3), 0xe10600, 10);
        if (shooterId === myId) {
          hitmarker(false); // server-confirmed (white) vs predicted (yellow)
          if (damage) recordDamage(S.playerName, damage);
          if (zone === 'head') { window.VSAudio.headshot();
            if (hp <= 0 && S.stats) S.stats.headshots++; }
          if (damage) dmgNumber(String(Math.round(damage)), zone === 'head' ? 'head' : '');
        }
      }
    },
    shotRejected: function (reason, rewindMs) {
      if (S && S.mode === 'multiplayer')
        feed('Shot rejected: ' + esc(reason || 'invalid') +
             (rewindMs != null ? ' (rewind ' + rewindMs + 'ms)' : ''));
    },
    remoteDeath: function (targetId, killerId, scores, myId, nameOf, roomInfo) {
      if (!S) return;
      feedKill(nameOf(killerId), nameOf(targetId), {});
      recordKill(nameOf(killerId));
      if (scores && scores[myId]) { S.kills = scores[myId].kills; S.deaths = scores[myId].deaths; }
      if (targetId === myId) {
        S.player.alive = false; S.player.hp = 0; S.playerDeadT = 0;
        burst(S.player.mesh.position.clone().setY(1.2), 0xe10600, 36);
        if (isOnlineBr()) {
          if (roomInfo && roomInfo.placement) S.placement = roomInfo.placement;
          banner('☠ ELIMINATED' + (S.placement ? ' — #' + S.placement : '') +
                 ' · spectating…', 3200);
          startRemoteSpectate(killerId);
        } else banner('ELIMINATED — RESPAWNING…', 2800);
      } else if (S.remotes[targetId]) {
        var r = S.remotes[targetId]; r.alive = false; r.hp = 0; r.deadT = 0;
        burst(r.mesh.position.clone().setY(1.2), 0xe10600, 34);
        if (killerId === myId) { window.VSAudio.kill(); hitmarker(true); }
      }
      if (roomInfo && roomInfo.teamScores) S.teamScores = roomInfo.teamScores.slice();
      if (roomInfo && roomInfo.zone) this.setZone(roomInfo.zone, roomInfo.alive);
      if (isOnlineBr() && S.spectating) cycleSpectator(1);
      updateHUD();
      if (scores && (!S.mpMode || S.mpMode === 'ffa')) {
        Object.keys(scores).forEach(function (id) {
          if (scores[id].kills >= 10 && !S.ended)
            endMatch(id === myId, id === myId ? 'You reached 10 kills first' : nameOf(id) + ' reached 10 kills first');
        });
      }
    },
    setMpInfo: function (info) {
      if (!S || !info) return;
      if (info.mode) S.mpMode = info.mode;
      if (info.team != null) S.myTeam = info.team;
      if (info.teamScores) S.teamScores = info.teamScores.slice();
      if (info.zone) this.setZone(info.zone, info.alive);
      updateHUD();
    },
    remoteMatchOver: function (msg, myId, nameOf) {
      if (!S || S.mode !== 'multiplayer' || S.ended) return;
      if (msg.room && msg.room.teamScores) S.teamScores = msg.room.teamScores.slice();
      if (msg.scores && msg.scores[myId]) {
        S.kills = msg.scores[myId].kills; S.deaths = msg.scores[myId].deaths;
      }
      if (isOnlineBr()) {
        if (msg.placement) S.placement = msg.placement;
        var brWon = S.mpMode === 'brduo'
          ? (msg.winnerTeam != null && msg.winnerTeam === S.myTeam)
          : msg.winnerId === myId;
        if (brWon) S.placement = 1;
        S.spectating = false;
        endMatch(brWon, brWon
          ? (S.mpMode === 'brduo' ? 'Your duo is the last team standing!'
                                  : 'Last player standing — Online BR champion!')
          : 'Winner: ' + nameOf(msg.winnerId) +
            (S.placement ? ' · you placed #' + S.placement : ''));
      } else if (msg.winnerTeam != null) {
        var wonTeam = msg.winnerTeam === S.myTeam;
        endMatch(wonTeam, wonTeam
          ? 'Your team reached 10 first — ' + S.teamScores[S.myTeam] + '–' + S.teamScores[1 - S.myTeam]
          : 'Enemy team reached 10 first — ' + S.teamScores[S.myTeam] + '–' + S.teamScores[1 - S.myTeam]);
      } else {
        endMatch(msg.winnerId === myId, msg.winnerId === myId
          ? 'You reached 10 kills first' : nameOf(msg.winnerId) + ' reached 10 kills first');
      }
    },
    remoteRespawn: function (playerId, x, y, z, hp, myId) {
      if (!S) return;
      if (playerId === myId) {
        S.player.alive = true; S.player.hp = hp; S.playerDeadT = 0;
        S.player.mesh.rotation.x = 0; S.vel.set(0, 0, 0); S.vy = 0;
        S.player.mesh.position.set(x, y, z);
        banner('BACK IN THE FIGHT', 1400);
      } else if (S.remotes[playerId]) {
        var r = S.remotes[playerId];
        r.alive = true; r.hp = hp; r.deadT = 0; r.mesh.rotation.x = 0;
        r.mesh.visible = true; r.hb.fg.scale.x = 1.18;
        r.mesh.position.set(x, y, z); r.target = { x: x, y: y, z: z, ry: r.target.ry };
        r.buffer = [{ t: performance.now(), x: x, y: y, z: z, ry: r.target.ry, act: 0 }];
      }
      updateHUD();
    }
  };
})();
