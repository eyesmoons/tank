// Lightweight particle and shockwave effects driven by simulation events.

const TAU = Math.PI * 2;

const COLORS = {
  fire: [1.0, 0.46, 0.14],
  amber: [1.0, 0.7, 0.24],
  hot: [1.0, 0.87, 0.5],
  white: [1.0, 0.97, 0.86],
  ember: [0.92, 0.24, 0.12],
  smoke: [0.19, 0.2, 0.23],
  smokeLight: [0.34, 0.35, 0.38],
  dust: [0.56, 0.6, 0.66],
  wood: [0.74, 0.48, 0.23],
  woodDark: [0.42, 0.26, 0.12],
  mint: [0.55, 1.0, 0.85],
  cyan: [0.36, 0.82, 0.75],
  hostile: [1.0, 0.38, 0.2],
  gold: [1.0, 0.78, 0.32],
};

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export class Effects {
  constructor() {
    this.particles = [];
    this.shockwaves = [];
  }

  clear() {
    this.particles.length = 0;
    this.shockwaves.length = 0;
  }

  _particle(x, y, z, opts) {
    const angle = Math.random() * TAU;
    const speed = rand(opts.speedMin, opts.speedMax);
    const spawnRadius = opts.spawnRadius ? Math.sqrt(Math.random()) * opts.spawnRadius : 0;
    const color = pick(opts.colors);
    const life = rand(opts.lifeMin, opts.lifeMax);
    this.particles.push({
      x: x + Math.cos(angle) * spawnRadius,
      y: y + rand(-0.35, 0.35) * (opts.spreadY || 0.4),
      z: z + Math.sin(angle) * spawnRadius,
      vx: Math.cos(angle) * speed * (opts.spread || 1) + (opts.dirX || 0),
      vy: rand(opts.upMin, opts.upMax),
      vz: Math.sin(angle) * speed * (opts.spread || 1) + (opts.dirZ || 0),
      life,
      maxLife: life,
      size: rand(opts.sizeMin, opts.sizeMax),
      color,
      gravity: opts.gravity ?? 10,
      drag: opts.drag ?? 1.2,
      alpha: opts.alpha ?? 1,
      shrink: opts.shrink ?? 1,
      glow: opts.glow ?? false,
    });
  }

  _burst(x, y, z, count, opts) {
    for (let i = 0; i < count; i++) this._particle(x, y, z, opts);
  }

  _shockwave(x, z, startRadius, maxRadius, life, color) {
    this.shockwaves.push({ x, z, startRadius, maxRadius, life, maxLife: life, color });
  }

  emit(event) {
    switch (event.type) {
      case 'shot': {
        if (event.owner === 'player') {
          this._burst(event.x, event.y ?? 1.98, event.z, 5, {
            speedMin: 1.5, speedMax: 4.5, upMin: -0.6, upMax: 1.6,
            lifeMin: 0.08, lifeMax: 0.18, sizeMin: 0.1, sizeMax: 0.22,
            colors: [COLORS.mint, COLORS.white, COLORS.cyan],
            gravity: 0, drag: 5, alpha: 1, glow: true,
          });
          this._burst(event.x, event.y ?? 1.98, event.z, 2, {
            speedMin: 0.8, speedMax: 2, upMin: 0.4, upMax: 1.3,
            lifeMin: 0.25, lifeMax: 0.45, sizeMin: 0.22, sizeMax: 0.4,
            colors: [COLORS.smokeLight, COLORS.smoke],
            gravity: -0.8, drag: 2.4, alpha: 0.45,
          });
        } else {
          const heavy = event.kind === 'heavy';
          this._burst(event.x, event.y ?? 1.98, event.z, heavy ? 6 : 3, {
            speedMin: 1.2, speedMax: 4, upMin: -0.4, upMax: 1.4,
            lifeMin: 0.08, lifeMax: 0.18, sizeMin: 0.1, sizeMax: heavy ? 0.28 : 0.2,
            colors: [COLORS.fire, COLORS.amber, COLORS.hot],
            gravity: 0, drag: 5, alpha: 1, glow: true,
          });
        }
        break;
      }
      case 'hit': {
        const hostileHit = event.target === 'enemy';
        this._burst(event.x, 1.5, event.z, hostileHit ? 10 : 8, {
          speedMin: 2, speedMax: 7.5, upMin: 1.2, upMax: 5.2,
          lifeMin: 0.22, lifeMax: 0.52, sizeMin: 0.1, sizeMax: 0.24,
          colors: hostileHit
            ? [COLORS.hot, COLORS.amber, COLORS.fire, COLORS.white]
            : [COLORS.ember, COLORS.fire, COLORS.hot],
          gravity: 11, drag: 0.8, alpha: 1, glow: true,
        });
        this._burst(event.x, 1.6, event.z, 2, {
          speedMin: 0.6, speedMax: 1.8, upMin: 0.8, upMax: 2.2,
          lifeMin: 0.35, lifeMax: 0.6, sizeMin: 0.24, sizeMax: 0.42,
          colors: [COLORS.smoke, COLORS.smokeLight],
          gravity: -0.8, drag: 2.2, alpha: 0.4,
        });
        break;
      }
      case 'impact': {
        const sparks = event.style === 'steel' ? 8 : 5;
        this._burst(event.x, 1.45, event.z, sparks, {
          speedMin: 2, speedMax: 6, upMin: 1.2, upMax: 4.6,
          lifeMin: 0.16, lifeMax: 0.38, sizeMin: 0.08, sizeMax: 0.18,
          colors: event.style === 'steel'
            ? [COLORS.hot, COLORS.amber, COLORS.white]
            : [COLORS.dust, COLORS.amber, COLORS.smokeLight],
          gravity: 12, drag: 0.7, alpha: 1, glow: event.style === 'steel',
        });
        this._burst(event.x, 1.5, event.z, 2, {
          speedMin: 0.4, speedMax: 1.5, upMin: 0.5, upMax: 1.8,
          lifeMin: 0.3, lifeMax: 0.55, sizeMin: 0.2, sizeMax: 0.38,
          colors: [COLORS.dust, COLORS.smokeLight],
          gravity: -0.5, drag: 2.5, alpha: 0.38,
        });
        break;
      }
      case 'crateHit': {
        this._burst(event.x, 1.45, event.z, 8, {
          speedMin: 1.8, speedMax: 5.5, upMin: 1.4, upMax: 4.8,
          lifeMin: 0.3, lifeMax: 0.6, sizeMin: 0.12, sizeMax: 0.3,
          colors: [COLORS.wood, COLORS.woodDark, COLORS.amber],
          gravity: 13, drag: 0.6, alpha: 1,
        });
        this._burst(event.x, 1.4, event.z, 3, {
          speedMin: 0.5, speedMax: 1.5, upMin: 0.4, upMax: 1.4,
          lifeMin: 0.35, lifeMax: 0.6, sizeMin: 0.25, sizeMax: 0.45,
          colors: [COLORS.dust, COLORS.smokeLight],
          gravity: -0.4, drag: 2.4, alpha: 0.32,
        });
        break;
      }
      case 'crateDestroyed': {
        this._burst(event.x, 1.2, event.z, 26, {
          speedMin: 2.5, speedMax: 9, upMin: 2, upMax: 7.5,
          lifeMin: 0.45, lifeMax: 0.95, sizeMin: 0.16, sizeMax: 0.46,
          colors: [COLORS.wood, COLORS.wood, COLORS.woodDark, COLORS.amber],
          gravity: 14, drag: 0.5, alpha: 1, spawnRadius: 0.7,
        });
        this._burst(event.x, 1.3, event.z, 10, {
          speedMin: 0.8, speedMax: 2.8, upMin: 0.8, upMax: 3,
          lifeMin: 0.6, lifeMax: 1.1, sizeMin: 0.4, sizeMax: 0.8,
          colors: [COLORS.smokeLight, COLORS.dust, COLORS.smoke],
          gravity: -0.6, drag: 1.8, alpha: 0.38, spawnRadius: 0.6,
        });
        this._shockwave(event.x, event.z, 0.8, 3.6, 0.32, [1.0, 0.72, 0.36]);
        break;
      }
      case 'enemyDestroyed': {
        const heavy = event.kind === 'heavy';
        const gunner = event.kind === 'gunner';
        const big = heavy ? 1.55 : gunner ? 1.15 : 1;
        this._burst(event.x, 1.25, event.z, Math.round(16 * big), {
          speedMin: 1.0, speedMax: 5.2 * big, upMin: 1.4, upMax: 5.6 * big,
          lifeMin: 0.35, lifeMax: 0.7, sizeMin: 0.34, sizeMax: 0.72 * big,
          colors: [COLORS.fire, COLORS.amber, COLORS.hot, COLORS.fire],
          gravity: 2.2, drag: 2.0, alpha: 1, spawnRadius: 0.7, glow: true,
        });
        this._burst(event.x, 1.5, event.z, Math.round(20 * big), {
          speedMin: 4, speedMax: 12 * big, upMin: 2.4, upMax: 9 * big,
          lifeMin: 0.45, lifeMax: 0.95, sizeMin: 0.12, sizeMax: 0.32,
          colors: [COLORS.hot, COLORS.amber, COLORS.fire, COLORS.white],
          gravity: 12, drag: 0.6, alpha: 1, glow: true,
        });
        this._burst(event.x, 1.4, event.z, Math.round(14 * big), {
          speedMin: 0.8, speedMax: 3.4, upMin: 1.2, upMax: 4.4,
          lifeMin: 0.75, lifeMax: 1.45, sizeMin: 0.5, sizeMax: 1.0 * big,
          colors: [COLORS.smoke, COLORS.smokeLight, COLORS.smoke],
          gravity: -1.1, drag: 1.6, alpha: 0.42, spawnRadius: 0.8,
        });
        this._shockwave(event.x, event.z, 1.0, 5.2 * big, 0.42, heavy ? [1.0, 0.56, 0.26] : [1.0, 0.68, 0.32]);
        break;
      }
      case 'defeat': {
        this._burst(event.x, 1.4, event.z, 34, {
          speedMin: 1.5, speedMax: 8, upMin: 2, upMax: 8.5,
          lifeMin: 0.45, lifeMax: 0.9, sizeMin: 0.4, sizeMax: 0.95,
          colors: [COLORS.fire, COLORS.amber, COLORS.hot, COLORS.ember],
          gravity: 2.4, drag: 1.8, alpha: 1, spawnRadius: 1.1, glow: true,
        });
        this._burst(event.x, 1.5, event.z, 36, {
          speedMin: 5, speedMax: 15, upMin: 3, upMax: 11,
          lifeMin: 0.5, lifeMax: 1.1, sizeMin: 0.14, sizeMax: 0.36,
          colors: [COLORS.hot, COLORS.amber, COLORS.fire, COLORS.white],
          gravity: 13, drag: 0.5, alpha: 1, glow: true,
        });
        this._burst(event.x, 1.4, event.z, 24, {
          speedMin: 1, speedMax: 4.2, upMin: 1.6, upMax: 5.4,
          lifeMin: 0.9, lifeMax: 1.7, sizeMin: 0.6, sizeMax: 1.25,
          colors: [COLORS.smoke, COLORS.smokeLight, COLORS.smoke],
          gravity: -1.2, drag: 1.5, alpha: 0.46, spawnRadius: 1.2,
        });
        this._shockwave(event.x, event.z, 1.2, 8.5, 0.55, [1.0, 0.42, 0.28]);
        break;
      }
      case 'victory': {
        for (let i = 0; i < 46; i++) {
          const a = Math.random() * TAU;
          const r = rand(0.5, 2.6);
          const color = pick([COLORS.mint, COLORS.gold, COLORS.white, COLORS.cyan]);
          const life = rand(0.8, 1.6);
          this.particles.push({
            x: (event.x ?? 0) + Math.cos(a) * r,
            y: 0.4,
            z: (event.z ?? 0) + Math.sin(a) * r,
            vx: Math.cos(a) * rand(1.5, 5.5),
            vy: rand(6, 12.5),
            vz: Math.sin(a) * rand(1.5, 5.5),
            life,
            maxLife: life,
            size: rand(0.12, 0.28),
            color,
            gravity: 16,
            drag: 0.5,
            alpha: 1,
            shrink: 1,
            glow: true,
          });
        }
        break;
      }
      case 'waveCleared': {
        const x = event.x ?? 0;
        const z = event.z ?? 0;
        this._shockwave(x, z, 1.2, 4.8, 0.6, [0.45, 1.0, 0.82]);
        this._burst(x, 0.5, z, 18, {
          speedMin: 0.6, speedMax: 2.2, upMin: 3, upMax: 7,
          lifeMin: 0.6, lifeMax: 1.1, sizeMin: 0.1, sizeMax: 0.22,
          colors: [COLORS.mint, COLORS.cyan, COLORS.white],
          gravity: 5, drag: 1.3, alpha: 1, spawnRadius: 1.3, glow: true,
        });
        break;
      }
      default:
        break;
    }
  }

  update(dt) {
    const dragFactor = Math.exp(-dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vx *= dragFactor;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const floor = p.size * 0.35;
      if (p.y < floor) {
        p.y = floor;
        p.vy = Math.abs(p.vy) * 0.32;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const wave = this.shockwaves[i];
      wave.life -= dt;
      if (wave.life <= 0) {
        this.shockwaves[i] = this.shockwaves[this.shockwaves.length - 1];
        this.shockwaves.pop();
      }
    }
  }
}
