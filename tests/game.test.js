import test from 'node:test';
import assert from 'node:assert/strict';

import { TankGame, STATUS } from '../src/game.js';
import {
  ARENA,
  ENEMY_TYPES,
  PLAYER,
  PLAYER_START,
  WAVES,
  WAVE_CLEAR_BONUS,
  WAVE_CLEAR_HEAL,
  WAVE_INTERMISSION,
  SPAWN_POINTS,
  TOTAL_ENEMIES,
} from '../src/config.js';

const STEP = 1 / 30;
const near = (actual, expected, eps = 1e-6, label = '') =>
  assert.ok(Math.abs(actual - expected) <= eps, `${label}expected ${actual} to be within ${eps} of ${expected}`);

function input(overrides = {}) {
  return { moveX: 0, moveZ: 0, aimX: null, aimZ: null, shooting: false, ...overrides };
}

// Advance the game with the same input for `seconds` of simulated time.
function advance(game, seconds, controls = input()) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let i = 0; i < steps; i++) game.update(STEP, controls);
}

// A started game with the wave director paused, for isolated mechanics tests.
function quietArena(seed = 7) {
  const game = new TankGame({ seed });
  game.start();
  game.drainEvents();
  game.spawnQueue = [];
  game.waveActive = false;
  game.intermission = 0;
  return game;
}

function freezeEnemy(enemy) {
  enemy.speed = 0;
  enemy.strafeFactor = 0;
  enemy.fireTimer = 999;
  enemy.spawnGrace = 999;
  enemy.path = null;
  enemy.pathTimer = 0;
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

// Freezes every hostile and shoots the first living one with the real firing
// pipeline. The target is moved into an open lane in front of the player so
// the test does not depend on pathfinding details.
function runCombat(game, { maxSeconds = 45, stopWhen = () => false, onFrame = null } = {}) {
  const events = [];
  const steps = Math.ceil(maxSeconds / STEP);
  for (let i = 0; i < steps; i++) {
    if (stopWhen(game, events)) break;
    if (game.status !== STATUS.PLAYING && game.status !== STATUS.WON) break;

    let controls = input();
    if (game.status === STATUS.PLAYING) {
      for (const enemy of game.enemies) freezeEnemy(enemy);
      const target = game.enemies.find((enemy) => enemy.alive);
      if (target) {
        target.x = 0;
        target.z = 10.5;
        target.rot = Math.PI;
        target.turretRot = Math.PI;
        placePlayer(game, 0, 15, Math.PI);
        controls = input({ aimX: 0, aimZ: 10.5, shooting: true });
      }
      if (onFrame) onFrame(game, events);
      game.update(STEP, controls);
      events.push(...game.drainEvents());
    } else {
      break;
    }
  }
  return events;
}

// ---------------------------------------------------------------- lifecycle

test('a fresh game rests in the menu and ignores gameplay input', () => {
  const game = new TankGame({ seed: 1 });
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.player.hp, PLAYER.maxHp);
  assert.equal(game.player.x, PLAYER_START.x);
  assert.equal(game.player.z, PLAYER_START.z);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.waveIndex, -1);
  assert.equal(WAVES.length, 10);
  assert.equal(TOTAL_ENEMIES, 67);
  assert.equal(game.enemiesRemaining, 0);

  game.update(1, input({ shooting: true, moveX: 1 }));
  assert.equal(game.status, STATUS.MENU);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.time, 0);
  assert.equal(game.accuracy, 0);
});

test('start() launches wave one and emits a waveStarted event', () => {
  const game = new TankGame({ seed: 2 });
  game.start();

  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.waveIndex, 0);
  assert.equal(game.waveActive, true);
  assert.equal(game.waveTime, 0);
  assert.equal(game.enemiesRemaining, WAVES[0].enemies.length);
  assert.equal(game.player.hp, PLAYER.maxHp);
  assert.equal(game.player.alive, true);

  const events = game.drainEvents();
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'waveStarted');
  assert.equal(events[0].index, 0);
  assert.equal(events[0].total, WAVES.length);
  assert.equal(game.drainEvents().length, 0);
});

test('pause() and resume() freeze and restore the simulation', () => {
  const game = quietArena(3);
  assert.equal(game.pause(), true);
  assert.equal(game.status, STATUS.PAUSED);
  const time = game.time;
  advance(game, 0.5, input({ shooting: true }));
  assert.equal(game.time, time);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.pause(), false);

  assert.equal(game.resume(), true);
  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.resume(), false);
  advance(game, 0.2);
  assert.ok(game.time > time);

  assert.equal(game.togglePause(), true);
  assert.equal(game.status, STATUS.PAUSED);
  assert.equal(game.togglePause(), true);
  assert.equal(game.status, STATUS.PLAYING);
});

