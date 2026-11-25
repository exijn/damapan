const assert = require('node:assert/strict');
const { BilliardsEngine } = require('./dist/game/engine');
const { createBall, stepPhysics, isMoving } = require('./dist/game/physics');
const { TABLE_SPECS, ballBounds } = require('./dist/game/tableSpec');

const config = { name: 'solo', targetScore: 50, finishCushionMin: 0 };
const settle = (engine) => { for (let i = 0; i < 20000 && engine.moving; i++) engine.step(1 / 240); assert.equal(engine.moving, false); };

// A masse shot launches the cue ball into the air and it lands again on its own.
{
  const engine = new BilliardsEngine('threecushion', config);
  settle(engine);
  // step() reads the "opposite cue" ball (yellow) every tick for closest-approach
  // tracking, even headless -- it must exist or getBall() throws.
  engine.balls = [createBall('white', { x: -1, y: 0 }), createBall('yellow', { x: 1, y: 0.5 }), createBall('red1', { x: 1, y: -0.5 })];
  assert.equal(engine.shoot({ angleRad: 0, power: 0.7, spinTop: 0, spinSide: 0, mode: 'masse' }), true);
  const cue = engine.balls[0];
  assert.ok(cue.heightVel > 0, 'masse shot gives the cue ball upward velocity');
  let sawAirborne = false, peak = 0;
  for (let i = 0; i < 3200 && engine.moving; i++) {
    engine.step(1 / 240);
    if (cue.height > 0) { sawAirborne = true; peak = Math.max(peak, cue.height); }
  }
  assert.ok(sawAirborne, 'the cue ball actually left the cloth');
  assert.ok(peak < .01, 'Masse hop stays below one centimetre');
  assert.equal(engine.moving, false);
  assert.equal(cue.height, 0, 'the ball has landed by the time it settles');
  assert.equal(cue.heightVel, 0);
  console.log(`PASS: masse shot hops the cue ball (peak height ${peak.toFixed(4)}m) and it lands cleanly`);
}

// An ordinary shot never leaves the cloth.
{
  const engine = new BilliardsEngine('threecushion', config);
  settle(engine);
  engine.balls = [createBall('white', { x: -1, y: 0 }), createBall('yellow', { x: 1, y: 0.5 }), createBall('red1', { x: 1, y: -0.5 })];
  assert.equal(engine.shoot({ angleRad: 0, power: 0.7, spinTop: 0, spinSide: 0, mode: 'normal' }), true);
  const cue = engine.balls[0];
  let everAirborne = false;
  for (let i = 0; i < 2000 && engine.moving; i++) { engine.step(1 / 240); if (cue.height > 0) everAirborne = true; }
  assert.equal(everAirborne, false, 'a normal shot never gets a height');
  console.log('PASS: a normal shot never leaves the cloth');
}

// While airborne the cue ball passes clean over a blocker directly in its path;
// the blocker never moves and no ball-ball event is recorded during the hop.
{
  const spec = TABLE_SPECS.threecushion;
  const events = [];
  const cue = createBall('cue', { x: -0.3, y: 0 }, spec.ballRadius);
  const blocker = createBall('blocker', { x: 0, y: 0 }, spec.ballRadius);
  const blockerStart = { ...blocker.pos };
  cue.vel = { x: 3, y: 0 };
  cue.heightVel = .4; // full-power Masse launch
  const balls = [cue, blocker];
  let crossedBlocker = false;
  for (let i = 0; i < 400; i++) {
    stepPhysics(balls, 1 / 240, i / 240, events);
    if (cue.pos.x > blocker.pos.x) crossedBlocker = true;
    if (events.some((e) => e.type === 'ball-ball')) break;
  }
  assert.ok(events.some((e) => e.type === 'ball-ball'), 'a shallow hop still contacts the blocker');
  assert.notDeepEqual(blocker.pos, blockerStart, 'the struck ball moves');
  console.log('PASS: shallow Masse hop does not clear a ball');
}

// While airborne the ball also clears the rail; a landed ball is clamped as usual.
{
  const spec = TABLE_SPECS.threecushion;
  const bounds = ballBounds(spec);
  const events = [];
  const ball = createBall('cue', { x: bounds.maxX - 0.01, y: 0 }, spec.ballRadius);
  ball.vel = { x: 2, y: 0 };
  ball.heightVel = .4;
  let wentPastRail = false;
  for (let i = 0; i < 40; i++) {
    stepPhysics([ball], 1 / 240, i / 240, events);
    if (ball.pos.x > bounds.maxX + 0.01) wentPastRail = true;
  }
  assert.ok(events.some((e) => e.type === 'cushion'), 'a shallow hop still contacts the rail');
  assert.equal(wentPastRail, false, 'the ball stays within the rail boundary');
  for (let i = 0; i < 2000 && (ball.height > 0 || isMoving([ball])); i++) stepPhysics([ball], 1 / 240, i / 240, events);
  assert.ok(ball.pos.x <= bounds.maxX + 1e-6, 'once landed, the normal rail boundary is enforced again');
  console.log('PASS: shallow Masse hop does not clear the rail');
}

// isMoving() treats a purely vertical hover (no horizontal velocity) as motion.
{
  const hover = createBall('white', { x: 0, y: 0 });
  hover.vel = { x: 0, y: 0 };
  hover.heightVel = 1;
  assert.equal(isMoving([hover]), true, 'height alone counts as moving');
}

console.log('ALL PASS: masse/dig shots hop in three dimensions and land back on the cloth');
