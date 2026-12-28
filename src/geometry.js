// Procedural low-poly meshes. Every geometry is { positions, normals, indices }
// with plain number arrays so it can be uploaded to WebGL without assets.

function buildCube() {
  const faces = [
    { n: [1, 0, 0], p: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], p: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, 1, 0], p: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], p: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { n: [0, 0, 1], p: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], p: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  for (const face of faces) {
    const base = positions.length / 3;
    for (const corner of face.p) {
      positions.push(corner[0], corner[1], corner[2]);
      normals.push(face.n[0], face.n[1], face.n[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { positions, normals, indices };
}

// Cylinder with radius 0.5 and height 1, centred on the origin, axis along Y.
// Sides are flat shaded for a crisp low-poly look.
function buildCylinder(segments = 14) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const mid = (a0 + a1) / 2;
    const nx = Math.cos(mid);
    const nz = Math.sin(mid);
    const x0 = Math.cos(a0) * 0.5;
    const z0 = Math.sin(a0) * 0.5;
    const x1 = Math.cos(a1) * 0.5;
    const z1 = Math.sin(a1) * 0.5;
    const base = positions.length / 3;
    const verts = [
      [x0, -0.5, z0],
      [x1, -0.5, z1],
      [x1, 0.5, z1],
      [x0, 0.5, z0],
    ];
    for (const v of verts) {
      positions.push(v[0], v[1], v[2]);
      normals.push(nx, 0, nz);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Top cap.
  let base = positions.length / 3;
  positions.push(0, 0.5, 0);
  normals.push(0, 1, 0);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5);
    normals.push(0, 1, 0);
  }
  for (let i = 0; i < segments; i++) {
    indices.push(base, base + 1 + i, base + 2 + i);
  }

  // Bottom cap.
  base = positions.length / 3;
  positions.push(0, -0.5, 0);
  normals.push(0, -1, 0);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5);
    normals.push(0, -1, 0);
  }
  for (let i = 0; i < segments; i++) {
    indices.push(base, base + 2 + i, base + 1 + i);
  }

  return { positions, normals, indices };
}

// Flat unit disc in the XZ plane (radius 1), normal pointing up.
function buildDisc(segments = 36) {
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(Math.cos(a), 0, Math.sin(a));
    normals.push(0, 1, 0);
  }
  for (let i = 0; i < segments; i++) {
    indices.push(0, 1 + i, 2 + i);
  }
  return { positions, normals, indices };
}

// Flat unit annulus in the XZ plane (outer radius 1, inner radius 0.8).
function buildRing(segments = 48) {
  const inner = 0.8;
  const positions = [];
  const normals = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    positions.push(c * inner, 0, s * inner);
    normals.push(0, 1, 0);
    positions.push(c, 0, s);
    normals.push(0, 1, 0);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  return { positions, normals, indices };
}

// Huge ground plane used by the procedural ground shader.
function buildGround(halfSize = 90) {
  const positions = [
    -halfSize, 0, -halfSize,
    halfSize, 0, -halfSize,
    halfSize, 0, halfSize,
    -halfSize, 0, halfSize,
  ];
  const normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const indices = [0, 1, 2, 0, 2, 3];
  return { positions, normals, indices };
}

export function createMeshes() {
  return {
    cube: buildCube(),
    cylinder: buildCylinder(14),
    cylinderLow: buildCylinder(8),
    disc: buildDisc(40),
    ring: buildRing(56),
    ground: buildGround(90),
    sky: {
      positions: [-1, -1, 1, -1, -1, 1, 1, 1],
      normals: [],
      indices: [0, 1, 2, 2, 1, 3],
    },
  };
}
