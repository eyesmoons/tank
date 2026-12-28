// Pure math and 2D collision helpers shared by the simulation and its tests.

export const TAU = Math.PI * 2;

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function normalizeAngle(angle) {
  let a = (angle + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

export function angleDelta(from, to) {
  return normalizeAngle(to - from);
}

export function rotateToward(current, target, maxStep) {
  const delta = angleDelta(current, target);
  if (Math.abs(delta) <= maxStep) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(delta) * maxStep);
}

export function dampAngle(current, target, lambda, dt) {
  const delta = angleDelta(current, target);
  return normalizeAngle(current + delta * (1 - Math.exp(-lambda * dt)));
}

// Small deterministic PRNG (mulberry32) so the simulation is reproducible.
export function createRng(seed) {
  let state = seed >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function circleAABBHit(cx, cz, radius, box) {
  const hx = box.w / 2;
  const hz = box.d / 2;
  const nx = clamp(cx, box.x - hx, box.x + hx);
  const nz = clamp(cz, box.z - hz, box.z + hz);
  const dx = cx - nx;
  const dz = cz - nz;
  return dx * dx + dz * dz < radius * radius;
}

// Pushes a circle out of an axis-aligned box. Returns the corrected position
// plus the surface normal pointing away from the box.
export function resolveCircleAABB(cx, cz, radius, box) {
  const hx = box.w / 2;
  const hz = box.d / 2;
  const dx = cx - box.x;
  const dz = cz - box.z;
  const nearestX = clamp(dx, -hx, hx);
  const nearestZ = clamp(dz, -hz, hz);
  const ox = dx - nearestX;
  const oz = dz - nearestZ;
  const distSq = ox * ox + oz * oz;

  if (distSq >= radius * radius) {
    return { x: cx, z: cz, hit: false, nx: 0, nz: 0 };
  }

  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const nx = ox / dist;
    const nz = oz / dist;
    const push = radius - dist;
    return { x: cx + nx * push, z: cz + nz * push, hit: true, nx, nz };
  }

  // The centre lies inside the box: escape through the nearest face.
  const penX = hx + radius - Math.abs(dx);
  const penZ = hz + radius - Math.abs(dz);
  if (penX <= penZ) {
    const sx = dx >= 0 ? 1 : -1;
    return { x: box.x + sx * (hx + radius), z: cz, hit: true, nx: sx, nz: 0 };
  }
  const sz = dz >= 0 ? 1 : -1;
  return { x: cx, z: box.z + sz * (hz + radius), hit: true, nx: 0, nz: sz };
}

// Swept point (or expanding circle approximated as a radius) against a circle.
// Returns the earliest t in [0, 1] or null when there is no hit.
export function segmentCircleHit(ax, az, bx, bz, cx, cz, radius) {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const c = fx * fx + fz * fz - radius * radius;
  if (c <= 0) return 0;

  const a = dx * dx + dz * dz;
  if (a < 1e-12) return null;

  const b = 2 * (fx * dx + fz * dz);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t >= 0 && t <= 1) return t;
  return null;
}

// Swept point against an axis-aligned box. Returns the entry t in [0, 1] or null.
export function segmentAABBHit(ax, az, bx, bz, box) {
  const minX = box.x - box.w / 2;
  const maxX = box.x + box.w / 2;
  const minZ = box.z - box.d / 2;
  const maxZ = box.z + box.d / 2;
  const dx = bx - ax;
  const dz = bz - az;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (ax < minX || ax > maxX) return null;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dz) < 1e-9) {
    if (az < minZ || az > maxZ) return null;
  } else {
    let t1 = (minZ - az) / dz;
    let t2 = (maxZ - az) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin;
}
