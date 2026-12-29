#!/usr/bin/env node
/* v1.6 shooting-pipeline logic harness: falloff, recoil pattern,
   spread/bloom states, capsule hit zones, swept projectile (no
   tunneling), obstacle occlusion + penetration thickness.
   Run: node tests/test_shooting.js */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

global.window = { addEventListener() {}, matchMedia: () => ({ matches: false }) };
global.document = { getElementById: () => null, addEventListener() {} };
Object.defineProperty(global, 'navigator', { value: { maxTouchPoints: 0 }, configurable: true });
global.innerWidth = 1280; global.innerHeight = 720;

const src = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'game.js'), 'utf8');
eval(src);
const T = global.window.VSGame._test;
assert(T && T.damageAtRange, '_test math exported');

// --- damage falloff ---
assert.strictEqual(T.damageAtRange('ar', 10), 18);
assert(Math.abs(T.damageAtRange('ar', 72) - 18 * 0.55) < 1e-9);
const mid = T.damageAtRange('ar', 48.5);
assert(mid < 18 && mid > 18 * 0.55, 'mid falloff ' + mid);
assert.strictEqual(T.damageAtRange('smg', 5), 11);
assert(Math.abs(T.damageAtRange('sniper', 190) - 85 * 0.85) < 1e-9);
console.log('PASS damage falloff');

// --- recoil pattern: learnable, cycles, climbs ---
const r0 = T.recoilOffset('ar', 0), r1 = T.recoilOffset('ar', 1);
const rCycle = T.recoilOffset('ar', T.WEAPONS.ar.recoil.length);
assert(r0.pitch > 0 && r1.pitch > r0.pitch, 'pattern climbs');
assert.deepStrictEqual(rCycle, r0, 'pattern cycles');
assert(T.recoilOffset('sniper', 0).pitch > T.recoilOffset('ar', 0).pitch);
console.log('PASS recoil pattern');

// --- spread / bloom states ---
const hip = T.spreadAngle('ar', 0, {});
const ads = T.spreadAngle('ar', 0, { ads: true });
const crouch = T.spreadAngle('ar', 0, { crouch: true });
const moving = T.spreadAngle('ar', 0, { moving: true });
const jumping = T.spreadAngle('ar', 0, { airborne: true, moving: true });
const bloomed = T.spreadAngle('ar', T.WEAPONS.ar.bloomMax, {});
assert(ads < hip && crouch < hip, 'ads/crouch tighten');
assert(moving > hip && jumping > moving, 'moving/jumping widen');
assert(bloomed > hip, 'bloom widens');
assert.strictEqual(T.spreadAngle('ar', 0, {}), T.WEAPONS.ar.spread, 'first-shot accuracy');
console.log('PASS spread/bloom states');

// --- capsule hit zones ---
const origin = { x: -20, y: 1.25, z: -30 };
const dirX = { x: 1, y: 0, z: 0 };
const target = { x: -10, y: 0, z: -30 };
const FACE_SHOOTER = -Math.PI / 2; // facing -x, toward the ray origin
let hit = T.rayVsFighter(origin, dirX, 95, target, FACE_SHOOTER, false, 0);
assert(hit && hit.zone === 'torso' && hit.mult === 1, JSON.stringify(hit));
assert(Math.abs(hit.dist - 10) < 0.6, 'torso dist ' + hit.dist);
hit = T.rayVsFighter({ x: -20, y: 1.7, z: -30 }, dirX, 95, target, FACE_SHOOTER, false, 0);
assert(hit && hit.zone === 'head' && hit.mult === 1.8, JSON.stringify(hit));
hit = T.rayVsFighter({ x: -20, y: 0.45, z: -29.82 }, dirX, 95, target, FACE_SHOOTER, false, 0);
assert(hit && hit.zone === 'legs' && hit.mult === 0.75, JSON.stringify(hit));
hit = T.rayVsFighter({ x: -20, y: 1.25, z: -26 }, dirX, 95, target, FACE_SHOOTER, false, 0);
assert.strictEqual(hit, null, 'clean miss');
console.log('PASS head/torso/legs hit zones + miss');

// --- swept projectile: fast segment cannot tunnel through torso ---
hit = T.segmentVsFighter({ x: -13, y: 1.25, z: -30 }, { x: -7, y: 1.25, z: -30 }, target, FACE_SHOOTER, false);
assert(hit && hit.zone === 'torso', 'swept hit ' + JSON.stringify(hit));
console.log('PASS swept projectile (no tunneling)');

// --- obstacle occlusion + penetration thickness ---
// Building at (0,-14) 12x8: ray along +z from (0,1.25,-30) hits it first.
let world = T.rayVsWorld({ x: 0, y: 1.25, z: -30 }, { x: 0, y: 0, z: 1 }, 95, 0);
assert(world && world.obstacle && world.obstacle[5] === 'building', JSON.stringify(world));
assert(world.dist < 12.5, 'building before target at 25m');
// Wall at (-12,-4) 2 wide: thickness 2 (< 2.6) => penetrable.
world = T.rayVsWorld({ x: -20, y: 1.25, z: -4 }, dirX, 95, 0);
assert(world && world.obstacle[5] === 'wall', JSON.stringify(world));
assert(Math.abs((world.exitDist - world.dist) - 2) < 0.01, 'wall thickness');
// Ground hit for downward ray.
world = T.rayVsWorld({ x: 0, y: 2, z: 40 }, { x: 0, y: -1, z: 0 }, 95, 0);
assert(world && world.obstacle === null && Math.abs(world.dist - 2) < 1e-9);
console.log('PASS obstacle occlusion / penetration thickness / ground');

