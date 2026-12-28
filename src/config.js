// Central balance and level data. Everything here is plain data so both the
// pure game simulation and the renderer can consume it without a DOM.

export const ARENA = Object.freeze({ halfW: 30, halfD: 22 });

export const PLAYER_START = Object.freeze({ x: 0, z: 15, rot: Math.PI });

export const PLAYER_TYPES = Object.freeze({
  vanguard: Object.freeze({
    id: 'vanguard',
    name: '先锋',
    enName: 'VANGUARD',
    role: '均衡主力',
    description:
      '装甲、机动与持续火力全面均衡的主力车型，适合稳扎稳打；每波修复 25 点装甲的收益也最稳定。',
    weaponName: '105 MM 主炮',
    stats: Object.freeze({
      maxHp: 100,
      speed: 10.5,
      radius: 1.5,
      turnDamp: 11,
      turretDamp: 18,
      fireInterval: 0.34,
      bulletSpeed: 38,
      bulletDamage: 34,
      bulletLife: 2.4,
      shellRadius: 0.26,
      muzzleOffset: 2.25,
      barrelLength: 3.5,
    }),
    visual: Object.freeze({ model: 'standard', scale: 1 }),
  }),
  raider: Object.freeze({
    id: 'raider',
    name: '游骑',
    enName: 'RAIDER',
    role: '高速游击',
    description:
      '车体小巧、转向与装填极快，适合绕侧骚扰与高速规避；单发伤害偏低，击毁木箱需要四发。',
    weaponName: '30 MM 速射炮',
    stats: Object.freeze({
      maxHp: 72,
      speed: 13.2,
      radius: 1.25,
      turnDamp: 15,
      turretDamp: 26,
      fireInterval: 0.2,
      bulletSpeed: 42,
      bulletDamage: 16,
      bulletLife: 2.1,
      shellRadius: 0.18,
      muzzleOffset: 2.45,
      barrelLength: 3.8,
    }),
    visual: Object.freeze({ model: 'raider', scale: 0.85 }),
  }),
  bastion: Object.freeze({
    id: 'bastion',
    name: '壁垒',
    enName: 'BASTION',
    role: '重装火力',
    description:
      '厚重装甲搭配大口径重炮，单发即可摧毁木箱，擅长正面攻坚；但车体宽大、机动迟缓，更容易被命中。',
    weaponName: '150 MM 重炮',
    stats: Object.freeze({
      maxHp: 160,
      speed: 7.8,
      radius: 1.75,
      turnDamp: 7.5,
      turretDamp: 11,
      fireInterval: 0.82,
      bulletSpeed: 32,
      bulletDamage: 80,
      bulletLife: 2.8,
      shellRadius: 0.4,
      muzzleOffset: 2.6,
      barrelLength: 3.6,
    }),
    visual: Object.freeze({ model: 'bastion', scale: 1.16 }),
  }),
});

export const DEFAULT_PLAYER_TYPE = 'vanguard';

// Read-only alias kept for existing consumers and tests; the default type's
// stats are identical to the original single-tank player configuration.
export const PLAYER = PLAYER_TYPES[DEFAULT_PLAYER_TYPE].stats;

export const WAVE_CLEAR_HEAL = 25;
export const WAVE_CLEAR_BONUS = 200;
export const WAVE_INTERMISSION = 2.8;
export const CRATE_HP = 60;

