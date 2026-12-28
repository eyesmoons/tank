import test from 'node:test';
import assert from 'node:assert/strict';

import {
  angleDelta,
  circleAABBHit,
  clamp,
  createRng,
  dampAngle,
  normalizeAngle,
  resolveCircleAABB,
  rotateToward,
  segmentAABBHit,
  segmentCircleHit,
} from '../src/math.js';

const EPS = 1e-9;
const near = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);

test('clamp keeps values inside the range', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(25, 0, 10), 10);
});

test('normalizeAngle wraps angles into [-PI, PI)', () => {
  near(normalizeAngle(Math.PI / 2 + Math.PI * 2), Math.PI / 2);
  near(normalizeAngle(-Math.PI / 2 - Math.PI * 2), -Math.PI / 2);
  near(Math.abs(normalizeAngle(Math.PI * 3)), Math.PI, EPS);
  near(normalizeAngle(-Math.PI * 1.5), Math.PI / 2);
  near(normalizeAngle(Math.PI), -Math.PI);
});

test('angleDelta takes the shortest path around the circle', () => {
  near(angleDelta(0, Math.PI / 2), Math.PI / 2);
  near(angleDelta(3.0, -3.0), Math.PI * 2 - 6);
  near(angleDelta(-3.0, 3.0), -(Math.PI * 2 - 6));
  near(angleDelta(1.2, 1.2), 0);
});

test('rotateToward turns at a limited rate and crosses the wrap seam', () => {
  near(rotateToward(0, 1, 0.25), 0.25);
  near(rotateToward(0, 0.1, 0.25), 0.1);
  // The target is only 0.1 rad away across the +/-PI seam.
  near(rotateToward(Math.PI - 0.05, -Math.PI + 0.05, 0.2), -Math.PI + 0.05);
  near(rotateToward(Math.PI - 0.05, -Math.PI + 0.05, 0.05), -Math.PI);
  let angle = 0;
  for (let i = 0; i < 20; i++) angle = rotateToward(angle, 2.5, 0.2);
  near(angle, 2.5);
});

test('dampAngle converges without overshooting the shortest arc', () => {
  const next = dampAngle(0, 1, 10, 1 / 60);
  assert.ok(next > 0 && next < 1);
  let angle = Math.PI - 0.05;
  for (let i = 0; i < 120; i++) angle = dampAngle(angle, -Math.PI + 0.05, 12, 1 / 60);
  near(Math.abs(angleDelta(angle, -Math.PI + 0.05)), 0, 1e-6);
});

test('createRng is deterministic and stays in [0, 1)', () => {
  const a = createRng(12345);
  const b = createRng(12345);
  for (let i = 0; i < 100; i++) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
  const c = createRng(12346);
  assert.notEqual(createRng(12345)(), c());
});

test('circleAABBHit detects overlaps including edges and corners', () => {
  const box = { x: 0, z: 0, w: 2, d: 2 };
  assert.equal(circleAABBHit(3, 0, 1, box), false);
  assert.equal(circleAABBHit(2, 0, 1, box), false, 'exact touching is not a penetration');
  assert.equal(circleAABBHit(2, 0, 1.01, box), true);
  assert.equal(circleAABBHit(2, 2, 1.3, box), false);
  assert.equal(circleAABBHit(2, 2, 1.5, box), true);
  assert.equal(circleAABBHit(0, 0, 0.1, box), true);
});

test('resolveCircleAABB pushes circles out through the nearest face', () => {
  const box = { x: 0, z: 0, w: 2, d: 2 };

  const right = resolveCircleAABB(2, 0, 1.5, box);
  assert.equal(right.hit, true);
  near(right.x, 2.5);
  near(right.z, 0);
  near(right.nx, 1);

  const far = resolveCircleAABB(4, 0, 1, box);
  assert.equal(far.hit, false);
  assert.equal(far.x, 4);
  assert.equal(far.z, 0);

  const inside = resolveCircleAABB(0.2, 0.1, 1, box);
  assert.equal(inside.hit, true);
  near(inside.x, 2);
  near(inside.z, 0.1);

  const corner = resolveCircleAABB(2, 2, 1.5, box);
  assert.equal(corner.hit, true);
  near(corner.x, 1 + Math.SQRT1_2 * 1.5);
  near(corner.z, 1 + Math.SQRT1_2 * 1.5);
  near(Math.hypot(corner.x - 1, corner.z - 1), 1.5);
});

test('segmentCircleHit returns the first contact along the segment', () => {
  near(segmentCircleHit(0, 0, 10, 0, 5, 0, 1), 0.4);
  assert.equal(segmentCircleHit(0, 0, 10, 0, 5, 2, 1), null);
  assert.equal(segmentCircleHit(0, 0, 10, 0, -2, 0, 1), null);
  assert.equal(segmentCircleHit(0.5, 0, 10, 0, 0, 0, 1), 0);
  assert.equal(segmentCircleHit(0, 0, 0, 0, 5, 0, 1), null);
  assert.equal(segmentCircleHit(0, 0, 0, 0, 0.2, 0, 1), 0);
});

test('segmentAABBHit handles crossings, parallel rays and starting inside', () => {
  const box = { x: 5, z: 0, w: 2, d: 2 };
  near(segmentAABBHit(0, 0, 10, 0, box), 0.4);
  assert.equal(segmentAABBHit(0, 2, 10, 2, box), null);
  assert.equal(segmentAABBHit(0, 0, 3, 0, box), null);
  assert.equal(segmentAABBHit(5, 0, 10, 0, box), 0);
  near(segmentAABBHit(0, -5, 10, 5, box), 0.4);
  near(segmentAABBHit(5, -5, 5, 5, box), 0.4);
  assert.equal(segmentAABBHit(0, -5.5, 10, -4.5, box), null);
  assert.equal(segmentAABBHit(0, 5.5, 10, 4.5, box), null);
});