// --- VOID STRIKES X BR team plans + zone phases ---
let plan = T.brTeamPlan('solo');
assert(plan.teamSize === 1 && plan.allies === 0 && plan.enemyTeams === 7 && plan.total === 8, JSON.stringify(plan));
plan = T.brTeamPlan('duo');
assert(plan.teamSize === 2 && plan.allies === 1 && plan.enemyTeams === 3 && plan.total === 8, JSON.stringify(plan));
plan = T.brTeamPlan('squad');
assert(plan.teamSize === 4 && plan.allies === 3 && plan.enemyTeams === 1 && plan.total === 8, JSON.stringify(plan));
assert(T.brTeamPlan('bogus').kind === 'solo');
assert(T.sameTeam(0, 0) && !T.sameTeam(0, 1) && !T.sameTeam(null, 0));
assert(T.zonePhase(92).phase === 1 && T.zonePhase(64).phase === 2 &&
       T.zonePhase(44).phase === 3 && T.zonePhase(16).phase === 5 &&
       T.zonePhase(8).damage > T.zonePhase(92).damage);
console.log('PASS BR solo/duo/squad plans + zone phases');


// --- Phase 2 loot table ---
const kinds = new Set();
for (let i = 0; i < 200; i++) kinds.add(T.lootRoll(i / 200));
['ammo','bandage','weapon','medkit','shield','grenade','scope','grip','extmag','helmet','vest']
  .forEach(k => assert(kinds.has(k), 'loot table missing ' + k));
assert.strictEqual(T.lootRoll(0), 'ammo');
assert(T.LOOT_DEFS.airdrop.rarity === 'legendary');
console.log('PASS loot table covers all kinds');

// --- Phase 2 attachments / armor / heals ---
let st = T.attachmentStats('ar', {});
assert(st.mag === 30 && st.zoom === 55 && st.recoilMult === 1);
st = T.attachmentStats('ar', { extmag: true, scope: true, grip: true });
assert(st.mag === 45, 'extmag +50% ' + st.mag);
assert(Math.abs(st.zoom - 55 * 0.72) < 1e-9 && st.recoilMult === 0.72 && st.spreadMult < 0.82);
assert(T.attachmentStats('sniper', { extmag: true }).mag === 8);
assert(T.armorReduction(0, 0) === 0);
assert(Math.abs(T.armorReduction(3, 3) - 0.30) < 1e-9, 'lv3+lv3 = -30%');
assert(T.armorReduction(2, 1) > T.armorReduction(1, 1));
assert(T.healAmount('medkit') === 50 && T.healAmount('bandage') === 20 &&
       T.healAmount('shield') === 50);
console.log('PASS attachment stats / armor tiers / heal amounts');

// --- Phase 2 vehicle physics ---
let v = { x: 0, z: 0, yaw: 0, speed: 0 };
for (let i = 0; i < 240; i++) v = T.vehicleStep(v, { throttle: 1, steer: 0 }, 1 / 60);
assert(v.speed > 18 && v.speed <= 24, 'top speed capped ' + v.speed);
assert(v.z > 40 && Math.abs(v.x) < 0.01, 'drives forward +z at yaw 0');
const cruise = v.speed;
for (let i = 0; i < 120; i++) v = T.vehicleStep(v, { throttle: -1, steer: 0 }, 1 / 60);
assert(v.speed < cruise - 8, 'brake slows hard');
for (let i = 0; i < 240; i++) v = T.vehicleStep(v, { throttle: -1, steer: 0 }, 1 / 60);
assert(v.speed >= -8.5 && v.speed < -4, 'reverse capped ' + v.speed);
// steering: right turn decreases yaw (player convention), only while moving
let parked = T.vehicleStep({ x: 0, z: 0, yaw: 1, speed: 0 }, { throttle: 0, steer: 1 }, 0.5);
assert(Math.abs(parked.yaw - 1) < 1e-9, 'no steering while parked');
let turning = { x: 0, z: 0, yaw: 0, speed: 14 };
for (let i = 0; i < 60; i++) turning = T.vehicleStep(turning, { throttle: 1, steer: 1 }, 1 / 60);
assert(turning.yaw < -0.6 && turning.x < -2, 'right turn from +z heads -x, yaw=' + turning.yaw);
// handbrake stops faster than coasting
let hb = { x: 0, z: 0, yaw: 0, speed: 20 }, coast = { x: 0, z: 0, yaw: 0, speed: 20 };
for (let i = 0; i < 60; i++) {
  hb = T.vehicleStep(hb, { throttle: 0, steer: 0, handbrake: true }, 1 / 60);
  coast = T.vehicleStep(coast, { throttle: 0, steer: 0 }, 1 / 60);
}
assert(hb.speed < coast.speed * 0.4, 'handbrake ' + hb.speed + ' vs coast ' + coast.speed);
// run-over damage curve
assert(T.runOverDamage(4) === 0 && T.runOverDamage(10) > 40 &&
       T.runOverDamage(24) <= 95 && T.runOverDamage(-12) > 40);
console.log('PASS vehicle physics (accel/brake/reverse/steer/handbrake/run-over)');

