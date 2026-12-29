// Pure game simulation: no DOM, no WebGL, no timers. Every rule of the battle
// lives here so it can be exercised directly by unit tests.

import {
  ARENA,
  PLAYER_TYPES,
  DEFAULT_PLAYER_TYPE,
  DIFFICULTIES,
  DEFAULT_DIFFICULTY,
  resolveEnemyType,
  PLAYER_START,
  MAPS,
  SPAWN_POINTS,
  WAVES,
  WAVE_CLEAR_HEAL,
  WAVE_CLEAR_BONUS,
  WAVE_INTERMISSION,
  CRATE_HP,
} from './config.js';
import {
  clamp,
  normalizeAngle,
  angleDelta,
  rotateToward,
  dampAngle,
  createRng,
  resolveCircleAABB,
  segmentCircleHit,
  segmentAABBHit,
} from './math.js';

export const STATUS = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  WON: 'won',
  LOST: 'lost',
});

const MAX_STEP = 0.05;
const NAV_CELL = 2;
const NAV_CLEARANCE = 2.05;
const DIAGONAL = Math.SQRT2;

function navHeuristic(a, b, cols) {
  const ax = a % cols;
  const az = Math.floor(a / cols);
  const bx = b % cols;
  const bz = Math.floor(b / cols);
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  return Math.max(dx, dz) + (DIAGONAL - 1) * Math.min(dx, dz);
}

function heapEntryLess(a, b) {
  return a.fScore < b.fScore || (a.fScore === b.fScore && a.index < b.index);
}

class NavMinHeap {
  constructor() {
    this.items = [];
  }

  get length() {
    return this.items.length;
  }

  push(index, fScore) {
    const items = this.items;
    let position = items.length;
    items.push({ index, fScore });
    while (position > 0) {
      const parent = Math.floor((position - 1) / 2);
      if (!heapEntryLess(items[position], items[parent])) break;
      [items[position], items[parent]] = [items[parent], items[position]];
      position = parent;
    }
  }

  pop() {
    const items = this.items;
    if (items.length === 0) return null;
    const first = items[0];
    const last = items.pop();
    if (items.length > 0) {
      items[0] = last;
      let position = 0;
      while (true) {
        const left = position * 2 + 1;
        const right = left + 1;
        let smallest = position;
        if (left < items.length && heapEntryLess(items[left], items[smallest])) smallest = left;
        if (right < items.length && heapEntryLess(items[right], items[smallest])) smallest = right;
        if (smallest === position) break;
        [items[position], items[smallest]] = [items[smallest], items[position]];
        position = smallest;
      }
    }
    return first;
  }
}

export class TankGame {
  constructor({ seed = 20260412 } = {}) {
    this.seed = seed >>> 0;
    this.events = [];
    this.status = STATUS.MENU;
    this.selectedPlayerTypeId = DEFAULT_PLAYER_TYPE;
    this.selectedDifficultyId = DEFAULT_DIFFICULTY;
    this.obstacles = [];
    this.mapIndex = -1;
    this.player = null;
    this.enemies = [];
    this.bullets = [];
    this.score = 0;
    this.kills = 0;
    this.time = 0;
    this.stats = { shotsFired: 0, shotsHit: 0, kills: 0, time: 0 };
    this.waveIndex = -1;
    this.waveActive = false;
    this.waveTime = 0;
    this.intermission = 0;
    this.spawnQueue = [];
    this.nav = null;
    this._resetState();
  }

  // ---------------------------------------------------------------- lifecycle

  _createPlayer(type) {
    const stats = type.stats;
    return {
      kind: 'player',
      typeId: type.id,
      type,
      x: PLAYER_START.x,
      z: PLAYER_START.z,
      rot: normalizeAngle(PLAYER_START.rot),
      turretRot: normalizeAngle(PLAYER_START.rot),
      vx: 0,
      vz: 0,
      radius: stats.radius,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      fireCooldown: 0,
      alive: true,
      moving: false,
      hitFlash: 0,
      recoil: 0,
      scale: type.visual.scale,
    };
  }

  // Selection is only allowed before deployment so an active tank can never
  // change armor, size or rate of fire mid-battle.
  selectPlayerType(typeId) {
    if (this.status !== STATUS.MENU) return false;
    if (!Object.hasOwn(PLAYER_TYPES, typeId)) return false;
    const type = PLAYER_TYPES[typeId];
    this.selectedPlayerTypeId = typeId;
    this.player = this._createPlayer(type);
    return true;
  }