test('start() acts as a full restart', () => {
  const game = quietArena(4);
  game.player.hp = 12;
  game.score = 777;
  game.kills = 5;
  game.stats.shotsFired = 9;
  game.stats.shotsHit = 4;
  const crate = game.obstacles.find((o) => o.kind === 'crate');
  crate.alive = false;
  crate.hp = 0;

  game.start();
  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.player.hp, PLAYER.maxHp);
  assert.equal(game.score, 0);
  assert.equal(game.kills, 0);
  assert.deepEqual(game.stats, { shotsFired: 0, shotsHit: 0, kills: 0, time: 0 });
  assert.equal(game.waveIndex, 0);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.time, 0);
  const restored = game.obstacles.find((o) => o.kind === 'crate');
  assert.equal(restored.alive, true);
  assert.equal(restored.hp, restored.maxHp);
  const events = game.drainEvents();
  assert.equal(events.filter((e) => e.type === 'waveStarted').length, 1);
});

// ------------------------------------------------------------ spawn & arena

test('player, spawn points and navigation grid are free of obstacles', () => {
  const game = new TankGame();
  assert.equal(game._blockedAt(PLAYER_START.x, PLAYER_START.z, PLAYER.radius), false);
  for (const point of SPAWN_POINTS) {
    assert.equal(game._blockedAt(point.x, point.z, 2.2), false, `spawn ${point.x},${point.z} should be clear`);
  }
  assert.ok(game.nav.cols > 0 && game.nav.rows > 0);
  assert.ok(game.nav.blocked.includes(1));
  assert.ok(game.nav.blocked.includes(0));
  assert.equal(game.obstacles.filter((o) => o.kind === 'wall').length, 7);
  assert.equal(game.obstacles.filter((o) => o.kind === 'crate').length, 12);
});

// ------------------------------------------------------------------ movement

test('player moves in world space with WASD input and turns the hull', () => {
  const game = quietArena(5);
  advance(game, 1, input({ moveZ: -1 }));
  near(game.player.x, 0, 1e-6, 'x ');
  assert.ok(game.player.z < 6.5 && game.player.z > 4, `unexpected z ${game.player.z}`);
  near(Math.abs(game.player.rot), Math.PI, 1e-3, 'rot ');

  const zBefore = game.player.z;
  advance(game, 0.8, input({ moveX: 1 }));
  assert.ok(game.player.x > 4.5, `expected eastward movement, x=${game.player.x}`);
  assert.ok(Math.abs(game.player.z - zBefore) < 0.05);
  near(game.player.rot, Math.PI / 2, 0.05, 'hull heading ');
});

test('diagonal movement is normalised and the arena boundary is solid', () => {
  const game = quietArena(6);
  placePlayer(game, 0, 8, Math.PI);
  advance(game, 2, input({ moveX: 1, moveZ: 1 }));
  const travelled = Math.hypot(game.player.x, game.player.z - 8);
  assert.ok(travelled > 4, 'tank should move diagonally');
  assert.ok(travelled <= PLAYER.speed * 2 + 1e-3, `diagonal speed was not normalised: ${travelled}`);

  placePlayer(game, 0, 8, Math.PI / 2);
  advance(game, 4, input({ moveX: 1 }));
  near(game.player.x, ARENA.halfW - PLAYER.radius, 1e-4, 'east boundary ');
  near(game.player.z, 8, 0.05, 'z drift ');

  advance(game, 5, input({ moveZ: -1 }));
  near(game.player.z, -(ARENA.halfD - PLAYER.radius), 1e-4, 'north boundary ');
});

test('indestructible walls and solid crates block the player', () => {
  const game = quietArena(7);

  // Steel wall to the west, centred at (-18.5, 5.2), spanning x[-23.5, -13.5].
  placePlayer(game, 0, 5.2, -Math.PI / 2);
  advance(game, 3, input({ moveX: -1 }));
  near(game.player.x, -13.5 + PLAYER.radius, 0.02, 'wall stop ');
  near(game.player.z, 5.2, 0.03, 'wall z ');

  // Crate centred at (10.5, 11.2), spanning x[9.4, 11.6].
  placePlayer(game, 0, 11.2, Math.PI / 2);
  advance(game, 2, input({ moveX: 1 }));
  near(game.player.x, 9.4 - PLAYER.radius, 0.02, 'crate stop ');
});

