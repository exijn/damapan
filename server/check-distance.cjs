// Max-power circuit-count calibration: how many table perimeters a stop-shot
// cue ball travels on a clear path before friction settles it, for each power
// level and table spec. Target feel (per project notes): ~3-4 perimeters at
// full power for an "average adult male full stroke" -- not a measured
// physical constant, just a repeatable number to tune against.
// Uses the real engine (BilliardsEngine.shoot/step), not raw physics, so the
// power->speed curve and all friction/cushion stages are exactly what a real
// shot goes through. Run `npm run build` first.
const { BilliardsEngine } = require('./dist/game/engine');
const { PHYSICS_DT, MAX_SHOT_SIM_SECONDS } = require('./dist/game/constants');
const { TABLE_SPECS } = require('./dist/game/tableSpec');

for (const mode of ['fourball', 'threecushion']) {
  const spec = TABLE_SPECS[mode];
  const perimeter = 2 * (spec.width + spec.height);
  for (const power of [0.15, 0.5, 0.9, 1]) {
    const engine = new BilliardsEngine(mode, { name: 'solo', targetScore: 50, finishCushionMin: 0 });
    engine.moving = false;
    // Fourball engines start in "opening roll" state (this.opening = true)
    // until the first settle, at which point step() wipes this.events as
    // part of finishing the break -- force it off so our test shot's events
    // survive to be read after settling.
    engine.opening = false;
    // Cue ball starts free at table center; other required balls (fourball's
    // rules step() reads the "opposite cue" ball even headless) are tucked
    // into the far corners, out of a straight/bouncing path from center.
    const { createBall } = require('./dist/game/physics');
    const r = spec.ballRadius;
    const cx = spec.width / 2 - r - 0.002, cy = spec.height / 2 - r - 0.002;
    const cueBall = createBall('white', { x: 0, y: 0 }, r, spec.ballMass);
    engine.balls = [cueBall];
    if (mode === 'fourball') {
      engine.balls.push(
        createBall('yellow', { x: -cx, y: -cy }, r, spec.ballMass),
        createBall('red1', { x: cx, y: -cy }, r, spec.ballMass),
        createBall('red2', { x: -cx, y: cy }, r, spec.ballMass),
      );
    } else {
      engine.balls.push(
        createBall('yellow', { x: -cx, y: -cy }, r, spec.ballMass),
        createBall('red1', { x: cx, y: -cy }, r, spec.ballMass),
      );
    }
    engine.shoot({ angleRad: 0, power, spinTop: 0, spinSide: 0, mode: 'normal' });
    let distance = 0;
    const cue = engine.balls[0];
    const maxSteps = Math.ceil((MAX_SHOT_SIM_SECONDS * 20) / PHYSICS_DT);
    let steps = 0;
    const events = [];
    for (; engine.moving && steps < maxSteps; steps++) {
      const before = { ...cue.pos };
      engine.step(PHYSICS_DT);
      distance += Math.hypot(cue.pos.x - before.x, cue.pos.y - before.y);
    }
    const cushions = engine.events.filter((e) => e.type === 'cushion' && e.ball === 'white').length;
    const ballHits = engine.events.filter((e) => e.type === 'ball-ball').length;
    console.log(JSON.stringify({
      mode, power,
      perimeters: +(distance / perimeter).toFixed(3),
      distance: +distance.toFixed(3),
      seconds: +(steps / 240).toFixed(2),
      cushions,
      ballHits,
      settled: !engine.moving,
      stop: { x: +cue.pos.x.toFixed(3), y: +cue.pos.y.toFixed(3) },
    }));
  }
}
