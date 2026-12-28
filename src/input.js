// Keyboard and pointer state. Gameplay actions (pause, deploy, ...) are
// forwarded to the main loop through the onKeyDown callback.

const BLOCKED_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

const INTERACTIVE_SELECTOR =
  'button, a[href], input, select, textarea, [role="button"], [role="radio"], [contenteditable="true"]';

export function isInteractiveTarget(target) {
  return Boolean(target && typeof target.closest === 'function' && target.closest(INTERACTIVE_SELECTOR));
}

export class Input {
  constructor(canvas, { onKeyDown } = {}) {
    this.canvas = canvas;
    this.onKeyDown = onKeyDown || null;
    this.keys = new Set();
    this.pointer = { x: 0, y: 0, inside: false, down: false, moved: false };

    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (event) => {
      if (BLOCKED_DEFAULT.has(event.code) && !isInteractiveTarget(event.target)) {
        event.preventDefault();
      }
      if (event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      this.keys.add(event.code);
      if (this.onKeyDown) this.onKeyDown(event.code, event);
    });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.pointer.down = false;
    });

    const updatePointer = (event) => {
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.pointer.inside = true;
      this.pointer.moved = true;
    };

    this.canvas.addEventListener('pointermove', (event) => {
      updatePointer(event);
    });

    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      updatePointer(event);
      this.pointer.down = true;
      event.preventDefault();
      if (this.onKeyDown) this.onKeyDown('PointerDown', event);
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.pointer.inside = false;
    });

    this.canvas.addEventListener('pointerenter', (event) => {
      updatePointer(event);
    });

    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    const release = () => {
      this.pointer.down = false;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  getMove() {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    const length = Math.hypot(x, z);
    if (length > 1) {
      x /= length;
      z /= length;
    }
    return { x, z };
  }

  isShooting() {
    return this.pointer.down || this.keys.has('Space');
  }

  hasAim() {
    return this.pointer.moved && this.pointer.inside;
  }

  isDown(code) {
    return this.keys.has(code);
  }
}
