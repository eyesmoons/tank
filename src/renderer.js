// Dependency-free WebGL renderer for the tank arena. Draws procedural
// low-poly geometry with a simple sun + hemisphere lighting model, a
// procedural ground grid, fake blob shadows, tracers, particles and HUD bars.

import { ARENA } from './config.js';
import { clamp } from './math.js';
import { createMeshes } from './geometry.js';
import {
  mat3NormalFromMat4,
  mat4Identity,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  mat4RotationX,
  mat4RotationY,
  mat4Scaling,
  mat4Translation,
} from './matrix.js';

const FRAG_PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const MESH_VS = `
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat3 uNormalMatrix;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = uNormalMatrix * aNormal;
  gl_Position = uProjection * uView * world;
}
`;

const MESH_FS = `
${FRAG_PRECISION}
varying vec3 vNormal;
varying vec3 vWorldPos;
uniform vec3 uColor;
uniform vec3 uCameraPos;
uniform float uUnlit;
uniform float uAlpha;
uniform float uEmissive;
uniform float uFogDensity;
void main() {
  if (uUnlit > 0.5) {
    gl_FragColor = vec4(uColor, uAlpha);
    return;
  }
  vec3 n = normalize(vNormal);
  vec3 sunDir = normalize(vec3(-0.42, 0.82, 0.38));
  float ndl = max(dot(n, sunDir), 0.0);
  float hemi = n.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.10, 0.12, 0.18), vec3(0.30, 0.36, 0.48), hemi);
  vec3 direct = vec3(1.0, 0.93, 0.80) * ndl * 0.95;
  vec3 viewDir = normalize(uCameraPos - vWorldPos);
  vec3 hv = normalize(sunDir + viewDir);
  float spec = pow(max(dot(n, hv), 0.0), 42.0) * 0.30;
  vec3 color = uColor * (ambient + direct) + vec3(1.0, 0.92, 0.8) * spec;
  color = mix(color, uColor, uEmissive);
  float dist = length(uCameraPos - vWorldPos);
  float fog = clamp(1.0 - exp(-dist * uFogDensity), 0.0, 0.5);
  color = mix(color, vec3(0.024, 0.037, 0.064), fog);
  gl_FragColor = vec4(color, uAlpha);
}
`;

const GROUND_VS = `
attribute vec3 aPosition;
uniform mat4 uProjection;
uniform mat4 uView;
varying vec3 vWorldPos;
void main() {
  vWorldPos = aPosition;
  gl_Position = uProjection * uView * vec4(aPosition, 1.0);
}
`;

const GROUND_FS = `
${FRAG_PRECISION}
varying vec3 vWorldPos;
uniform vec2 uArena;
uniform vec3 uCameraPos;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += vec2(dot(p, p + 45.32));
  return fract(p.x * p.y);
}
void main() {
  vec2 p = vWorldPos.xz;
  float inside = step(abs(p.x), uArena.x) * step(abs(p.y), uArena.y);

  vec2 cell = floor(p / 3.0);
  float checker = mod(cell.x + cell.y, 2.0);
  vec3 inner = mix(vec3(0.060, 0.080, 0.114), vec3(0.072, 0.094, 0.132), checker);
  inner += (hash21(floor(p * 2.0)) - 0.5) * 0.012;

  vec2 q = p / 3.0;
  vec2 g = abs(fract(q - 0.5) - 0.5);
  float minor = 1.0 - smoothstep(0.0, 0.032, min(g.x, g.y));
  vec2 q2 = p / 12.0;
  vec2 g2 = abs(fract(q2 - 0.5) - 0.5);
  float major = 1.0 - smoothstep(0.0, 0.015, min(g2.x, g2.y));
  inner = mix(inner, vec3(0.15, 0.27, 0.32), minor * 0.38);
  inner = mix(inner, vec3(0.30, 0.56, 0.58), major * 0.42);

  vec2 d = uArena - abs(p);
  float edge = min(d.x, d.y);
  float edgeGlow = 1.0 - smoothstep(0.0, 2.4, abs(edge));
  float edgeLine = 1.0 - smoothstep(0.0, 0.38, abs(edge));
  inner += vec3(0.14, 0.62, 0.55) * edgeGlow * 0.30;
  inner = mix(inner, vec3(0.55, 0.95, 0.82), edgeLine * 0.72);

  vec3 outer = vec3(0.022, 0.032, 0.052);
  vec2 oq = p / 6.0;
  vec2 og = abs(fract(oq - 0.5) - 0.5);
  float outerLine = 1.0 - smoothstep(0.0, 0.035, min(og.x, og.y));
  outer += vec3(0.03, 0.055, 0.07) * outerLine;

  vec3 col = mix(outer, inner, inside);
  float dist = length(vWorldPos - uCameraPos);
  float fog = clamp(1.0 - exp(-dist * 0.015), 0.0, 0.92);
  col = mix(col, vec3(0.025, 0.04, 0.068), fog);
  gl_FragColor = vec4(col, 1.0);
}
`;