// --- Phase 3 ranked tiers + RP math ---
const R = T.ranked;
assert(R && R.SEASON === 'SEASON 1 — VOID AWAKENING');
assert.deepStrictEqual(R.TIERS.map(t => [t.name, t.min]),
  [['Bronze',0],['Silver',500],['Gold',1200],['Platinum',2200],
   ['Diamond',3500],['Heroic',5200],['Grandmaster',7500]]);
assert(T.rankTier(0).name === 'Bronze' && T.rankTier(499).name === 'Bronze');
assert(T.rankTier(500).name === 'Silver' && T.rankTier(1199).name === 'Silver');
assert(T.rankTier(1200).name === 'Gold' && T.rankTier(2200).name === 'Platinum');
assert(T.rankTier(3500).name === 'Diamond' && T.rankTier(5200).name === 'Heroic');
assert(T.rankTier(7500).name === 'Grandmaster' && T.rankTier(99999).next === null);
assert(T.rankTier(400).next.name === 'Silver' && T.rankTier(400).next.toGo === 100);
assert(R.TIERS.every(t => t.icon && t.color), 'every tier has icon + color');
// BR: placement + kills + win, minus tier entry cost
assert.strictEqual(T.rpDelta({mode:'br', won:true, placement:1, kills:5}, 0), 45 + 30 + 15);
assert.strictEqual(T.rpDelta({mode:'br', won:false, placement:8, kills:0}, 0), 0);
assert.strictEqual(T.rpDelta({mode:'br', won:false, placement:3, kills:2}, 1300), 24 + 12 - 8);
// poor finish at high tier loses RP; a win still gains
assert(T.rpDelta({mode:'br', won:false, placement:8, kills:0}, 8000) === -45);
assert(T.rpDelta({mode:'br', won:false, placement:6, kills:1}, 4000) < 0);
assert(T.rpDelta({mode:'br', won:true, placement:1, kills:3}, 8000) > 0);
// other modes incl. online: kills + win - entry; loss at high tier can lose
assert.strictEqual(T.rpDelta({mode:'multiplayer', won:true, kills:10}, 0), 40 + 25);
assert.strictEqual(T.rpDelta({mode:'tdm', won:false, kills:2}, 600), 10 - 4);
assert(T.rpDelta({mode:'multiplayer', won:false, kills:1}, 6000) === 5 - 32);
assert.strictEqual(T.rpDelta({mode:'training', won:true, kills:99}, 0), 30 + 25, 'training kill cap');
// floor at 0 + delta clamp
let applied = T.applyRp(10, -45);
assert(applied.after === 0 && applied.delta === -10, 'RP floored at 0');
applied = T.applyRp(490, 30);
assert(applied.after === 520 && applied.tierBefore.name === 'Bronze' &&
       applied.tierAfter.name === 'Silver', 'tier-up across boundary');
assert(T.rpDelta({mode:'br', won:true, placement:1, kills:99}, 0) <= 90, 'delta clamped');
console.log('PASS ranked tiers / RP formula / high-tier loss / floor');

// --- Phase 4 shotgun pellets + DMR ---
assert.strictEqual(T.WEAPONS.shotgun.pellets, 8);
assert.strictEqual(T.pelletDamage('shotgun', 3), 72, 'all pellets point blank');
assert(Math.abs(T.pelletDamage('shotgun', 26) - 72 * 0.18) < 1e-9, 'pellet falloff floor');
assert(T.pelletDamage('shotgun', 10, 3) < T.pelletDamage('shotgun', 10, 8));
assert.strictEqual(T.pelletDamage('shotgun', 3, 99), 72, 'pellet count capped');
assert.strictEqual(T.damageAtRange('dmr', 40), 42);
assert(Math.abs(T.damageAtRange('dmr', 130) - 42 * 0.62) < 1e-9);
assert(T.WEAPONS.dmr.interval > T.WEAPONS.ar.interval && !T.WEAPONS.dmr.auto, 'DMR semi-auto');
assert(T.recoilOffset('shotgun', 0).pitch > T.recoilOffset('ar', 0).pitch);
assert(T.spreadAngle('shotgun', 0, {}) > T.spreadAngle('ar', 0, {}));
assert(T.spreadAngle('dmr', 0, { ads: true }) < T.spreadAngle('ar', 0, { ads: true }));
const botWeapons = new Set();
for (let i = 0; i < 100; i++) botWeapons.add(T.botWeaponRoll(i / 100));
['ar','smg','shotgun','dmr','sniper'].forEach(w => assert(botWeapons.has(w), 'bots use ' + w));
console.log('PASS shotgun pellets / DMR / bot weapon roll');

