import test from 'node:test';
import assert from 'node:assert/strict';

import { TankGame, STATUS } from '../src/game.js';
import {
  ARENA,
  PLAYER,
  PLAYER_TYPES,
  DEFAULT_PLAYER_TYPE,
  CRATE_HP,
  WAVE_CLEAR_HEAL,
} from '../src/config.js';

const STEP = 1 / 30;
const TYPE_IDS = Object.keys(PLAYER_TYPES);
const REQUIRED_STATS = [
  'maxHp',
  'speed',
  'radius',
  'turnDamp',
  'turretDamp',
  'fireInterval',
  'bulletSpeed',
  'bulletDamage',
  'bulletLife',
  'shellRadius',
  'muzzleOffset',
  'barrelLength',
];
const near = (actual, expected, eps = 1e-6, label = '') =>
  assert.ok(Math.abs(actual - expected) <= eps, `${label}expected ${actual} to be within ${eps} of ${expected}`);

function input(overrides = {}) {
  return { moveX: 0, moveZ: 0, aimX: null, aimZ: null, shooting: false, ...overrides };
}

function advance(game, seconds, controls = input()) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let i = 0; i < steps; i++) game.update(STEP, controls);
}

function quietArena(typeId, seed = 7) {
  const game = new TankGame({ seed });
  game.start(typeId);
  game.drainEvents();
  game.spawnQueue = [];
  game.waveActive = false;
  game.intermission = 0;
  return game;
}

function placePlayer(game, x, z, rot) {
  const player = game.player;
  player.x = x;
  player.z = z;
  player.rot = rot;
  player.turretRot = rot;
  player.vx = 0;
  player.vz = 0;
}

// ------------------------------------------------------------ configuration

test('player types are complete, frozen, distinct and keep the legacy alias', () => {
  assert.equal(Object.isFrozen(PLAYER_TYPES), true);
  assert.ok(TYPE_IDS.includes(DEFAULT_PLAYER_TYPE));
  assert.ok(TYPE_IDS.includes('vanguard'));
  assert.ok(TYPE_IDS.includes('raider'));
  assert.ok(TYPE_IDS.includes('bastion'));

  const ids = new Set();
  for (const key of TYPE_IDS) {
    const type = PLAYER_TYPES[key];
    assert.equal(Object.isFrozen(type), true, `${key} definition should be frozen`);
    assert.equal(Object.isFrozen(type.stats), true, `${key} stats should be frozen`);
    assert.equal(Object.isFrozen(type.visual), true, `${key} visual should be frozen`);
    assert.equal(type.id, key);
    assert.equal(ids.has(type.id), false, 'type ids must be unique');
    ids.add(type.id);

    for (const field of ['name', 'enName', 'role', 'description', 'weaponName']) {
      assert.equal(typeof type[field], 'string', `${key}.${field}`);
      assert.ok(type[field].length > 0, `${key}.${field} must not be empty`);
    }
    assert.equal(typeof type.visual.model, 'string');
    assert.ok(type.visual.model.length > 0);
    assert.ok(Number.isFinite(type.visual.scale) && type.visual.scale > 0);

    for (const stat of REQUIRED_STATS) {
      assert.equal(typeof type.stats[stat], 'number', `${key}.stats.${stat}`);
      assert.ok(Number.isFinite(type.stats[stat]), `${key}.stats.${stat} must be finite`);
      assert.ok(type.stats[stat] > 0, `${key}.stats.${stat} must be positive`);
    }
  }

  assert.equal(PLAYER, PLAYER_TYPES[DEFAULT_PLAYER_TYPE].stats);
  assert.equal(Object.isFrozen(PLAYER), true);
  assert.deepEqual(
    {
      maxHp: PLAYER.maxHp,
      speed: PLAYER.speed,
      radius: PLAYER.radius,
      turnDamp: PLAYER.turnDamp,
      turretDamp: PLAYER.turretDamp,
      fireInterval: PLAYER.fireInterval,
      bulletSpeed: PLAYER.bulletSpeed,
      bulletDamage: PLAYER.bulletDamage,
      bulletLife: PLAYER.bulletLife,
      muzzleOffset: PLAYER.muzzleOffset,
      barrelLength: PLAYER.barrelLength,
    },
    {
      maxHp: 100,
      speed: 10.5,
      radius: 1.5,
      turnDamp: 11,
      turretDamp: 18,
      fireInterval: 0.34,
      bulletSpeed: 38,
      bulletDamage: 34,
      bulletLife: 2.4,
      muzzleOffset: 2.25,
      barrelLength: 3.5,
    },
  );

  const vanguard = PLAYER_TYPES.vanguard.stats;
  const raider = PLAYER_TYPES.raider.stats;
  const bastion = PLAYER_TYPES.bastion.stats;
  assert.ok(raider.speed > vanguard.speed && vanguard.speed > bastion.speed);
  assert.ok(bastion.maxHp > vanguard.maxHp && vanguard.maxHp > raider.maxHp);
  assert.ok(raider.fireInterval < vanguard.fireInterval && vanguard.fireInterval < bastion.fireInterval);
  assert.ok(raider.bulletDamage < vanguard.bulletDamage && vanguard.bulletDamage < bastion.bulletDamage);
  assert.ok(raider.radius < vanguard.radius && vanguard.radius < bastion.radius);
});

