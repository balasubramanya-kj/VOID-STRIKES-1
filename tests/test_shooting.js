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
assert(T.zonePhase(62).phase === 1 && T.zonePhase(42).phase === 2 &&
       T.zonePhase(16).phase === 4 && T.zonePhase(8).damage > T.zonePhase(62).damage);
console.log('PASS BR solo/duo/squad plans + zone phases');

console.log('\nALL SHOOTING LOGIC TESTS PASSED');