// --- Phase 4 bigger BR map ---
assert.strictEqual(T.setArenaForMode('br'), 72);
assert.strictEqual(T.getArena(), 72);
const brObs = T.getObstacles();
assert(brObs.length > 70, 'BR obstacle count ' + brObs.length);
brObs.forEach(o => {
  assert(Math.abs(o[0]) + o[2] / 2 <= 74 && Math.abs(o[1]) + o[3] / 2 <= 74,
    'obstacle inside BR bounds ' + JSON.stringify(o));
});
assert.strictEqual(T.BR_DISTRICTS.length, 5);
assert.strictEqual(T.districtAt(-52, -50), 'WAREHOUSE YARD');
assert.strictEqual(T.districtAt(54, -52), 'RIDGE HILL');
assert.strictEqual(T.districtAt(-54, 50), 'VOID FOREST');
assert.strictEqual(T.districtAt(52, 50), 'RIVER BRIDGE');
assert.strictEqual(T.districtAt(0, 0), 'CITY CENTRE');
T.BR_SPAWNS.forEach(sp => assert(Math.abs(sp[0]) <= 72 && Math.abs(sp[1]) <= 72, 'BR spawn in bounds'));
T.LOOT_SPOTS.forEach(sp => assert(Math.abs(sp[0]) <= 72 && Math.abs(sp[1]) <= 72, 'loot in bounds'));
assert(T.inRiver(38, 49), 'wading the river');
assert(!T.inRiver(52, 49), 'bridge deck is dry');
assert(!T.inRiver(0, 0), 'city centre dry');
// warehouse blocks a ray in BR; same ray is clear on the base map
let wh = T.rayVsWorld({ x: -58, y: 1.25, z: -40 }, { x: 0, y: 0, z: -1 }, 60, 0);
assert(wh && wh.obstacle && wh.obstacle[5] === 'warehouse', JSON.stringify(wh));
assert.strictEqual(T.setArenaForMode('tdm'), 48, 'other modes keep base map');
assert.strictEqual(T.getObstacles().length, 21, 'base obstacles only');
wh = T.rayVsWorld({ x: -58, y: 1.25, z: -40 }, { x: 0, y: 0, z: -1 }, 60, 0);
assert(!wh || !wh.obstacle, 'no warehouse on base map');
console.log('PASS Phase 4 BR map bounds / districts / river / mode isolation');

// --- Phase 5 missions ---
const M = T.missions;
assert(M && M.DEFS.daily.length === 5 && M.DEFS.weekly.length === 6);
assert.strictEqual(M.dateKey(new Date(2026, 11, 29)), '2026-12-29');
// week key = Monday of that week (2026-12-29 is a Tuesday -> Mon 28th)
assert.strictEqual(M.weekKey(new Date(2026, 11, 29)), '2026-12-28');
assert.strictEqual(M.weekKey(new Date(2026, 11, 28)), '2026-12-28');
assert.strictEqual(M.weekKey(new Date(2027, 0, 3)), '2026-12-28'); // Sunday
let achProf = { coins: 100, rp: 50 };
let done = M.applyResult(achProf,
  { mode: 'br', won: true, placement: 1, kills: 10, headshots: 5,
    revives: 2, lootPickups: 8, vehicleDistance: 650 },
  new Date(2026, 11, 29));
const doneIds = done.map(d => d.id).sort();
assert.deepStrictEqual(doneIds,
  ['d_drive', 'd_head', 'd_kills', 'd_loot', 'd_revive'],
  'all daily missions complete: ' + doneIds);
assert.strictEqual(achProf.missions.weekly.w_wins.progress, 1);
assert.strictEqual(achProf.missions.weekly.w_top3.progress, 1);
assert.strictEqual(achProf.missions.weekly.w_kills.progress, 10);
// claim pays once, then refuses
let claim = M.claim(achProf, 'daily', 'd_kills', new Date(2026, 11, 29));
assert(claim && claim.coins === 120 && claim.rp === 15);
assert.strictEqual(achProf.coins, 220); assert.strictEqual(achProf.rp, 65);
assert.strictEqual(M.claim(achProf, 'daily', 'd_kills', new Date(2026, 11, 29)), null, 'no double claim');
assert.strictEqual(M.claim(achProf, 'weekly', 'w_kills', new Date(2026, 11, 29)), null, 'incomplete not claimable');
assert.strictEqual(M.claim(achProf, 'daily', 'nope', new Date(2026, 11, 29)), null, 'unknown mission');
// progress caps at target; negative stats ignored
M.applyResult(achProf, { mode: 'tdm', kills: 999, headshots: -5 }, new Date(2026, 11, 29));
assert.strictEqual(achProf.missions.weekly.w_kills.progress, 60, 'capped at target');
assert.strictEqual(achProf.missions.weekly.w_head.progress, 5, 'negative ignored');
// next day resets daily, keeps weekly (same week)
M.ensure(achProf, new Date(2026, 11, 30));
assert.strictEqual(achProf.missions.daily.d_kills.progress, 0, 'daily reset');
assert.strictEqual(achProf.missions.daily.d_kills.claimed, false);
assert.strictEqual(achProf.missions.weekly.w_kills.progress, 60, 'weekly kept');
// next Monday resets weekly
M.ensure(achProf, new Date(2027, 0, 4));
assert.strictEqual(achProf.missions.weekly.w_kills.progress, 0, 'weekly reset');
// corrupt profile data is repaired/clamped
let bad = { missions: { dailyKey: '2026-12-29', weeklyKey: '2026-12-28',
  daily: { d_kills: { progress: 9999, claimed: 1 } }, weekly: {} } };
M.ensure(bad, new Date(2026, 11, 29));
assert.strictEqual(bad.missions.daily.d_kills.progress, 10, 'clamped to target');
assert.strictEqual(bad.missions.daily.d_kills.claimed, true);
assert.strictEqual(bad.missions.weekly.w_wins.progress, 0, 'missing entries rebuilt');
console.log('PASS Phase 5 missions (progress/claim/reset/clamp)');