// --------------------------------------------------------------- selection

test('player type selection only succeeds in the menu and survives a return to menu', () => {
  const game = new TankGame({ seed: 20 });
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.selectedPlayerTypeId, DEFAULT_PLAYER_TYPE);
  assert.equal(game.player.typeId, DEFAULT_PLAYER_TYPE);
  assert.equal(game.player.type, PLAYER_TYPES[DEFAULT_PLAYER_TYPE]);

  assert.equal(game.selectPlayerType('raider'), true);
  assert.equal(game.selectedPlayerTypeId, 'raider');
  assert.equal(game.player.typeId, 'raider');
  assert.equal(game.player.maxHp, PLAYER_TYPES.raider.stats.maxHp);

  assert.equal(game.selectPlayerType('bastion'), true);
  assert.equal(game.selectedPlayerTypeId, 'bastion');
  assert.equal(game.player.typeId, 'bastion');

  assert.equal(game.selectPlayerType('does-not-exist'), false);
  assert.equal(game.selectPlayerType(null), false);
  assert.equal(game.selectPlayerType('toString'), false);
  assert.equal(game.selectPlayerType('constructor'), false);
  assert.equal(game.selectPlayerType('__proto__'), false);
  assert.equal(game.selectedPlayerTypeId, 'bastion');
  assert.equal(game.player.typeId, 'bastion');

  game.start();
  const activePlayer = game.player;
  assert.equal(game.player.typeId, 'bastion');

  assert.equal(game.selectPlayerType('raider'), false);
  assert.equal(game.selectedPlayerTypeId, 'bastion');
  assert.equal(game.player, activePlayer);
  assert.equal(game.player.typeId, 'bastion');

  assert.equal(game.pause(), true);
  assert.equal(game.selectPlayerType('vanguard'), false);
  assert.equal(game.selectedPlayerTypeId, 'bastion');
  assert.equal(game.player.typeId, 'bastion');

  game.toMenu();
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.selectedPlayerTypeId, 'bastion');
  assert.equal(game.player.typeId, 'bastion');
  assert.equal(game.selectPlayerType('raider'), true);
  assert.equal(game.selectedPlayerTypeId, 'raider');
});

test('start accepts an explicit type, rejects unknown ones and otherwise uses the selection', () => {
  const game = new TankGame({ seed: 21 });
  game.selectPlayerType('raider');

  assert.equal(game.start('missing-type'), false);
  assert.equal(game.start('toString'), false);
  assert.equal(game.start('constructor'), false);
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.selectedPlayerTypeId, 'raider');

  game.start();
  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.selectedPlayerTypeId, 'raider');
  assert.equal(game.player.typeId, 'raider');
  assert.equal(game.player.hp, PLAYER_TYPES.raider.stats.maxHp);

  game.start('bastion');
  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.selectedPlayerTypeId, 'bastion');
  assert.equal(game.player.typeId, 'bastion');
  assert.equal(game.player.hp, PLAYER_TYPES.bastion.stats.maxHp);
});

// ------------------------------------------------------- applied consistency

