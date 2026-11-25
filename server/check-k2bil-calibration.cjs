// Headless calibration harness: runs six fixed shots on the 3-cushion
// profile and prints cushion count, travel distance (in table perimeters)
// and final position for each, to compare by eye against the same shots
// played in K2Bil's free play (3구선 - 중대). Not an assertion suite -- just
// a fast, repeatable printout. Run `npm run build` first.
const { BilliardsEngine } = require('./dist/game/engine');
const { createBall } = require('./dist/game/physics');
const { PHYSICS_DT, MAX_SHOT_SIM_SECONDS } = require('./dist/game/constants');
const { TABLE_SPECS } = require('./dist/game/tableSpec');

const spec = TABLE_SPECS.threecushion;
const perimeter = 2 * (spec.width + spec.height);

function runShot(name, { cuePos, objectPos, angle, power, spinTop = 0, spinSide = 0 }) {
  const engine = new BilliardsEngine('threecushion', { name: 'solo', targetScore: 50, finishCushionMin: 0 });
  engine.moving = false;
  // step()'s per-tick closest-approach tracking reads the "opposite cue"
  // ball (yellow) every tick even headless, so it must exist or getBall()
  // throws; parked well clear of these shots' paths.
  const corner = (sx, sy) => ({ x: sx * (spec.width / 2 - spec.ballRadius - 0.01), y: sy * (spec.height / 2 - spec.ballRadius - 0.01) });
  engine.balls = [createBall('white', cuePos, spec.ballRadius, spec.ballMass), createBall('yellow', corner(1, 1), spec.ballRadius, spec.ballMass)];
  engine.balls.push(createBall('red1', objectPos ?? corner(1, -1), spec.ballRadius, spec.ballMass));
  engine.shoot({ angleRad: angle, power, spinTop, spinSide, mode: 'normal' });
  const cue = engine.balls[0];
  let distance = 0;
  const maxSteps = Math.ceil(MAX_SHOT_SIM_SECONDS / PHYSICS_DT) + 10;
  for (let i = 0; engine.moving && i < maxSteps; i++) {
    const before = { ...cue.pos };
    engine.step(PHYSICS_DT);
    distance += Math.hypot(cue.pos.x - before.x, cue.pos.y - before.y);
  }
  const cushionCount = engine.events.filter((e) => e.type === 'cushion' && e.ball === 'white').length;
  console.log(
    `${name}: cushions=${cushionCount} travel=${(distance / perimeter).toFixed(2)} perimeters ` +
    `final=(${cue.pos.x.toFixed(3)}, ${cue.pos.y.toFixed(3)})` +
    (objectPos ? ` object final=(${engine.getBall('red1').pos.x.toFixed(3)}, ${engine.getBall('red1').pos.y.toFixed(3)})` : '')
  );
}

runShot('1. center stop shot into straight object ball', {
  cuePos: { x: -spec.width * 0.3, y: 0 }, objectPos: { x: -spec.width * 0.3 + 0.25, y: 0 },
  angle: 0, power: 0.5,
});

runShot('2. full draw into object ball', {
  cuePos: { x: -spec.width * 0.3, y: 0 }, objectPos: { x: -spec.width * 0.3 + 0.25, y: 0 },
  angle: 0, power: 0.5, spinTop: -1,
});

runShot('3. full follow into object ball', {
  cuePos: { x: -spec.width * 0.3, y: 0 }, objectPos: { x: -spec.width * 0.3 + 0.25, y: 0 },
  angle: 0, power: 0.5, spinTop: 1,
});

runShot('4a. max side spin into one cushion (left english)', {
  cuePos: { x: 0, y: 0 }, angle: 0.3, power: 0.4, spinSide: -1,
});
runShot('4b. max side spin into one cushion (right english)', {
  cuePos: { x: 0, y: 0 }, angle: -0.3, power: 0.4, spinSide: 1,
});

runShot('5. full-power center hit along the long axis', {
  cuePos: { x: -spec.width / 2 + spec.ballRadius + 0.05, y: 0 }, angle: 0, power: 1,
});

runShot('6. soft 2-cushion shot', {
  cuePos: { x: 0, y: 0 }, angle: Math.PI / 4, power: 0.18,
});