// --- Phase 5 day/night + weather ---
assert.strictEqual(T.weatherForRoll(0), 'clear');
assert.strictEqual(T.weatherForRoll(0.54), 'clear');
assert.strictEqual(T.weatherForRoll(0.55), 'rain');
assert.strictEqual(T.weatherForRoll(0.79), 'rain');
assert.strictEqual(T.weatherForRoll(0.80), 'fog');
assert.strictEqual(T.weatherForRoll(1), 'fog');
assert.strictEqual(T.weatherForRoll(-3), 'clear', 'roll clamped');
const day = T.dayNightAt(0.1), sunset = T.dayNightAt(0.6), night = T.dayNightAt(0.82);
assert.strictEqual(day.phase, 'DAY');
assert.strictEqual(sunset.phase, 'SUNSET');
assert.strictEqual(night.phase, 'NIGHT');
assert(day.sun > sunset.sun && sunset.sun > night.sun, 'sun fades');
assert(night.lamp > day.lamp && night.night > 0.7 && day.night < 0.1);
assert.deepStrictEqual(T.dayNightAt(1.1).phase, 'DAY', 'cycle wraps');
assert.deepStrictEqual(T.dayNightAt(-0.18).phase, 'NIGHT', 'negative wraps');
[0, 0.25, 0.5, 0.75, 0.99].forEach(t => {
  const dn = T.dayNightAt(t);
  dn.fog.concat(dn.sky, dn.sunCol).forEach(c =>
    assert(c >= 0 && c <= 1, 'colour in range at ' + t));
});
assert.strictEqual(T.weatherVisibility('clear', 0), 1);
assert(T.weatherVisibility('rain', 0) < 1 && T.weatherVisibility('fog', 0) < T.weatherVisibility('rain', 0));
assert(T.weatherVisibility('clear', 1) < 1, 'night shrinks visibility');
assert(T.weatherVisibility('fog', 1) > 0.3, 'never blind');
console.log('PASS Phase 5 day/night cycle + weather rolls/visibility');

// --- Phase 5 MVP + kill feed ---
assert.strictEqual(T.pickMvp([]), null);
assert.strictEqual(T.pickMvp(null), null);
let mvp = T.pickMvp([
  { name: 'A', kills: 3, damage: 300, shots: 100, hits: 50, revives: 0 },
  { name: 'B', kills: 5, damage: 200, shots: 100, hits: 20, revives: 1 },
  { name: 'C', kills: 5, damage: 900, shots: 10, hits: 9, revives: 0 }
]);
assert.strictEqual(mvp.name, 'C', 'damage+accuracy break kill tie');
assert.strictEqual(mvp.accuracy, 90);
mvp = T.pickMvp([{ name: 'Solo', kills: 0, damage: 0, shots: 0, hits: 0, revives: 2 }]);
assert.strictEqual(mvp.accuracy, 0, 'no shots = 0% not NaN');
assert(T.mvpScore({ kills: 1 }) > T.mvpScore({ damage: 90 }), 'kill outweighs chip damage');
assert.strictEqual(T.killFeedKind({ headshot: true }).label, 'HEADSHOT');
assert.strictEqual(T.killFeedKind({ vehicle: true }).label, 'RUN OVER');
assert.strictEqual(T.killFeedKind({ downed: true }).label, 'DOWNED');
assert.strictEqual(T.killFeedKind({ revived: true }).label, 'REVIVED');
assert.strictEqual(T.killFeedKind({ weapon: 'shotgun' }).icon, '💥');
assert.strictEqual(T.killFeedKind({}).label, 'ELIMINATED');
console.log('PASS Phase 5 MVP scoring + kill-feed kinds');

// --- Phase 5 WRAITH operator (characters.js, DOM-light load) ---
const charSrc = fs.readFileSync(
  path.join(__dirname, '..', 'frontend', 'js', 'characters.js'), 'utf8');
eval(charSrc);
const roster = global.window.VSCharacters;
assert(roster && Array.isArray(roster.CHARACTERS), 'roster exported');
assert.strictEqual(roster.CHARACTERS.length, 9, '9 operators');
const wraith = roster.CHARACTERS.find(c => c.id === 'wraith');
assert(wraith, 'WRAITH exists');
assert.strictEqual(wraith.price, 1100);
assert.strictEqual(wraith.rarity, 'MYTHIC');
assert.strictEqual(wraith.weapon, 'dmr');
assert.strictEqual(wraith.ability.name, 'VOID VEIL');
assert(wraith.ability.cd > 0 && wraith.ability.dur > 0 && wraith.bio.length > 40);
assert.strictEqual(wraith.outfit, 'wraith');
assert(roster.OUTFITS.wraith, 'VOID VEIL outfit defined');
const ids = roster.CHARACTERS.map(c => c.id);
assert.strictEqual(new Set(ids).size, 9, 'unique operator ids');
roster.CHARACTERS.forEach(c => {
  assert(c.hp > 0 && c.speed > 0 && c.ability && c.ability.name, c.id + ' complete');
  assert(roster.OUTFITS[c.outfit], c.id + ' outfit exists');
});
console.log('PASS Phase 5 WRAITH operator + 9-operator roster');