// One battlefield per wave. `walls` are axis-aligned, indestructible cover and
// `crates` are destructible wooden boxes; x/z is the centre, w/d are full
// extents. MAPS[0] intentionally keeps the original layout so the first wave
// and every baseline test stay identical. Every map must keep the player
// starting area, the six enemy spawn points and the centre lane clear.
export const MAPS = Object.freeze([
  Object.freeze({
    id: 'base',
    name: '基础战场',
    walls: Object.freeze([
      { x: -5.6, z: -3.2, w: 3.2, d: 9.2, h: 3.4, style: 'concrete' },
      { x: 5.6, z: -3.2, w: 3.2, d: 9.2, h: 3.4, style: 'concrete' },
      { x: -18.5, z: 5.2, w: 10.0, d: 2.0, h: 2.8, style: 'steel' },
      { x: 18.5, z: 5.2, w: 10.0, d: 2.0, h: 2.8, style: 'steel' },
      { x: -19.5, z: -9.0, w: 2.0, d: 8.0, h: 2.8, style: 'steel' },
      { x: 19.5, z: -9.0, w: 2.0, d: 8.0, h: 2.8, style: 'steel' },
      { x: 0.0, z: -13.4, w: 7.0, d: 2.0, h: 2.8, style: 'concrete' },
    ]),
    crates: Object.freeze([
      { x: -25.4, z: 18.2, w: 2.2, d: 2.2, h: 2.2 },
      { x: -23.0, z: 18.2, w: 2.2, d: 2.2, h: 2.2 },
      { x: -25.4, z: 15.6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 25.4, z: 18.2, w: 2.2, d: 2.2, h: 2.2 },
      { x: 23.0, z: 18.2, w: 2.2, d: 2.2, h: 2.2 },
      { x: 25.4, z: 15.6, w: 2.2, d: 2.2, h: 2.2 },
      { x: -13.8, z: -17.6, w: 2.2, d: 2.2, h: 2.2 },
      { x: -11.4, z: -17.6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 13.8, z: -17.6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 11.4, z: -17.6, w: 2.2, d: 2.2, h: 2.2 },
      { x: -10.5, z: 11.2, w: 2.2, d: 2.2, h: 2.2 },
      { x: 10.5, z: 11.2, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'central-redoubt',
    name: '中央碉堡',
    walls: Object.freeze([
      { x: 0, z: -2, w: 8, d: 2, h: 2.8, style: 'concrete' },
      { x: 0, z: -10, w: 8, d: 2, h: 2.8, style: 'concrete' },
      { x: -4, z: -6, w: 2, d: 8, h: 2.8, style: 'concrete' },
      { x: 4, z: -6, w: 2, d: 8, h: 2.8, style: 'concrete' },
      { x: -15, z: 4, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 15, z: 4, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: -22, z: -6, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: 22, z: -6, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: -12, z: 17, w: 6, d: 2, h: 2.8, style: 'concrete' },
      { x: 12, z: 17, w: 6, d: 2, h: 2.8, style: 'concrete' },
    ]),
    crates: Object.freeze([
      { x: -8, z: 6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 8, z: 6, w: 2.2, d: 2.2, h: 2.2 },
      { x: -6, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 6, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: -18, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 18, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: -25, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 25, z: 14, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'steel-forest',
    name: '钢铁森林',
    walls: Object.freeze([
      { x: -18, z: 2, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -14, z: -2, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -18, z: -6, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -14, z: -10, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -10, z: 4, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -6, z: 0, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -10, z: -4, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -6, z: -8, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 18, z: 2, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 14, z: -2, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 18, z: -6, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 14, z: -10, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 10, z: 4, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 6, z: 0, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 10, z: -4, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 6, z: -8, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -22, z: 12, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: -18, z: 16, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 22, z: 12, w: 2, d: 2, h: 3.2, style: 'steel' },
      { x: 18, z: 16, w: 2, d: 2, h: 3.2, style: 'steel' },
    ]),
    crates: Object.freeze([
      { x: -26, z: 16, w: 2.2, d: 2.2, h: 2.2 },
      { x: 26, z: 16, w: 2.2, d: 2.2, h: 2.2 },
      { x: -12, z: 16, w: 2.2, d: 2.2, h: 2.2 },
      { x: 12, z: 16, w: 2.2, d: 2.2, h: 2.2 },
      { x: -20, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 20, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -16, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 's-corridor',
    name: 'S 形回廊',
    walls: Object.freeze([
      { x: -12, z: -14, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: 12, z: -10, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: -12, z: -6, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: 12, z: -2, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: -12, z: 2, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: 12, z: 6, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: -20, z: 16, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: 20, z: 16, w: 2, d: 10, h: 2.8, style: 'steel' },
    ]),
    crates: Object.freeze([
      { x: -16, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 16, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: -22, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: 22, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: -12, z: 10, w: 2.2, d: 2.2, h: 2.2 },
      { x: 12, z: 10, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -4, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'four-corners',
    name: '四角据点',
    walls: Object.freeze([
      { x: -18, z: 16, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: -22, z: 12, w: 8, d: 2, h: 2.8, style: 'steel' },
      { x: 18, z: 16, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 22, z: 12, w: 8, d: 2, h: 2.8, style: 'steel' },
      { x: -18, z: -16, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: -22, z: -12, w: 8, d: 2, h: 2.8, style: 'steel' },
      { x: 18, z: -16, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 22, z: -12, w: 8, d: 2, h: 2.8, style: 'steel' },
      { x: 0, z: -16, w: 8, d: 2, h: 2.8, style: 'concrete' },
    ]),
    crates: Object.freeze([
      { x: -10, z: 6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 10, z: 6, w: 2.2, d: 2.2, h: 2.2 },
      { x: -6, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 6, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: -14, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 14, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -10, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'twin-towers',
    name: '双塔防线',
    walls: Object.freeze([
      { x: -8, z: 0, w: 3, d: 16, h: 3.4, style: 'concrete' },
      { x: 8, z: 0, w: 3, d: 16, h: 3.4, style: 'concrete' },
      { x: -20, z: -2, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: 20, z: -2, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: -16, z: 12, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 16, z: 12, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 0, z: -14, w: 8, d: 2, h: 2.8, style: 'concrete' },
    ]),
    crates: Object.freeze([
      { x: -10, z: 12, w: 2.2, d: 2.2, h: 2.2 },
      { x: 10, z: 12, w: 2.2, d: 2.2, h: 2.2 },
      { x: -6, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 6, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: -24, z: 16, w: 2.2, d: 2.2, h: 2.2 },
      { x: 24, z: 16, w: 2.2, d: 2.2, h: 2.2 },
      { x: -12, z: -2, w: 2.2, d: 2.2, h: 2.2 },
      { x: 12, z: -2, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -4, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -8, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'three-lines',
    name: '三道纵深',
    walls: Object.freeze([
      { x: -10, z: -14, w: 12, d: 2, h: 2.8, style: 'concrete' },
      { x: 12, z: -14, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: 10, z: -6, w: 12, d: 2, h: 2.8, style: 'concrete' },
      { x: -12, z: -6, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: -10, z: 2, w: 12, d: 2, h: 2.8, style: 'concrete' },
      { x: 12, z: 2, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: -20, z: 16, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: 20, z: 16, w: 2, d: 10, h: 2.8, style: 'steel' },
    ]),
    crates: Object.freeze([
      { x: -20, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: 20, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: -8, z: 10, w: 2.2, d: 2.2, h: 2.2 },
      { x: 8, z: 10, w: 2.2, d: 2.2, h: 2.2 },
      { x: -6, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 6, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -12, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -10, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'cross-halls',
    name: '十字回廊',
    walls: Object.freeze([
      { x: -6, z: -2, w: 2, d: 12, h: 3.4, style: 'concrete' },
      { x: 6, z: -2, w: 2, d: 12, h: 3.4, style: 'concrete' },
      { x: 0, z: -8, w: 12, d: 2, h: 2.8, style: 'concrete' },
      { x: -16, z: 6, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 16, z: 6, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: -22, z: -6, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: 22, z: -6, w: 2, d: 10, h: 2.8, style: 'steel' },
      { x: -10, z: 16, w: 8, d: 2, h: 2.8, style: 'concrete' },
      { x: 10, z: 16, w: 8, d: 2, h: 2.8, style: 'concrete' },
    ]),
    crates: Object.freeze([
      { x: -4, z: 6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 4, z: 6, w: 2.2, d: 2.2, h: 2.2 },
      { x: -14, z: 12, w: 2.2, d: 2.2, h: 2.2 },
      { x: 14, z: 12, w: 2.2, d: 2.2, h: 2.2 },
      { x: -18, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 18, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -12, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: 4, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'final-fortress',
    name: '终局要塞',
    walls: Object.freeze([
      { x: -12, z: 16, w: 6, d: 2, h: 3.4, style: 'concrete' },
      { x: 12, z: 16, w: 6, d: 2, h: 3.4, style: 'concrete' },
      { x: -15, z: 12, w: 2, d: 8, h: 3.4, style: 'concrete' },
      { x: 15, z: 12, w: 2, d: 8, h: 3.4, style: 'concrete' },
      { x: -8, z: 8, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 8, z: 8, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: -20, z: 0, w: 2, d: 12, h: 2.8, style: 'steel' },
      { x: 20, z: 0, w: 2, d: 12, h: 2.8, style: 'steel' },
      { x: 0, z: -16, w: 10, d: 2, h: 2.8, style: 'concrete' },
      { x: -26, z: -12, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 26, z: -12, w: 2, d: 8, h: 2.8, style: 'steel' },
    ]),
    crates: Object.freeze([
      { x: -6, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 6, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: -16, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 16, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: -12, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: 12, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: -24, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 24, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -6, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -10, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
  Object.freeze({
    id: 'steel-tide',
    name: '钢铁洪流',
    walls: Object.freeze([
      { x: -16, z: -2, w: 2, d: 12, h: 2.8, style: 'steel' },
      { x: 16, z: -2, w: 2, d: 12, h: 2.8, style: 'steel' },
      { x: -10, z: -12, w: 2, d: 8, h: 2.8, style: 'concrete' },
      { x: 10, z: -12, w: 2, d: 8, h: 2.8, style: 'concrete' },
      { x: 0, z: -6, w: 14, d: 2, h: 2.8, style: 'concrete' },
      { x: 0, z: 6, w: 14, d: 2, h: 2.8, style: 'concrete' },
      { x: -20, z: 12, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 20, z: 12, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: -24, z: 0, w: 2, d: 8, h: 2.8, style: 'steel' },
      { x: 24, z: 0, w: 2, d: 8, h: 2.8, style: 'steel' },
    ]),
    crates: Object.freeze([
      { x: -8, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: 8, z: 8, w: 2.2, d: 2.2, h: 2.2 },
      { x: -12, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: 12, z: 14, w: 2.2, d: 2.2, h: 2.2 },
      { x: -18, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 18, z: 18, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -12, w: 2.2, d: 2.2, h: 2.2 },
      { x: 0, z: -16, w: 2.2, d: 2.2, h: 2.2 },
      { x: -20, z: 4, w: 2.2, d: 2.2, h: 2.2 },
      { x: 20, z: 4, w: 2.2, d: 2.2, h: 2.2 },
    ]),
  }),
]);

// Read-only aliases kept for existing consumers and tests; the first map
// preserves the original baseline layout (7 walls + 12 crates).
export const WALLS = MAPS[0].walls;
export const CRATES = MAPS[0].crates;

// Enemy insertion points (kept clear of cover).
export const SPAWN_POINTS = Object.freeze([
  { x: -23, z: -18 },
  { x: -8, z: -18.5 },
  { x: 8, z: -18.5 },
  { x: 23, z: -18 },
  { x: -25.5, z: 8.5 },
  { x: 25.5, z: 8.5 },
]);

export const ENEMY_TYPES = Object.freeze({
  scout: Object.freeze({
    hp: 70,
    speed: 6.4,
    radius: 1.35,
    damage: 8,
    fireInterval: 1.85,
    bulletSpeed: 21,
    range: 15,
    preferredRange: 8.5,
    turretTurnRate: 5.0,
    strafeFactor: 0.46,
    aimJitter: 0.075,
    score: 100,
    scale: 0.92,
    firstShotDelay: 0.9,
    spawnGrace: 1.35,
  }),
  gunner: Object.freeze({
    hp: 105,
    speed: 5.0,
    radius: 1.5,
    damage: 12,
    fireInterval: 1.55,
    bulletSpeed: 24,
    range: 20,
    preferredRange: 12,
    turretTurnRate: 4.0,
    strafeFactor: 0.34,
    aimJitter: 0.055,
    score: 150,
    scale: 1.0,
    firstShotDelay: 0.95,
    spawnGrace: 1.35,
  }),
  heavy: Object.freeze({
    hp: 260,
    speed: 3.7,
    radius: 1.95,
    damage: 18,
    fireInterval: 1.35,
    bulletSpeed: 23,
    range: 21,
    preferredRange: 11,
    turretTurnRate: 2.9,
    strafeFactor: 0.22,
    aimJitter: 0.045,
    score: 320,
    scale: 1.25,
    firstShotDelay: 1.0,
    spawnGrace: 1.5,
  }),
});

export const DEFAULT_DIFFICULTY = 'medium';

// Difficulty only scales hostile combat stats. Medium is the strict identity
// preset so the default battle stays numerically identical to ENEMY_TYPES.
export const DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    id: 'easy',
    name: '简单',
    enName: 'EASY',
    description: '敌军装甲与火力降低 25%，移动更慢、射击间隔更长且瞄准更散，适合熟悉战场。',
    modifiers: Object.freeze({
      hp: 0.75,
      damage: 0.75,
      speed: 0.92,
      fireInterval: 1.25,
      aimJitter: 1.4,
    }),
  }),
  medium: Object.freeze({
    id: 'medium',
    name: '普通',
    enName: 'MEDIUM',
    description: '标准敌军强度，装甲、火力、机动、射速与瞄准精度均为基准值。',
    modifiers: Object.freeze({
      hp: 1,
      damage: 1,
      speed: 1,
      fireInterval: 1,
      aimJitter: 1,
    }),
  }),
  high: Object.freeze({
    id: 'high',
    name: '困难',
    enName: 'HIGH',
    description: '敌军装甲提升 30%、伤害提升 25%，移动更快、射击间隔更短且瞄准更准。',
    modifiers: Object.freeze({
      hp: 1.3,
      damage: 1.25,
      speed: 1.08,
      fireInterval: 0.85,
      aimJitter: 0.65,
    }),
  }),
});

const ENEMY_MODIFIER_FIELDS = Object.freeze([
  'hp',
  'damage',
  'speed',
  'fireInterval',
  'aimJitter',
]);

// Resolve a fresh enemy definition for one difficulty without touching or
// caching ENEMY_TYPES. Unknown keys are a programming error, not a fallback.
export function resolveEnemyType(kind, difficultyId) {
  if (!Object.hasOwn(ENEMY_TYPES, kind)) {
    throw new RangeError(`Unknown enemy kind: ${String(kind)}`);
  }
  if (!Object.hasOwn(DIFFICULTIES, difficultyId)) {
    throw new RangeError(`Unknown difficulty: ${String(difficultyId)}`);
  }
  const base = ENEMY_TYPES[kind];
  const modifiers = DIFFICULTIES[difficultyId].modifiers;
  const resolved = { ...base };
  for (const field of ENEMY_MODIFIER_FIELDS) {
    resolved[field] = base[field] * modifiers[field];
  }
  return resolved;
}

// `delay` is seconds after the wave starts at which the tank enters the arena.
export const WAVES = Object.freeze([
  Object.freeze({
    label: '侦察巡逻队',
    subtitle: 'SCOUT PATROL',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'scout', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
    ]),
  }),
  Object.freeze({
    label: '突击编队',
    subtitle: 'STRIKE TEAM',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 1.8 },
      { kind: 'scout', delay: 3.0 },
      { kind: 'gunner', delay: 4.2 },
    ]),
  }),
  Object.freeze({
    label: '钢铁围攻',
    subtitle: 'IRON SIEGE',
    enemies: Object.freeze([
      { kind: 'gunner', delay: 0.8 },
      { kind: 'scout', delay: 1.9 },
      { kind: 'heavy', delay: 3.0 },
      { kind: 'scout', delay: 4.2 },
      { kind: 'gunner', delay: 5.4 },
    ]),
  }),
  Object.freeze({
    label: '装甲前哨',
    subtitle: 'ARMORED OUTPOST',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
      { kind: 'heavy', delay: 4.4 },
      { kind: 'gunner', delay: 5.6 },
      { kind: 'scout', delay: 6.8 },
    ]),
  }),
  Object.freeze({
    label: '交叉火力',
    subtitle: 'CROSSFIRE',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
      { kind: 'heavy', delay: 4.4 },
      { kind: 'gunner', delay: 5.6 },
      { kind: 'scout', delay: 6.8 },
      { kind: 'gunner', delay: 8.0 },
    ]),
  }),
  Object.freeze({
    label: '铁壁推进',
    subtitle: 'IRON WALL',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
      { kind: 'heavy', delay: 4.4 },
      { kind: 'gunner', delay: 5.6 },
      { kind: 'gunner', delay: 6.8 },
      { kind: 'heavy', delay: 8.0 },
    ]),
  }),
  Object.freeze({
    label: '纵深伏击',
    subtitle: 'DEEP AMBUSH',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
      { kind: 'heavy', delay: 4.4 },
      { kind: 'gunner', delay: 5.6 },
      { kind: 'scout', delay: 6.8 },
      { kind: 'heavy', delay: 8.0 },
      { kind: 'gunner', delay: 9.2 },
    ]),
  }),
  Object.freeze({
    label: '重装反击',
    subtitle: 'HEAVY COUNTER',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.0 },
      { kind: 'gunner', delay: 3.2 },
      { kind: 'heavy', delay: 4.4 },
      { kind: 'scout', delay: 5.6 },
      { kind: 'gunner', delay: 6.8 },
      { kind: 'heavy', delay: 8.0 },
      { kind: 'gunner', delay: 9.2 },
    ]),
  }),
  Object.freeze({
    label: '钢铁洪流',
    subtitle: 'STEEL TIDE',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.2 },
      { kind: 'scout', delay: 3.6 },
      { kind: 'heavy', delay: 5.0 },
      { kind: 'gunner', delay: 6.4 },
      { kind: 'scout', delay: 7.8 },
      { kind: 'heavy', delay: 9.2 },
      { kind: 'gunner', delay: 10.6 },
      { kind: 'heavy', delay: 12.0 },
    ]),
  }),
  Object.freeze({
    label: '终局围城',
    subtitle: 'FINAL SIEGE',
    enemies: Object.freeze([
      { kind: 'scout', delay: 0.8 },
      { kind: 'gunner', delay: 2.0 },
      { kind: 'scout', delay: 3.2 },
      { kind: 'heavy', delay: 4.6 },
      { kind: 'gunner', delay: 6.0 },
      { kind: 'scout', delay: 7.6 },
      { kind: 'heavy', delay: 9.4 },
      { kind: 'gunner', delay: 11.4 },
      { kind: 'gunner', delay: 13.6 },
      { kind: 'heavy', delay: 16.0 },
    ]),
  }),
]);

export const TOTAL_ENEMIES = WAVES.reduce((n, wave) => n + wave.enemies.length, 0);