// --------------------------------------------------------- shooting & damage

test('player fires on demand, respects the cooldown and launches north', () => {
  const game = quietArena(8);
  advance(game, STEP, input({ shooting: true }));

  assert.equal(game.stats.shotsFired, 1);
  assert.equal(game.bullets.length, 1);
  const bullet = game.bullets[0];
  assert.equal(bullet.owner, 'player');
  near(bullet.dx, 0, 1e-6);
  near(bullet.dz, -1, 1e-6);
  near(bullet.x, 0, 1e-6);
  // The shell leaves the muzzle and advances one simulation step in the same update.
  near(bullet.z, PLAYER_START.z - PLAYER.muzzleOffset - PLAYER.bulletSpeed * STEP, 1e-6);
  assert.equal(game.player.recoil, 1);
  const events = game.drainEvents();
  const shot = events.find((e) => e.type === 'shot');
  assert.ok(shot);
  assert.equal(shot.owner, 'player');
  // Angles are normalised to [-PI, PI), so facing north reads as -PI.
  near(Math.abs(shot.angle), Math.PI, 1e-6);

  // Cooldown blocks an immediate second shell.
  advance(game, 0.2, input({ shooting: true }));
  assert.equal(game.stats.shotsFired, 1);

  // Holding fire resumes automatically after the cooldown.
  advance(game, 1.0, input({ shooting: true }));
  assert.ok(game.stats.shotsFired >= 3, `only ${game.stats.shotsFired} shots fired`);

  // Releasing the trigger stops new shells.
  const afterRelease = game.stats.shotsFired;
  advance(game, 1.0, input({ shooting: false }));
  assert.equal(game.stats.shotsFired, afterRelease);
});

test('mouse aim steers the turret independently of the hull', () => {
  const game = quietArena(9);
  const hullBefore = game.player.rot;
  advance(game, 0.6, input({ aimX: 10, aimZ: 15 }));
  near(game.player.turretRot, Math.PI / 2, 0.02, 'turret ');
  near(game.player.rot, hullBefore, 1e-6, 'hull ');
});

test('two player shells destroy a crate, emit events and rebuild navigation', () => {
  const game = quietArena(10);
  const crate = game.obstacles.find((o) => o.kind === 'crate' && o.x === 10.5 && o.z === 11.2);
  assert.ok(crate);
  placePlayer(game, 0, 11.2, Math.PI / 2);
  const navBefore = game.nav;

  // First shell: 34 damage, crate survives with 26 HP.
  game.update(STEP, input({ aimX: 10.5, aimZ: 11.2, shooting: true }));
  advance(game, 0.32, input({ aimX: 10.5, aimZ: 11.2, shooting: false }));
  assert.equal(crate.alive, true);
  assert.equal(crate.hp, 60 - PLAYER.bulletDamage);
  let events = game.drainEvents();
  assert.equal(events.filter((e) => e.type === 'crateHit').length, 1);
  assert.equal(events.filter((e) => e.type === 'crateDestroyed').length, 0);

  // Second shell destroys it.
  advance(game, 0.3, input({ aimX: 10.5, aimZ: 11.2, shooting: true }));
  assert.equal(crate.alive, false);
  assert.equal(crate.hp, 0);
  events = game.drainEvents();
  assert.equal(events.filter((e) => e.type === 'crateDestroyed').length, 1);
  assert.notEqual(game.nav, navBefore, 'navigation grid should be rebuilt');

  // The player can now drive through the space the crate occupied.
  placePlayer(game, 7, 11.2, Math.PI / 2);
  advance(game, 0.8, input({ moveX: 1 }));
  assert.ok(game.player.x > 10.5, `player should pass the destroyed crate, x=${game.player.x}`);
});

test('bullets are stopped by walls', () => {
  const game = quietArena(11);
  // Firing west from the centre lane: steel wall x[-23.5, -13.5], z[4.2, 6.2].
  placePlayer(game, 0, 5.2, -Math.PI / 2);
  game.update(STEP, input({ shooting: true }));
  advance(game, 1.0, input({ shooting: false }));
  const events = game.drainEvents();
  const impact = events.find((e) => e.type === 'impact');
  assert.ok(impact, 'bullet should hit the wall');
  assert.ok(impact.x <= -13.2 && impact.x >= -14.2, `unexpected impact x ${impact.x}`);
  assert.equal(game.bullets.length, 0);
});

