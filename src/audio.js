// Fully procedural WebAudio sound effects. No audio files are required and
// every call is guarded so audio problems can never break the game loop.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);

        const length = Math.floor(this.ctx.sampleRate * 1.2);
        this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _tone({ type = 'sine', from = 440, to = 220, dur = 0.15, gain = 0.1, delay = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, from), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _noise({ dur = 0.2, gain = 0.2, type = 'lowpass', from = 1200, to = 200, q = 0.8, delay = 0 }) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, from), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  play(name, variant = '') {
    if (!this.ctx || this.muted) return;
    try {
      switch (name) {
        case 'ui':
          this._tone({ type: 'triangle', from: 620, to: 880, dur: 0.06, gain: 0.05 });
          break;
        case 'playerShot':
          this._noise({ dur: 0.18, gain: 0.3, type: 'lowpass', from: 1800, to: 260 });
          this._tone({ type: 'triangle', from: 170, to: 52, dur: 0.17, gain: 0.2 });
          break;
        case 'enemyShot': {
          const heavy = variant === 'heavy';
          const base = heavy ? 70 : 105;
          this._noise({ dur: heavy ? 0.28 : 0.2, gain: heavy ? 0.26 : 0.16, type: 'lowpass', from: 900, to: 180 });
          this._tone({ type: 'sawtooth', from: base, to: base * 0.42, dur: heavy ? 0.26 : 0.2, gain: heavy ? 0.14 : 0.08 });
          break;
        }
        case 'hitEnemy':
          this._tone({ type: 'triangle', from: 1250, to: 760, dur: 0.07, gain: 0.07 });
          this._noise({ dur: 0.08, gain: 0.14, type: 'bandpass', from: 2500, to: 1400, q: 2 });
          break;
        case 'hitPlayer':
          this._noise({ dur: 0.24, gain: 0.3, type: 'lowpass', from: 900, to: 140 });
          this._tone({ type: 'sawtooth', from: 150, to: 62, dur: 0.24, gain: 0.16 });
          break;
        case 'impact':
          if (variant === 'steel') {
            this._tone({ type: 'triangle', from: 1700, to: 900, dur: 0.09, gain: 0.06 });
            this._noise({ dur: 0.09, gain: 0.12, type: 'bandpass', from: 3000, to: 1800, q: 3 });
          } else {
            this._noise({ dur: 0.13, gain: 0.18, type: 'lowpass', from: 800, to: 180 });
          }
          break;
        case 'crateHit':
          this._noise({ dur: 0.12, gain: 0.22, type: 'bandpass', from: 520, to: 240, q: 1.2 });
          this._tone({ type: 'square', from: 160, to: 90, dur: 0.08, gain: 0.05 });
          break;
        case 'crateDestroyed':
          this._noise({ dur: 0.36, gain: 0.3, type: 'lowpass', from: 1100, to: 160 });
          this._tone({ type: 'triangle', from: 120, to: 44, dur: 0.28, gain: 0.16 });
          break;
        case 'explosion': {
          const size = variant === 'heavy' ? 1.35 : variant === 'gunner' ? 1.12 : 1;
          this._noise({ dur: 0.62 * size, gain: 0.44, type: 'lowpass', from: 1700, to: 90 });
          this._tone({ type: 'sine', from: 112 / size, to: 30, dur: 0.55 * size, gain: 0.32 });
          this._tone({ type: 'sawtooth', from: 220, to: 42, dur: 0.24, gain: 0.06 });
          break;
        }
        case 'waveStart':
          this._tone({ type: 'square', from: 300, to: 300, dur: 0.14, gain: 0.045 });
          this._tone({ type: 'square', from: 420, to: 420, dur: 0.18, gain: 0.045, delay: 0.16 });
          break;
        case 'waveClear':
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            this._tone({ type: 'triangle', from: freq, to: freq, dur: 0.16, gain: 0.075, delay: i * 0.1 });
          });
          break;
        case 'victory':
          [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
            this._tone({ type: 'triangle', from: freq, to: freq, dur: 0.28, gain: 0.085, delay: i * 0.13 });
            this._tone({ type: 'sine', from: freq / 2, to: freq / 2, dur: 0.3, gain: 0.045, delay: i * 0.13 });
          });
          [523.25, 659.25, 783.99, 1046.5].forEach((freq) => {
            this._tone({ type: 'sine', from: freq, to: freq, dur: 0.9, gain: 0.055, delay: 0.82 });
          });
          break;
        case 'defeat':
          this._noise({ dur: 1.0, gain: 0.5, type: 'lowpass', from: 1500, to: 70 });
          this._tone({ type: 'sine', from: 96, to: 26, dur: 0.9, gain: 0.36 });
          [329.63, 277.18, 220, 164.81, 110].forEach((freq, i) => {
            this._tone({ type: 'sawtooth', from: freq, to: freq * 0.94, dur: 0.34, gain: 0.075, delay: 0.25 + i * 0.2 });
          });
          break;
        default:
          break;
      }
    } catch {
      // Ignore audio node failures; gameplay must continue.
    }
  }
}