  // Difficulty is likewise locked once deployment starts. Enemies read the
  // selection when they spawn, so an active battle cannot change mid-fight.
  selectDifficulty(difficultyId) {
    if (this.status !== STATUS.MENU) return false;
    if (!Object.hasOwn(DIFFICULTIES, difficultyId)) return false;
    this.selectedDifficultyId = difficultyId;
    return true;
  }

  _resetState() {
    this.rng = createRng(this.seed);
    this.events = [];
    this.obstacles = [];

    const type = Object.hasOwn(PLAYER_TYPES, this.selectedPlayerTypeId)
      ? PLAYER_TYPES[this.selectedPlayerTypeId]
      : PLAYER_TYPES[DEFAULT_PLAYER_TYPE];
    this.player = this._createPlayer(type);
    this.enemies = [];
    this.bullets = [];
    this.score = 0;
    this.kills = 0;
    this.time = 0;
    this.stats = { shotsFired: 0, shotsHit: 0, kills: 0, time: 0 };
    this.waveIndex = -1;
    this.waveActive = false;
    this.waveTime = 0;
    this.intermission = 0;
    this.spawnQueue = [];
    this.nextId = 1;
    this.spawnCursor = 0;
    this._loadMap(0);
  }

  // Rebuild the obstacle list and navigation grid for one wave's map. Called on
  // reset and whenever the wave changes so each level fights on a fresh layout.
  _loadMap(index) {
    const map = MAPS[index];
    if (!map) {
      throw new RangeError(`Unknown map index: ${String(index)}`);
    }
    this.mapIndex = index;
    this.obstacles = [];
    let obstacleId = 0;
    for (const wall of map.walls) {
      this.obstacles.push({
        id: ++obstacleId,
        kind: 'wall',
        style: wall.style,
        x: wall.x,
        z: wall.z,
        w: wall.w,
        d: wall.d,
        h: wall.h,
        hp: Infinity,
        maxHp: Infinity,
        alive: true,
      });
    }
    for (const crate of map.crates) {
      this.obstacles.push({
        id: ++obstacleId,
        kind: 'crate',
        style: 'crate',
        x: crate.x,
        z: crate.z,
        w: crate.w,
        d: crate.d,
        h: crate.h,
        hp: CRATE_HP,
        maxHp: CRATE_HP,
        alive: true,
      });
    }
    this._buildNavGrid();
  }

  start(typeId) {
    if (typeId !== undefined && typeId !== null) {
      if (!Object.hasOwn(PLAYER_TYPES, typeId)) return false;
      this.selectedPlayerTypeId = typeId;
    }
    this._resetState();
    this.status = STATUS.PLAYING;
    this._beginWave(0);
    return this;
  }

  toMenu() {
    this._resetState();
    this.status = STATUS.MENU;
    return this;
  }

  pause() {
    if (this.status !== STATUS.PLAYING) return false;
    this.status = STATUS.PAUSED;
    this.events.push({ type: 'paused' });
    return true;
  }

  resume() {
    if (this.status !== STATUS.PAUSED) return false;
    this.status = STATUS.PLAYING;
    this.events.push({ type: 'resumed' });
    return true;
  }

  togglePause() {
    if (this.status === STATUS.PLAYING) return this.pause();
    if (this.status === STATUS.PAUSED) return this.resume();
    return false;
  }

  drainEvents() {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  get enemiesRemaining() {
    let count = this.spawnQueue.length;
    for (const enemy of this.enemies) {
      if (enemy.alive) count++;
    }
    return count;
  }

  get accuracy() {
    if (this.stats.shotsFired === 0) return 0;
    return this.stats.shotsHit / this.stats.shotsFired;
  }

  // ------------------------------------------------------------------ update

  update(dt, input = {}) {
    if (this.status !== STATUS.PLAYING) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, MAX_STEP);
    const controls = input || {};

    this.time += step;
    this.stats.time += step;

    this._updatePlayer(step, controls);
    if (this.status !== STATUS.PLAYING) {
      this._cleanup();
      return;
    }

    this._updateEnemies(step);
    this._separateTanks();
    this._updateBullets(step);
    this._cleanup();

    if (this.status !== STATUS.PLAYING) return;
    this._updateWaves(step);
  }

  _cleanup() {
    if (this.enemies.some((enemy) => !enemy.alive)) {
      this.enemies = this.enemies.filter((enemy) => enemy.alive);
    }
    if (this.bullets.some((bullet) => !bullet.alive)) {
      this.bullets = this.bullets.filter((bullet) => bullet.alive);
    }
  }

