import test from 'node:test';
import assert from 'node:assert/strict';

import { TankGame, STATUS } from '../src/game.js';
import {
  ARENA,
  MAPS,
  WALLS,
  CRATES,
  WAVES,
  PLAYER_START,
  SPAWN_POINTS,
} from '../src/config.js';
import { segmentAABBHit } from '../src/math.js';

const STEP = 1 / 30;
const CLEARANCE = 2.2;
const WALL_STYLES = new Set(['concrete', 'steel']);

function distPointAABB(px, pz, box) {
  const hx = box.w / 2;
  const hz = box.d / 2;
  const dx = Math.max(0, Math.abs(px - box.x) - hx);
  const dz = Math.max(0, Math.abs(pz - box.z) - hz);
  return Math.hypot(dx, dz);
}

function aabbWithinArena(box) {
  return (
    Math.abs(box.x) + box.w / 2 <= ARENA.halfW + 1e-9 &&
    Math.abs(box.z) + box.d / 2 <= ARENA.halfD + 1e-9
  );
}

// The winning-battle simulation keeps the player at (0,15) and moves targets to
// (0,10.5), so every map must leave that straight lane open.
function centreLaneClear(map) {
  for (const box of [...map.walls, ...map.crates]) {
    const expanded = { x: box.x, z: box.z, w: box.w + 0.55, d: box.d + 0.55 };
    if (segmentAABBHit(0, 10.5, 0, 15, expanded) !== null) return false;
  }
  return true;
}

function mapSignature(map) {
  const walls = map.walls
    .map((w) => `w:${w.x},${w.z},${w.w},${w.d},${w.h},${w.style}`)
    .sort()
    .join('|');
  const crates = map.crates
    .map((c) => `c:${c.x},${c.z},${c.w},${c.d},${c.h}`)
    .sort()
    .join('|');
  return `${walls};;${crates}`;
}

test('the map catalog matches the wave count and keeps the baseline aliases', () => {
  assert.equal(MAPS.length, WAVES.length);
  assert.equal(MAPS.length, 10);
  assert.equal(WALLS, MAPS[0].walls);
  assert.equal(CRATES, MAPS[0].crates);
  assert.equal(MAPS[0].walls.length, 7);
  assert.equal(MAPS[0].crates.length, 12);
});

test('every map is well formed, in-bounds and clear of spawns and the centre lane', () => {
  const ids = new Set();
  const names = new Set();

  for (let index = 0; index < MAPS.length; index++) {
    const map = MAPS[index];
    const label = `map ${index} (${map.id})`;

    assert.equal(typeof map.id, 'string', `${label} id`);
    assert.ok(map.id.length > 0, `${label} id must not be empty`);
    assert.equal(typeof map.name, 'string', `${label} name`);
    assert.ok(map.name.length > 0, `${label} name must not be empty`);
    assert.equal(ids.has(map.id), false, `duplicate map id: ${map.id}`);
    assert.equal(names.has(map.name), false, `duplicate map name: ${map.name}`);
    ids.add(map.id);
    names.add(map.name);

    assert.ok(Array.isArray(map.walls), `${label} walls`);
    assert.ok(Array.isArray(map.crates), `${label} crates`);
    assert.ok(map.walls.length > 0, `${label} must contain walls`);

    for (const wall of map.walls) {
      assert.ok(WALL_STYLES.has(wall.style), `${label} wall style ${wall.style}`);
      for (const field of ['x', 'z', 'w', 'd', 'h']) {
        assert.ok(Number.isFinite(wall[field]), `${label} wall ${field}`);
        assert.ok(wall[field] > 0 || field === 'x' || field === 'z', `${label} wall ${field} positive extent`);
      }
      assert.ok(aabbWithinArena(wall), `${label} wall (${wall.x},${wall.z}) inside arena`);
    }
    for (const crate of map.crates) {
      for (const field of ['x', 'z', 'w', 'd', 'h']) {
        assert.ok(Number.isFinite(crate[field]), `${label} crate ${field}`);
      }
      assert.ok(crate.w > 0 && crate.d > 0 && crate.h > 0, `${label} crate extents positive`);
      assert.ok(aabbWithinArena(crate), `${label} crate (${crate.x},${crate.z}) inside arena`);
    }

    const clearPoints = [{ x: PLAYER_START.x, z: PLAYER_START.z, label: 'player start' }];
    for (const point of SPAWN_POINTS) {
      clearPoints.push({ x: point.x, z: point.z, label: `spawn ${point.x},${point.z}` });
    }
    for (const point of clearPoints) {
      for (const box of [...map.walls, ...map.crates]) {
        const dist = distPointAABB(point.x, point.z, box);
        assert.ok(
          dist >= CLEARANCE,
          `${label} ${point.label} overlaps obstacle (${box.x},${box.z}) at distance ${dist.toFixed(2)}`,
        );
      }
    }

    assert.equal(centreLaneClear(map), true, `${label} centre lane must stay open`);
  }
});