const SKY_VS = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.999, 1.0);
}
`;

const SKY_FS = `
${FRAG_PRECISION}
varying vec2 vUv;
void main() {
  float t = clamp(vUv.y, 0.0, 1.0);
  vec3 top = vec3(0.015, 0.028, 0.065);
  vec3 mid = vec3(0.045, 0.075, 0.140);
  vec3 horizon = vec3(0.160, 0.190, 0.250);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.42, t));
  col = mix(col, top, smoothstep(0.30, 1.0, t));
  float d = distance(vUv, vec2(0.74, 0.60));
  col += vec3(1.0, 0.58, 0.30) * 0.38 * smoothstep(0.38, 0.0, d);
  col += vec3(1.0, 0.86, 0.62) * smoothstep(0.05, 0.0, d);
  vec2 sp = floor(vUv * vec2(140.0, 80.0));
  float star = fract(sin(dot(sp, vec2(12.9898, 78.233))) * 43758.5453);
  col += vec3(0.6, 0.75, 0.9) * step(0.996, star) * smoothstep(0.25, 0.6, t) * 0.7;
  gl_FragColor = vec4(col, 1.0);
}
`;

// ------------------------------------------------------------------- palette

const C = {
  playerHull: [0.2, 0.52, 0.46],
  playerDark: [0.11, 0.31, 0.3],
  playerLight: [0.36, 0.74, 0.62],
  playerTurret: [0.24, 0.6, 0.52],
  playerAccent: [0.55, 1.0, 0.84],
  playerLamp: [1.0, 0.86, 0.48],

  raiderHull: [0.15, 0.4, 0.56],
  raiderDark: [0.08, 0.23, 0.34],
  raiderLight: [0.3, 0.64, 0.82],
  raiderTurret: [0.18, 0.47, 0.64],
  raiderAccent: [0.62, 0.95, 1.0],
  raiderLamp: [1.0, 0.86, 0.48],

  bastionHull: [0.38, 0.46, 0.27],
  bastionDark: [0.21, 0.27, 0.14],
  bastionLight: [0.55, 0.64, 0.36],
  bastionTurret: [0.42, 0.51, 0.29],
  bastionAccent: [0.98, 0.82, 0.44],
  bastionLamp: [1.0, 0.8, 0.4],

  scoutHull: [0.64, 0.3, 0.18],
  scoutDark: [0.38, 0.16, 0.11],
  scoutLight: [0.82, 0.43, 0.24],
  scoutTurret: [0.7, 0.33, 0.19],
  scoutAccent: [1.0, 0.74, 0.36],
  scoutLamp: [1.0, 0.5, 0.24],

  gunnerHull: [0.55, 0.19, 0.27],
  gunnerDark: [0.33, 0.1, 0.17],
  gunnerLight: [0.74, 0.28, 0.34],
  gunnerTurret: [0.62, 0.22, 0.3],
  gunnerAccent: [1.0, 0.58, 0.42],
  gunnerLamp: [1.0, 0.36, 0.3],

  heavyHull: [0.38, 0.16, 0.27],
  heavyDark: [0.22, 0.08, 0.15],
  heavyLight: [0.54, 0.23, 0.34],
  heavyTurret: [0.44, 0.18, 0.3],
  heavyAccent: [1.0, 0.66, 0.28],
  heavyLamp: [1.0, 0.32, 0.26],

  track: [0.075, 0.088, 0.115],
  trackLight: [0.16, 0.19, 0.24],
  gunmetal: [0.18, 0.22, 0.27],
  gunmetalDark: [0.09, 0.115, 0.15],
  barrel: [0.13, 0.16, 0.2],

  concrete: [0.36, 0.42, 0.49],
  concreteTop: [0.5, 0.57, 0.64],
  concreteDark: [0.23, 0.28, 0.35],
  steel: [0.19, 0.27, 0.36],
  steelTop: [0.32, 0.46, 0.55],
  steelDark: [0.11, 0.17, 0.24],
  hazard: [0.98, 0.64, 0.25],

  crate: [0.63, 0.4, 0.2],
  crateTop: [0.78, 0.54, 0.29],
  crateDark: [0.36, 0.21, 0.1],
  crateChar: [0.2, 0.12, 0.075],

  curb: [0.1, 0.42, 0.4],
  white: [1.0, 0.98, 0.92],
  black: [0.0, 0.0, 0.0],
  barBack: [0.015, 0.025, 0.04],
};

// Shared low-poly tank geometry. Each model overrides the proportions that
// give it a distinct silhouette; visuals are scaled by the type's visual.scale.
const BASE_GEO = {
  trackX: 1.28,
  trackWidth: 0.62,
  trackLength: 3.72,
  trackTopWidth: 0.7,
  trackTopLength: 3.36,
  trackPadWidth: 0.66,
  trackPadLength: 0.26,
  padZ: 1.2,
  lowerHullWidth: 1.96,
  lowerHullLength: 3.28,
  hullWidth: 2.12,
  hullLength: 2.7,
  glacisWidth: 1.98,
  glacisLength: 1.28,
  glacisZ: 1.02,
  bumperWidth: 2.3,
  bumperZ: 1.68,
  deckWidth: 1.66,
  deckLength: 0.92,
  deckZ: -0.96,
  exhaustX: 0.55,
  exhaustZ: -1.66,
  stripX: 1.075,
  stripLength: 1.8,
  lampX: 0.72,
  lampZ: 1.6,
  turretBaseRadius: 1.72,
  turretRadius: 1.96,
  bandRadius: 2.02,
  topRadius: 1.36,
  mantletZ: 0.96,
  mantletWidth: 0.96,
  mantletHeight: 0.46,
  mantletLength: 0.56,
  barrelStartZ: 0.96,
  barrelLength: 2.28,
  barrelWidth: 0.33,
  muzzleWidth: 0.44,
  muzzleLength: 0.46,
  cupolaX: -0.32,
  cupolaRadius: 0.64,
  cupolaZ: -0.38,
  antennaX: 0.6,
  antennaZ: -0.55,
  stowageWidth: 0.82,
  stowageZ: -0.98,
};

function geoOf(overrides = {}) {
  return { ...BASE_GEO, ...overrides };
}

const TANK_STYLES = {
  vanguard: {
    hull: C.playerHull,
    dark: C.playerDark,
    light: C.playerLight,
    turret: C.playerTurret,
    accent: C.playerAccent,
    lamp: C.playerLamp,
    ring: [0.36, 0.95, 0.8],
    twin: false,
    armor: false,
    stowage: false,
    // Barrel tip (0.96 + 2.54) * scale 1.0 aligns with stats.barrelLength 3.5.
    geo: geoOf({ barrelLength: 2.54 }),
  },
  raider: {
    hull: C.raiderHull,
    dark: C.raiderDark,
    light: C.raiderLight,
    turret: C.raiderTurret,
    accent: C.raiderAccent,
    lamp: C.raiderLamp,
    ring: [0.36, 0.95, 0.8],
    twin: false,
    armor: false,
    stowage: false,
    // Short narrow hull, small turret and a long thin gun; scale 0.85.
    geo: geoOf({
      trackX: 1.0,
      trackWidth: 0.48,
      trackLength: 3.0,
      trackTopWidth: 0.54,
      trackTopLength: 2.74,
      trackPadWidth: 0.5,
      trackPadLength: 0.22,
      padZ: 0.95,
      lowerHullWidth: 1.56,
      lowerHullLength: 2.62,
      hullWidth: 1.72,
      hullLength: 2.15,
      glacisWidth: 1.58,
      glacisLength: 1.02,
      glacisZ: 0.8,
      bumperWidth: 1.86,
      bumperZ: 1.34,
      deckWidth: 1.3,
      deckLength: 0.72,
      deckZ: -0.78,
      exhaustX: 0.44,
      exhaustZ: -1.34,
      stripX: 0.875,
      stripLength: 1.35,
      lampX: 0.58,
      lampZ: 1.28,
      turretBaseRadius: 1.28,
      turretRadius: 1.42,
      bandRadius: 1.48,
      topRadius: 0.92,
      mantletZ: 0.72,
      mantletWidth: 0.72,
      mantletHeight: 0.36,
      mantletLength: 0.42,
      barrelStartZ: 0.72,
      // (0.72 + 3.75) * 0.85 ≈ stats.barrelLength 3.8.
      barrelLength: 3.75,
      barrelWidth: 0.2,
      muzzleWidth: 0.26,
      muzzleLength: 0.34,
      cupolaX: -0.24,
      cupolaRadius: 0.46,
      cupolaZ: -0.3,
      antennaX: 0.42,
      antennaZ: -0.42,
    }),
  },
  bastion: {
    hull: C.bastionHull,
    dark: C.bastionDark,
    light: C.bastionLight,
    turret: C.bastionTurret,
    accent: C.bastionAccent,
    lamp: C.bastionLamp,
    ring: [0.36, 0.95, 0.8],
    twin: false,
    armor: true,
    stowage: true,
    // Wide hull with side skirts, oversized turret and short large-bore gun; scale 1.16.
    geo: geoOf({
      trackX: 1.14,
      trackWidth: 0.66,
      trackLength: 3.72,
      trackTopWidth: 0.74,
      trackTopLength: 3.44,
      trackPadWidth: 0.7,
      trackPadLength: 0.28,
      padZ: 1.22,
      lowerHullWidth: 2.06,
      lowerHullLength: 3.34,
      hullWidth: 2.24,
      hullLength: 2.82,
      glacisWidth: 2.08,
      glacisLength: 1.3,
      glacisZ: 1.04,
      bumperWidth: 2.42,
      bumperZ: 1.72,
      deckWidth: 1.8,
      deckLength: 0.96,
      deckZ: -0.98,
      exhaustX: 0.6,
      exhaustZ: -1.7,
      stripX: 1.145,
      stripLength: 1.82,
      lampX: 0.78,
      lampZ: 1.64,
      turretBaseRadius: 1.9,
      turretRadius: 2.16,
      bandRadius: 2.24,
      topRadius: 1.48,
      mantletZ: 0.98,
      mantletWidth: 1.16,
      mantletHeight: 0.56,
      mantletLength: 0.62,
      barrelStartZ: 0.98,
      // (0.98 + 2.12) * 1.16 ≈ stats.barrelLength 3.6.
      barrelLength: 2.12,
      barrelWidth: 0.46,
      muzzleWidth: 0.64,
      muzzleLength: 0.52,
      cupolaX: -0.36,
      cupolaRadius: 0.7,
      cupolaZ: -0.44,
      antennaX: 0.68,
      antennaZ: -0.6,
      stowageWidth: 0.96,
    }),
  },
  scout: {
    hull: C.scoutHull,
    dark: C.scoutDark,
    light: C.scoutLight,
    turret: C.scoutTurret,
    accent: C.scoutAccent,
    lamp: C.scoutLamp,
    ring: [1.0, 0.4, 0.26],
    twin: false,
    armor: false,
    stowage: false,
    geo: geoOf(),
  },
  gunner: {
    hull: C.gunnerHull,
    dark: C.gunnerDark,
    light: C.gunnerLight,
    turret: C.gunnerTurret,
    accent: C.gunnerAccent,
    lamp: C.gunnerLamp,
    ring: [1.0, 0.3, 0.34],
    twin: false,
    armor: false,
    stowage: true,
    geo: geoOf(),
  },
  heavy: {
    hull: C.heavyHull,
    dark: C.heavyDark,
    light: C.heavyLight,
    turret: C.heavyTurret,
    accent: C.heavyAccent,
    lamp: C.heavyLamp,
    ring: [1.0, 0.3, 0.32],
    twin: true,
    armor: true,
    stowage: true,
    geo: geoOf({ barrelLength: 2.35 }),
  },
};

const DEFAULT_TANK_STYLE = TANK_STYLES.vanguard;

const PLAYER_BULLET_STYLES = {
  vanguard: {
    color: [0.72, 1.0, 0.9],
    trail: [0.3, 0.78, 0.68],
    glow: [0.45, 1.0, 0.86],
    length: 1.6,
    thick: 0.2,
    glowLength: 2.6,
    glowWidth: 0.62,
  },
  raider: {
    color: [0.68, 0.95, 1.0],
    trail: [0.25, 0.58, 0.86],
    glow: [0.38, 0.84, 1.0],
    length: 1.35,
    thick: 0.14,
    glowLength: 2.3,
    glowWidth: 0.42,
  },
  bastion: {
    color: [1.0, 0.9, 0.66],
    trail: [0.9, 0.52, 0.2],
    glow: [1.0, 0.72, 0.36],
    length: 2.0,
    thick: 0.38,
    glowLength: 3.2,
    glowWidth: 0.95,
  },
};

const MENU_TANKS = [
  { kind: 'scout', x: -9.6, z: 2.8, rot: 0.85, turretRot: 2.45, scale: 0.92, radius: 1.35, alive: true },
  { kind: 'gunner', x: 14.2, z: 0.4, rot: -1.25, turretRot: 2.85, scale: 1.0, radius: 1.5, alive: true },
  { kind: 'heavy', x: 10.6, z: -6.2, rot: -0.65, turretRot: 2.55, scale: 1.25, radius: 1.95, alive: true },
];

function mixColor(a, b, t) {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function healthColor(ratio) {
  if (ratio > 0.6) return [1.0, 0.63, 0.32];
  if (ratio > 0.3) return [1.0, 0.77, 0.35];
  return [1.0, 0.33, 0.27];
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed: ${info}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource, attributes, uniforms) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link failed: ${info}`);
  }
  const a = {};
  for (const name of attributes) a[name] = gl.getAttribLocation(program, name);
  const u = {};
  for (const name of uniforms) u[name] = gl.getUniformLocation(program, name);
  return { program, a, u };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const attrs = {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
    };
    const gl =
      canvas.getContext('webgl', attrs) ||
      canvas.getContext('experimental-webgl', attrs);
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;

    this.width = 0;
    this.height = 0;
    this.aspect = 16 / 9;
    this.shake = 0;
    this.shakeEnabled = true;

    this._proj = mat4Identity();
    this._view = mat4Identity();
    this._camPos = [0, 32, 24];
    this._camRight = [1, 0, 0];
    this._camUp = [0, 1, 0];
    this._identity = mat4Identity();

    this.camera = {
      eye: [9, 27, 37],
      target: [0, 0, -1.8],
      focus: [0, 0, 0],
      fov: (48 * Math.PI) / 180,
      aspect: 16 / 9,
      proj: mat4Identity(),
      view: mat4Identity(),
      vp: mat4Identity(),
      right: [1, 0, 0],
      up: [0, 1, 0],
      forward: [0, 0, -1],
    };
    this._followSnapped = false;

    this.meshes = createMeshes();
    this._initPrograms();
    this._initBuffers();
    this.resize();

    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(canvas);
    }
  }

  _initPrograms() {
    const gl = this.gl;
    this.meshProg = createProgram(
      gl,
      MESH_VS,
      MESH_FS,
      ['aPosition', 'aNormal'],
      [
        'uProjection',
        'uView',
        'uModel',
        'uNormalMatrix',
        'uColor',
        'uCameraPos',
        'uUnlit',
        'uAlpha',
        'uEmissive',
        'uFogDensity',
      ],
    );
    this.groundProg = createProgram(
      gl,
      GROUND_VS,
      GROUND_FS,
      ['aPosition'],
      ['uProjection', 'uView', 'uArena', 'uCameraPos'],
    );
    this.skyProg = createProgram(gl, SKY_VS, SKY_FS, ['aPosition'], []);
  }

  _upload(geometry, withNormals = true) {
    const gl = this.gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geometry.positions), gl.STATIC_DRAW);

    let nbo = null;
    if (withNormals) {
      nbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geometry.normals), gl.STATIC_DRAW);
    }

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geometry.indices), gl.STATIC_DRAW);
    return { vbo, nbo, ibo, count: geometry.indices.length };
  }

  _initBuffers() {
    const m = this.meshes;
    this.glMeshes = {
      cube: this._upload(m.cube),
      cylinder: this._upload(m.cylinder),
      cylinderLow: this._upload(m.cylinderLow),
      disc: this._upload(m.disc),
      ring: this._upload(m.ring),
    };
    this.groundMesh = this._upload(m.ground, false);
    this.skyMesh = this._upload(m.sky, false);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.clientWidth || window.innerWidth || 1280;
    const cssH = this.canvas.clientHeight || window.innerHeight || 720;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.aspect = w / h;
  }

  // ------------------------------------------------------------------ camera

  addShake(amount) {
    if (!this.shakeEnabled) return;
    this.shake = Math.min(1.5, this.shake + amount);
  }

  _lerp3(arr, target, k) {
    arr[0] += (target[0] - arr[0]) * k;
    arr[1] += (target[1] - arr[1]) * k;
    arr[2] += (target[2] - arr[2]) * k;
  }

  // Keeps the camera smooth, updates the matrices used for aiming rays and
  // stores the basis vectors needed for billboards.
  syncCamera(dt, game, time) {
    const cam = this.camera;
    cam.aspect = this.aspect;
    const step = Math.min(Math.max(dt, 0), 0.05);

    if (game.status === 'menu') {
      const angle = time * 0.085 + 0.55;
      const targetEye = [Math.sin(angle) * 35.5, 27.5, Math.cos(angle) * 39.5];
      const targetLook = [0, 0, -1.8];
      const k = 1 - Math.exp(-3.4 * step);
      this._lerp3(cam.eye, targetEye, k);
      this._lerp3(cam.target, targetLook, k);
      this._lerp3(cam.focus, [0, 0, 0], k);
      this._followSnapped = false;
    } else {
      const p = game.player;
      const gx = clamp(p.x, -ARENA.halfW * 0.5, ARENA.halfW * 0.5);
      const gz = clamp(p.z, -ARENA.halfD * 0.48, ARENA.halfD * 0.48);
      if (!this._followSnapped) {
        // A short, deliberate swoop from the menu orbit into the battle view.
        this._followSnapped = true;
      }
      const fk = 1 - Math.exp(-5.5 * step);
      cam.focus[0] += (gx - cam.focus[0]) * fk;
      cam.focus[1] += (0 - cam.focus[1]) * fk;
      cam.focus[2] += (gz - cam.focus[2]) * fk;

      const targetEye = [cam.focus[0], 32, cam.focus[2] + 24];
      const targetLook = [cam.focus[0], 0, cam.focus[2] - 2.6];
      const ck = 1 - Math.exp(-4.6 * step);
      this._lerp3(cam.eye, targetEye, ck);
      this._lerp3(cam.target, targetLook, ck);
    }

    cam.proj = mat4Perspective(cam.fov, cam.aspect, 0.1, 190);
    cam.view = mat4LookAt(cam.eye, cam.target, [0, 1, 0]);
    cam.vp = mat4Multiply(cam.proj, cam.view);

    const fx = cam.target[0] - cam.eye[0];
    const fy = cam.target[1] - cam.eye[1];
    const fz = cam.target[2] - cam.eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    cam.forward = [fx / fl, fy / fl, fz / fl];

    // right = normalize(cross(forward, worldUp)); worldUp = (0, 1, 0)
    let rx = -cam.forward[2];
    let rz = cam.forward[0];
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    cam.right = [rx, 0, rz];

    // up = cross(right, forward)
    const ux = -rz * cam.forward[1];
    const uy = rz * cam.forward[0] - rx * cam.forward[2];
    const uz = rx * cam.forward[1];
    cam.up = [ux, uy, uz];
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;

    const cam = this.camera;
    const tanHalf = Math.tan(cam.fov / 2);
    const sx = nx * tanHalf * cam.aspect;
    const sy = ny * tanHalf;

    const dirX = cam.forward[0] + cam.right[0] * sx + cam.up[0] * sy;
    const dirY = cam.forward[1] + cam.right[1] * sx + cam.up[1] * sy;
    const dirZ = cam.forward[2] + cam.right[2] * sx + cam.up[2] * sy;
    if (dirY >= -1e-4) return null;

    const t = -cam.eye[1] / dirY;
    if (!(t > 0) || t > 300) return null;
    return { x: cam.eye[0] + dirX * t, z: cam.eye[2] + dirZ * t };
  }

  // ------------------------------------------------------------- primitives

  _useMesh(mesh) {
    const gl = this.gl;
    const prog = this.meshProg;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(prog.a.aPosition);
    gl.vertexAttribPointer(prog.a.aPosition, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nbo);
    gl.enableVertexAttribArray(prog.a.aNormal);
    gl.vertexAttribPointer(prog.a.aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
  }

  drawMesh(meshName, model, color, opts = {}) {
    const gl = this.gl;
    const prog = this.meshProg;
    const mesh = this.glMeshes[meshName];
    gl.useProgram(prog.program);
    gl.uniformMatrix4fv(prog.u.uProjection, false, this._proj);
    gl.uniformMatrix4fv(prog.u.uView, false, this._view);
    gl.uniformMatrix4fv(prog.u.uModel, false, model);
    gl.uniform3f(prog.u.uCameraPos, this._camPos[0], this._camPos[1], this._camPos[2]);
    gl.uniform3f(prog.u.uColor, color[0], color[1], color[2]);
    gl.uniform1f(prog.u.uAlpha, opts.alpha ?? 1);
    gl.uniform1f(prog.u.uFogDensity, 0.0075);
    if (opts.unlit) {
      gl.uniform1f(prog.u.uUnlit, 1);
      gl.uniform1f(prog.u.uEmissive, 1);
    } else {
      gl.uniform1f(prog.u.uUnlit, 0);
      gl.uniform1f(prog.u.uEmissive, opts.emissive ?? 0);
      gl.uniformMatrix3fv(prog.u.uNormalMatrix, false, mat3NormalFromMat4(model));
    }
    this._useMesh(mesh);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  _part(base, meshName, px, py, pz, sx, sy, sz, color, opts = {}) {
    let local = mat4Translation(px, py, pz);
    if (opts.rx) local = mat4Multiply(local, mat4RotationX(opts.rx));
    if (opts.ry) local = mat4Multiply(local, mat4RotationY(opts.ry));
    local = mat4Multiply(local, mat4Scaling(sx, sy, sz));
    const model = mat4Multiply(base, local);
    this.drawMesh(meshName, model, color, opts);
  }

  // ------------------------------------------------------------------- passes

  drawSky() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(this.skyProg.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyMesh.vbo);
    gl.enableVertexAttribArray(this.skyProg.a.aPosition);
    gl.vertexAttribPointer(this.skyProg.a.aPosition, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.skyMesh.ibo);
    gl.drawElements(gl.TRIANGLES, this.skyMesh.count, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  drawGround() {
    const gl = this.gl;
    const prog = this.groundProg;
    gl.useProgram(prog.program);
    gl.uniformMatrix4fv(prog.u.uProjection, false, this._proj);
    gl.uniformMatrix4fv(prog.u.uView, false, this._view);
    gl.uniform2f(prog.u.uArena, ARENA.halfW, ARENA.halfD);
    gl.uniform3f(prog.u.uCameraPos, this._camPos[0], this._camPos[1], this._camPos[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundMesh.vbo);
    gl.enableVertexAttribArray(prog.a.aPosition);
    gl.vertexAttribPointer(prog.a.aPosition, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.groundMesh.ibo);
    gl.drawElements(gl.TRIANGLES, this.groundMesh.count, gl.UNSIGNED_SHORT, 0);
  }

  _billboardModel(cx, cy, cz, width, height, thickness = 0.02) {
    const r = this._camRight;
    const u = this._camUp;
    const bx = r[1] * u[2] - r[2] * u[1];
    const by = r[2] * u[0] - r[0] * u[2];
    const bz = r[0] * u[1] - r[1] * u[0];
    return new Float32Array([
      r[0] * width, r[1] * width, r[2] * width, 0,
      u[0] * height, u[1] * height, u[2] * height, 0,
      bx * thickness, by * thickness, bz * thickness, 0,
      cx, cy, cz, 1,
    ]);
  }

  drawShadow(tank) {
    const radius = tank.radius || 1.5;
    const model = mat4Multiply(
      mat4Multiply(mat4Translation(tank.x, 0.028, tank.z), mat4RotationY(tank.rot || 0)),
      mat4Scaling(radius * 1.02, 1, radius * 1.38),
    );
    this.drawMesh('disc', model, C.black, { unlit: true, alpha: 0.38 });
  }

  drawTankRing(tank, kind, time) {
    if (tank.alive === false) return;
    const style = TANK_STYLES[tank.typeId] || TANK_STYLES[kind] || DEFAULT_TANK_STYLE;
    const isPlayer = kind === 'player' || tank.kind === 'player';
    const radius = tank.radius || 1.5;
    const pulse = isPlayer ? 1 + 0.035 * Math.sin(time * 3.2) : 1;
    const model = mat4Multiply(
      mat4Translation(tank.x, 0.046, tank.z),
      mat4Scaling(radius * 1.58 * pulse, 1, radius * 1.58 * pulse),
    );
    this.drawMesh('ring', model, style.ring, {
      unlit: true,
      alpha: isPlayer ? 0.72 : 0.46,
    });
  }

  drawAimMarker(aim, time) {
    if (!aim) return;
    const pulse = 1 + 0.06 * Math.sin(time * 5.2);
    const ring = mat4Multiply(
      mat4Translation(aim.x, 0.058, aim.z),
      mat4Scaling(1.3 * pulse, 1, 1.3 * pulse),
    );
    this.drawMesh('ring', ring, [0.45, 1.0, 0.84], { unlit: true, alpha: 0.65 });
    const dot = mat4Multiply(mat4Translation(aim.x, 0.052, aim.z), mat4Scaling(0.28, 1, 0.28));
    this.drawMesh('disc', dot, [0.72, 1.0, 0.9], { unlit: true, alpha: 0.55 });
  }

  drawArenaFrame() {
    const base = this._identity;
    const { halfW, halfD } = ARENA;
    for (const sz of [-1, 1]) {
      this._part(base, 'cube', 0, 0.26, sz * (halfD + 0.62), halfW * 2 + 2.4, 0.52, 0.55, C.curb, {
        emissive: 0.55,
      });
    }
    for (const sx of [-1, 1]) {
      this._part(base, 'cube', sx * (halfW + 0.62), 0.26, 0, 0.55, 0.52, halfD * 2 + 1.8, C.curb, {
        emissive: 0.55,
      });
    }
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sz] of corners) {
      const px = sx * (halfW + 0.62);
      const pz = sz * (halfD + 0.62);
      this._part(base, 'cube', px, 0.56, pz, 1.2, 1.12, 1.2, C.steelDark);
      this._part(base, 'cube', px, 1.2, pz, 0.78, 0.18, 0.78, C.hazard, { unlit: true });
      this._part(base, 'cube', px, 1.36, pz, 0.32, 0.22, 0.32, [1.0, 0.9, 0.6], { unlit: true });
    }
  }

  drawWall(o) {
    const base = mat4Translation(o.x, 0, o.z);
    const h = o.h;
    const steel = o.style === 'steel';
    const body = steel ? C.steel : C.concrete;
    const dark = steel ? C.steelDark : C.concreteDark;
    const top = steel ? C.steelTop : C.concreteTop;

    this._part(base, 'cube', 0, (h - 0.42) / 2, 0, o.w, h - 0.42, o.d, body);
    this._part(base, 'cube', 0, 0.16, 0, o.w + 0.16, 0.32, o.d + 0.16, dark);
    this._part(base, 'cube', 0, h - 0.24, 0, o.w + 0.22, 0.36, o.d + 0.22, top);
    if (steel) {
      this._part(base, 'cube', 0, h - 0.47, 0, o.w + 0.06, 0.1, o.d + 0.06, C.hazard, { emissive: 0.5 });
    } else {
      this._part(base, 'cube', 0, h - 0.47, 0, o.w + 0.05, 0.1, o.d + 0.05, dark);
    }
  }

  drawCrate(o) {
    const base = mat4Translation(o.x, 0, o.z);
    const damage = 1 - clamp(o.hp / o.maxHp, 0, 1);
    const body = mixColor(C.crate, C.crateChar, damage * 0.75);
    const top = mixColor(C.crateTop, C.crateChar, damage * 0.6);
    const dark = mixColor(C.crateDark, C.crateChar, damage * 0.5);
    const w = o.w;
    const d = o.d;
    const h = o.h;

    this._part(base, 'cube', 0, (h - 0.28) / 2 + 0.04, 0, w, h - 0.28, d, body);
    this._part(base, 'cube', 0, h - 0.11, 0, w + 0.14, 0.24, d + 0.14, top);
    this._part(base, 'cube', 0, 0.11, 0, w + 0.1, 0.22, d + 0.1, dark);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this._part(base, 'cube', sx * (w / 2 - 0.02), (h - 0.1) / 2 + 0.08, sz * (d / 2 - 0.02), 0.2, h - 0.34, 0.2, dark);
      }
    }
    this._part(base, 'cube', 0, h + 0.03, 0, w * 0.98, 0.07, 0.16, dark, { ry: Math.PI / 4 });
    this._part(base, 'cube', 0, h + 0.03, 0, w * 0.98, 0.07, 0.16, dark, { ry: -Math.PI / 4 });
  }

  drawObstacles(game) {
    for (const o of game.obstacles) {
      if (!o.alive) continue;
      if (o.kind === 'wall') this.drawWall(o);
      else this.drawCrate(o);
    }
  }

  drawTank(tank, kind, time) {
    const style = TANK_STYLES[tank.typeId] || TANK_STYLES[kind] || DEFAULT_TANK_STYLE;
    const geo = style.geo;
    const scale = tank.scale ?? (kind === 'heavy' ? 1.25 : kind === 'scout' ? 0.92 : 1);
    const dead = tank.alive === false;
    const flash = dead ? 0 : clamp((tank.hitFlash || 0) / 0.25, 0, 1);
    const tint = (color) => {
      if (dead) return [color[0] * 0.24 + 0.025, color[1] * 0.24 + 0.025, color[2] * 0.24 + 0.025];
      if (flash > 0) return mixColor(color, C.white, flash * 0.72);
      return color;
    };

    const hull = tint(style.hull);
    const dark = tint(style.dark);
    const light = tint(style.light);
    const turret = tint(style.turret);
    const accent = dead ? tint(style.accent) : style.accent;
    const lamp = dead ? [0.07, 0.075, 0.085] : style.lamp;

    const bob = tank.moving ? Math.sin(time * 19 + (tank.id || 0)) * 0.022 : 0;
    const base = mat4Multiply(
      mat4Multiply(mat4Translation(tank.x, 0, tank.z), mat4RotationY(tank.rot || 0)),
      mat4Scaling(scale, scale, scale),
    );
    const recoil = clamp(tank.recoil || 0, 0, 1) * 0.34;

    // Running gear and hull.
    for (const side of [-1, 1]) {
      this._part(base, 'cube', side * geo.trackX, 0.4 + bob, 0, geo.trackWidth, 0.74, geo.trackLength, C.track);
      this._part(
        base,
        'cube',
        side * geo.trackX,
        0.81 + bob,
        0,
        geo.trackTopWidth,
        0.12,
        geo.trackTopLength,
        C.trackLight,
      );
      for (const tz of [-geo.padZ, -geo.padZ / 3, geo.padZ / 3, geo.padZ]) {
        this._part(base, 'cube', side * geo.trackX, 0.885 + bob, tz, geo.trackPadWidth, 0.07, geo.trackPadLength, C.trackLight);
      }
    }
    this._part(base, 'cube', 0, 0.66 + bob, 0, geo.lowerHullWidth, 0.54, geo.lowerHullLength, dark);
    this._part(base, 'cube', 0, 1.14 + bob, -0.12, geo.hullWidth, 0.56, geo.hullLength, hull);
    this._part(base, 'cube', 0, 1.28 + bob, geo.glacisZ, geo.glacisWidth, 0.16, geo.glacisLength, light, {
      rx: 0.34,
    });
    this._part(base, 'cube', 0, 0.72 + bob, geo.bumperZ, geo.bumperWidth, 0.3, 0.34, C.gunmetal);
    this._part(base, 'cube', 0, 1.46 + bob, geo.deckZ, geo.deckWidth, 0.14, geo.deckLength, dark);
    this._part(base, 'cube', -geo.exhaustX, 1.32 + bob, geo.exhaustZ, 0.24, 0.28, 0.44, C.gunmetalDark);
    this._part(base, 'cube', geo.exhaustX, 1.32 + bob, geo.exhaustZ, 0.24, 0.28, 0.44, C.gunmetalDark);
    this._part(base, 'cube', -geo.stripX, 1.22 + bob, -0.05, 0.05, 0.2, geo.stripLength, accent);
    this._part(base, 'cube', geo.stripX, 1.22 + bob, -0.05, 0.05, 0.2, geo.stripLength, accent);
    this._part(base, 'cube', -geo.lampX, 1.16 + bob, geo.lampZ, 0.28, 0.14, 0.1, lamp, { unlit: true });
    this._part(base, 'cube', geo.lampX, 1.16 + bob, geo.lampZ, 0.28, 0.14, 0.1, lamp, { unlit: true });
    if (style.armor) {
      const skirtX = geo.trackX - 0.04;
      const skirtWidth = Math.max(0.3, geo.trackWidth * 0.55);
      const skirtLength = geo.trackLength * 0.64;
      this._part(base, 'cube', -skirtX, 1.1 + bob, 0.12, skirtWidth, 0.52, skirtLength, dark);
      this._part(base, 'cube', skirtX, 1.1 + bob, 0.12, skirtWidth, 0.52, skirtLength, dark);
    }

    // Turret group (independent yaw).
    const tBase = mat4Multiply(
      mat4Multiply(mat4Translation(tank.x, 0, tank.z), mat4RotationY(tank.turretRot || 0)),
      mat4Scaling(scale, scale, scale),
    );
    this._part(tBase, 'cylinder', 0, 1.5 + bob, -0.05, geo.turretBaseRadius, 0.16, geo.turretBaseRadius, C.gunmetalDark);
    this._part(tBase, 'cylinder', 0, 1.89 + bob, -0.05, geo.turretRadius, 0.62, geo.turretRadius, turret);
    this._part(tBase, 'cylinder', 0, 1.66 + bob, -0.05, geo.bandRadius, 0.11, geo.bandRadius, accent);
    this._part(tBase, 'cylinder', 0, 2.25 + bob, -0.05, geo.topRadius, 0.18, geo.topRadius, dark);
    this._part(
      tBase,
      'cube',
      0,
      1.88 + bob,
      geo.mantletZ,
      geo.mantletWidth,
      geo.mantletHeight,
      geo.mantletLength,
      dark,
    );

    const barrelXs = style.twin ? [-0.3, 0.3] : [0];
    for (const bx of barrelXs) {
      const centerZ = geo.barrelStartZ + geo.barrelLength / 2 - recoil;
      const tip = geo.barrelStartZ + geo.barrelLength - recoil;
      this._part(
        tBase,
        'cylinderLow',
        bx,
        1.89 + bob,
        centerZ,
        geo.barrelWidth,
        geo.barrelLength,
        geo.barrelWidth,
        C.barrel,
        { rx: Math.PI / 2 },
      );
      this._part(
        tBase,
        'cylinderLow',
        bx,
        1.89 + bob,
        tip - geo.muzzleLength * 0.25,
        geo.muzzleWidth,
        geo.muzzleLength,
        geo.muzzleWidth,
        accent,
        { rx: Math.PI / 2 },
      );
    }

    this._part(tBase, 'cylinder', geo.cupolaX, 2.41 + bob, geo.cupolaZ, geo.cupolaRadius, 0.24, geo.cupolaRadius, dark);
    this._part(tBase, 'cylinder', geo.cupolaX, 2.55 + bob, geo.cupolaZ, geo.cupolaRadius * 0.625, 0.08, geo.cupolaRadius * 0.625, accent);
    this._part(tBase, 'cube', geo.antennaX, 2.91 + bob, geo.antennaZ, 0.055, 1.35, 0.055, accent);
    if (style.stowage) {
      this._part(tBase, 'cube', 0, 1.91 + bob, geo.stowageZ, geo.stowageWidth, 0.34, 0.46, dark);
    }
  }

  drawBullets(game) {
    for (const b of game.bullets) {
      if (!b.alive) continue;
      const isPlayer = b.owner === 'player';
      const style = isPlayer ? PLAYER_BULLET_STYLES[b.typeId] || PLAYER_BULLET_STYLES.vanguard : null;
      const heavy = b.kind === 'heavy';
      const color = style ? style.color : heavy ? [1.0, 0.5, 0.3] : [1.0, 0.62, 0.27];
      const trail = style ? style.trail : [0.85, 0.3, 0.13];
      const angle = Math.atan2(b.dx, b.dz);
      const length = style ? style.length : heavy ? 1.95 : 1.45;
      const thick = style ? style.thick : heavy ? 0.34 : 0.24;
      const base = mat4Multiply(mat4Translation(b.x, 1.62, b.z), mat4RotationY(angle));
      this._part(base, 'cube', 0, 0, -length * 0.38, thick * 0.72, thick * 0.72, length * 0.9, trail, {
        unlit: true,
      });
      this._part(base, 'cube', 0, 0, 0, thick, thick, length, color, { unlit: true });
    }
  }

  drawBulletGlow(game) {
    const gl = this.gl;
    let any = false;
    for (const b of game.bullets) if (b.alive) any = true;
    if (!any) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    for (const b of game.bullets) {
      if (!b.alive) continue;
      const isPlayer = b.owner === 'player';
      const style = isPlayer ? PLAYER_BULLET_STYLES[b.typeId] || PLAYER_BULLET_STYLES.vanguard : null;
      const color = style ? style.glow : [1.0, 0.5, 0.2];
      const angle = Math.atan2(b.dx, b.dz);
      const length = style ? style.glowLength : b.kind === 'heavy' ? 3.1 : 2.4;
      const width = style ? style.glowWidth : b.kind === 'heavy' ? 0.95 : 0.7;
      const base = mat4Multiply(mat4Translation(b.x, 1.62, b.z), mat4RotationY(angle));
      this._part(base, 'cube', 0, 0, -length * 0.12, width, width, length, color, { unlit: true, alpha: 0.2 });
    }
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }

  drawEffects(effects, time) {
    if (!effects) return;
    const gl = this.gl;
    const waves = effects.shockwaves;
    const particles = effects.particles;
    if (waves.length === 0 && particles.length === 0) return;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    for (const w of waves) {
      const t = clamp(1 - w.life / w.maxLife, 0, 1);
      const radius = w.startRadius + (w.maxRadius - w.startRadius) * (1 - Math.pow(1 - t, 2.2));
      const alpha = (1 - t) * 0.78;
      const model = mat4Multiply(mat4Translation(w.x, 0.066, w.z), mat4Scaling(radius, 1, radius));
      this.drawMesh('ring', model, w.color, { unlit: true, alpha });
    }

    for (const p of particles) {
      const ratio = clamp(p.life / p.maxLife, 0, 1);
      const size = p.size * (0.35 + 0.65 * Math.pow(ratio, 0.6));
      const alpha = clamp(p.alpha * Math.min(1, ratio * 2.4), 0, 1);
      if (size <= 0.001 || alpha <= 0.004) continue;
      const yaw = p.x * 2.1 + p.z * 1.3 + time * 0.6;
      const pitch = p.z * 1.7 + p.y * 1.1;
      let model = mat4Multiply(mat4Translation(p.x, p.y, p.z), mat4RotationY(yaw));
      model = mat4Multiply(model, mat4RotationX(pitch));
      model = mat4Multiply(model, mat4Scaling(size, size, size));
      this.drawMesh('cube', model, p.color, { unlit: true, alpha });
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawHealthBars(game) {
    const gl = this.gl;
    let any = false;
    for (const e of game.enemies) {
      if (e.alive) {
        any = true;
        break;
      }
    }
    if (!any) return;

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    for (const enemy of game.enemies) {
      if (!enemy.alive) continue;
      const ratio = clamp(enemy.hp / enemy.maxHp, 0, 1);
      const scale = enemy.scale || 1;
      const width = 2.35 * scale + 0.35;
      const height = 0.2;
      const cy = 4.0 * scale + 0.55;
      const cx = enemy.x;

      // Background plate.
      this.drawMesh(
        'cube',
        this._billboardModel(cx, cy, enemy.z, width + 0.16, height + 0.16, 0.02),
        C.barBack,
        { unlit: true, alpha: 0.82 },
      );

      // Fill is anchored to the left edge of the bar.
      const fillWidth = Math.max(0.001, width * ratio);
      const offset = (width - fillWidth) / 2;
      this.drawMesh(
        'cube',
        this._billboardModel(
          cx - this._camRight[0] * offset,
          cy - this._camRight[1] * offset,
          enemy.z - this._camRight[2] * offset,
          fillWidth,
          height,
          0.025,
        ),
        healthColor(ratio),
        { unlit: true, alpha: 0.96 },
      );
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  // ------------------------------------------------------------------ render

  render(game, time, aim, effects, dt = 1 / 60) {
    const gl = this.gl;
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.016, 0.026, 0.047, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    this.drawSky();

    // Shake is applied only to the rendered view; the aim camera stays steady.
    const cam = this.camera;
    const s = this.shake;
    const ox = (Math.sin(time * 97.3) + 0.55 * Math.sin(time * 43.1 + 1.3)) * 0.55 * s;
    const oy = Math.sin(time * 83.7 + 0.7) * 0.32 * s;
    const oz = Math.cos(time * 71.9 + 0.2) * 0.42 * s;
    const eyeR = [cam.eye[0] + ox, cam.eye[1] + oy, cam.eye[2] + oz];
    const targetR = [cam.target[0] + ox * 0.7, cam.target[1] + oy * 0.35, cam.target[2] + oz * 0.7];
    this._proj = cam.proj;
    this._view = mat4LookAt(eyeR, targetR, [0, 1, 0]);
    this._camPos = eyeR;
    this._camRight = cam.right;
    this._camUp = cam.up;
    this.shake *= Math.exp(-7.2 * Math.max(0, dt));
    if (this.shake < 0.0005) this.shake = 0;

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.drawGround();

    const inMenu = game.status === 'menu';
    const tanks = [];
    if (inMenu) {
      for (const tank of MENU_TANKS) tanks.push({ tank, kind: tank.kind });
    }
    tanks.push({ tank: game.player, kind: 'player' });
    if (!inMenu) {
      for (const enemy of game.enemies) {
        if (enemy.alive) tanks.push({ tank: enemy, kind: enemy.kind });
      }
    }

    // Soft shadows, team rings and the ground aim marker.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const entry of tanks) this.drawShadow(entry.tank);
    for (const entry of tanks) this.drawTankRing(entry.tank, entry.kind, time);
    if (!inMenu && aim) this.drawAimMarker(aim, time);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Opaque world.
    this.drawArenaFrame();
    this.drawObstacles(game);
    for (const entry of tanks) this.drawTank(entry.tank, entry.kind, time);
    if (!inMenu) this.drawBullets(game);

    if (!inMenu) {
      this.drawBulletGlow(game);
      this.drawEffects(effects, time);
      this.drawHealthBars(game);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
