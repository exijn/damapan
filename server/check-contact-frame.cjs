const assert = require('node:assert/strict');
require('tsx/cjs');
const {GameControls} = require('../client/src/render/gameControls.ts');
const {cueTipPosition,impactMarker,tableImpactPoint} = require('../client/src/game/impactPoint.ts');
const {BilliardsEngine} = require('./dist/game/engine');

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const radius = .03075;
const normalRight = cueTipPosition(0, 0, 0, 0, 1, radius, 'normal');
const rotatedRight = cueTipPosition(0, 0, Math.PI / 2, 0, 1, radius, 'normal');
assert.ok(normalRight.z < 0 && rotatedRight.x > 0, 'normal right follows the shooter as aim rotates');
close(normalRight.y, radius);

const overhead = tableImpactPoint(.5, .7, radius);
for (const angle of [0, Math.PI / 2, Math.PI]) {
  const tip = cueTipPosition(0, 0, angle, .5, .7, radius, 'masse');
  close(tip.x, overhead.x); close(tip.y, radius + overhead.y); close(tip.z, overhead.z);
}
assert.ok(overhead.x > 0 && overhead.z < 0, 'Masse right/up aim at right/top rails');
const marker = impactMarker(.5, .7, 'masse');
close(marker.left, 50 + overhead.x / radius * 50);
close(marker.top, 50 + overhead.z / radius * 50);
const corner = tableImpactPoint(1, 1, radius);
assert.ok(Math.hypot(corner.x, corner.z) <= radius * .82 + 1e-9, 'display and physics share the contact limit');

global.document = {activeElement:null,querySelector:()=>null};
global.HTMLElement = class HTMLElement {};
const key = (value) => ({key:value,repeat:false,ctrlKey:false,metaKey:false,altKey:false,preventDefault(){}});
const controls = new GameControls();
controls.spinTop = .4; controls.spinSide = -.3;
controls.keyDown(key('m'),false);
assert.equal(controls.stroke,'masse');
close(controls.spinTop,.4); close(controls.spinSide,-.3);
controls.spinTop = -.6; controls.spinSide = .8;
controls.aimAngle += 1;
controls.keyDown(key('m'),false);
close(controls.spinTop,.4); close(controls.spinSide,-.3);
controls.keyDown(key('m'),false);
close(controls.spinTop,-.6); close(controls.spinSide,.8);

function shoot(angleRad, spinTop, spinSide, mode) {
  const engine = new BilliardsEngine('threecushion',{name:'solo',targetScore:50,finishCushionMin:0});
  assert.equal(engine.shoot({angleRad,power:.5,spinTop,spinSide,mode}),true);
  return engine.getBall('white').angular;
}
assert.ok(shoot(0,0,1,'normal').y > 0, 'normal right-side contact keeps the verified spinSide sign');
assert.ok(shoot(Math.PI/2,0,1,'normal').y > 0, 'normal right-side yaw follows rotated aim');
assert.ok(shoot(0,0,-1,'normal').y < 0, 'normal left-side contact reverses yaw');
const neutralMasse = shoot(0,0,0,'masse');
assert.ok(shoot(0,1,0,'masse').x < neutralMasse.x, 'Masse top-rail offset changes torque around X');
assert.ok(shoot(0,0,1,'masse').z < neutralMasse.z, 'Masse right-rail offset changes torque around Z');
console.log('PASS: cue-relative normal and fixed-overhead Masse contact, marker, torque and mode selection');
