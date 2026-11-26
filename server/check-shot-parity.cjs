// The browser and server compile separate copies of the game engine. Drive
// both copies through the same real shots so a future physics edit cannot
// silently change only one side.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const output = mkdtempSync(join(tmpdir(), 'damapan-parity-'));
try {
  execFileSync(process.execPath, [join(__dirname, '../client/node_modules/typescript/bin/tsc'),
    '--ignoreConfig', '--module', 'commonjs', '--target', 'es2022',
    '--rootDir', join(__dirname, '../client/src/game'), '--outDir', output,
    join(__dirname, '../client/src/game/engine.ts'),
  ], { stdio: 'pipe' });
  const client = require(join(output, 'engine.js'));
  const clientPhysics = require(join(output, 'physics.js'));
  const server = require('./dist/game/engine');
  const serverPhysics = require('./dist/game/physics');
  const { TABLE_SPECS } = require('./dist/game/tableSpec');

  const cases = [
    ['fourball', 'center', { angleRad: .08, power: .65, spinTop: 0, spinSide: 0, mode: 'normal' }],
    ['fourball', 'side', { angleRad: -.24, power: .8, spinTop: .4, spinSide: .7, mode: 'normal' }],
    ['threecushion', 'draw', { angleRad: .16, power: .7, spinTop: -.8, spinSide: 0, mode: 'normal' }],
    ['threecushion', 'masse', { angleRad: -.1, power: .45, spinTop: -.4, spinSide: .5, mode: 'masse' }],
  ];
  for (const [mode, name, input] of cases) {
    const spec = TABLE_SPECS[mode];
    const positions = mode === 'fourball'
      ? [['white', -.55, -.12], ['yellow', .7, .3], ['red1', -.1, -.08], ['red2', .45, .18]]
      : [['white', -.65, -.14], ['yellow', .15, -.02], ['red1', .55, .2]];
    const make = (Engine, physics) => {
      const e = new Engine(mode, { name: 'A', targetScore: 15, finishCushionMin: 1 }, { name: 'B', targetScore: 15, finishCushionMin: 1 });
      e.balls = positions.map(([id, x, y]) => physics.createBall(id, { x, y }, spec.ballRadius));
      e.moving = false;
      return e;
    };
    const c = make(client.BilliardsEngine, clientPhysics);
    const s = make(server.BilliardsEngine, serverPhysics);
    assert.equal(c.shoot(input), true);
    assert.equal(s.shoot(input), true);
    let steps = 0;
    while ((c.moving || s.moving) && steps < 20000) {
      c.step(1 / 240);
      s.step(1 / 240);
      assert.equal(c.moving, s.moving, `${mode}/${name} settle step ${steps}`);
      if (steps % 120 === 0 || !c.moving) {
        assert.deepEqual(c.balls, s.balls, `${mode}/${name} ball state step ${steps}`);
        assert.deepEqual(c.events, s.events, `${mode}/${name} contact events step ${steps}`);
      }
      steps++;
    }
    assert.ok(steps < 20000, `${mode}/${name} did not settle`);
    assert.deepEqual(c.players, s.players, `${mode}/${name} players`);
    assert.deepEqual(c.lastOutcome, s.lastOutcome, `${mode}/${name} outcome`);
    assert.equal(c.turnIndex, s.turnIndex, `${mode}/${name} turn`);
    console.log(`PASS: ${mode}/${name} browser and server agree through ${steps} steps`);
  }
} finally {
  rmSync(output, { recursive: true, force: true });
}