// --- Phase 6 perf profile / dynamic resolution / frame stats ---
const autoTouch = T.perfProfile({ graphics: 'auto' }, true);
assert.strictEqual(autoTouch.dprCap, 1.0);
assert.strictEqual(autoTouch.hd, 1, 'touch HD = light glow only');
assert.strictEqual(autoTouch.shadowSize, 0, 'no shadows auto touch');
assert(autoTouch.detailDist < 9 && autoTouch.midDist < 20, 'stricter LOD than v2.4');
assert(autoTouch.dynReact <= 0.4, 'faster dyn-res reaction');
const lowEnd = T.perfProfile({ graphics: 'auto', lowEnd: true }, true);
assert(lowEnd.dprCap < autoTouch.dprCap && lowEnd.particleCap < autoTouch.particleCap);
assert.strictEqual(lowEnd.hd, 0); assert(lowEnd.rainPoints < autoTouch.rainPoints);
assert(lowEnd.hudMs > autoTouch.hudMs, 'HUD throttled harder low-end');
const hdPc = T.perfProfile({ graphics: 'high', hdEffects: 'on' }, false);
assert.strictEqual(hdPc.hd, 2); assert.strictEqual(hdPc.shadowSize, 2048);
assert.strictEqual(T.perfProfile({ graphics: 'medium' }, false).shadowSize, 1024);
assert.strictEqual(T.perfProfile({ graphics: 'high' }, true).shadowSize, 512);
assert.strictEqual(T.perfProfile({ hdEffects: 'off' }, false).hd, 0);
assert(T.dynStep(1, 30, 16.7, 0.55) < 0.9, 'big cut when badly over');
assert(T.dynStep(1, 19, 16.7, 0.55) < 1, 'small cut when over');
assert(T.dynStep(0.8, 10, 16.7, 0.55) > 0.8, 'climbs back with headroom');
assert.strictEqual(T.dynStep(0.55, 40, 16.7, 0.55), 0.55, 'floor respected');
assert.strictEqual(T.dynStep(1, 10, 16.7, 0.55), 1, 'cap respected');
let fstats = T.frameStats([16, 17, 16, 33, 16]);
assert(fstats.avg > 19 && fstats.max === 33 && fstats.p95 >= 17 && fstats.fps > 40);
assert.deepStrictEqual(T.frameStats([]), { avg: 0, p95: 0, max: 0, fps: 0, count: 0 });
console.log('PASS Phase 6 perf profile + dyn-res + frame stats');

// --- Phase 6 Battle Pass ---
const BP = T.battlePass;
assert(BP && BP.REWARDS.length === 20, '20 tiers');
assert.strictEqual(BP.XP_PER_TIER, 100);
assert.strictEqual(BP.tierFor(0), 0); assert.strictEqual(BP.tierFor(99), 0);
assert.strictEqual(BP.tierFor(100), 1); assert.strictEqual(BP.tierFor(99999), 20);
assert(BP.matchXp({ kills: 0 }) >= 20, 'match always pays XP');
assert(BP.matchXp({ mode: 'br', won: true, placement: 1, kills: 8, headshots: 3 }) >
       BP.matchXp({ mode: 'tdm', kills: 2 }), 'win/placement/kills pay more');
assert(BP.matchXp({ kills: 999 }) <= 180, 'XP capped');
let bp = { coins: 50, unlockedSkins: [] };
let gain = BP.addXp(bp, 650);
assert.strictEqual(gain.afterTier, 6);
assert.deepStrictEqual(gain.claimable, [1, 2, 3, 4, 5, 6]);
let r3 = BP.claim(bp, 3);
assert(r3 && r3.skin === 'neon' && bp.unlockedSkins.includes('neon'));
assert.strictEqual(BP.claim(bp, 3), null, 'no double claim');
assert.strictEqual(BP.claim(bp, 7), null, 'locked tier not claimable');
let r5 = BP.claim(bp, 5);
assert.strictEqual(bp.pass.title, 'VOID ROOKIE');
BP.addXp(bp, 100); // tier 7
let r7 = BP.claim(bp, 7);
assert(r7 && r7.emote === 'flex' && bp.pass.emotes.includes('flex'));
BP.addXp(bp, 99999);
assert.strictEqual(bp.pass.xp, 2000, 'XP capped at tier 20');
let r20 = BP.claim(bp, 20);
assert(r20 && r20.title === 'GRAND VOID' && r20.coins === 1000);
assert(bp.coins >= 1050, 'coins paid: ' + bp.coins);
// corrupt pass repaired
let badPass = { pass: { xp: -50, claimed: [1, 1, 99, 'x'], emotes: 'no' } };
BP.ensure(badPass);
assert.strictEqual(badPass.pass.xp, 0);
assert.deepStrictEqual(badPass.pass.claimed, [1]);
assert.deepStrictEqual(badPass.pass.emotes, []);
console.log('PASS Phase 6 Battle Pass tiers/rewards/claim/clamp');


// --- Phase 7 clan / friends lite ---
const CLAN = T.clan;
assert(CLAN, 'clan exported');
assert.strictEqual(CLAN.cleanTag('[vo id!]'), 'VOID');
assert.strictEqual(CLAN.cleanTag('toolongtag'), 'TOOLO');
assert.strictEqual(CLAN.cleanName('  <Void>  Legion '), 'Void Legion');
assert(/^VOID-[A-Z0-9]{5}$/.test(CLAN.friendCodeFor('RAVEN')));
assert.strictEqual(CLAN.friendCodeFor('raven'), CLAN.friendCodeFor('RAVEN'), 'code stable');
let cp = { name: 'BRO', clan: { tag: 'void', name: 'Void Legion', color: 'red', xp: -5 },
           friends: [{ name: 'RAVEN' }, { name: 'raven' }, 'junk', { name: '<X>' }] };