  // ------------------------------------------------------------------ player

  _updatePlayer(dt, input) {
    const player = this.player;
    if (!player.alive) return;
    const stats = player.type.stats;

    player.fireCooldown = Math.max(0, player.fireCooldown - dt);
    player.hitFlash = Math.max(0, player.hitFlash - dt);
    player.recoil = Math.max(0, player.recoil - dt * 7);

    let moveX = Number(input.moveX) || 0;
    let moveZ = Number(input.moveZ) || 0;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 1) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    const moving = moveLen > 0.01;
    player.moving = moving;
    const prevX = player.x;
    const prevZ = player.z;

    if (moving) {
      const targetRot = Math.atan2(moveX, moveZ);
      player.rot = dampAngle(player.rot, targetRot, stats.turnDamp, dt);
      const align = Math.max(0, Math.cos(angleDelta(player.rot, targetRot)));
      const speed = stats.speed * (0.55 + 0.45 * align);
      player.x += moveX * speed * dt;
      player.z += moveZ * speed * dt;
      this._resolveTank(player);
    }
    player.vx = (player.x - prevX) / dt;
    player.vz = (player.z - prevZ) / dt;

    const hasAim = Number.isFinite(input.aimX) && Number.isFinite(input.aimZ);
    if (hasAim) {
      const ax = input.aimX - player.x;
      const az = input.aimZ - player.z;
      if (ax * ax + az * az > 0.04) {
        const aimAngle = Math.atan2(ax, az);
        player.turretRot = dampAngle(player.turretRot, aimAngle, stats.turretDamp, dt);
      }
    }

