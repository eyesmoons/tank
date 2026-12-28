import test from 'node:test';
import assert from 'node:assert/strict';

import { TankGame, STATUS } from '../src/game.js';
import {
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  ENEMY_TYPES,
  WAVES,
  resolveEnemyType,
} from '../src/config.js';

const STEP = 1 / 30;
const DIFFICULTY_IDS = ['easy', 'medium', 'high'];
const ENEMY_KINDS = Object.keys(ENEMY_TYPES);
const SCALED_FIELDS = ['hp', 'damage', 'speed', 'fireInterval', 'aimJitter'];

const near = (actual, expected, eps = 1e-9, label = '') =>
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${label}expected ${actual} to be within ${eps} of ${expected}`,
  );

function input(overrides = {}) {
  return { moveX: 0, moveZ: 0, aimX: null, aimZ: null, shooting: false, ...overrides };
}

function assertEnemyMatches(enemy, kind, difficultyId) {
  const expected = resolveEnemyType(kind, difficultyId);
  for (const field of SCALED_FIELDS) {
    near(enemy[field], expected[field], 1e-9, `${difficultyId}.${kind}.${field} `);
  }
  assert.equal(enemy.radius, expected.radius);
  assert.equal(enemy.bulletSpeed, expected.bulletSpeed);
  assert.equal(enemy.range, expected.range);
  assert.equal(enemy.preferredRange, expected.preferredRange);
  assert.equal(enemy.turretTurnRate, expected.turretTurnRate);
  assert.equal(enemy.strafeFactor, expected.strafeFactor);
  assert.equal(enemy.score, expected.score);
  assert.equal(enemy.scale, expected.scale);
  assert.equal(enemy.fireTimer, expected.firstShotDelay);
  assert.equal(enemy.spawnGrace, expected.spawnGrace);
}

// ------------------------------------------------------------ configuration

test('difficulty presets expose frozen easy, medium and high values', () => {
  assert.equal(DEFAULT_DIFFICULTY, 'medium');
  assert.equal(Object.isFrozen(DIFFICULTIES), true);
  assert.deepEqual(Object.keys(DIFFICULTIES), DIFFICULTY_IDS);

  for (const id of DIFFICULTY_IDS) {
    const preset = DIFFICULTIES[id];
    assert.equal(Object.isFrozen(preset), true, `${id} preset should be frozen`);
    assert.equal(Object.isFrozen(preset.modifiers), true, `${id} modifiers should be frozen`);
    assert.equal(preset.id, id);
    for (const field of ['name', 'enName', 'description']) {
      assert.equal(typeof preset[field], 'string', `${id}.${field}`);
      assert.ok(preset[field].length > 0, `${id}.${field} must not be empty`);
    }
    assert.deepEqual(Object.keys(preset.modifiers), SCALED_FIELDS);
    for (const field of SCALED_FIELDS) {
      assert.equal(typeof preset.modifiers[field], 'number', `${id}.modifiers.${field}`);
      assert.ok(Number.isFinite(preset.modifiers[field]), `${id}.modifiers.${field} must be finite`);
      assert.ok(preset.modifiers[field] > 0, `${id}.modifiers.${field} must be positive`);
    }
  }

  assert.deepEqual(DIFFICULTIES.easy.modifiers, {
    hp: 0.75,
    damage: 0.75,
    speed: 0.92,
    fireInterval: 1.25,
    aimJitter: 1.4,
  });
  assert.deepEqual(DIFFICULTIES.medium.modifiers, {
    hp: 1,
    damage: 1,
    speed: 1,
    fireInterval: 1,
    aimJitter: 1,
  });
  assert.deepEqual(DIFFICULTIES.high.modifiers, {
    hp: 1.3,
    damage: 1.25,
    speed: 1.08,
    fireInterval: 0.85,
    aimJitter: 0.65,
  });
});

test('resolveEnemyType preserves base fields and scales only hostile combat stats', () => {
  const snapshot = JSON.parse(JSON.stringify(ENEMY_TYPES));

  for (const kind of ENEMY_KINDS) {
    const base = ENEMY_TYPES[kind];
    const medium = resolveEnemyType(kind, 'medium');
    assert.notEqual(medium, base);
    assert.equal(Object.isFrozen(medium), false);
    assert.deepEqual(medium, base);

    for (const id of ['easy', 'high']) {
      const modifiers = DIFFICULTIES[id].modifiers;
      const resolved = resolveEnemyType(kind, id);
      assert.notEqual(resolved, base);
      assert.deepEqual(Object.keys(resolved), Object.keys(base));
      for (const field of Object.keys(base)) {
        if (SCALED_FIELDS.includes(field)) {
          near(resolved[field], base[field] * modifiers[field], 1e-9, `${id}.${kind}.${field} `);
        } else {
          assert.equal(resolved[field], base[field], `${id}.${kind}.${field}`);
        }
      }
    }
  }

  for (const kind of ENEMY_KINDS) {
    const base = ENEMY_TYPES[kind];
    const easy = resolveEnemyType(kind, 'easy');
    const high = resolveEnemyType(kind, 'high');
    assert.ok(easy.hp < base.hp && easy.damage < base.damage && easy.speed < base.speed);
    assert.ok(easy.fireInterval > base.fireInterval && easy.aimJitter > base.aimJitter);
    assert.ok(high.hp > base.hp && high.damage > base.damage && high.speed > base.speed);
    assert.ok(high.fireInterval < base.fireInterval && high.aimJitter < base.aimJitter);
  }

  const baseRadius = ENEMY_TYPES.scout.radius;
  const derived = resolveEnemyType('scout', 'easy');
  derived.hp = 9999;
  derived.radius = 9999;
  assert.equal(ENEMY_TYPES.scout.hp * DIFFICULTIES.easy.modifiers.hp, resolveEnemyType('scout', 'easy').hp);
  assert.equal(ENEMY_TYPES.scout.radius, baseRadius);
  assert.deepEqual(ENEMY_TYPES, snapshot);
});

test('resolveEnemyType rejects unknown kinds and difficulties without mutating base data', () => {
  const snapshot = JSON.parse(JSON.stringify(ENEMY_TYPES));

  for (const kind of ['missing', 'toString', 'constructor', '__proto__', null, undefined, 7]) {
    assert.throws(() => resolveEnemyType(kind, 'medium'), RangeError);
  }
  for (const id of ['missing', 'toString', 'constructor', '__proto__', null, undefined, 7, '']) {
    assert.throws(() => resolveEnemyType('scout', id), RangeError);
  }
  assert.deepEqual(ENEMY_TYPES, snapshot);
});

// --------------------------------------------------------------- selection

test('difficulty selection defaults to medium and is validated only in the menu', () => {
  const game = new TankGame({ seed: 70 });
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.selectedDifficultyId, DEFAULT_DIFFICULTY);

  for (const id of ['easy', 'high', 'medium']) {
    assert.equal(game.selectDifficulty(id), true);
    assert.equal(game.selectedDifficultyId, id);
  }

  for (const invalid of [
    'missing',
    'toString',
    'constructor',
    '__proto__',
    null,
    undefined,
    '',
    1,
    {},
  ]) {
    assert.equal(game.selectDifficulty(invalid), false);
    assert.equal(game.selectedDifficultyId, 'medium');
  }

  // Tank and difficulty selections are independent in the menu.
  assert.equal(game.selectPlayerType('raider'), true);
  assert.equal(game.selectDifficulty('high'), true);
  assert.equal(game.selectedPlayerTypeId, 'raider');
  assert.equal(game.selectedDifficultyId, 'high');
  assert.equal(game.selectPlayerType('bastion'), true);
  assert.equal(game.selectedDifficultyId, 'high');

  game.start();
  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.selectDifficulty('easy'), false);
  assert.equal(game.selectedDifficultyId, 'high');

  assert.equal(game.pause(), true);
  assert.equal(game.selectDifficulty('easy'), false);
  assert.equal(game.selectedDifficultyId, 'high');

  for (const status of [STATUS.WON, STATUS.LOST]) {
    game.status = status;
    assert.equal(game.selectDifficulty('easy'), false);
    assert.equal(game.selectedDifficultyId, 'high');
  }
});

// ------------------------------------------------------- applied consistency

test('spawned enemies materialize the active difficulty without compounding', () => {
  for (const id of DIFFICULTY_IDS) {
    for (const kind of ENEMY_KINDS) {
      const game = new TankGame({ seed: 71 });
      assert.equal(game.selectDifficulty(id), true);
      game.start();
      game.drainEvents();
      const enemy = game._spawnEnemy(kind);
      assertEnemyMatches(enemy, kind, id);
    }
  }
});

test('every enemy in the level catalog resolves once per difficulty without mutating source data', () => {
  const catalogSnapshot = JSON.parse(JSON.stringify(WAVES));
  const kindsInCatalog = new Set();
  for (const wave of WAVES) {
    for (const enemy of wave.enemies) kindsInCatalog.add(enemy.kind);
  }
  assert.deepEqual([...kindsInCatalog].sort(), [...ENEMY_KINDS].sort());

  for (const id of DIFFICULTY_IDS) {
    const modifiers = DIFFICULTIES[id].modifiers;
    for (const kind of kindsInCatalog) {
      const base = ENEMY_TYPES[kind];
      const resolved = resolveEnemyType(kind, id);
      for (const field of SCALED_FIELDS) {
        assert.ok(Number.isFinite(resolved[field]), `${id}.${kind}.${field} must be finite`);
        assert.ok(resolved[field] > 0, `${id}.${kind}.${field} must be positive`);
        near(resolved[field], base[field] * modifiers[field], 1e-9, `${id}.${kind}.${field} `);
      }
      if (id === 'medium') {
        assert.deepEqual(resolved, base, `medium.${kind} must equal the base definition`);
      }
    }

    const game = new TankGame({ seed: 7100 });
    assert.equal(game.selectDifficulty(id), true);
    game.start();
    game.drainEvents();
    for (const kind of kindsInCatalog) {
      const enemy = game._spawnEnemy(kind);
      assertEnemyMatches(enemy, kind, id);
      const hpModifier = modifiers.hp;
      near(
        enemy.hp,
        ENEMY_TYPES[kind].hp * hpModifier,
        1e-9,
        `${id}.${kind}.hp single application `,
      );
      if (hpModifier !== 1) {
        assert.notEqual(
          enemy.hp,
          ENEMY_TYPES[kind].hp * hpModifier * hpModifier,
          `${id}.${kind}.hp must not compound`,
        );
      }
    }
  }

  assert.deepEqual(JSON.parse(JSON.stringify(WAVES)), catalogSnapshot);
});

test('difficulty multipliers do not consume random numbers during spawn', () => {
  const spawnSignature = (difficultyId) => {
    const game = new TankGame({ seed: 20260412 });
    assert.equal(game.selectDifficulty(difficultyId), true);
    game.start();
    const enemy = game._spawnEnemy('scout');
    return {
      x: enemy.x,
      z: enemy.z,
      rot: enemy.rot,
      turretRot: enemy.turretRot,
      strafeDir: enemy.strafeDir,
      strafeTimer: enemy.strafeTimer,
    };
  };

  assert.deepEqual(spawnSignature('easy'), spawnSignature('medium'));
  assert.deepEqual(spawnSignature('easy'), spawnSignature('high'));
});

// ----------------------------------------------------------------- lifecycle

test('difficulty persists through restarts and can only be changed back in the menu', () => {
  const game = new TankGame({ seed: 72 });
  assert.equal(game.selectDifficulty('high'), true);
  assert.equal(game.selectPlayerType('raider'), true);
  game.start();

  assertEnemyMatches(game._spawnEnemy('scout'), 'scout', 'high');

  // Pause -> restart keeps both selections and applies high exactly once.
  assert.equal(game.pause(), true);
  assert.equal(game.selectDifficulty('easy'), false);
  assert.equal(game.start(), game);
  assert.equal(game.selectedDifficultyId, 'high');
  assert.equal(game.selectedPlayerTypeId, 'raider');
  assertEnemyMatches(game._spawnEnemy('heavy'), 'heavy', 'high');

  // Defeat -> redeploy keeps both selections.
  game.player.hp = 5;
  game._hitPlayer({ damage: 9999, sourceId: 0, x: 0, z: 0 });
  assert.equal(game.status, STATUS.LOST);
  assert.equal(game.selectDifficulty('easy'), false);
  assert.equal(game.start(), game);
  assert.equal(game.selectedDifficultyId, 'high');
  assert.equal(game.selectedPlayerTypeId, 'raider');
  assertEnemyMatches(game._spawnEnemy('gunner'), 'gunner', 'high');

  // Victory -> redeploy keeps both selections.
  game.status = STATUS.WON;
  assert.equal(game.selectDifficulty('easy'), false);
  assert.equal(game.start(), game);
  assert.equal(game.selectedDifficultyId, 'high');
  assertEnemyMatches(game._spawnEnemy('scout'), 'scout', 'high');

  // Returning to the menu retains the selection until the player changes it.
  game.toMenu();
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.selectedDifficultyId, 'high');
  assert.equal(game.selectDifficulty('easy'), true);
  game.start();
  assert.equal(game.selectedDifficultyId, 'easy');
  assert.equal(game.selectedPlayerTypeId, 'raider');
  const easyScout = game._spawnEnemy('scout');
  assertEnemyMatches(easyScout, 'scout', 'easy');
  near(
    easyScout.hp,
    ENEMY_TYPES.scout.hp * DIFFICULTIES.easy.modifiers.hp,
    1e-9,
    'easy hp should not stack ',
  );
});

test('identical seeds, difficulty and inputs produce identical simulations', () => {
  const snapshot = (difficultyId) => {
    const game = new TankGame({ seed: 4242 });
    assert.equal(game.selectDifficulty(difficultyId), true);
    game.start();
    const controls = input({ moveX: 0.35, moveZ: -0.8, aimX: -4, aimZ: -10, shooting: true });
    for (let i = 0; i < 210; i++) {
      game.update(STEP, {
        ...controls,
        aimX: Math.sin(i * 0.11) * 12,
        aimZ: Math.cos(i * 0.07) * 10,
      });
    }
    return {
      status: game.status,
      time: game.time,
      score: game.score,
      stats: game.stats,
      player: {
        x: game.player.x,
        z: game.player.z,
        rot: game.player.rot,
        turretRot: game.player.turretRot,
        hp: game.player.hp,
      },
      enemies: game.enemies.map((enemy) => ({
        id: enemy.id,
        kind: enemy.kind,
        x: enemy.x,
        z: enemy.z,
        rot: enemy.rot,
        turretRot: enemy.turretRot,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        speed: enemy.speed,
        damage: enemy.damage,
        fireInterval: enemy.fireInterval,
        aimJitter: enemy.aimJitter,
      })),
      bullets: game.bullets.map((bullet) => ({ x: bullet.x, z: bullet.z, owner: bullet.owner })),
    };
  };

  for (const id of DIFFICULTY_IDS) {
    const first = snapshot(id);
    const second = snapshot(id);
    assert.deepEqual(first, second, `${id} simulation should be deterministic`);
    assert.ok(first.stats.shotsFired > 0, `${id} script should exercise live combat`);
  }
});