CLAN.ensure(cp);
assert.strictEqual(cp.clan.tag, 'VOID');
assert.strictEqual(cp.clan.color, '#ff2a1f', 'bad colour repaired');
assert.strictEqual(cp.clan.xp, 0);
assert.strictEqual(cp.friends.length, 2, 'friends deduped/cleaned');
assert.strictEqual(CLAN.displayName(cp), '[VOID] BRO');
assert.strictEqual(CLAN.displayName({ name: 'SOLO' }), 'SOLO');
let f1 = CLAN.addFriend(cp, '[NOVA] FALCON');
assert(f1 && f1.tag === 'NOVA' && f1.name === 'FALCON');
assert.strictEqual(CLAN.addFriend(cp, 'falcon'), f1, 'no duplicate friend');
let f2 = CLAN.addFriend(cp, 'VOID-AB3K9');
assert(f2 && f2.code === 'VOID-AB3K9');
assert.strictEqual(CLAN.addFriend(cp, '   '), null);
assert(CLAN.removeFriend(cp, 'VOID-AB3K9'));
assert.strictEqual(CLAN.levelFor(0).level, 1);
assert.strictEqual(CLAN.levelFor(300).level, 2);
assert(CLAN.levelFor(999999).level <= 30);
let beforeXp = cp.clan.xp;
let cg = CLAN.applyResult(cp, { mode: 'br', won: true, kills: 5, revives: 1, placement: 1 });
assert(cg.gained > 0 && cp.clan.xp === beforeXp + cg.gained);
assert.strictEqual(CLAN.applyResult({ name: 'X' }, { kills: 9 }).gained, 0, 'no clan = no XP');
console.log('PASS Phase 7 clan/friends lite + clan XP/levels');

// --- Phase 7 Gun Game ---
const GG = T.gunGame;
assert.deepStrictEqual(GG.ORDER, ['smg', 'shotgun', 'ar', 'dmr', 'sniper']);
assert.strictEqual(GG.weaponFor(0), 'smg');
assert.strictEqual(GG.weaponFor(99), 'sniper');
let lvl = 0, steps = 0;
while (true) { const a = GG.advance(lvl); steps++; if (a.finished) break; lvl = a.level; }
assert.strictEqual(steps, 5, '5 kills to clear all weapons');
assert.strictEqual(GG.advance(4).finished, true, 'final-weapon kill wins');
assert.strictEqual(GG.advance(0).weapon, 'shotgun');
assert.strictEqual(GG.leader([{ name: 'A', level: 2, kills: 9 },
  { name: 'B', level: 3, kills: 1 }]).name, 'B');
assert.strictEqual(GG.leader([]), null);
console.log('PASS Phase 7 Gun Game progression');

// --- Phase 7 spectator + killcam ring buffer ---
const SPEC = T.spectator;
let buf = [];
for (let i = 0; i <= 10; i++) {
  buf = SPEC.pushSample(buf, { t: i * 500,
    player: { x: i, y: 0, z: 0, yaw: 0 },
    bots: { KILLER: { x: i * 2, y: 0, z: 5, yaw: 1, alive: true, team: 'enemy' } } }, 4000);
}
assert(buf[0].t >= 1000, 'old samples trimmed: ' + buf[0].t);
let kcMid = SPEC.sampleAt(buf, 3250);
assert(Math.abs(kcMid.player.x - 6.5) < 0.01, 'player interpolated ' + kcMid.player.x);
assert(Math.abs(kcMid.bots.KILLER.x - 13) < 0.01, 'killer interpolated');
assert.strictEqual(SPEC.sampleAt([], 0), null);
let fighters = [
  { name: 'ALLY', alive: true, team: 'ally' },
  { name: 'DEAD', alive: false, team: 'enemy' },
  { name: 'FOE', alive: true, team: 'enemy' },
  { name: 'DROP', alive: true, dropping: true, team: 'enemy' }];
assert.strictEqual(SPEC.candidates(fighters).length, 2, 'dead/dropping skipped');
assert.strictEqual(SPEC.next(fighters, 'ALLY', 1).name, 'FOE');
assert.strictEqual(SPEC.next(fighters, 'FOE', 1).name, 'ALLY', 'wraps');
assert.strictEqual(SPEC.next(fighters, 'ALLY', -1).name, 'FOE', 'prev wraps');
assert.strictEqual(SPEC.next(fighters, 'GONE', 1).name, 'ALLY');
assert.strictEqual(SPEC.next([], null, 1), null);
console.log('PASS Phase 7 spectator cycling + killcam buffer/interpolation');

// --- Phase 7 aim trainer scoring ---
const TR = T.training;
assert(TR.hitScore(18, false, 10, 0) === 18);
assert(TR.hitScore(18, true, 50, 5) > TR.hitScore(18, false, 10, 0), 'headshot/range/streak pay');
assert(TR.killScore(true, 50, 5) > TR.killScore(false, 10, 0));
assert.strictEqual(TR.grade(3000, 60), 'S — VOID AIM');
assert.strictEqual(TR.grade(3000, 30), 'A — SHARPSHOOTER', 'S needs accuracy too');
assert.strictEqual(TR.grade(0, 0), 'E — KEEP PRACTISING');
console.log('PASS Phase 7 aim trainer scoring/grades');


