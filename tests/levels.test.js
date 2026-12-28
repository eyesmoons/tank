import test from 'node:test';
import assert from 'node:assert/strict';

import { ENEMY_TYPES, WAVES, TOTAL_ENEMIES } from '../src/config.js';

const EXPECTED_COMPOSITIONS = [
  { label: '侦察巡逻队', subtitle: 'SCOUT PATROL', scout: 3, gunner: 0, heavy: 0 },
  { label: '突击编队', subtitle: 'STRIKE TEAM', scout: 2, gunner: 2, heavy: 0 },
  { label: '钢铁围攻', subtitle: 'IRON SIEGE', scout: 2, gunner: 2, heavy: 1 },
  { label: '装甲前哨', subtitle: 'ARMORED OUTPOST', scout: 3, gunner: 2, heavy: 1 },
  { label: '交叉火力', subtitle: 'CROSSFIRE', scout: 3, gunner: 3, heavy: 1 },
  { label: '铁壁推进', subtitle: 'IRON WALL', scout: 2, gunner: 3, heavy: 2 },
  { label: '纵深伏击', subtitle: 'DEEP AMBUSH', scout: 3, gunner: 3, heavy: 2 },
  { label: '重装反击', subtitle: 'HEAVY COUNTER', scout: 2, gunner: 4, heavy: 2 },
  { label: '钢铁洪流', subtitle: 'STEEL TIDE', scout: 3, gunner: 3, heavy: 3 },
  { label: '终局围城', subtitle: 'FINAL SIEGE', scout: 3, gunner: 4, heavy: 3 },
];

const ORIGINAL_WAVES = [
  {
    label: '侦察巡逻队',
    subtitle: 'SCOUT PATROL',
    enemies: [
      { kind: 'scout', delay: 0.8 },
      { kind: 'scout', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
    ],
  },
  {
    label: '突击编队',
    subtitle: 'STRIKE TEAM',
    enemies: [
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 1.8 },
      { kind: 'scout', delay: 3.0 },
      { kind: 'gunner', delay: 4.2 },
    ],
  },
  {
    label: '钢铁围攻',
    subtitle: 'IRON SIEGE',
    enemies: [
      { kind: 'gunner', delay: 0.8 },
      { kind: 'scout', delay: 1.9 },
      { kind: 'heavy', delay: 3.0 },
      { kind: 'scout', delay: 4.2 },
      { kind: 'gunner', delay: 5.4 },
    ],
  },
];

test('the level catalog contains ten well-formed levels with 67 enemies total', () => {
  assert.equal(WAVES.length, 10);
  assert.equal(EXPECTED_COMPOSITIONS.length, 10);
  assert.equal(TOTAL_ENEMIES, 67);

  const labels = new Set();
  const subtitles = new Set();

  for (let index = 0; index < WAVES.length; index++) {
    const wave = WAVES[index];
    const expected = EXPECTED_COMPOSITIONS[index];

    assert.equal(typeof wave.label, 'string');
    assert.ok(wave.label.length > 0, `wave ${index + 1} label must not be empty`);
    assert.equal(typeof wave.subtitle, 'string');
    assert.ok(wave.subtitle.length > 0, `wave ${index + 1} subtitle must not be empty`);
    assert.equal(labels.has(wave.label), false, `duplicate label: ${wave.label}`);
    assert.equal(subtitles.has(wave.subtitle), false, `duplicate subtitle: ${wave.subtitle}`);
    labels.add(wave.label);
    subtitles.add(wave.subtitle);

    assert.equal(wave.label, expected.label);
    assert.equal(wave.subtitle, expected.subtitle);
    assert.ok(Array.isArray(wave.enemies), `wave ${index + 1} enemies must be an array`);
    assert.ok(wave.enemies.length > 0, `wave ${index + 1} must contain enemies`);

    const counts = { scout: 0, gunner: 0, heavy: 0 };
    let previousDelay = -Infinity;
    for (const enemy of wave.enemies) {
      assert.ok(Object.hasOwn(ENEMY_TYPES, enemy.kind), `unknown enemy kind: ${enemy.kind}`);
      assert.ok(Number.isFinite(enemy.delay), `wave ${index + 1} delay must be finite`);
      assert.ok(enemy.delay >= 0, `wave ${index + 1} delay must be non-negative`);
      assert.ok(enemy.delay >= previousDelay, `wave ${index + 1} delays must be ordered`);
      previousDelay = enemy.delay;
      counts[enemy.kind]++;
    }

    assert.deepEqual(counts, {
      scout: expected.scout,
      gunner: expected.gunner,
      heavy: expected.heavy,
    });
  }

  const totalCounted = WAVES.reduce((sum, wave) => sum + wave.enemies.length, 0);
  assert.equal(totalCounted, 67);
  assert.equal(TOTAL_ENEMIES, totalCounted);

  const heavyCount = WAVES.reduce(
    (sum, wave) => sum + wave.enemies.filter((enemy) => enemy.kind === 'heavy').length,
    0,
  );
  assert.equal(heavyCount, 15);
});

test('the first three levels remain identical to the original baseline', () => {
  assert.equal(WAVES.length >= ORIGINAL_WAVES.length, true);

  for (let index = 0; index < ORIGINAL_WAVES.length; index++) {
    const wave = WAVES[index];
    const original = ORIGINAL_WAVES[index];
    assert.equal(wave.label, original.label);
    assert.equal(wave.subtitle, original.subtitle);
    assert.deepEqual(
      wave.enemies.map((enemy) => ({ kind: enemy.kind, delay: enemy.delay })),
      original.enemies,
    );
  }
});
