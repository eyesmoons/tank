// Application bootstrap: wires input, simulation, rendering, audio, effects
// and the DOM interface into a single requestAnimationFrame loop.

import { TankGame, STATUS } from './game.js';
import { ARENA } from './config.js';
import { clamp } from './math.js';
import { Renderer } from './renderer.js';
import { Input, isInteractiveTarget } from './input.js';
import { AudioEngine } from './audio.js';
import { Effects } from './effects.js';
import { UI } from './ui.js';

const canvas = document.getElementById('game-canvas');
const audio = new AudioEngine();
const effects = new Effects();
const game = new TankGame({ seed: 20260412 });
const ui = new UI({
  onSelectPlayerType: (typeId) => {
    if (!game.selectPlayerType(typeId)) return false;
    audio.unlock();
    audio.play('ui');
    return true;
  },
  onSelectDifficulty: (difficultyId) => {
    if (!game.selectDifficulty(difficultyId)) return false;
    audio.unlock();
    audio.play('ui');
    return true;
  },
});
ui.setSelectedPlayerType(game.selectedPlayerTypeId);
ui.setSelectedDifficulty(game.selectedDifficultyId);

let renderer = null;
try {
  renderer = new Renderer(canvas);
} catch (error) {
  console.error(error);
  ui.showError(
    '当前浏览器或设备未能创建 WebGL 渲染上下文。请使用支持 WebGL 的现代浏览器，并确认已开启硬件加速。',
  );
}

if (renderer) {
  startApplication(renderer);
}