test('enemy shots travel, damage the player and respect cooldowns', () => {
  const game = quietArena(12);
  placePlayer(game, 0, 15, Math.PI);
  const enemy = game._spawnEnemy('scout');
  enemy.x = 0;
  enemy.z = 9;
  enemy.rot = 0;
  enemy.turretRot = 0;
  enemy.speed = 0;
  enemy.strafeFactor = 0;
  enemy.spawnGrace = 0;
  enemy.fireTimer = 0;
  game.drainEvents();

  game.update(STEP, input());
  assert.equal(game.bullets.length, 1);
  assert.equal(game.bullets[0].owner, 'enemy');
  assert.equal(game.bullets[0].kind, 'scout');
  let events = game.drainEvents();
  assert.equal(events.filter((e) => e.type === 'shot' && e.owner === 'enemy').length, 1);

  advance(game, 0.5);
  assert.equal(game.player.hp, PLAYER.maxHp - 8);
  events = game.drainEvents();
  const hit = events.find((e) => e.type === 'hit' && e.target === 'player');
  assert.ok(hit);
  assert.equal(hit.damage, 8);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.player.alive, true);

  // Cooldown prevents an immediate second hit within the same half second.
  advance(game, 0.4);
  assert.equal(game.player.hp, PLAYER.maxHp - 8);
});

test('enemy line of sight is blocked by walls', () => {
  const game = quietArena(13);
  // Steel wall x[-23.5,-13.5] z[4.2,6.2] sits between these two positions.
  placePlayer(game, -18.5, 0, Math.PI);
  const enemy = game._spawnEnemy('scout');
  enemy.x = -18.5;
  enemy.z = 9;
  enemy.rot = Math.PI;
  enemy.turretRot = Math.PI;
  enemy.speed = 0;
  enemy.strafeFactor = 0;
  enemy.spawnGrace = 0;
  enemy.fireTimer = 0;
  game.drainEvents();

  advance(game, 0.6);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.player.hp, PLAYER.maxHp);
  assert.equal(game.drainEvents().filter((e) => e.type === 'shot').length, 0);
});

test('player shells damage and destroy enemies, award score and update stats', () => {
  const game = quietArena(14);
  placePlayer(game, 0, 15, Math.PI);
  const enemy = game._spawnEnemy('scout');
  freezeEnemy(enemy);
  enemy.x = 0;
  enemy.z = 10.5;
  enemy.rot = Math.PI;
  enemy.turretRot = Math.PI;
  game.drainEvents();

  const events = [];
  for (let i = 0; i < 120 && enemy.alive; i++) {
    enemy.x = 0;
    enemy.z = 10.5;
    game.update(STEP, input({ aimX: 0, aimZ: 10.5, shooting: true }));
    events.push(...game.drainEvents());
  }

  assert.equal(enemy.alive, false);
  assert.equal(enemy.hp, 0);
  assert.equal(game.kills, 1);
  assert.equal(game.score, 100);
  assert.equal(game.stats.kills, 1);
  assert.equal(game.stats.shotsFired, 3);
  assert.equal(game.stats.shotsHit, 3);
  near(game.accuracy, 1, 1e-9);
  assert.equal(game.enemies.length, 0, 'destroyed tank is removed from the active list');

  const hits = events.filter((e) => e.type === 'hit' && e.target === 'enemy');
  const kills = events.filter((e) => e.type === 'enemyDestroyed');
  assert.equal(hits.length, 3);
  assert.equal(kills.length, 1);
  assert.equal(kills[0].score, 100);
  assert.equal(kills[0].kind, 'scout');
});

test('a destroyed player loses the battle and the simulation stops', () => {
  const game = quietArena(15);
  placePlayer(game, 0, 15, Math.PI);
  game.player.hp = 5;
  const enemy = game._spawnEnemy('heavy');
  enemy.x = 0;
  enemy.z = 9;
  enemy.rot = 0;
  enemy.turretRot = 0;
  enemy.speed = 0;
  enemy.strafeFactor = 0;
  enemy.spawnGrace = 0;
  enemy.fireTimer = 0;
  game.drainEvents();

  advance(game, 0.6);
  assert.equal(game.player.alive, false);
  assert.equal(game.player.hp, 0);
  assert.equal(game.status, STATUS.LOST);
  const events = game.drainEvents();
  const defeat = events.find((e) => e.type === 'defeat');
  assert.ok(defeat);
  assert.equal(defeat.kills, 0);

  const frozenTime = game.time;
  advance(game, 0.5, input({ shooting: true, moveX: 1 }));
  assert.equal(game.time, frozenTime);
  assert.equal(game.bullets.length, 0);
  assert.equal(game.status, STATUS.LOST);
});