test('each type applies its own armor, movement, cannon and shell parameters', () => {
  for (const typeId of TYPE_IDS) {
    const type = PLAYER_TYPES[typeId];
    const stats = type.stats;

    // Armor, collision radius and type reference come straight from the type.
    const game = quietArena(typeId, 30);
    assert.equal(game.player.typeId, typeId);
    assert.equal(game.player.type, type);
    assert.equal(game.player.maxHp, stats.maxHp);
    assert.equal(game.player.hp, stats.maxHp);
    assert.equal(game.player.radius, stats.radius);

    // Real movement speed with an aligned hull.
    placePlayer(game, 0, 15, Math.PI);
    advance(game, 0.5, input({ moveZ: -1 }));
    near(Math.hypot(game.player.x - 0, game.player.z - 15) / 0.5, stats.speed, 1e-3, `${typeId} speed `);

    // First shot through the real update/fire pipeline.
    const shooter = quietArena(typeId, 31);
    placePlayer(shooter, 0, 15, Math.PI);
    shooter.update(STEP, input({ shooting: true }));
    assert.equal(shooter.stats.shotsFired, 1);
    assert.equal(shooter.bullets.length, 1);
    const bullet = shooter.bullets[0];
    assert.equal(bullet.owner, 'player');
    assert.equal(bullet.kind, 'player');
    assert.equal(bullet.typeId, typeId);
    near(bullet.dx, 0, 1e-6);
    near(bullet.dz, -1, 1e-6);
    near(bullet.x, 0, 1e-6);
    near(
      bullet.z,
      15 - stats.muzzleOffset - stats.bulletSpeed * STEP,
      1e-6,
      `${typeId} muzzle `,
    );
    assert.equal(bullet.speed, stats.bulletSpeed);
    assert.equal(bullet.damage, stats.bulletDamage);
    assert.equal(bullet.radius, stats.shellRadius);
    near(bullet.life, stats.bulletLife - STEP, 1e-6, `${typeId} shell life `);
    near(shooter.player.fireCooldown, stats.fireInterval, 1e-6, `${typeId} cooldown `);

    const events = shooter.drainEvents();
    const shot = events.find((event) => event.type === 'shot' && event.owner === 'player');
    assert.ok(shot);
    assert.equal(shot.typeId, typeId);
    near(shot.x, 0, 1e-6);
    near(shot.z, 15 - stats.barrelLength, 1e-6, `${typeId} barrel `);
    near(Math.abs(shot.angle), Math.PI, 1e-6);

    // Cooldown blocks a half-interval follow-up, then firing resumes.
    advance(shooter, stats.fireInterval * 0.5, input({ shooting: true }));
    assert.equal(shooter.stats.shotsFired, 1, `${typeId} fired before its cooldown elapsed`);
    advance(shooter, stats.fireInterval + STEP, input({ shooting: true }));
    assert.ok(shooter.stats.shotsFired >= 2, `${typeId} did not resume firing`);
  }
});

// ----------------------------------------------------- behavioural contrasts

test('the three hulls move at distinctly different speeds under identical input', () => {
  const distances = {};
  for (const typeId of TYPE_IDS) {
    const game = quietArena(typeId, 40);
    placePlayer(game, 0, 15, Math.PI);
    advance(game, 0.5, input({ moveZ: -1 }));
    distances[typeId] = Math.hypot(game.player.x, game.player.z - 15);
  }
  assert.ok(distances.raider > distances.vanguard, 'raider should outrun vanguard');
  assert.ok(distances.vanguard > distances.bastion, 'vanguard should outrun bastion');
});

test('bastion hits harder with a slower reload while raider fires fastest', () => {
  const vanguard = PLAYER_TYPES.vanguard.stats;
  const raider = PLAYER_TYPES.raider.stats;
  const bastion = PLAYER_TYPES.bastion.stats;

  assert.ok(bastion.bulletDamage > vanguard.bulletDamage);
  assert.ok(vanguard.bulletDamage > raider.bulletDamage);
  assert.ok(bastion.fireInterval > vanguard.fireInterval);
  assert.ok(vanguard.fireInterval > raider.fireInterval);
  near(bastion.bulletDamage / bastion.fireInterval, 97.56, 0.1, 'bastion dps ');
  near(vanguard.bulletDamage / vanguard.fireInterval, 100, 0.01, 'vanguard dps ');
  near(raider.bulletDamage / raider.fireInterval, 80, 0.01, 'raider dps ');
});

test('Crate HP takes two vanguard shells, four raider shells and one bastion shell', () => {
  const expected = { vanguard: 2, raider: 4, bastion: 1 };
  for (const typeId of TYPE_IDS) {
    const game = quietArena(typeId, 41);
    const crate = game.obstacles.find((o) => o.kind === 'crate' && o.x === 10.5 && o.z === 11.2);
    assert.ok(crate);
    placePlayer(game, 0, 11.2, Math.PI / 2);
    for (let i = 0; i < 90 && crate.alive; i++) {
      game.update(STEP, input({ shooting: true }));
    }
    assert.equal(crate.alive, false, `${typeId} should destroy the crate`);
    assert.equal(game.stats.shotsFired, expected[typeId], `${typeId} crate shots`);
    assert.equal(crate.hp, 0);
    assert.ok(CRATE_HP - PLAYER_TYPES[typeId].stats.bulletDamage * (expected[typeId] - 1) > 0);
  }
});

