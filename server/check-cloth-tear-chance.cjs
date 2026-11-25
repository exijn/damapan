const assert = require('node:assert/strict');
const { CLOTH_TEAR_CHANCE_DEFAULT, resolveClothTearChance, CLOTH_TEAR_CHANCE, rollClothTear } = require('./dist/game/clothTear');

assert.equal(CLOTH_TEAR_CHANCE_DEFAULT, 0.05, 'permanent default must stay 5%');

delete process.env.DAMAPAN_CLOTH_TEAR_TEST_CHANCE;
assert.equal(resolveClothTearChance(), CLOTH_TEAR_CHANCE_DEFAULT, 'falls back to default when the override env var is unset');

process.env.DAMAPAN_CLOTH_TEAR_TEST_CHANCE = '0.5';
assert.equal(resolveClothTearChance(), 0.5, 'reads the temporary test override when set');

for (const bad of ['-0.1', '1.5', 'not-a-number', '']) {
  process.env.DAMAPAN_CLOTH_TEAR_TEST_CHANCE = bad;
  assert.equal(resolveClothTearChance(), CLOTH_TEAR_CHANCE_DEFAULT, `invalid override "${bad}" must fall back to the 5% default`);
}
delete process.env.DAMAPAN_CLOTH_TEAR_TEST_CHANCE;

// Deterministic fake-random threshold checks against whatever CLOTH_TEAR_CHANCE
// actually resolved to at module load -- never repeated-sampling based.
const below = () => Math.max(0, CLOTH_TEAR_CHANCE - 0.001);
const atOrAbove = () => Math.min(1, CLOTH_TEAR_CHANCE + 0.001);
assert.equal(rollClothTear({ mode: 'masse' }, below), true, 'a roll below the chance threshold tears the cloth');
assert.equal(rollClothTear({ mode: 'masse' }, atOrAbove), false, 'a roll at/above the chance threshold does not');
assert.equal(rollClothTear({ mode: 'normal' }, below), false, 'only masse shots are eligible, regardless of the roll');
assert.equal(rollClothTear({ mode: 'masse' }, () => 0), true, 'the roll is a single draw, not evaluated per tick');

console.log('PASS: cloth-tear chance default/override resolution and deterministic roll threshold', { resolvedChance: CLOTH_TEAR_CHANCE });