function startApplication(render) {
  let input = null;
  let lastTime = performance.now();
  let trackedStatus = game.status;
  let resultReady = false;
  let resultTimer = 0;

  ui.setStatus('menu');
  ui.setMuted(audio.muted);
  ui.setSelectedPlayerType(game.selectedPlayerTypeId);
  ui.setSelectedDifficulty(game.selectedDifficultyId);

  function pad(value, length) {
    return String(value).padStart(length, '0');
  }

  // ------------------------------------------------------------- transitions

  function startGame() {
    audio.unlock();
    effects.clear();
    render.shake = 0;
    resultReady = false;
    resultTimer = 0;
    game.start();
    trackedStatus = game.status;
    ui.setSelectedPlayerType(game.selectedPlayerTypeId);
    ui.setSelectedDifficulty(game.selectedDifficultyId);
    ui.setStatus('playing');
    handleEvents(game.drainEvents());
    lastTime = performance.now();
  }

  function pauseGame() {
    if (game.status !== STATUS.PLAYING) return;
    game.pause();
    trackedStatus = game.status;
    game.drainEvents();
    ui.setStatus('paused');
    audio.play('ui');
  }

  function resumeGame() {
    if (game.status !== STATUS.PAUSED) return;
    game.resume();
    trackedStatus = game.status;
    game.drainEvents();
    ui.setStatus('playing');
    audio.play('ui');
    lastTime = performance.now();
  }

  function goMenu() {
    effects.clear();
    resultReady = false;
    resultTimer = 0;
    game.toMenu();
    trackedStatus = game.status;
    ui.setSelectedPlayerType(game.selectedPlayerTypeId);
    ui.setSelectedDifficulty(game.selectedDifficultyId);
    ui.setStatus('menu');
    audio.play('ui');
    lastTime = performance.now();
  }

  function toggleMute() {
    audio.unlock();
    const muted = audio.toggleMute();
    ui.setMuted(muted);
    if (!muted) audio.play('ui');
  }

  // -------------------------------------------------------------- sim events

  function handleEvents(events) {
    for (const event of events) {
      switch (event.type) {
        case 'shot': {
          effects.emit(event);
          if (event.owner === 'player') {
            audio.play('playerShot');
            render.addShake(0.05);
          } else {
            audio.play('enemyShot', event.kind);
            render.addShake(0.025);
          }
          break;
        }
        case 'hit': {
          effects.emit(event);
          if (event.target === 'enemy') {
            ui.showHitmarker(false);
            audio.play('hitEnemy');
            render.addShake(0.08);
          } else {
            ui.showDamageFlash();
            audio.play('hitPlayer');
            render.addShake(0.26);
          }
          break;
        }
        case 'impact': {
          effects.emit(event);
          audio.play('impact', event.style);
          break;
        }
        case 'crateHit': {
          effects.emit(event);
          audio.play('crateHit');
          break;
        }
        case 'crateDestroyed': {
          effects.emit(event);
          audio.play('crateDestroyed');
          render.addShake(0.18);
          break;
        }
        case 'enemyDestroyed': {
          effects.emit(event);
          ui.showHitmarker(true);
          audio.play('explosion', event.kind);
          render.addShake(event.kind === 'heavy' ? 0.8 : event.kind === 'gunner' ? 0.45 : 0.34);
          break;
        }
        case 'enemySpawned': {
          if (event.kind === 'heavy') {
            ui.showBanner({
              kicker: 'WARNING // HEAVY ARMOR',
              title: '重型坦克入场',
              sub: '优先规避重炮 · 寻找侧翼输出机会',
              tone: 'alert',
              duration: 2.4,
            });
            audio.play('waveStart');
          }
          break;
        }
        case 'waveStarted': {
          ui.showBanner({
            kicker: `WAVE ${pad(event.index + 1, 2)} // ${event.subtitle}`,
            title: `第 ${event.index + 1} 波 · ${event.label}`,
            sub: `地图「${event.mapName}」 · 敌方装甲单位正在接近 · 共 ${event.count} 辆`,
            tone: 'alert',
            duration: 2.6,
          });
          audio.play('waveStart');
          break;
        }
        case 'waveCleared': {
          const parts = [`战功奖励 +${event.bonus}`];
          if (event.healed > 0) parts.push(`装甲修复 +${event.healed}`);
          parts.push('下一波即将来袭');
          ui.showBanner({
            kicker: 'SECTOR CLEAR // 区域肃清',
            title: `第 ${event.index + 1} 波已击退`,
            sub: parts.join(' · '),
            tone: 'clear',
            duration: 2.2,
          });
          effects.emit({ type: 'waveCleared', x: game.player.x, z: game.player.z });
          audio.play('waveClear');
          break;
        }
        case 'victory': {
          effects.emit({ type: 'victory', x: game.player.x, z: game.player.z });
          audio.play('victory');
          render.addShake(0.3);
          ui.hideBanner();
          break;
        }
        case 'defeat': {
          effects.emit(event);
          audio.play('defeat');
          render.addShake(1.1);
          ui.hideBanner();
          break;
        }
        default:
          break;
      }
    }
  }

  // ------------------------------------------------------------------ input

  function onKeyDown(code, event) {
    if (code === 'PointerDown') {
      audio.unlock();
      return;
    }
    // Let focused buttons and radio cards handle their own Enter/Space activation.
    if ((code === 'Enter' || code === 'Space') && isInteractiveTarget(event && event.target)) {
      return;
    }
    if (code === 'KeyM') {
      toggleMute();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (game.status === STATUS.PLAYING) pauseGame();
      else if (game.status === STATUS.PAUSED) resumeGame();
      return;
    }
    if (code === 'Enter') {
      if (game.status === STATUS.MENU) {
        event.preventDefault();
        startGame();
      } else if ((game.status === STATUS.WON || game.status === STATUS.LOST) && resultReady) {
        event.preventDefault();
        startGame();
      } else if (game.status === STATUS.PAUSED) {
        event.preventDefault();
        resumeGame();
      }
      return;
    }
    if (code === 'Space') {
      if (game.status === STATUS.MENU) {
        event.preventDefault();
        startGame();
      } else if ((game.status === STATUS.WON || game.status === STATUS.LOST) && resultReady) {
        event.preventDefault();
        startGame();
      }
      return;
    }
    if (code === 'KeyR') {
      if (game.status === STATUS.PAUSED || ((game.status === STATUS.WON || game.status === STATUS.LOST) && resultReady)) {
        startGame();
      }
    }
  }

  input = new Input(canvas, { onKeyDown });

  function bindButton(id, action) {
    const element = document.getElementById(id);
    if (!element) return;
    element.addEventListener('click', (event) => {
      audio.unlock();
      event.currentTarget.blur();
      action();
    });
  }

  bindButton('btn-deploy', () => {
    startGame();
  });
  bindButton('btn-resume', () => {
    resumeGame();
  });
  bindButton('btn-pause-restart', () => {
    startGame();
  });
  bindButton('btn-again', () => {
    if (resultReady) startGame();
  });
  bindButton('btn-menu', () => {
    goMenu();
  });
  bindButton('mute-btn', () => {
    toggleMute();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.status === STATUS.PLAYING) pauseGame();
  });

  // ------------------------------------------------------------------- loop

  function nearestEnemy() {
    let best = null;
    let bestDist = Infinity;
    for (const enemy of game.enemies) {
      if (!enemy.alive) continue;
      const dist = Math.hypot(enemy.x - game.player.x, enemy.z - game.player.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = enemy;
      }
    }
    return best;
  }

  function computeAim() {
    if (!input.hasAim()) return null;
    const pointer = input.pointer;
    const point = render.screenToGround(pointer.x, pointer.y);
    if (!point) return null;
    point.x = clamp(point.x, -ARENA.halfW + 0.6, ARENA.halfW - 0.6);
    point.z = clamp(point.z, -ARENA.halfD + 0.6, ARENA.halfD - 0.6);
    return point;
  }

  function updateReticle(aimPoint) {
    if (game.status !== STATUS.PLAYING || !input.hasAim()) {
      ui.hideReticle();
      return;
    }
    const pointer = input.pointer;
    let hot = false;
    if (aimPoint) {
      for (const enemy of game.enemies) {
        if (!enemy.alive) continue;
        if (Math.hypot(enemy.x - aimPoint.x, enemy.z - aimPoint.z) <= enemy.radius + 0.55) {
          hot = true;
          break;
        }
      }
    }
    ui.setReticle(pointer.x, pointer.y, hot, true);
  }

  function frame(now) {
    requestAnimationFrame(frame);

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);
    const time = now / 1000;

    render.syncCamera(dt, game, time);

    let aimPoint = null;
    if (game.status === STATUS.PLAYING || game.status === STATUS.PAUSED) {
      aimPoint = computeAim();
    }

    const move = input.getMove();
    let aimX = null;
    let aimZ = null;
    if (aimPoint) {
      aimX = aimPoint.x;
      aimZ = aimPoint.z;
    } else if (game.status === STATUS.PLAYING && !input.hasAim()) {
      // Keyboard-only fallback: without any mouse input the turret tracks the
      // closest hostile automatically so WASD + Space is fully playable.
      const target = nearestEnemy();
      if (target) {
        aimX = target.x;
        aimZ = target.z;
      }
    }

    game.update(dt, {
      moveX: move.x,
      moveZ: move.z,
      aimX,
      aimZ,
      shooting: game.status === STATUS.PLAYING && input.isShooting(),
    });

    const events = game.drainEvents();
    if (events.length > 0) handleEvents(events);
    effects.update(dt);

    if (game.status !== trackedStatus) {
      trackedStatus = game.status;
      if (game.status === STATUS.WON || game.status === STATUS.LOST) {
        resultReady = false;
        resultTimer = game.status === STATUS.WON ? 0.95 : 1.35;
        ui.setStatus(game.status);
      }
    }

    if ((game.status === STATUS.WON || game.status === STATUS.LOST) && !resultReady) {
      resultTimer -= dt;
      if (resultTimer <= 0) {
        resultReady = true;
        ui.showResult(game);
      }
    }

    updateReticle(aimPoint);
    ui.updateHud(game);
    render.render(
      game,
      time,
      game.status === STATUS.PLAYING || game.status === STATUS.PAUSED ? aimPoint : null,
      effects,
      dt,
    );
  }

  requestAnimationFrame(frame);
}
