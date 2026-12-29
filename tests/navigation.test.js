import test from 'node:test';
import assert from 'node:assert/strict';

import { TankGame } from '../src/game.js';
import { ARENA } from '../src/config.js';

function gameWithGrid(cols, rows, blocked = new Uint8Array(cols * rows)) {
  const game = new TankGame({ seed: 1 });
  game.nav = { cols, rows, blocked };
  return game;
}

function cellCenter(game, index) {
  const col = index % game.nav.cols;
  const row = Math.floor(index / game.nav.cols);
  return {
    x: -ARENA.halfW + (col + 0.5) * 2,
    z: -ARENA.halfD + (row + 0.5) * 2,
  };
}

test('navigation lookup returns an unblocked starting cell directly', () => {
  const game = gameWithGrid(4, 4);
  const point = cellCenter(game, 6);

  assert.equal(game._findNavCell(point.x, point.z), 6);
});

test('navigation lookup uses deterministic BFS for a blocked starting cell', () => {
  const blocked = new Uint8Array(25).fill(1);
  for (const index of [7, 11, 13, 17]) blocked[index] = 0;
  const game = gameWithGrid(5, 5, blocked);
  const point = cellCenter(game, 12);

  assert.equal(game._findNavCell(point.x, point.z), 7);
  assert.equal(game._findNavCell(point.x, point.z), 7);
});

test('navigation lookup preserves the blocked-cell fallback if the grid is full', () => {
  const game = gameWithGrid(5, 5, new Uint8Array(25).fill(1));
  const point = cellCenter(game, 12);

  assert.equal(game._findNavCell(point.x, point.z), 12);
});

test('A* returns a legal path around blocked cells', () => {
  const blocked = new Uint8Array(25);
  blocked[12] = 1;
  const game = gameWithGrid(5, 5, blocked);
  const path = game._computeCellPath(10, 14);

  assert.ok(path);
  assert.equal(path[0], 10);
  assert.equal(path.at(-1), 14);
  for (let i = 1; i < path.length; i++) {
    const before = path[i - 1];
    const after = path[i];
    const dx = (after % 5) - (before % 5);
    const dz = Math.floor(after / 5) - Math.floor(before / 5);
    assert.ok(Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && (dx !== 0 || dz !== 0));
    assert.equal(blocked[after], 0);
    if (dx !== 0 && dz !== 0) {
      assert.equal(blocked[Math.floor(before / 5) * 5 + (before % 5) + dx], 0);
      assert.equal(blocked[(Math.floor(before / 5) + dz) * 5 + (before % 5)], 0);
    }
  }
  assert.ok(!path.includes(12));
});

test('A* heap resolves equal scores by cell index deterministically', () => {
  const game = gameWithGrid(3, 3);

  assert.deepEqual(game._computeCellPath(0, 8), [0, 4, 8]);
  assert.deepEqual(game._computeCellPath(0, 8), [0, 4, 8]);
});

test('one enemy update shares the player goal and batches due repaths', () => {
  const game = new TankGame({ seed: 2 });
  const enemies = [game._spawnEnemy('scout'), game._spawnEnemy('gunner'), game._spawnEnemy('heavy')];
  for (const enemy of enemies) {
    enemy.path = null;
    enemy.pathGoal = -1;
    enemy.pathTimer = 0;
    enemy.fireTimer = 999;
    enemy.spawnGrace = 999;
  }

  const player = game.player;
  const originalFindNavCell = game._findNavCell;
  const originalRepath = game._repath;
  let playerGoalLookups = 0;
  const repathed = [];
  game._findNavCell = function (x, z) {
    if (x === player.x && z === player.z) playerGoalLookups++;
    return originalFindNavCell.call(this, x, z);
  };
  game._repath = function (enemy, goal) {
    repathed.push({ id: enemy.id, goal });
    return originalRepath.call(this, enemy, goal);
  };

  game._updateEnemies(1 / 30);

  assert.equal(playerGoalLookups, 1);
  assert.deepEqual(repathed.map(({ id }) => id), enemies.map(({ id }) => id));
  assert.ok(repathed.every(({ goal }) => goal === repathed[0].goal));
});

test('enemy repath stagger is ID-stable, RNG-free, and delays initial paths independently', () => {
  const game = new TankGame({ seed: 3 });
  let rngCalls = 0;
  game.rng = () => {
    rngCalls++;
    return 0.5;
  };
  const enemies = [game._spawnEnemy('scout'), game._spawnEnemy('scout'), game._spawnEnemy('scout')];
  const staggers = enemies.map((enemy) => enemy.repathStagger);
  assert.equal(rngCalls, enemies.length * 2);
  assert.equal(new Set(staggers).size, enemies.length);
  assert.deepEqual(enemies.map((enemy) => enemy.pathTimer), staggers);

  const secondGame = new TankGame({ seed: 3 });
  const secondStaggers = [
    secondGame._spawnEnemy('scout').repathStagger,
    secondGame._spawnEnemy('scout').repathStagger,
    secondGame._spawnEnemy('scout').repathStagger,
  ];
  assert.deepEqual(secondStaggers, staggers);

  const repathed = [];
  game._repath = (enemy) => repathed.push(enemy.id);
  game._updateEnemies(0.01);
  assert.deepEqual(repathed, []);
  game._updateEnemies(0.09);
  assert.deepEqual(repathed, [enemies[1].id]);
});