// --- Phase 8 radio quick-chat ---
const RADIO = T.radio;
assert.strictEqual(RADIO.MESSAGES.length, 6);
['enemy','help','go','revive'].forEach(id => assert(RADIO.message(id), id));
assert.strictEqual(RADIO.message('nope'), null);
assert.strictEqual(RADIO.reply('help', 'ALLY-RAVEN').text, 'Hang on — coming to you!');
assert.strictEqual(RADIO.reply('help', null), null);
console.log('PASS Phase 8 radio messages + bot replies');

// --- Phase 8 achievements (20, retroactive, coins once, corrupt repair) ---
const ACH = T.achievements;
assert.strictEqual(ACH.DEFS.length, 20);
assert.strictEqual(new Set(ACH.DEFS.map(d => d.id)).size, 20, 'unique achIds');
let achP8 = { coins: 600, kills: 60, wins: 3, matches: 30, rp: 1300,
  unlocked: ['raven','ghost','nova','blaze','venom'],
  pass: { xp: 1050 }, clan: { xp: 900 },
  achievements: { bogus_id: 1 }, achStats: { headshots: -5, revives: 'x' } };
let achUnlocked = ACH.applyResult(achP8, { mode: 'br', won: true, placement: 1,
  headshots: 30, revives: 12, lootPickups: 55, vehicleDistance: 6000,
  damageDealt: 6000 });
let achIds = achUnlocked.map(d => d.id);
['first_blood','kills_50','win_1','matches_25','br_win','head_25','revive_10',
 'loot_50','drive_5k','damage_5k','rp_gold','operators_5','pass_10']
  .forEach(id => assert(achIds.includes(id), 'achUnlocked ' + id));
assert(!achP8.achievements.bogus_id, 'corrupt id repaired');
assert(achP8.coins > 600, 'coins paid ' + achP8.coins);
let achCoinsAfter = achP8.coins;
assert.strictEqual(ACH.applyResult(achP8, {}).length, 0, 'no double unlock');
assert.strictEqual(achP8.coins, achCoinsAfter, 'no double coin pay');
let achP8b = { coins: 0, kills: 0, wins: 0, matches: 0, rp: 0, unlocked: ['raven'] };
let achU2 = ACH.applyResult(achP8b, { mode: 'multiplayer', onlineMode: 'brduo',
  won: true, placement: 1 });
assert(achU2.map(d => d.id).includes('online_br_win'), 'online BR win achievement');
assert(achU2.map(d => d.id).includes('br_win'), 'counts as BR win too');
let achProg = ACH.progress(achP8b);
assert.strictEqual(achProg.length, 20);
assert(achProg.every(r => r.pct >= 0 && r.pct <= 100));
console.log('PASS Phase 8 achievements (20, retroactive, once-only coins)');

// --- Phase 8 online BR helpers + rp/missions count online BR as BR ---
const OBR = T.onlineBr;
assert(OBR.isOnlineBr('br') && OBR.isOnlineBr('brduo') && !OBR.isOnlineBr('ffa'));
assert.strictEqual(OBR.aliveCount([{alive:true},{alive:false},{alive:true}]), 2);
assert.strictEqual(OBR.winner([{id:'a',alive:true},{id:'b',alive:true}], 'br'), null);
assert.strictEqual(OBR.winner([{id:'a',alive:true},{id:'b',alive:false}], 'br').winnerId, 'a');
assert.strictEqual(OBR.winner(
  [{id:'a',alive:true,team:2},{id:'b',alive:true,team:2},{id:'c',alive:false,team:1}],
  'brduo').winnerTeam, 2);
assert.strictEqual(OBR.winner(
  [{id:'a',alive:true,team:0},{id:'b',alive:true,team:1}], 'brduo'), null);
assert(T.rpDelta({ mode: 'multiplayer', onlineMode: 'br', placement: 1,
  kills: 3, won: true }, 0) > 40, 'online BR placement RP');
console.log('PASS Phase 8 online BR winner/alive/RP helpers');

// --- Phase 8 motorbike vs buggy8 specs/lean/physics ---
assert(T.vehicleSpec('bike').maxSpeed > T.vehicleSpec('buggy').maxSpeed, 'bike8 faster');
assert(T.vehicleSpec('bike').hp < T.vehicleSpec('buggy').hp, 'bike8 fragile');
assert.strictEqual(T.vehicleSpec('bike').seats, 1);
assert.strictEqual(T.vehicleSpec('buggy').seats, 2, 'buggy8 passenger seat');
assert(Math.abs(T.vehicleLean('bike', 30, 1)) > Math.abs(T.vehicleLean('buggy', 30, 1)) * 3,
  'bike8 leans hard');
assert.strictEqual(T.vehicleLean('bike', 0, 1), 0, 'no lean parked');
let bike8 = { x: 0, z: 0, yaw: 0, speed: 0, kind: 'bike' };
let buggy8 = { x: 0, z: 0, yaw: 0, speed: 0, kind: 'buggy' };
for (let i = 0; i < 300; i++) {
  bike8 = T.vehicleStep(bike8, { throttle: 1, steer: 0 }, 1 / 60);
  buggy8 = T.vehicleStep(buggy8, { throttle: 1, steer: 0 }, 1 / 60);
}
assert(bike8.speed > buggy8.speed + 5, 'bike8 top speed ' + bike8.speed + ' vs ' + buggy8.speed);
assert(bike8.z > buggy8.z, 'bike8 covers more ground');
console.log('PASS Phase 8 motorbike specs/lean/physics + buggy8 seats');

console.log('\nALL SHOOTING + PHASE 2-8 LOGIC TESTS PASSED');