// -------------------------------------------------------- enemy AI & motion

test('enemies enter the arena on schedule and advance through waves', () => {
  const game = new TankGame({ seed: 16 });
  game.start();
  game.drainEvents();

  advance(game, 0.7);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.enemiesRemaining, 3);

  advance(game, 0.2);
  assert.equal(game.enemies.length, 1);
  assert.equal(game.enemies[0].kind, 'scout');
  assert.equal(game.enemies[0].hp, 70);
  assert.equal(game.enemies[0].maxHp, 70);
  assert.equal(game.enemiesRemaining, 3);
  for (const enemy of game.enemies) freezeEnemy(enemy);

  advance(game, 1.3);
  assert.equal(game.enemies.length, 2);
  advance(game, 1.3);
  assert.equal(game.enemies.length, 3);
  assert.equal(game.enemiesRemaining, 3);
  for (const enemy of game.enemies) freezeEnemy(enemy);
  assert.equal(game._blockedAt(game.enemies[0].x, game.enemies[0].z, 1.0), false);
});

test('an enemy with no line of sight drives around cover toward the player', () => {
  const game = quietArena(17);
  placePlayer(game, -18.5, 0, Math.PI);
  const enemy = game._spawnEnemy('gunner');
  enemy.x = -18.5;
  enemy.z = 9.5;
  enemy.rot = Math.PI;
  enemy.turretRot = Math.PI;
  enemy.fireTimer = 999;
  enemy.spawnGrace = 999;
  enemy.path = null;
  enemy.pathTimer = 0;

  const startDist = Math.hypot(enemy.x - game.player.x, enemy.z - game.player.z);
  assert.equal(startDist, 9.5);
  assert.equal(game._hasLineOfSight(enemy.x, enemy.z, game.player.x, game.player.z), false);

  // The wall spans x[-23.5, -13.5]; a tank of radius 1.5 can only get past it
  // by putting its centre beyond one of the two ends.
  let flanked = false;
  let minDist = startDist;
  let losDist = Infinity;
  let sawLineOfSight = false;
  let maxMove = 0;
  for (let i = 0; i < 300; i++) {
    game.update(STEP, input());
    // The tank never penetrates cover along the way.
    assert.equal(game._blockedAt(enemy.x, enemy.z, enemy.radius - 0.2), false);
    if (enemy.x > -12.2 || enemy.x < -24.8) flanked = true;
    const dist = Math.hypot(enemy.x - game.player.x, enemy.z - game.player.z);
    minDist = Math.min(minDist, dist);
    maxMove = Math.max(maxMove, Math.hypot(enemy.x + 18.5, enemy.z - 9.5));
    if (!sawLineOfSight && game._hasLineOfSight(enemy.x, enemy.z, game.player.x, game.player.z)) {
      sawLineOfSight = true;
      losDist = dist;
    }
  }

  assert.ok(maxMove > 4, `enemy barely moved (maxMove=${maxMove})`);
  assert.equal(flanked, true, 'enemy should drive around one end of the wall');
  assert.equal(sawLineOfSight, true, 'enemy should find a firing line around the wall');
  assert.ok(losDist <= enemy.range, `enemy should acquire the player inside its range (d=${losDist})`);
  assert.ok(minDist <= enemy.preferredRange + 1.5, `enemy should close in on the player (minDist=${minDist})`);
});

// --------------------------------------------------------- waves & victory

