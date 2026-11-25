const assert = require('node:assert/strict');
const { BilliardsEngine } = require('./dist/game/engine');
const { createBall } = require('./dist/game/physics');
const { PHYSICS_DT } = require('./dist/game/constants');
const { TABLE_SPECS } = require('./dist/game/tableSpec');

function shot(mode, power, spinTop, spinSide, angle, withObject = false) {
  const engine = new BilliardsEngine(mode, { name: 'solo', targetScore: 50, finishCushionMin: 0 });
  const spec = TABLE_SPECS[mode], radius = spec.ballRadius;
  engine.moving = false;
  const startY = withObject ? -spec.height * .18 : 0;
  engine.balls = [createBall('white', { x: -spec.width * .3, y: startY }, radius)];
  if (withObject) engine.balls.push(createBall('red1', { x: -spec.width * .3 + .20, y: startY }, radius));
  assert(engine.shoot({ angleRad: angle, power, spinTop, spinSide, mode: 'normal' }));
  const cue = engine.balls[0];
  const launch = Math.hypot(cue.vel.x, cue.vel.y);
  let distance = 0, contacted = false, contactStep = -1, afterContactSpeed = null, reverse = false, forward = false, firstRailY = null;
  for (let i = 0; engine.moving && i < 30000; i++) {
    const before = { ...cue.pos };
    engine.step(PHYSICS_DT);
    distance += Math.hypot(cue.pos.x - before.x, cue.pos.y - before.y);
    if (withObject && !contacted && engine.balls[1].vel.x > .02) {
      contacted = true;
      contactStep = i;
      afterContactSpeed = Math.hypot(cue.vel.x, cue.vel.y);
    }
    if (contacted && i - contactStep < 250 && cue.vel.x < -.03) reverse = true;
    if (contacted && i - contactStep < 250 && cue.vel.x > .03) forward = true;
    if (firstRailY === null && Math.abs(cue.pos.x) > spec.width / 2 - radius - .002) firstRailY = cue.pos.y;
  }
  assert(!engine.moving, 'shot settles before safety limit');
  return { launch, distance, contacted, afterContactSpeed, reverse, forward, firstRailY, cue };
}

const center = shot('threecushion', .55, 0, 0, 0, true);
const draw = shot('threecushion', .55, -1, 0, 0, true);
const follow = shot('threecushion', .55, 1, 0, 0, true);
console.log('center hit: cue speed at contact', center.afterContactSpeed?.toFixed(3), 'm/s');
console.log('low hit: draw back', draw.reverse);
console.log('top hit: forward after contact', follow.forward, 'draw reversal', follow.reverse);
assert(center.contacted && center.afterContactSpeed < center.launch * .08);
assert(draw.contacted && draw.reverse);
assert(follow.contacted && follow.forward && !follow.reverse);
const left = shot('threecushion', .6, 0, -.8, 0.24);
const right = shot('threecushion', .6, 0, .8, -0.24);
console.log('one-cushion mirrored left/right:', left.firstRailY?.toFixed(3), right.firstRailY?.toFixed(3));
assert(left.firstRailY !== null && right.firstRailY !== null && Math.abs(left.firstRailY + right.firstRailY) < .1);
for (const mode of ['fourball', 'threecushion']) {
  const result = shot(mode, 1, 0, 0, .16);
  const circuit = 2 * (TABLE_SPECS[mode].width + TABLE_SPECS[mode].height);
  console.log(mode, '100% center travel:', result.distance.toFixed(3), 'm =', (result.distance / circuit).toFixed(3), 'circuits');
  // The owner chose the pre-rewrite response over the newer, longer travel.
  // Lock down its measured circuit distance so future tuning is explicit.
  const previousCircuits = mode === 'fourball' ? 1.168 : 1.041;
  assert(Math.abs(result.distance / circuit - previousCircuits) < .03);
}
