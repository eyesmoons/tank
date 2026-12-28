// DOM overlay controller: HUD, screens, reticle, banners and result summary.

import {
  PLAYER_TYPES,
  DEFAULT_PLAYER_TYPE,
  DIFFICULTIES,
  DEFAULT_DIFFICULTY,
  WAVES,
  TOTAL_ENEMIES,
} from './config.js';

function pad(value, length) {
  return String(value).padStart(length, '0');
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${pad(minutes, 2)}:${pad(secs, 2)}`;
}

function setHidden(element, hidden) {
  if (!element) return;
  element.classList.toggle('is-hidden', hidden);
}

function getDifficulty(id) {
  return Object.hasOwn(DIFFICULTIES, id)
    ? DIFFICULTIES[id]
    : DIFFICULTIES[DEFAULT_DIFFICULTY];
}

function describeModifiers(modifiers) {
  const changes = [];
  if (modifiers.hp !== 1) changes.push(`装甲${modifiers.hp > 1 ? '↑' : '↓'}`);
  if (modifiers.damage !== 1) changes.push(`伤害${modifiers.damage > 1 ? '↑' : '↓'}`);
  if (modifiers.speed !== 1) changes.push(`移速${modifiers.speed > 1 ? '↑' : '↓'}`);
  if (modifiers.fireInterval !== 1) {
    changes.push(modifiers.fireInterval > 1 ? '射速↓' : '射速↑');
  }
  if (modifiers.aimJitter !== 1) changes.push(modifiers.aimJitter > 1 ? '精度↓' : '精度↑');
  return changes.length > 0 ? changes.join(' · ') : '标准强度';
}

export class UI {
  constructor({ onSelectPlayerType = null, onSelectDifficulty = null } = {}) {
    this.onSelectPlayerType = onSelectPlayerType;
    this.onSelectDifficulty = onSelectDifficulty;
    this.app = document.getElementById('app');
    this.hud = document.getElementById('hud');
    this.menu = document.getElementById('menu');
    this.pause = document.getElementById('pause');
    this.result = document.getElementById('result');
    this.error = document.getElementById('error');

    this.reticle = document.getElementById('reticle');
    this.hitmarker = document.getElementById('hitmarker');
    this.damageFlash = document.getElementById('damage-flash');
    this.banner = document.getElementById('banner');
    this.bannerKicker = document.getElementById('banner-kicker');
    this.bannerTitle = document.getElementById('banner-title');
    this.bannerSub = document.getElementById('banner-sub');

    this.waveCurrent = document.getElementById('wave-current');
    this.waveTotal = document.getElementById('wave-total');
    this.waveLabel = document.getElementById('wave-label');
    this.waveEnemies = document.getElementById('wave-enemies');
    this.hudDifficulty = document.getElementById('hud-difficulty');
    this.enemyPips = document.getElementById('enemy-pips');
    this.scoreValue = document.getElementById('score-value');
    this.killsValue = document.getElementById('kills-value');
    this.muteBtn = document.getElementById('mute-btn');

    this.armorValue = document.getElementById('armor-value');
    this.armorMax = document.getElementById('armor-max');
    this.armorFill = document.getElementById('armor-fill');
    this.armorState = document.getElementById('armor-state');
    this.hudTankName = document.getElementById('hud-tank-name');
    this.gunPanel = document.querySelector('.gun-panel');
    this.gunFill = document.getElementById('gun-fill');
    this.gunState = document.getElementById('gun-state');
    this.gunName = document.getElementById('gun-name');
    this.accuracyValue = document.getElementById('accuracy-value');
    this.briefArmor = document.getElementById('brief-armor');
    this.tankOptions = document.getElementById('tank-options');
    this.tankDescription = document.getElementById('tank-description');
    this.tankCards = [];
    this.selectedPlayerTypeId = DEFAULT_PLAYER_TYPE;

    this.difficultyOptions = document.getElementById('difficulty-options');
    this.difficultyDescription = document.getElementById('difficulty-description');
    this.difficultyCards = [];
    this.selectedDifficultyId = DEFAULT_DIFFICULTY;

    this.resultKicker = document.getElementById('result-kicker');
    this.resultCode = document.getElementById('result-code');
    this.resultTitle = document.getElementById('result-title');
    this.resultSubtitle = document.getElementById('result-subtitle');
    this.resultDifficulty = document.getElementById('result-difficulty');
    this.statScore = document.getElementById('stat-score');
    this.statKills = document.getElementById('stat-kills');
    this.statAccuracy = document.getElementById('stat-accuracy');
    this.statTime = document.getElementById('stat-time');
    this.statRating = document.getElementById('stat-rating');
    this.statRatingNote = document.getElementById('stat-rating-note');
    this.btnAgainMain = document.getElementById('btn-again-main');

    this.status = 'menu';
    this._pointerX = 0;
    this._pointerY = 0;
    this._pipsKey = '';
    this._reticleVisible = false;
    this._reticleHot = false;
    this._cache = {};

    this.waveTotal.textContent = pad(WAVES.length, 2);
    this._buildTankOptions();
    this.setSelectedPlayerType(DEFAULT_PLAYER_TYPE);
    this._buildDifficultyOptions();
    this.setSelectedDifficulty(DEFAULT_DIFFICULTY);
  }

  // ----------------------------------------------------------- tank select

  _buildTankOptions() {
    if (!this.tankOptions) return;
    const types = Object.values(PLAYER_TYPES);
    const maxHp = Math.max(...types.map((type) => type.stats.maxHp));
    const maxSpeed = Math.max(...types.map((type) => type.stats.speed));
    const maxDps = Math.max(
      ...types.map((type) => type.stats.bulletDamage / type.stats.fireInterval),
    );

    this.tankOptions.textContent = '';
    this.tankCards = [];
    for (const type of types) {
      const stats = type.stats;
      const dps = stats.bulletDamage / stats.fireInterval;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tank-card';
      card.dataset.tankId = type.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', 'false');
      card.tabIndex = -1;

      const top = document.createElement('span');
      top.className = 'tank-card-top';
      const name = document.createElement('span');
      name.className = 'tank-card-name';
      name.textContent = type.name;
      const enName = document.createElement('span');
      enName.className = 'tank-card-en';
      enName.textContent = type.enName;
      top.append(name, enName);

      const role = document.createElement('span');
      role.className = 'tank-card-role';
      role.textContent = type.role;

      const weapon = document.createElement('span');
      weapon.className = 'tank-card-weapon';
      weapon.textContent = type.weaponName;

      const statList = document.createElement('span');
      statList.className = 'tank-stats';
      const rows = [
        { label: '装甲', value: String(stats.maxHp), ratio: stats.maxHp / maxHp },
        { label: '机动', value: stats.speed.toFixed(1), ratio: stats.speed / maxSpeed },
        { label: '火力', value: String(Math.round(dps)), ratio: dps / maxDps },
      ];
      for (const row of rows) {
        const line = document.createElement('span');
        line.className = 'tank-stat';
        const label = document.createElement('span');
        label.className = 'tank-stat-label';
        label.textContent = row.label;
        const bar = document.createElement('span');
        bar.className = 'tank-stat-bar';
        const fill = document.createElement('i');
        fill.style.width = `${Math.round(Math.max(0, Math.min(1, row.ratio)) * 100)}%`;
        bar.append(fill);
        const value = document.createElement('span');
        value.className = 'tank-stat-value';
        value.textContent = row.value;
        line.append(label, bar, value);
        statList.append(line);
      }

      card.append(top, role, weapon, statList);
      card.addEventListener('click', (event) => {
        this._activateTank(type.id);
        // Pointer clicks focus the card; release focus so Enter/Space keeps
        // triggering the global deploy shortcut instead of re-selecting.
        if (event.detail > 0) event.currentTarget.blur();
      });
      this.tankOptions.append(card);
      this.tankCards.push(card);
    }
    this.tankOptions.addEventListener('keydown', (event) => this._onTankKeyDown(event));
    document.addEventListener('keydown', (event) => this._onMenuKeyDown(event));
  }

  _onMenuKeyDown(event) {
    if (this.status !== 'menu' || event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target &&
      typeof target.closest === 'function' &&
      target.closest('button, a[href], input, select, textarea, [contenteditable="true"], [role="radio"]')
    ) {
      return;
    }
    const cards = this.tankCards;
    if (!cards.length) return;
    const index = cards.findIndex((card) => card.dataset.tankId === this.selectedPlayerTypeId);
    if (index < 0) return;
    let nextIndex = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % cards.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + cards.length) % cards.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = cards.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    this._activateTank(cards[nextIndex].dataset.tankId);
  }

  _onTankKeyDown(event) {
    const cards = this.tankCards;
    if (!cards.length) return;
    const card = event.target && event.target.closest ? event.target.closest('.tank-card') : null;
    if (!card) return;
    const index = cards.indexOf(card);
    if (index < 0) return;

    let nextIndex = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % cards.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + cards.length) % cards.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = cards.length - 1;
    }
    if (nextIndex === null) return;

    event.preventDefault();
    const next = cards[nextIndex];
    next.focus();
    this._activateTank(next.dataset.tankId);
  }

  _activateTank(typeId) {
    if (!Object.hasOwn(PLAYER_TYPES, typeId)) return false;
    if (this.onSelectPlayerType) {
      const accepted = this.onSelectPlayerType(typeId);
      if (!accepted) return false;
    }
    this.setSelectedPlayerType(typeId);
    return true;
  }

  setSelectedPlayerType(typeId) {
    if (!Object.hasOwn(PLAYER_TYPES, typeId)) return false;
    const type = PLAYER_TYPES[typeId];
    this.selectedPlayerTypeId = typeId;
    for (const card of this.tankCards) {
      const selected = card.dataset.tankId === typeId;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-checked', selected ? 'true' : 'false');
      card.tabIndex = selected ? 0 : -1;
    }
    if (this.tankDescription) this.tankDescription.textContent = type.description;
    this._text(this.briefArmor, String(type.stats.maxHp));
    return true;
  }

  // ------------------------------------------------------- difficulty select

  _buildDifficultyOptions() {
    if (!this.difficultyOptions) return;
    this.difficultyOptions.textContent = '';
    this.difficultyCards = [];
    for (const preset of Object.values(DIFFICULTIES)) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'difficulty-card';
      card.dataset.difficultyId = preset.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', 'false');
      card.tabIndex = -1;

      const top = document.createElement('span');
      top.className = 'difficulty-card-top';
      const name = document.createElement('span');
      name.className = 'difficulty-card-name';
      name.textContent = preset.name;
      const enName = document.createElement('span');
      enName.className = 'difficulty-card-en';
      enName.textContent = preset.enName;
      top.append(name, enName);

      const effect = document.createElement('span');
      effect.className = 'difficulty-card-effect';
      effect.textContent = describeModifiers(preset.modifiers);

      card.append(top, effect);
      card.addEventListener('click', (event) => {
        this._activateDifficulty(preset.id);
        // Pointer clicks focus the card; release focus so Enter/Space keeps
        // triggering the global deploy shortcut instead of re-selecting.
        if (event.detail > 0) event.currentTarget.blur();
      });
      this.difficultyOptions.append(card);
      this.difficultyCards.push(card);
    }
    this.difficultyOptions.addEventListener('keydown', (event) => this._onDifficultyKeyDown(event));
  }

  _onDifficultyKeyDown(event) {
    if (this.status !== 'menu' || event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const cards = this.difficultyCards;
    if (!cards.length) return;
    const card =
      event.target && event.target.closest ? event.target.closest('.difficulty-card') : null;
    if (!card) return;
    const index = cards.indexOf(card);
    if (index < 0) return;

    let nextIndex = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % cards.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + cards.length) % cards.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = cards.length - 1;
    }
    if (nextIndex === null) return;

    event.preventDefault();
    const next = cards[nextIndex];
    next.focus();
    this._activateDifficulty(next.dataset.difficultyId);
  }

  _activateDifficulty(difficultyId) {
    if (!Object.hasOwn(DIFFICULTIES, difficultyId)) return false;
    if (this.onSelectDifficulty) {
      const accepted = this.onSelectDifficulty(difficultyId);
      if (!accepted) return false;
    }
    this.setSelectedDifficulty(difficultyId);
    return true;
  }

  setSelectedDifficulty(difficultyId) {
    if (!Object.hasOwn(DIFFICULTIES, difficultyId)) return false;
    const preset = DIFFICULTIES[difficultyId];
    this.selectedDifficultyId = difficultyId;
    for (const card of this.difficultyCards) {
      const selected = card.dataset.difficultyId === difficultyId;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-checked', selected ? 'true' : 'false');
      card.tabIndex = selected ? 0 : -1;
    }
    if (this.difficultyDescription) {
      this.difficultyDescription.textContent = preset.description;
      this.difficultyDescription.dataset.difficulty = difficultyId;
    }
    return true;
  }

  _paintDifficultyTag(element, preset, text) {
    if (!element) return;
    if (element.dataset.difficulty === preset.id && element.textContent === text) return;
    element.dataset.difficulty = preset.id;
    element.textContent = text;
  }

  setStatus(status) {
    this.status = status;
    for (const name of ['menu', 'playing', 'paused', 'won', 'lost']) {
      this.app.classList.toggle(`mode-${name}`, name === status);
    }
    setHidden(this.menu, status !== 'menu');
    setHidden(this.hud, status === 'menu');
    setHidden(this.pause, status !== 'paused');
    setHidden(this.result, true);
    setHidden(this.error, true);
    if (status !== 'playing') {
      this.hideReticle();
    }
    if (status === 'menu') {
      this.app.classList.remove('is-low');
      this.hideBanner();
      this.banner.classList.remove('is-show');
      this.hitmarker.classList.remove('is-hit', 'is-kill');
    }
  }

  showError(message) {
    const text = document.getElementById('error-text');
    if (text && message) text.textContent = message;
    setHidden(this.menu, true);
    setHidden(this.hud, true);
    setHidden(this.pause, true);
    setHidden(this.result, true);
    setHidden(this.error, false);
    this.hideReticle();
  }

  // ------------------------------------------------------------------- HUD

  updateHud(game) {
    const player = game.player;
    const type = player.type || PLAYER_TYPES[DEFAULT_PLAYER_TYPE];
    const stats = type.stats;
    const difficulty = getDifficulty(game.selectedDifficultyId);
    this._paintDifficultyTag(this.hudDifficulty, difficulty, difficulty.enName);
    const hp = Math.max(0, Math.ceil(player.hp));
    const maxHp = player.maxHp || stats.maxHp;
    const ratio = Math.max(0, Math.min(1, hp / maxHp));

    this._text(this.armorValue, String(hp));
    this._text(this.armorMax, `/ ${maxHp}`);
    this._text(this.hudTankName, type.name);
    this._text(this.gunName, type.weaponName);
    this._text(this.briefArmor, String(stats.maxHp));
    this.armorFill.style.width = `${(ratio * 100).toFixed(1)}%`;

    let armorLabel = '作战状态';
    let armorTone = '';
    if (!player.alive) {
      armorLabel = '已被击毁';
      armorTone = 'is-danger';
    } else if (ratio <= 0.3) {
      armorLabel = '装甲告急';
      armorTone = 'is-danger';
    } else if (ratio <= 0.6) {
      armorLabel = '装甲受损';
      armorTone = 'is-warn';
    }
    this._text(this.armorState, armorLabel);
    this.armorState.classList.toggle('is-warn', armorTone === 'is-warn');
    this.armorState.classList.toggle('is-danger', armorTone === 'is-danger');

    const low = player.alive && ratio <= 0.3 && (game.status === 'playing' || game.status === 'paused');
    this.app.classList.toggle('is-low', low);

    this._text(this.scoreValue, pad(game.score, 6));
    this._text(this.killsValue, String(game.kills));

    const waveIdx = Math.max(0, game.waveIndex);
    const wave = WAVES[waveIdx] || WAVES[0];
    this._text(this.waveCurrent, pad(waveIdx + 1, 2));

    let label = wave.label;
    let enemyText = '敌军 00';
    let pipCount = 0;
    let showNext = false;
    if (game.status === 'won') {
      label = '全部肃清';
      enemyText = '敌军 00';
    } else if (game.waveActive) {
      pipCount = game.enemiesRemaining;
      enemyText = `敌军 ${pad(pipCount, 2)}`;
    } else if (game.intermission > 0 && WAVES[waveIdx + 1]) {
      label = '区域整备中';
      showNext = true;
      pipCount = WAVES[waveIdx + 1].enemies.length;
      enemyText = `增援 ${pad(pipCount, 2)}`;
    } else if (game.status === 'lost') {
      label = wave.label;
    }
    this._text(this.waveLabel, label);
    this._text(this.waveEnemies, enemyText);

    const heavyAlive = game.enemies.some((enemy) => enemy.alive && enemy.kind === 'heavy');
    const pipsKey = `${waveIdx}|${game.waveActive}|${showNext}|${pipCount}|${heavyAlive ? 1 : 0}`;
    if (pipsKey !== this._pipsKey) {
      this._pipsKey = pipsKey;
      let html = '';
      for (let i = 0; i < pipCount; i++) {
        const live = !showNext;
        const heavy = live && heavyAlive && i === pipCount - 1;
        html += `<span class="pip${live ? ' is-live' : ''}${heavy ? ' is-heavy' : ''}"></span>`;
      }
      this.enemyPips.innerHTML = html;
    }

    const ready = player.alive && player.fireCooldown <= 0;
    let charge = 0;
    if (ready) charge = 1;
    else if (player.alive) charge = Math.max(0, Math.min(1, 1 - player.fireCooldown / stats.fireInterval));
    this.gunFill.style.width = `${(charge * 100).toFixed(1)}%`;
    this.gunPanel.classList.toggle('is-ready', ready);
    if (!player.alive) {
      this._text(this.gunState, '离线');
      this.gunState.classList.remove('is-warn');
      this.gunState.classList.add('is-danger');
    } else if (ready) {
      this._text(this.gunState, '就绪');
      this.gunState.classList.remove('is-warn', 'is-danger');
    } else {
      this._text(this.gunState, '装填中');
      this.gunState.classList.add('is-warn');
      this.gunState.classList.remove('is-danger');
    }

    const accuracyText =
      game.stats.shotsFired > 0 ? `命中率 ${Math.round(game.accuracy * 100)}%` : '命中率 --';
    this._text(this.accuracyValue, accuracyText);
  }

  _text(element, value) {
    if (!element) return;
    if (this._cache[element.id] === value) return;
    this._cache[element.id] = value;
    element.textContent = value;
  }

  // ------------------------------------------------------- reticle / flashes

  setReticle(x, y, hot, visible) {
    if (x !== this._pointerX || y !== this._pointerY) {
      this._pointerX = x;
      this._pointerY = y;
      const transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      this.reticle.style.transform = transform;
      this.hitmarker.style.transform = transform;
    }
    if (hot !== this._reticleHot) {
      this._reticleHot = hot;
      this.reticle.classList.toggle('is-hot', hot);
    }
    if (visible !== this._reticleVisible) {
      this._reticleVisible = visible;
      this.reticle.classList.toggle('is-hidden', !visible);
    }
  }

  hideReticle() {
    if (this._reticleVisible) {
      this._reticleVisible = false;
      this.reticle.classList.add('is-hidden');
    }
  }

  showHitmarker(kill = false) {
    const el = this.hitmarker;
    el.classList.remove('is-hit', 'is-kill');
    // Force a reflow so the CSS animation restarts on rapid hits.
    void el.offsetWidth;
    el.classList.add('is-hit');
    if (kill) el.classList.add('is-kill');
  }

  showDamageFlash() {
    const el = this.damageFlash;
    el.classList.remove('is-active');
    void el.offsetWidth;
    el.classList.add('is-active');
  }

  // ----------------------------------------------------------------- banner

  showBanner({ kicker, title, sub, tone = 'alert', duration = 2.6 }) {
    this.bannerKicker.textContent = kicker;
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.classList.toggle('is-tone-clear', tone === 'clear');
    this.banner.style.setProperty('--banner-duration', `${duration}s`);
    this.banner.classList.remove('is-show');
    void this.banner.offsetWidth;
    this.banner.classList.add('is-show');
  }

  hideBanner() {
    this.banner.classList.remove('is-show');
  }

  // ----------------------------------------------------------------- result

  showResult(game) {
    const won = game.status === 'won';
    this.result.classList.remove('is-hidden', 'is-won', 'is-lost');
    this.result.classList.add(won ? 'is-won' : 'is-lost');

    const accuracy = game.accuracy;
    const hpRatio = Math.max(0, game.player.hp / game.player.maxHp);
    const time = game.stats.time;
    const difficulty = getDifficulty(game.selectedDifficultyId);
    this._paintDifficultyTag(
      this.resultDifficulty,
      difficulty,
      `${difficulty.name} ${difficulty.enName}`,
    );

    let rating = 'D';
    let note = '';
    if (won) {
      const timeBudget = (80 * WAVES.length) / 3;
      const points = hpRatio * 0.55 + accuracy * 0.35 + (1 - Math.min(1, time / timeBudget)) * 0.1;
      if (points >= 0.8) {
        rating = 'S';
        note = '装甲稳固，炮术精准，堪称王牌车组。';
      } else if (points >= 0.62) {
        rating = 'A';
        note = '战术执行出色，封锁区已被顺利突破。';
      } else if (points >= 0.45) {
        rating = 'B';
        note = '战斗胜利，但装甲与火力效率仍有提升空间。';
      } else {
        rating = 'C';
        note = '险胜突围。下一次，打得更漂亮。';
      }
    } else {
      rating = 'D';
      const totalWaves = WAVES.length;
      const cleared = Math.max(0, Math.min(totalWaves, game.waveIndex));
      const reached = totalWaves > 0 ? Math.min(totalWaves, Math.max(1, game.waveIndex + 1)) : 0;
      note =
        game.kills > 0
          ? `已抵达第 ${reached} 波，肃清 ${cleared} 波，击毁 ${game.kills} 辆敌军。善用掩体规避炮线，优先处理重型单位。`
          : '利用钢墙与木箱遮挡炮线，保持移动，避免在开阔地带停留。';
    }

    this.resultKicker.textContent = won ? 'MISSION COMPLETE' : 'MISSION FAILED';
    this.resultCode.textContent = won ? 'SECTOR 07 // SECURED' : 'SECTOR 07 // LOST';
    this.resultTitle.textContent = won ? '区域已肃清' : '坦克被击毁';
    this.resultSubtitle.textContent = won
      ? `${WAVES.length} 波敌军全部击溃，封锁区恢复控制。`
      : '装甲耗尽，作战单位失去信号。重新集结，再战一场。';
    this.statScore.textContent = game.score.toLocaleString('en-US');
    this.statKills.textContent = `${game.kills} / ${TOTAL_ENEMIES}`;
    this.statAccuracy.textContent = `${Math.round(accuracy * 100)}%`;
    this.statTime.textContent = formatTime(time);
    this.statRating.textContent = rating;
    this.statRatingNote.textContent = note;
    this.btnAgainMain.textContent = won ? '再次出击' : '重整旗鼓';

    this.hitmarker.classList.remove('is-hit', 'is-kill');
    this._reticleVisible = false;
    this.reticle.classList.add('is-hidden');
  }

  // ------------------------------------------------------------------ misc

  setMuted(muted) {
    this.muteBtn.textContent = muted ? '音效 关' : '音效 开';
    this.muteBtn.classList.toggle('is-muted', muted);
    this.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
}
