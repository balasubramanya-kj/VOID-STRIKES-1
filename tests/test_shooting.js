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

console.log('\nALL SHOOTING + PHASE 2 + PHASE 3 + PHASE 4 LOGIC TESTS PASSED');