    if (input.shooting && player.fireCooldown <= 0) {
      this._firePlayer();
    }
  }

  _firePlayer() {
    const player = this.player;
    const stats = player.type.stats;
    const dir = player.turretRot;
    const dx = Math.sin(dir);
    const dz = Math.cos(dir);
    player.fireCooldown = stats.fireInterval;
    player.recoil = 1;
    this.stats.shotsFired++;

    this.bullets.push({
      id: this.nextId++,
      owner: 'player',
      kind: 'player',
      typeId: player.typeId,
      x: player.x + dx * stats.muzzleOffset,
      z: player.z + dz * stats.muzzleOffset,
      dx,
      dz,
      speed: stats.bulletSpeed,
      damage: stats.bulletDamage,
      radius: stats.shellRadius,
      life: stats.bulletLife,
      alive: true,
    });

    this.events.push({
      type: 'shot',
      owner: 'player',
      kind: 'player',
      typeId: player.typeId,
      x: player.x + dx * stats.barrelLength,
      y: 1.98,
      z: player.z + dz * stats.barrelLength,
      angle: dir,
    });
  }

  // ----------------------------------------------------------------- enemies

  _spawnEnemy(kind) {
    const def = resolveEnemyType(kind, this.selectedDifficultyId);

    const valid = [];
    for (let offset = 0; offset < SPAWN_POINTS.length; offset++) {
      const index = (this.spawnCursor + offset) % SPAWN_POINTS.length;
      const point = SPAWN_POINTS[index];
      if (Math.hypot(point.x - this.player.x, point.z - this.player.z) < 13) continue;
      if (this._blockedAt(point.x, point.z, def.radius + 0.25)) continue;
      let occupied = false;
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        if (Math.hypot(enemy.x - point.x, enemy.z - point.z) < enemy.radius + def.radius + 0.6) {
          occupied = true;
          break;
        }
      }
      if (!occupied) valid.push({ point, index });
    }

    let point;
    if (valid.length > 0) {
      point = valid[0].point;
      this.spawnCursor = (valid[0].index + 1) % SPAWN_POINTS.length;
    } else {
      // Fallback: the spawn point farthest from the player.
      let bestDist = -1;
      point = SPAWN_POINTS[0];
      for (const candidate of SPAWN_POINTS) {
        const dist = Math.hypot(candidate.x - this.player.x, candidate.z - this.player.z);
        if (dist > bestDist) {
          bestDist = dist;
          point = candidate;
        }
      }
    }

    const facing = Math.atan2(this.player.x - point.x, this.player.z - point.z);
    const id = this.nextId++;
    const repathStagger = ((id * 0.618033988749895) % 1) * 0.35;
    const enemy = {
      id,
      kind,
      x: point.x,
      z: point.z,
      rot: normalizeAngle(facing),
      turretRot: normalizeAngle(facing),
      radius: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      speed: def.speed,
      damage: def.damage,
      fireInterval: def.fireInterval,
      bulletSpeed: def.bulletSpeed,
      range: def.range,
      preferredRange: def.preferredRange,
      turretTurnRate: def.turretTurnRate,
      strafeFactor: def.strafeFactor,
      aimJitter: def.aimJitter,
      score: def.score,
      scale: def.scale,
      fireTimer: def.firstShotDelay,
      spawnGrace: def.spawnGrace,
      hitFlash: 0,
      recoil: 0,
      moving: false,
      alive: true,
      strafeDir: this.rng() < 0.5 ? 1 : -1,
      strafeTimer: 1.2 + this.rng() * 1.6,
      repathStagger,
      pathTimer: repathStagger,
      path: null,
      pathIndex: 0,
      pathGoal: -1,
      stuck: 0,
    };
    this._resolveTank(enemy);
    this.enemies.push(enemy);
    this.events.push({ type: 'enemySpawned', id: enemy.id, kind, x: enemy.x, z: enemy.z });
    return enemy;
  }

  _updateEnemies(dt) {
    const player = this.player;
    const goal = player.alive ? this._findNavCell(player.x, player.z) : -1;
    const updates = [];
    const repathRequests = [];

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;

      enemy.fireTimer = Math.max(0, enemy.fireTimer - dt);
      enemy.spawnGrace = Math.max(0, enemy.spawnGrace - dt);
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      enemy.recoil = Math.max(0, enemy.recoil - dt * 6);
      enemy.strafeTimer -= dt;
      enemy.moving = false;

      const px = player.x - enemy.x;
      const pz = player.z - enemy.z;
      const dist = Math.hypot(px, pz) || 1e-5;
      const desiredAim = Math.atan2(px, pz);
      enemy.turretRot = rotateToward(enemy.turretRot, desiredAim, enemy.turretTurnRate * dt);

      const los = player.alive && this._hasLineOfSight(enemy.x, enemy.z, player.x, player.z);
      const advances = enemy.speed > 0 && player.alive && !(los && dist <= enemy.preferredRange);
      let needsRepath = false;
      if (advances) {
        enemy.pathTimer -= dt;
        needsRepath = enemy.pathTimer <= 0 || (enemy.pathGoal >= 0 && enemy.pathGoal !== goal);
        if (needsRepath) repathRequests.push(enemy);
      }
      updates.push({ enemy, px, pz, dist, desiredAim, los, advances, needsRepath });
    }

    for (const enemy of repathRequests) this._repath(enemy, goal);

    for (const update of updates) {
      const { enemy, px, pz, dist, desiredAim, los, advances, needsRepath } = update;
      if (advances) {
        if (needsRepath) {
          enemy.pathTimer = 0.6 + this.rng() * 0.35 + enemy.repathStagger;
        }
        this._advanceEnemy(enemy, dt);
      } else if (enemy.speed > 0 && player.alive && los && dist <= enemy.preferredRange) {
        this._strafeEnemy(enemy, dt, px, pz, dist);
      }

      if (
        player.alive &&
        enemy.spawnGrace <= 0 &&
        enemy.fireTimer <= 0 &&
        dist <= enemy.range &&
        los
      ) {
        const aimError = Math.abs(angleDelta(enemy.turretRot, desiredAim));
        if (aimError < 0.16) {
          const jitter = (this.rng() - 0.5) * 2 * enemy.aimJitter;
          this._fireEnemy(enemy, desiredAim + jitter);
          enemy.fireTimer = enemy.fireInterval * (0.9 + this.rng() * 0.25);
        }
      }
    }
  }

  _strafeEnemy(enemy, dt, px, pz, dist) {
    if (enemy.strafeTimer <= 0) {
      enemy.strafeDir *= -1;
      enemy.strafeTimer = 1.5 + this.rng() * 1.8;
    }
    if (enemy.strafeFactor <= 0) return;

    const dirX = (-pz / dist) * enemy.strafeDir;
    const dirZ = (px / dist) * enemy.strafeDir;
    const targetRot = Math.atan2(dirX, dirZ);
    enemy.rot = dampAngle(enemy.rot, targetRot, 5.5, dt);
    const align = Math.max(0, Math.cos(angleDelta(enemy.rot, targetRot)));
    const speed = enemy.speed * enemy.strafeFactor * (0.35 + 0.65 * align);
    const beforeX = enemy.x;
    const beforeZ = enemy.z;
    const collided = this._moveTank(
      enemy,
      Math.sin(enemy.rot) * speed * dt,
      Math.cos(enemy.rot) * speed * dt,
    );
    enemy.moving = true;
    const moved = Math.hypot(enemy.x - beforeX, enemy.z - beforeZ);
    if (collided && moved < speed * dt * 0.5) {
      enemy.strafeDir *= -1;
      enemy.strafeTimer = 1.4 + this.rng() * 0.6;
    }
  }

  _advanceEnemy(enemy, dt) {
    if (!enemy.path) return;

    let guard = 0;
    while (
      enemy.pathIndex < enemy.path.length &&
      Math.hypot(enemy.path[enemy.pathIndex].x - enemy.x, enemy.path[enemy.pathIndex].z - enemy.z) < 0.85 &&
      guard++ < 6
    ) {
      enemy.pathIndex++;
    }
    if (enemy.pathIndex >= enemy.path.length) {
      enemy.path = null;
      enemy.pathIndex = 0;
      enemy.pathTimer = 0;
      return;
    }

    let waypoint = enemy.path[enemy.pathIndex];
    if (!waypoint) return;

    if (enemy.pathIndex + 1 < enemy.path.length) {
      const next = enemy.path[enemy.pathIndex + 1];
      if (this._clearWalk(enemy.x, enemy.z, next.x, next.z, enemy.radius * 0.8)) {
        enemy.pathIndex++;
        waypoint = next;
      }
    }

    const wx = waypoint.x - enemy.x;
    const wz = waypoint.z - enemy.z;
    if (Math.hypot(wx, wz) < 0.05) return;

    const targetRot = Math.atan2(wx, wz);
    enemy.rot = dampAngle(enemy.rot, targetRot, 7.5, dt);
    const align = Math.max(0, Math.cos(angleDelta(enemy.rot, targetRot)));
    const speed = enemy.speed * (0.28 + 0.72 * align);
    const beforeX = enemy.x;
    const beforeZ = enemy.z;
    const collided = this._moveTank(
      enemy,
      Math.sin(enemy.rot) * speed * dt,
      Math.cos(enemy.rot) * speed * dt,
    );
    enemy.moving = true;
    const moved = Math.hypot(enemy.x - beforeX, enemy.z - beforeZ);
    if (collided && moved < speed * dt * 0.3) {
      enemy.stuck += dt;
      if (enemy.stuck > 0.5) {
        enemy.stuck = 0;
        enemy.pathTimer = 0;
        enemy.path = null;
        enemy.rot = normalizeAngle(enemy.rot + (this.rng() < 0.5 ? 0.6 : -0.6));
      }
    } else if (enemy.stuck > 0) {
      enemy.stuck = Math.max(0, enemy.stuck - dt * 2);
    }
  }

  _fireEnemy(enemy, angle) {
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const offset = 2.2 * enemy.scale;
    enemy.recoil = 1;
    this.bullets.push({
      id: this.nextId++,
      owner: 'enemy',
      sourceId: enemy.id,
      kind: enemy.kind,
      x: enemy.x + dx * offset,
      z: enemy.z + dz * offset,
      dx,
      dz,
      speed: enemy.bulletSpeed,
      damage: enemy.damage,
      radius: 0.3,
      life: 2.9,
      alive: true,
    });
    this.events.push({
      type: 'shot',
      owner: 'enemy',
      kind: enemy.kind,
      id: enemy.id,
      x: enemy.x + dx * 3.45 * enemy.scale,
      y: 1.98,
      z: enemy.z + dz * 3.45 * enemy.scale,
      angle,
    });
  }

  _hasLineOfSight(ax, az, bx, bz) {
    for (const obstacle of this.obstacles) {
      if (!obstacle.alive) continue;
      if (segmentAABBHit(ax, az, bx, bz, obstacle) !== null) return false;
    }
    return true;
  }

  _clearWalk(ax, az, bx, bz, radius) {
    const halfW = ARENA.halfW - radius;
    const halfD = ARENA.halfD - radius;
    if (Math.abs(bx) > halfW || Math.abs(bz) > halfD) return false;
    for (const obstacle of this.obstacles) {
      if (!obstacle.alive) continue;
      const inflated = {
        x: obstacle.x,
        z: obstacle.z,
        w: obstacle.w + radius * 2,
        d: obstacle.d + radius * 2,
      };
      if (segmentAABBHit(ax, az, bx, bz, inflated) !== null) return false;
    }
    return true;
  }

  // -------------------------------------------------------------- navigation

  _buildNavGrid() {
    const cols = Math.floor((ARENA.halfW * 2) / NAV_CELL);
    const rows = Math.floor((ARENA.halfD * 2) / NAV_CELL);
    const blocked = new Uint8Array(cols * rows);

    for (let cz = 0; cz < rows; cz++) {
      for (let cx = 0; cx < cols; cx++) {
        const x = -ARENA.halfW + (cx + 0.5) * NAV_CELL;
        const z = -ARENA.halfD + (cz + 0.5) * NAV_CELL;
        let isBlocked = Math.abs(x) > ARENA.halfW - NAV_CLEARANCE || Math.abs(z) > ARENA.halfD - NAV_CLEARANCE;
        if (!isBlocked) {
          for (const obstacle of this.obstacles) {
            if (!obstacle.alive) continue;
            if (
              Math.abs(x - obstacle.x) < obstacle.w / 2 + NAV_CLEARANCE &&
              Math.abs(z - obstacle.z) < obstacle.d / 2 + NAV_CLEARANCE
            ) {
              isBlocked = true;
              break;
            }
          }
        }
        blocked[cz * cols + cx] = isBlocked ? 1 : 0;
      }
    }
    this.nav = { cols, rows, blocked };
  }

  _findNavCell(x, z) {
    const { cols, rows, blocked } = this.nav;
    const cx = clamp(Math.floor((x + ARENA.halfW) / NAV_CELL), 0, cols - 1);
    const cz = clamp(Math.floor((z + ARENA.halfD) / NAV_CELL), 0, rows - 1);
    const exact = cz * cols + cx;
    if (!blocked[exact]) return exact;

    const size = cols * rows;
    const visited = new Uint8Array(size);
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    queue[tail++] = exact;
    visited[exact] = 1;

    while (head < tail) {
      const current = queue[head++];
      if (!blocked[current]) return current;
      const row = Math.floor(current / cols);
      const col = current % cols;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = col + dx;
          const nz = row + dz;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
          const next = nz * cols + nx;
          if (visited[next]) continue;
          visited[next] = 1;
          queue[tail++] = next;
        }
      }
    }
    return exact;
  }

  _cellCenter(index) {
    const { cols } = this.nav;
    const cx = index % cols;
    const cz = Math.floor(index / cols);
    return {
      x: -ARENA.halfW + (cx + 0.5) * NAV_CELL,
      z: -ARENA.halfD + (cz + 0.5) * NAV_CELL,
    };
  }

  _computeCellPath(start, goal) {
    if (start < 0 || goal < 0) return null;
    const { cols, rows, blocked } = this.nav;
    const size = cols * rows;
    const gScore = new Float32Array(size).fill(Infinity);
    const fScore = new Float32Array(size).fill(Infinity);
    const cameFrom = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const open = new NavMinHeap();
    gScore[start] = 0;
    fScore[start] = navHeuristic(start, goal, cols);
    open.push(start, fScore[start]);

    while (open.length > 0) {
      const entry = open.pop();
      const current = entry.index;
      if (closed[current] || entry.fScore !== fScore[current]) continue;
      closed[current] = 1;

      if (current === goal) {
        const path = [];
        let node = current;
        while (node !== -1) {
          path.push(node);
          node = cameFrom[node];
        }
        path.reverse();
        return path;
      }

      const cx = current % cols;
      const cz = Math.floor(current / cols);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
          const ni = nz * cols + nx;
          if (blocked[ni] || closed[ni]) continue;
          if (dx !== 0 && dz !== 0) {
            if (blocked[cz * cols + nx] || blocked[nz * cols + cx]) continue;
          }
          const step = dx !== 0 && dz !== 0 ? DIAGONAL : 1;
          const tentative = gScore[current] + step;
          if (tentative < gScore[ni] - 1e-6) {
            cameFrom[ni] = current;
            gScore[ni] = tentative;
            fScore[ni] = tentative + navHeuristic(ni, goal, cols);
            open.push(ni, fScore[ni]);
          }
        }
      }
    }
    return null;
  }

  _repath(enemy, goalIdx) {
    const start = this._findNavCell(enemy.x, enemy.z);
    const cells = this._computeCellPath(start, goalIdx);
    if (!cells || cells.length <= 1) {
      enemy.path = [{ x: this.player.x, z: this.player.z }];
      enemy.pathIndex = 0;
    } else {
      enemy.path = cells.map((idx) => this._cellCenter(idx));
      enemy.pathIndex = 1;
    }
    enemy.pathGoal = goalIdx;
  }

  // ------------------------------------------------------------- collisions

  _blockedAt(x, z, radius) {
    if (Math.abs(x) > ARENA.halfW - radius || Math.abs(z) > ARENA.halfD - radius) return true;
    for (const obstacle of this.obstacles) {
      if (!obstacle.alive) continue;
      if (resolveCircleAABB(x, z, radius, obstacle).hit) return true;
    }
    return false;
  }

  _resolveTank(tank) {
    let collided = false;
    const hw = ARENA.halfW - tank.radius;
    const hd = ARENA.halfD - tank.radius;

    if (tank.x < -hw) {
      tank.x = -hw;
      collided = true;
    } else if (tank.x > hw) {
      tank.x = hw;
      collided = true;
    }
    if (tank.z < -hd) {
      tank.z = -hd;
      collided = true;
    } else if (tank.z > hd) {
      tank.z = hd;
      collided = true;
    }

    for (let pass = 0; pass < 2; pass++) {
      for (const obstacle of this.obstacles) {
        if (!obstacle.alive) continue;
        const result = resolveCircleAABB(tank.x, tank.z, tank.radius, obstacle);
        if (result.hit) {
          tank.x = result.x;
          tank.z = result.z;
          collided = true;
        }
      }
      tank.x = clamp(tank.x, -hw, hw);
      tank.z = clamp(tank.z, -hd, hd);
    }
    return collided;
  }

  _moveTank(tank, dx, dz) {
    tank.x += dx;
    tank.z += dz;
    return this._resolveTank(tank);
  }

  _separateTanks() {
    const tanks = [this.player, ...this.enemies];
    for (let i = 0; i < tanks.length; i++) {
      const a = tanks[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < tanks.length; j++) {
        const b = tanks[j];
        if (!b.alive) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let dist = Math.hypot(dx, dz);
        const minDist = a.radius + b.radius;
        if (dist >= minDist) continue;
        if (dist < 1e-5) {
          dx = 1;
          dz = 0;
          dist = 1;
        }
        const nx = dx / dist;
        const nz = dz / dist;
        const push = (minDist - dist) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        this._resolveTank(a);
        this._resolveTank(b);
      }
    }
  }

  // ----------------------------------------------------------------- bullets

  _updateBullets(dt) {
    for (const bullet of this.bullets) {
      if (!bullet.alive) continue;
      bullet.life -= dt;
      if (bullet.life <= 0) {
        bullet.alive = false;
        continue;
      }

      const ax = bullet.x;
      const az = bullet.z;
      const bx = ax + bullet.dx * bullet.speed * dt;
      const bz = az + bullet.dz * bullet.speed * dt;

      let bestT = Infinity;
      let hit = null;

      for (const obstacle of this.obstacles) {
        if (!obstacle.alive) continue;
        const expanded = {
          x: obstacle.x,
          z: obstacle.z,
          w: obstacle.w + bullet.radius * 2,
          d: obstacle.d + bullet.radius * 2,
        };
        const t = segmentAABBHit(ax, az, bx, bz, expanded);
        if (t !== null && t < bestT) {
          bestT = t;
          hit = { type: 'obstacle', target: obstacle };
        }
      }

      if (bullet.owner === 'player') {
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          const t = segmentCircleHit(ax, az, bx, bz, enemy.x, enemy.z, enemy.radius + bullet.radius * 0.7);
          if (t !== null && t < bestT) {
            bestT = t;
            hit = { type: 'enemy', target: enemy };
          }
        }
      } else if (this.player.alive) {
        const t = segmentCircleHit(
          ax,
          az,
          bx,
          bz,
          this.player.x,
          this.player.z,
          this.player.radius + bullet.radius * 0.7,
        );
        if (t !== null && t < bestT) {
          bestT = t;
          hit = { type: 'player', target: this.player };
        }
      }

      if (hit) {
        bullet.x = ax + (bx - ax) * bestT;
        bullet.z = az + (bz - az) * bestT;
        bullet.alive = false;
        if (hit.type === 'obstacle') this._hitObstacle(hit.target, bullet);
        else if (hit.type === 'enemy') this._hitEnemy(hit.target, bullet);
        else this._hitPlayer(bullet);
      } else {
        bullet.x = bx;
        bullet.z = bz;
        if (Math.abs(bullet.x) > ARENA.halfW + 1.5 || Math.abs(bullet.z) > ARENA.halfD + 1.5) {
          bullet.alive = false;
        }
      }
    }
  }

  _hitObstacle(obstacle, bullet) {
    if (obstacle.kind === 'crate') {
      obstacle.hp -= bullet.damage;
      if (obstacle.hp <= 0) {
        obstacle.hp = 0;
        obstacle.alive = false;
        this.events.push({
          type: 'crateDestroyed',
          id: obstacle.id,
          x: obstacle.x,
          z: obstacle.z,
          h: obstacle.h,
          owner: bullet.owner,
        });
        this._buildNavGrid();
      } else {
        this.events.push({
          type: 'crateHit',
          id: obstacle.id,
          x: bullet.x,
          z: bullet.z,
          hp: obstacle.hp,
          owner: bullet.owner,
        });
      }
    } else {
      this.events.push({
        type: 'impact',
        x: bullet.x,
        z: bullet.z,
        style: obstacle.style,
        owner: bullet.owner,
      });
    }
  }

  _hitEnemy(enemy, bullet) {
    enemy.hp -= bullet.damage;
    enemy.hitFlash = 0.2;
    this.stats.shotsHit++;
    this.events.push({
      type: 'hit',
      target: 'enemy',
      id: enemy.id,
      kind: enemy.kind,
      x: bullet.x,
      z: bullet.z,
      damage: bullet.damage,
    });
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.alive = false;
      this.score += enemy.score;
      this.kills++;
      this.stats.kills++;
      this.events.push({
        type: 'enemyDestroyed',
        id: enemy.id,
        kind: enemy.kind,
        x: enemy.x,
        z: enemy.z,
        score: enemy.score,
      });
    }
  }

  _hitPlayer(bullet) {
    const player = this.player;
    if (!player.alive) return;
    const applied = Math.min(player.hp, bullet.damage);
    player.hp -= applied;
    player.hitFlash = 0.25;
    this.events.push({
      type: 'hit',
      target: 'player',
      x: bullet.x,
      z: bullet.z,
      damage: applied,
      sourceId: bullet.sourceId,
    });
    if (player.hp <= 0) {
      player.hp = 0;
      player.alive = false;
      this.status = STATUS.LOST;
      this.events.push({
        type: 'defeat',
        x: player.x,
        z: player.z,
        score: this.score,
        time: this.stats.time,
        kills: this.kills,
      });
    }
  }

  // ------------------------------------------------------------------- waves

  _beginWave(index) {
    if (this.mapIndex !== index) {
      this._loadMap(index);
      // The player may have been standing where the new map now puts cover.
      if (this.player) this._resolveTank(this.player);
    }
    this.waveIndex = index;
    this.waveTime = 0;
    this.waveActive = true;
    this.intermission = 0;
    const wave = WAVES[index];
    const map = MAPS[index];
    this.spawnQueue = wave.enemies
      .map((entry, order) => ({ kind: entry.kind, at: entry.delay, order }))
      .sort((a, b) => a.at - b.at || a.order - b.order);
    this.events.push({
      type: 'waveStarted',
      index,
      total: WAVES.length,
      label: wave.label,
      subtitle: wave.subtitle,
      count: wave.enemies.length,
      mapIndex: this.mapIndex,
      mapName: map.name,
    });
  }

  _updateWaves(dt) {
    if (!this.waveActive) {
      if (this.intermission > 0) {
        this.intermission -= dt;
        if (this.intermission <= 0) {
          this.intermission = 0;
          this._beginWave(this.waveIndex + 1);
        }
      }
      return;
    }

    this.waveTime += dt;
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].at <= this.waveTime) {
      const entry = this.spawnQueue.shift();
      this._spawnEnemy(entry.kind);
    }

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this._onWaveCleared();
    }
  }

  _onWaveCleared() {
    if (this.waveIndex >= WAVES.length - 1) {
      this.waveActive = false;
      this.status = STATUS.WON;
      this.events.push({
        type: 'victory',
        score: this.score,
        kills: this.kills,
        time: this.stats.time,
      });
      return;
    }

    const before = this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + WAVE_CLEAR_HEAL);
    const healed = this.player.hp - before;
    this.score += WAVE_CLEAR_BONUS;
    this.waveActive = false;
    this.intermission = WAVE_INTERMISSION;

    // Remove remaining hostile shells so the brief pause between waves is safe.
    this.bullets = this.bullets.filter((bullet) => bullet.owner !== 'enemy');

    this.events.push({
      type: 'waveCleared',
      index: this.waveIndex,
      next: this.waveIndex + 2,
      total: WAVES.length,
      bonus: WAVE_CLEAR_BONUS,
      healed,
      intermission: WAVE_INTERMISSION,
    });
  }
}