test('arena boundaries stop each tank using its own collision radius', () => {
  for (const typeId of TYPE_IDS) {
    const stats = PLAYER_TYPES[typeId].stats;
    const game = quietArena(typeId, 42);
    placePlayer(game, 0, 8, Math.PI / 2);
    advance(game, 6, input({ moveX: 1 }));
    near(game.player.x, ARENA.halfW - stats.radius, 1e-4, `${typeId} east boundary `);
    near(game.player.z, 8, 0.02, `${typeId} z drift `);
  }
});

// ----------------------------------------------------------------- lifecycle

test('restart after pause, defeat or victory keeps the selected type and refills its armor', () => {
  // Pause -> restart.
  const paused = quietArena('raider', 50);
  paused.player.hp = 9;
  assert.equal(paused.pause(), true);
  paused.start();
  assert.equal(paused.status, STATUS.PLAYING);
  assert.equal(paused.player.typeId, 'raider');
  assert.equal(paused.player.hp, PLAYER_TYPES.raider.stats.maxHp);

  // Defeat -> redeploy.
  const defeated = quietArena('bastion', 51);
  defeated.player.hp = 12;
  defeated._hitPlayer({ damage: 9999, sourceId: 0, x: 0, z: 0 });
  assert.equal(defeated.status, STATUS.LOST);
  defeated.start();
  assert.equal(defeated.status, STATUS.PLAYING);
  assert.equal(defeated.player.typeId, 'bastion');
  assert.equal(defeated.player.hp, PLAYER_TYPES.bastion.stats.maxHp);

  // Victory -> redeploy.
  const victorious = quietArena('vanguard', 52);
  victorious.status = STATUS.WON;
  victorious.start();
  assert.equal(victorious.status, STATUS.PLAYING);
  assert.equal(victorious.player.typeId, 'vanguard');
  assert.equal(victorious.player.hp, PLAYER_TYPES.vanguard.stats.maxHp);

  // Return to menu, pick another tank, deploy.
  defeated.toMenu();
  assert.equal(defeated.selectedPlayerTypeId, 'bastion');
  assert.equal(defeated.selectPlayerType('raider'), true);
  defeated.start();
  assert.equal(defeated.player.typeId, 'raider');
  assert.equal(defeated.player.hp, PLAYER_TYPES.raider.stats.maxHp);
});

test('wave clear repair never exceeds the current type maximum armor', () => {
  for (const typeId of TYPE_IDS) {
    const stats = PLAYER_TYPES[typeId].stats;
    const game = quietArena(typeId, 53);
    game.waveIndex = 0;
    game.player.hp = stats.maxHp - 10;
    game.drainEvents();
    game._onWaveCleared();
    assert.equal(game.player.hp, stats.maxHp);
    const event = game.drainEvents().find((item) => item.type === 'waveCleared');
    assert.ok(event);
    assert.equal(event.healed, Math.min(WAVE_CLEAR_HEAL, 10));
  }

  const raider = quietArena('raider', 54);
  raider.waveIndex = 0;
  raider.player.hp = 60;
  raider.drainEvents();
  raider._onWaveCleared();
  assert.equal(raider.player.hp, PLAYER_TYPES.raider.stats.maxHp);
  const event = raider.drainEvents().find((item) => item.type === 'waveCleared');
  assert.equal(event.healed, PLAYER_TYPES.raider.stats.maxHp - 60);
});

// ---------------------------------------------------------------- smoke flow

test('every player type can start, move, aim and fire through the real loop', () => {
  for (const typeId of TYPE_IDS) {
    const game = new TankGame({ seed: 60 });
    assert.equal(game.selectPlayerType(typeId), true);
    game.start();
    assert.equal(game.status, STATUS.PLAYING);
    assert.equal(game.stats.shotsFired, 0);

    const events = [];
    for (let i = 0; i < 90; i++) {
      game.update(
        STEP,
        input({ moveX: 0.3, moveZ: -0.7, aimX: Math.sin(i * 0.1) * 8, aimZ: -5, shooting: true }),
      );
      events.push(...game.drainEvents());
    }

    assert.equal(game.player.typeId, typeId);
    assert.equal(game.player.alive, true);
    assert.equal(game.status, STATUS.PLAYING);
    assert.ok(game.stats.shotsFired > 0, `${typeId} should fire during the smoke run`);
    assert.ok(Number.isFinite(game.player.x) && Number.isFinite(game.player.z));
    assert.ok(Number.isFinite(game.player.rot) && Number.isFinite(game.player.turretRot));

    const playerShots = events.filter((event) => event.type === 'shot' && event.owner === 'player');
    assert.ok(playerShots.length > 0, `${typeId} should emit player shot events`);
    assert.ok(
      playerShots.every((event) => event.typeId === typeId),
      `${typeId} shot events must carry its type id`,
    );
  }
});