test('clearing a wave repairs armour, awards a bonus and starts the next wave', () => {
  const game = new TankGame({ seed: 18 });
  game.start();
  game.drainEvents();
  game.player.hp = 40;

  const events = runCombat(game, {
    maxSeconds: 15,
    stopWhen: (_g, collected) => collected.some((e) => e.type === 'waveCleared'),
  });
  const cleared = events.filter((e) => e.type === 'waveCleared');
  assert.equal(cleared.length, 1);
  assert.equal(cleared[0].index, 0);
  assert.equal(cleared[0].bonus, WAVE_CLEAR_BONUS);
  assert.equal(cleared[0].healed, WAVE_CLEAR_HEAL);
  assert.equal(cleared[0].next, 2);

  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.waveIndex, 0);
  assert.equal(game.waveActive, false);
  assert.equal(game.enemiesRemaining, 0);
  assert.equal(game.player.hp, 40 + WAVE_CLEAR_HEAL);
  assert.equal(game.score, 3 * 100 + WAVE_CLEAR_BONUS);
  assert.equal(game.kills, 3);
  assert.ok(game.intermission > 0 && game.intermission <= WAVE_INTERMISSION);
  assert.equal(game.bullets.length, 0, 'hostile shells are cleared between waves');
  game.drainEvents();

  // The next wave begins after the intermission.
  advance(game, WAVE_INTERMISSION + 0.1);
  assert.equal(game.waveIndex, 1);
  assert.equal(game.waveActive, true);
  assert.equal(game.enemiesRemaining, WAVES[1].enemies.length);
  const started = game.drainEvents().filter((e) => e.type === 'waveStarted');
  assert.equal(started.length, 1);
  assert.equal(started[0].index, 1);
  assert.equal(started[0].label, WAVES[1].label);

  advance(game, 0.9);
  assert.equal(game.enemies.length, 1);
  assert.equal(game.enemies[0].kind, WAVES[1].enemies[0].kind);
});

test('destroying every wave wins the battle with the expected score', () => {
  const game = new TankGame({ seed: 19 });
  game.start();
  game.drainEvents();

  const events = runCombat(game, {
    maxSeconds: 420,
    stopWhen: (g) => g.status === STATUS.WON,
  });

  assert.equal(game.status, STATUS.WON);
  assert.equal(game.waveIndex, WAVES.length - 1);
  assert.equal(game.waveActive, false);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.enemiesRemaining, 0);
  assert.equal(game.kills, TOTAL_ENEMIES);
  assert.equal(game.stats.kills, TOTAL_ENEMIES);
  assert.equal(game.player.alive, true);

  const cleared = events.filter((e) => e.type === 'waveCleared');
  const victories = events.filter((e) => e.type === 'victory');
  assert.equal(cleared.length, WAVES.length - 1);
  assert.deepEqual(
    cleared.map((e) => e.index),
    Array.from({ length: WAVES.length - 1 }, (_, index) => index),
  );
  for (const event of cleared) {
    assert.equal(event.bonus, WAVE_CLEAR_BONUS);
    assert.equal(event.intermission, WAVE_INTERMISSION);
    assert.equal(event.next, event.index + 2);
    assert.equal(event.total, WAVES.length);
  }
  assert.equal(victories.length, 1);

  const baseScore = WAVES.reduce(
    (total, wave) =>
      total + wave.enemies.reduce((sum, enemy) => sum + ENEMY_TYPES[enemy.kind].score, 0),
    0,
  );
  const expectedScore = baseScore + (WAVES.length - 1) * WAVE_CLEAR_BONUS;
  assert.equal(game.score, expectedScore);
  assert.equal(victories[0].score, expectedScore);
  assert.equal(victories[0].kills, TOTAL_ENEMIES);
  assert.ok(game.score < baseScore + WAVES.length * WAVE_CLEAR_BONUS, 'final wave must not award a clear bonus');

  // A won battle no longer simulates.
  const time = game.time;
  advance(game, 0.5, input({ shooting: true }));
  assert.equal(game.time, time);
  assert.equal(game.status, STATUS.WON);
});

test('identical seeds and inputs produce identical simulations', () => {
  const run = () => {
    const game = new TankGame({ seed: 4242 });
    game.start();
    const controls = input({ moveX: 0.35, moveZ: -0.8, aimX: -4, aimZ: -10, shooting: true });
    for (let i = 0; i < 210; i++) {
      // Sweep the aim so the turret keeps moving and shells scatter.
      game.update(STEP, { ...controls, aimX: Math.sin(i * 0.11) * 12, aimZ: Math.cos(i * 0.07) * 10 });
    }
    return {
      status: game.status,
      time: game.time,
      score: game.score,
      player: { x: game.player.x, z: game.player.z, rot: game.player.rot, turretRot: game.player.turretRot, hp: game.player.hp },
      stats: game.stats,
      enemies: game.enemies.map((e) => ({ id: e.id, kind: e.kind, x: e.x, z: e.z, rot: e.rot, turretRot: e.turretRot, hp: e.hp })),
      bullets: game.bullets.map((b) => ({ x: b.x, z: b.z, owner: b.owner })),
    };
  };

  const first = run();
  const second = run();
  assert.deepEqual(first, second);
  assert.ok(first.enemies.length > 0 || first.stats.kills > 0, 'script should exercise live combat');
});
