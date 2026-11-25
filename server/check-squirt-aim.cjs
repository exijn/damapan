// Quick headless check for the squirt-angle fix and the physics-driven aim
// guide. Not a test suite -- just prints numbers to eyeball once. Run
// `npm run build` first.
const { cueStrikeSpeed } = require('./dist/game/cueStrike');
const { impactPoint } = require('./dist/game/impactPoint');
const { TABLE_SPECS } = require('./dist/game/tableSpec');
const { strikeCueBall } = require('./dist/game/engine');
const { createBall, stepPhysics } = require('./dist/game/physics');
const { PHYSICS_DT } = require('./dist/game/constants');

const spec = TABLE_SPECS.threecushion;
const R = spec.ballRadius;

console.log('=== squirt angle vs side-spin dial (power=50%) ===');
for (const dial of [0, 0.25, 0.5, 1.0]) {
  const point = impactPoint(0, dial, R);
  const strike = cueStrikeSpeed(0.5, point.vertical, point.lateral, R, spec.ballMass);
  const deg = (strike.squirtAngle * 180) / Math.PI;
  const lateralAt1m = Math.tan(strike.squirtAngle) * 1;
  console.log(`side=${(dial * 100).toFixed(0)}%  squirt=${deg.toFixed(3)} deg  lateral@1m=${(lateralAt1m * 1000).toFixed(1)}mm`);
}

console.log('\n=== guide/real-shot first-contact agreement (same function, so this is a sanity check not a diff) ===');
function run(name, { cuePos, objectPos, angle, power, spinSide = 0, spinTop = 0 }) {
  const balls = [createBall('white', cuePos, R, spec.ballMass)];
  if (objectPos) balls.push(createBall('red1', objectPos, R, spec.ballMass));
  const cue = balls[0];
  strikeCueBall(cue, { angleRad: angle, power, spinTop, spinSide, mode: 'normal' });
  const events = [];
  let elapsed = 0;
  let firstContact = null;
  for (let i = 0; i < 3000 && !firstContact; i++) {
    stepPhysics(balls, PHYSICS_DT, elapsed, events, spec);
    elapsed += PHYSICS_DT;
    const ev = events.find((e) => (e.type === 'cushion' && e.ball === 'white') || e.type === 'ball-ball');
    if (ev) firstContact = { x: cue.pos.x, y: cue.pos.y, type: ev.type };
  }
  console.log(`${name}: first=${firstContact.type} at (${firstContact.x.toFixed(4)}, ${firstContact.y.toFixed(4)})`);
}
run('straight shot', { cuePos: { x: -0.5, y: 0 }, objectPos: { x: 0.2, y: 0 }, angle: 0, power: 0.5 });
run('spin shot (80% side)', { cuePos: { x: -0.5, y: 0 }, objectPos: { x: 0.2, y: 0 }, angle: 0, power: 0.5, spinSide: 0.8 });
run('cushion-first shot', { cuePos: { x: 0, y: 0 }, angle: 0, power: 0.5 });