test('the ten maps are pairwise distinct', () => {
  const signatures = MAPS.map(mapSignature);
  const unique = new Set(signatures);
  assert.equal(unique.size, MAPS.length, 'every map must have a unique layout');
});

test('wave changes load a fresh map, rebuild navigation and reset crates', () => {
  const game = new TankGame({ seed: 31 });
  game.start();
  game.drainEvents();
  assert.equal(game.mapIndex, 0);
  assert.equal(game.obstacles.filter((o) => o.kind === 'wall').length, MAPS[0].walls.length);
  assert.equal(game.obstacles.filter((o) => o.kind === 'crate').length, MAPS[0].crates.length);

  // Destroy a crate on map 0, then verify the next wave restores a full set.
  const crate = game.obstacles.find((o) => o.kind === 'crate');
  crate.alive = false;
  crate.hp = 0;

  for (let index = 0; index < MAPS.length; index++) {
    // Force a fresh load for every index (including wave zero, whose map is
    // already active after start()) so the reload path is always exercised.
    game.mapIndex = -1;
    const navBefore = game.nav;
    game._beginWave(index);
    assert.equal(game.mapIndex, index, `mapIndex should be ${index}`);
    assert.equal(
      game.obstacles.filter((o) => o.kind === 'wall').length,
      MAPS[index].walls.length,
      `wall count for map ${index}`,
    );
    assert.equal(
      game.obstacles.filter((o) => o.kind === 'crate').length,
      MAPS[index].crates.length,
      `crate count for map ${index}`,
    );
    assert.ok(game.obstacles.every((o) => o.alive), `map ${index} obstacles start alive`);
    assert.ok(game.obstacles.every((o) => o.hp === o.maxHp), `map ${index} crates start at full hp`);
    assert.notEqual(game.nav, navBefore, `map ${index} should rebuild the navigation grid`);
    assert.equal(
      game.obstacles.filter((o) => o.kind === 'crate' && o.hp === 0).length,
      0,
      `map ${index} destroyed crates must be reset`,
    );
  }
});

test('clearing wave zero advances the battle onto map one', () => {
  const game = new TankGame({ seed: 32 });
  game.start();
  game.drainEvents();
  assert.equal(game.mapIndex, 0);

  // Instantly resolve wave zero without depending on combat.
  game.spawnQueue = [];
  game.enemies = [];
  game._updateWaves(STEP);
  assert.equal(game.waveActive, false);
  assert.equal(game.waveIndex, 0);
  assert.ok(game.intermission > 0);

  // The intermission elapses and the next wave (and next map) begins.
  let guard = 0;
  while (game.waveIndex === 0 && guard++ < 200) {
    game.update(STEP);
  }
  game.drainEvents();
  assert.equal(game.status, STATUS.PLAYING);
  assert.equal(game.waveIndex, 1);
  assert.equal(game.mapIndex, 1);
  assert.equal(game.obstacles.filter((o) => o.kind === 'wall').length, MAPS[1].walls.length);
  assert.equal(game.obstacles.filter((o) => o.kind === 'crate').length, MAPS[1].crates.length);
});

test('the waveStarted event carries the current map identity', () => {
  const game = new TankGame({ seed: 33 });
  game.start();
  const events = game.drainEvents();
  const started = events.find((e) => e.type === 'waveStarted');
  assert.ok(started);
  assert.equal(started.mapIndex, 0);
  assert.equal(started.mapName, MAPS[0].name);
});
