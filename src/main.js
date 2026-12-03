import { ytPlayables } from './ytplayables.js';
import { STAGES, VEHICLES, UPGRADE_META, getUpgradeCost, formatNumber } from './data.js';
import { loadState, saveState, resetState, parseSavedState } from './storage.js';
import { sound } from './audio.js';
import { GameSimulation } from './physics.js';
import { GameRenderer, drawVehicleThumbnail } from './renderer.js';

let appState = loadState();
let platformAudioEnabled = ytPlayables.isAudioEnabled();
sound.setVolume(typeof appState.volume === 'number' ? appState.volume : 0.8);
sound.setMuted(appState.muted || !platformAudioEnabled);

let activeTab = 'vehicle';
let vehicleFilter = 'all';
let sim = null;
let renderer = null;
let rafId = null;
let lastFrameTime = 0;
let isPaused = false;
const input = { gas: false, brake: false };

// DOM references
const splashScreen = document.getElementById('splash-screen');
const menuScreen = document.getElementById('menu-screen');
const gameScreen = document.getElementById('game-screen');
const canvas = document.getElementById('game-canvas');

const menuCoinsEl = document.getElementById('menu-coins');
const menuGemsEl = document.getElementById('menu-gems');
const sectionTitleEl = document.getElementById('menu-section-title');
const stageCarousel = document.getElementById('stage-carousel');
const vehicleCarousel = document.getElementById('vehicle-carousel');
const tuneGrid = document.getElementById('tune-grid');
const shopBoostersCount = document.getElementById('shop-boosters-count');

const modalOverlay = document.getElementById('modal-overlay');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalFooter = document.getElementById('modal-footer');
const modalClose = document.getElementById('modal-close');

const gameOverOverlay = document.getElementById('gameover-overlay');
const polaroidImg = document.getElementById('polaroid-img');
const polaroidDist = document.getElementById('polaroid-dist');
const polaroidStage = document.getElementById('polaroid-stage');
const gameOverReason = document.getElementById('gameover-reason');
const sumRecord = document.getElementById('sum-record');
const sumGems = document.getElementById('sum-gems');
const sumCoins = document.getElementById('sum-coins');
const sumAir = document.getElementById('sum-air');
const sumBackflip = document.getElementById('sum-backflip');
const sumFlip = document.getElementById('sum-flip');
const sumNeck = document.getElementById('sum-neck');

// HUD elements
const hudFuelFill = document.getElementById('hud-fuel-fill');
const hudCoins = document.getElementById('hud-coins');
const hudGems = document.getElementById('hud-gems');
const hudDist = document.getElementById('hud-dist');
const hudGoal = document.getElementById('hud-goal');
const hudBest = document.getElementById('hud-best');
const hudFinishTimer = document.getElementById('hud-finish-timer');
const hudProgressCar = document.getElementById('hud-progress-car');
const hudProgressBest = document.getElementById('hud-progress-best');
const needleRpm = document.getElementById('needle-rpm');
const needleBoost = document.getElementById('needle-boost');
const pedalBrake = document.getElementById('pedal-brake');
const pedalGas = document.getElementById('pedal-gas');
const btnNitro = document.getElementById('btn-nitro');
const hudNitroCount = document.getElementById('hud-nitro-count');
const championBanner = document.getElementById('champion-banner');


function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function showScreen(screenEl) {
  [splashScreen, menuScreen, gameScreen].forEach((s) => s.classList.remove('active'));
  screenEl.classList.add('active');
}

function updateCurrencies() {
  menuCoinsEl.textContent = formatNumber(appState.coins);
  menuGemsEl.textContent = formatNumber(appState.gems);
  shopBoostersCount.textContent = String(appState.boosters);
}

function switchTab(tab) {
  activeTab = tab;
  sound.playClick();
  document.querySelectorAll('.nav-tab[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.menu-panel').forEach((p) => p.classList.remove('active'));
  const panel = document.getElementById(`panel-${tab}`);
  if (panel) panel.classList.add('active');

  if (tab === 'stage') {
    const st = STAGES.find((s) => s.id === appState.selectedStage) || STAGES[0];
    sectionTitleEl.textContent = st.name;
    renderStageCarousel();
  } else if (tab === 'vehicle') {
    const v = VEHICLES.find((veh) => veh.id === appState.selectedVehicle) || VEHICLES[0];
    sectionTitleEl.textContent = v.name;
    renderVehicleCarousel();
  } else if (tab === 'tune') {
    const v = VEHICLES.find((veh) => veh.id === appState.selectedVehicle) || VEHICLES[0];
    sectionTitleEl.textContent = `TUNE: ${v.name}`;
    renderTuneGrid();
  } else if (tab === 'shop') {
    sectionTitleEl.textContent = 'SHOP';
  }
}

function drawStageThumbnail(cv, stage) {
  const ctx = cv.getContext('2d');
  const w = cv.width;
  const h = cv.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, stage.skyTop);
  grad.addColorStop(1, stage.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (stage.stars) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 16; i++) {
      ctx.fillRect((i * 47) % w, (i * 23) % (h * 0.6), 2, 2);
    }
  }

  ctx.fillStyle = stage.dirtColor;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 10) {
    const y = h * 0.68 + Math.sin(x * 0.04) * 16;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = stage.grassColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 10) {
    const y = h * 0.68 + Math.sin(x * 0.04) * 16;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function renderStageCarousel() {
  stageCarousel.innerHTML = '';
  STAGES.forEach((stage, idx) => {
    const unlocked = appState.unlockedStages.includes(stage.id);
    const selected = appState.selectedStage === stage.id;
    const best = appState.records[stage.id] || 0;

    const card = document.createElement('div');
    card.className = `card-item ${selected ? 'selected' : ''} ${!unlocked ? 'locked' : ''}`;

    const preview = document.createElement('div');
    preview.className = 'card-preview';
    const cv = document.createElement('canvas');
    cv.width = 290;
    cv.height = 135;
    drawStageThumbnail(cv, stage);
    preview.appendChild(cv);

    if (!unlocked) {
      const lock = document.createElement('div');
      lock.className = 'lock-overlay';
      lock.innerHTML = `<div>🔒</div><div style="font-size:0.8rem;">COMPLETE LVL ${idx}</div>`;
      preview.appendChild(lock);
    }

    const footer = document.createElement('div');
    footer.className = 'card-footer';
    const cleared = appState.completedStages.includes(stage.id);
    const played = appState.stagePlayTime[stage.id] || 0;
    const remSec = Math.max(0, stage.requiredPlayTimeSec - played);
    const statusLabel = cleared ? '✅' : `⏱ ${formatTimeMMSS(remSec)}`;
    footer.innerHTML = `<span class="card-name">LVL ${idx + 1}: ${stage.name}</span><span title="Prize: +${formatNumber(stage.prize.coins)} coins">${statusLabel} · 👑 ${best}m</span>`;

    card.appendChild(preview);
    card.appendChild(footer);

    card.addEventListener('click', () => {
      sound.playClick();
      if (unlocked) {
        appState.selectedStage = stage.id;
        saveState(appState);
        sectionTitleEl.textContent = stage.name;
        renderStageCarousel();
      } else {
        const prevName = idx > 0 ? STAGES[idx - 1].name : 'previous level';
        openInfoModal('LEVEL LOCKED', `Complete <strong>Level ${idx}: ${prevName}</strong> to unlock <strong>${stage.name}</strong>!`);
      }
    });

    stageCarousel.appendChild(card);
  });
}

function renderVehicleCarousel() {
  vehicleCarousel.innerHTML = '';
  const list = vehicleFilter === 'all' ? VEHICLES : VEHICLES.filter((v) => v.category === vehicleFilter);
  for (const veh of list) {
    const unlocked = appState.unlockedVehicles.includes(veh.id);
    const selected = appState.selectedVehicle === veh.id;

    const card = document.createElement('div');
    card.className = `card-item ${selected ? 'selected' : ''} ${!unlocked ? 'locked' : ''}`;

    const preview = document.createElement('div');
    preview.className = 'card-preview';
    const cv = document.createElement('canvas');
    cv.width = 290;
    cv.height = 135;
    drawVehicleThumbnail(cv, veh);
    preview.appendChild(cv);

    if (!unlocked) {
      const lock = document.createElement('div');
      lock.className = 'lock-overlay';
      lock.innerHTML = `<div>🔒</div><div>🪙 ${formatNumber(veh.cost)}</div>`;
      preview.appendChild(lock);
    }

    const footer = document.createElement('div');
    footer.className = 'card-footer';
    footer.innerHTML = `<span class="card-name">${veh.name}</span><span>${veh.category.toUpperCase()} · ${unlocked ? 'READY' : 'LOCKED'}</span>`;

    card.appendChild(preview);
    card.appendChild(footer);

    card.addEventListener('click', () => {
      sound.playClick();
      if (unlocked) {
        appState.selectedVehicle = veh.id;
        saveState(appState);
        sectionTitleEl.textContent = veh.name;
        renderVehicleCarousel();
      } else {
        openUnlockModal('vehicle', veh);
      }
    });

    vehicleCarousel.appendChild(card);
  }
}

function renderTuneGrid() {
  tuneGrid.innerHTML = '';
  const vehicle = VEHICLES.find((v) => v.id === appState.selectedVehicle) || VEHICLES[0];
  const levels = appState.upgrades[vehicle.id];
  const icons = { engine: '⚙️', suspension: '🌀', tires: '🛞', awd: '🔩' };

  for (const meta of UPGRADE_META) {
    const cur = levels[meta.key] || 1;
    const max = vehicle.maxLevels[meta.key];
    const isMax = cur >= max;
    const cost = getUpgradeCost(vehicle, meta.key, cur);

    const card = document.createElement('div');
    card.className = 'tune-card';
    card.innerHTML = `
      <div class="tune-cost">${isMax ? 'MAXED' : `🪙 ${formatNumber(cost)}`}</div>
      <div class="tune-icon">${icons[meta.key]}</div>
      <div class="tune-name">${meta.name}</div>
      <div class="tune-bar"><div class="tune-bar-fill" style="width:${(cur / max) * 100}%"></div></div>
      <div class="tune-level">${cur}/${max}</div>
    `;

    card.addEventListener('click', () => {
      sound.playClick();
      if (isMax) {
        openInfoModal(meta.name, `${meta.name} is already at maximum level (${max}/${max})!`);
        return;
      }
      openUpgradeModal(vehicle, meta, cur, max, cost);
    });

    tuneGrid.appendChild(card);
  }
}

function openModal(title, bodyHtml, buttons) {
  modalTitle.textContent = title;
  modalBody.innerHTML = bodyHtml;
  modalFooter.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.className = `action-btn ${b.cls || 'gold'}`;
    btn.textContent = b.label;
    btn.addEventListener('click', b.onClick);
    modalFooter.appendChild(btn);
  }
  modalOverlay.classList.remove('hidden');
}

function closeModal() {
  modalOverlay.classList.add('hidden');
}

modalClose.addEventListener('click', () => {
  sound.playClick();
  closeModal();
});

function openInfoModal(title, msg) {
  openModal(title, `<p>${msg}</p>`, [{ label: 'OK', cls: 'gold', onClick: closeModal }]);
}

function openUnlockModal(type, item) {
  const canAfford = appState.coins >= item.cost;
  openModal(
    `UNLOCK ${item.name}?`,
    `<p>${item.description}</p><p style="margin-top:10px;font-weight:900;color:#fde047;">Cost: 🪙 ${formatNumber(item.cost)}</p>`,
    [
      {
        label: canAfford ? `UNLOCK (${formatNumber(item.cost)})` : 'NOT ENOUGH COINS',
        cls: canAfford ? 'green' : 'blue',
        onClick: () => {
          if (!canAfford) {
            closeModal();
            switchTab('shop');
            return;
          }
          appState.coins -= item.cost;
          if (type === 'stage') {
            appState.unlockedStages.push(item.id);
            appState.selectedStage = item.id;
            renderStageCarousel();
          } else {
            appState.unlockedVehicles.push(item.id);
            appState.selectedVehicle = item.id;
            renderVehicleCarousel();
          }
          saveState(appState);
          updateCurrencies();
          sound.playLevelUp();
          closeModal();
        },
      },
    ]
  );
}

function openUpgradeModal(vehicle, meta, cur, max, cost) {
  const canAfford = appState.coins >= cost;
  openModal(
    meta.title,
    `<p>${meta.description}</p><p style="margin-top:10px;font-weight:900;color:#fde047;">Level ${cur} → ${cur + 1} (Max ${max})</p>`,
    [
      {
        label: canAfford ? `🪙 ${formatNumber(cost)}` : 'NEED MORE COINS',
        cls: canAfford ? 'gold' : 'blue',
        onClick: () => {
          if (!canAfford) {
            closeModal();
            switchTab('shop');
            return;
          }
          appState.coins -= cost;
          appState.upgrades[vehicle.id][meta.key] = cur + 1;
          saveState(appState);
          updateCurrencies();
          renderTuneGrid();
          sound.playLevelUp();
          closeModal();
        },
      },
    ]
  );
}

// GAMEPLAY LIFECYCLE
function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function startRun() {
  const stage = STAGES.find((s) => s.id === appState.selectedStage) || STAGES[0];
  const vehicle = VEHICLES.find((v) => v.id === appState.selectedVehicle) || VEHICLES[0];
  sound.init();
  sound.startEngine(vehicle.id);
  const best = appState.records[stage.id] || 0;

  showScreen(gameScreen);
  gameOverOverlay.classList.add('hidden');
  resizeCanvas();

  renderer = new GameRenderer(canvas);
  let prevPlayTime = appState.stagePlayTime[stage.id] || 0;
  if (appState.completedStages.includes(stage.id) || prevPlayTime >= stage.requiredPlayTimeSec) {
    prevPlayTime = 0;
    appState.stagePlayTime[stage.id] = 0;
    saveState(appState);
  }
  sim = new GameSimulation(stage, vehicle, appState.upgrades[vehicle.id], best, appState.boosters, prevPlayTime);

  sim.onCoin = (val) => sound.playCoin(val);
  sim.onGem = () => sound.playGem();
  sim.onFuel = () => sound.playFuel();
  sim.onNitro = () => {
    appState.boosters = Math.max(0, appState.boosters - 1);
    saveState(appState);
    sound.playNitro();
  };
  sim.onTrick = (big) => sound.playTrick(big);
  sim.onLevelComplete = () => sound.playLevelUp();
  sim.onStageComplete = (prize) => {
    sound.playLevelUp();
    if (!appState.completedStages.includes(stage.id)) {
      appState.completedStages.push(stage.id);
    }
    appState.stagePlayTime[stage.id] = 0;
    appState.boosters += prize.boosters || 0;
    const idx = STAGES.findIndex((s) => s.id === stage.id);
    if (idx >= 0 && idx + 1 < STAGES.length) {
      const nextStage = STAGES[idx + 1];
      if (!appState.unlockedStages.includes(nextStage.id)) {
        appState.unlockedStages.push(nextStage.id);
      }
    }
  };
  sim.onGameOver = (reason) => handleGameOver(reason);

  isPaused = false;
  input.gas = false;
  input.brake = false;

  if (rafId) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(gameLoop);
}

function setNeedleAngle(lineEl, ratio) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const deg = 180 - clamped * 180;
  const rad = (deg * Math.PI) / 180;
  const len = 30;
  lineEl.setAttribute('x2', (50 + Math.cos(rad) * len).toFixed(1));
  lineEl.setAttribute('y2', (54 - Math.sin(rad) * len).toFixed(1));
}

function updateHud() {
  if (!sim) return;
  hudFuelFill.style.width = `${sim.fuel.toFixed(1)}%`;
  hudFuelFill.style.background =
    sim.fuel > 50 ? '#22c55e' : sim.fuel > 25 ? '#eab308' : '#ef4444';

  if (sim.fuel > 0 && sim.fuel < 25 && !sim.gameOver) {
    sound.playLowFuelBeep(sim.time);
  }

  hudCoins.textContent = formatNumber(appState.coins + sim.coinsCollected);
  hudGems.textContent = formatNumber(appState.gems + sim.gemsCollected);
  hudDist.textContent = String(sim.distanceMeters);
  hudGoal.textContent = String(sim.levelGoal);
  hudBest.textContent = String(Math.max(sim.personalBest, sim.maxDistanceMeters));
  const remTime = Math.max(0, sim.stage.requiredPlayTimeSec - sim.totalStageTime);
  hudFinishTimer.textContent = sim.finishLineX !== null ? 'FINISH!' : formatTimeMMSS(remTime);

  const pct = Math.min(100, (sim.distanceMeters / sim.levelGoal) * 100);
  hudProgressCar.style.left = `${pct}%`;

  const bestPct = Math.min(100, (sim.personalBest / sim.levelGoal) * 100);
  hudProgressBest.style.left = `${bestPct}%`;
  hudProgressBest.style.display = sim.personalBest > 0 ? 'block' : 'none';

  setNeedleAngle(needleRpm, sim.rpm);
  setNeedleAngle(needleBoost, sim.boost);
  hudNitroCount.textContent = String(sim.boostersAvailable);
  btnNitro.disabled = sim.boostersAvailable <= 0 && sim.nitroTimer <= 0;
  btnNitro.classList.toggle('active', sim.nitroTimer > 0);
}

function gameLoop(now) {
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  if (!isPaused && sim) {
    sim.step(dt, input);
    sound.updateEngine(sim.rpm, input.gas && sim.fuel > 0);
    renderer.render(sim, window.innerWidth, window.innerHeight);
    updateHud();
  }

  if (gameScreen.classList.contains('active')) {
    rafId = requestAnimationFrame(gameLoop);
  }
}

function handleGameOver(reason) {
  sound.playCrash();
  // Capture polaroid snapshot of final frame
  try {
    polaroidImg.src = canvas.toDataURL('image/png');
  } catch {
    polaroidImg.removeAttribute('src');
  }

  const stage = sim.stage;
  const prevBest = appState.records[stage.id] || 0;
  const isNewRecord = sim.maxDistanceMeters > prevBest;
  if (isNewRecord) {
    appState.records[stage.id] = sim.maxDistanceMeters;
    ytPlayables.sendScore(sim.maxDistanceMeters);
  }

  appState.stagePlayTime[stage.id] = sim.totalStageTime;
  appState.coins += sim.coinsCollected;
  appState.gems += sim.gemsCollected;
  appState.totalFlips += sim.backFlipCount + sim.frontFlipCount;
  appState.totalRuns += 1;
  saveState(appState);

  polaroidDist.textContent = `${sim.maxDistanceMeters}m`;
  polaroidStage.textContent = `IN ${stage.name}`;
  gameOverReason.textContent = reason;
  sumRecord.textContent = isNewRecord
    ? `NEW RECORD: ${sim.maxDistanceMeters}m`
    : `DISTANCE: ${sim.maxDistanceMeters}m`;
  sumGems.textContent = `+${sim.gemsCollected} GEMS`;
  sumCoins.textContent = `+${formatNumber(sim.coinsCollected)} COINS`;
  sumAir.textContent = `${sim.airTimeCount}x AIR TIME`;
  sumBackflip.textContent = `${sim.backFlipCount}x BACK FLIP`;
  sumFlip.textContent = `${sim.frontFlipCount}x FLIP`;
  sumNeck.textContent = `${sim.neckFlipCount}x NECK FLIP`;

  const nextBtn = document.getElementById('btn-next-level');
  const againBtn = document.getElementById('btn-play-again');
  const contBtn = document.getElementById('btn-continue');
  const stageIdx = STAGES.findIndex((s) => s.id === stage.id);
  const hasNext = stageIdx >= 0 && stageIdx + 1 < STAGES.length;

  const isFinalClear = sim.stageCompleted && !hasNext;
  championBanner.classList.toggle('hidden', !isFinalClear);
  if (isFinalClear) {
    gameOverReason.textContent = 'ALL 57 LEVELS COMPLETE! 🏆';
    nextBtn.classList.remove('hidden');
    nextBtn.textContent = 'REPLAY LEVEL 1 ▶';
    againBtn.classList.remove('hidden');
    contBtn.textContent = 'MENU';
    contBtn.classList.add('menu-sec');
  } else if (sim.stageCompleted) {
    nextBtn.textContent = 'NEXT LEVEL ▶';
    nextBtn.classList.remove('hidden');
    againBtn.classList.remove('hidden');
    contBtn.textContent = 'MENU';
    contBtn.classList.add('menu-sec');
  } else {
    nextBtn.classList.add('hidden');
    againBtn.classList.remove('hidden');
    contBtn.textContent = 'MENU';
    contBtn.classList.add('menu-sec');
  }

  setTimeout(() => {
    gameOverOverlay.classList.remove('hidden');
  }, 550);
}

function exitToMenu() {
  sound.stopEngine();
  if (sim) {
    appState.stagePlayTime[sim.stage.id] = sim.totalStageTime;
    saveState(appState);
  }
  sound.startMenuMusic();
  if (rafId) cancelAnimationFrame(rafId);
  gameOverOverlay.classList.add('hidden');
  closeModal();
  showScreen(menuScreen);
  updateCurrencies();
  switchTab(activeTab);
}

// EVENT LISTENERS
document.querySelectorAll('.nav-tab[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('btn-start-game').addEventListener('click', startRun);
document.getElementById('btn-continue').addEventListener('click', () => {
  sound.playClick();
  exitToMenu();
});

document.getElementById('btn-play-again').addEventListener('click', () => {
  sound.playClick();
  startRun();
});

document.getElementById('btn-next-level').addEventListener('click', () => {
  sound.playClick();
  if (sim) {
    const idx = STAGES.findIndex((s) => s.id === sim.stage.id);
    if (idx >= 0 && idx + 1 < STAGES.length) {
      appState.selectedStage = STAGES[idx + 1].id;
      saveState(appState);
    } else {
      appState.selectedStage = STAGES[0].id;
      saveState(appState);
    }
  }
  startRun();
});

document.getElementById('btn-pause').addEventListener('click', () => {
  if (!sim || sim.gameOver) return;
  isPaused = true;
  sound.stopEngine();
  sound.stopMenuMusic();
  openModal('PAUSED', '<p>Game paused. Ready to keep climbing?</p>', [
    {
      label: 'RESUME',
      cls: 'green',
      onClick: () => {
        sound.playClick();
        isPaused = false;
        sound.startEngine();
        closeModal();
      },
    },
    {
      label: 'RESTART',
      cls: 'gold',
      onClick: () => {
        closeModal();
        startRun();
      },
    },
    {
      label: 'QUIT TO MENU',
      cls: 'blue',
      onClick: exitToMenu,
    },
  ]);
});

document.querySelectorAll('.filter-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    sound.playClick();
    vehicleFilter = pill.dataset.filter;
    document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
    renderVehicleCarousel();
  });
});

document.getElementById('btn-buy-booster').addEventListener('click', () => {
  if (appState.gems < 30) {
    openInfoModal('NOT ENOUGH GEMS', 'You need 30 Gems to buy a Nitro Booster. Collect blue gems on the hills!');
    return;
  }
  appState.gems -= 30;
  appState.boosters += 1;
  saveState(appState);
  updateCurrencies();
  sound.playGem();
});

document.getElementById('btn-trophy').addEventListener('click', () => {
  sound.playClick();
  const bestRows = STAGES.map(
    (s) => `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.1);"><span>${s.name}</span><strong>${appState.records[s.id] || 0}m</strong></div>`
  ).join('');
  openModal(
    'RECORDS & STATS',
    `<div style="text-align:left;margin-bottom:10px;">Total Runs: <strong>${appState.totalRuns}</strong> | Total Flips: <strong>${appState.totalFlips}</strong></div>${bestRows}`,
    [{ label: 'CLOSE', cls: 'gold', onClick: closeModal }]
  );
});

document.getElementById('btn-settings').addEventListener('click', () => {
  sound.playClick();
  const volPct = Math.round((typeof appState.volume === 'number' ? appState.volume : 0.8) * 100);
  openModal(
    'SETTINGS',
    `<div style="margin-bottom:14px;text-align:left;background:rgba(15,23,42,0.5);padding:10px 12px;border-radius:8px;">
       <div style="display:flex;justify-content:space-between;font-weight:900;margin-bottom:6px;">
         <span>VOLUME</span>
         <span id="vol-label">${volPct}%</span>
       </div>
       <input id="vol-slider" type="range" min="0" max="100" value="${volPct}" style="width:100%;accent-color:#facc15;cursor:pointer;" />
     </div>
     <p><strong>Desktop Controls:</strong> Arrow Keys (Left/Right) or A / D to Brake &amp; Accelerate. Shift / B for Nitro Booster. Esc / P to Pause.</p>
     <p style="margin-top:8px;"><strong>Mobile Controls:</strong> Touch &amp; hold BRAKE and ACCELERATE pedals, tap 🚀 for Nitro Booster.</p>`,
    [
      {
        label: appState.muted ? 'SOUND: OFF' : 'SOUND: ON',
        cls: 'blue',
        onClick: () => {
          appState.muted = !appState.muted;
          sound.setMuted(appState.muted);
          saveState(appState);
          closeModal();
        },
      },
      {
        label: 'RESET SAVE',
        cls: 'gold',
        onClick: () => {
          appState = resetState();
          sound.setVolume(appState.volume);
          updateCurrencies();
          switchTab(activeTab);
          closeModal();
        },
      },
    ]
  );
  const slider = document.getElementById('vol-slider');
  const label = document.getElementById('vol-label');
  if (slider && label) {
    slider.addEventListener('input', () => {
      const v = Number(slider.value) / 100;
      label.textContent = `${slider.value}%`;
      appState.volume = v;
      sound.setVolume(v);
      saveState(appState);
    });
  }
});

// Pedal Touch & Mouse Controls
function bindPedal(el, key) {
  const down = (e) => {
    e.preventDefault();
    input[key] = true;
    el.classList.add('pressed');
    sound.init();
  };
  const up = (e) => {
    e.preventDefault();
    input[key] = false;
    el.classList.remove('pressed');
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
}

bindPedal(pedalGas, 'gas');
bindPedal(pedalBrake, 'brake');

btnNitro.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (sim && !isPaused) sim.activateNitro();
});

// Keyboard Controls
window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowRight' || e.code === 'KeyD') {
    input.gas = true;
    pedalGas.classList.add('pressed');
  } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
    input.brake = true;
    pedalBrake.classList.add('pressed');
  } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyB') {
    if (gameScreen.classList.contains('active') && sim && !isPaused) {
      sim.activateNitro();
    }
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (gameScreen.classList.contains('active') && !sim?.gameOver) {
      document.getElementById('btn-pause').click();
    }
  } else if (e.code === 'Space' || e.code === 'Enter') {
    if (!gameOverOverlay.classList.contains('hidden')) {
      exitToMenu();
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowRight' || e.code === 'KeyD') {
    input.gas = false;
    pedalGas.classList.remove('pressed');
  } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
    input.brake = false;
    pedalBrake.classList.remove('pressed');
  }
});

window.addEventListener('resize', () => {
  if (gameScreen.classList.contains('active')) {
    resizeCanvas();
  }
});

// Initialize App
ytPlayables.onAudioChange((enabled) => {
  platformAudioEnabled = enabled;
  sound.setMuted(appState.muted || !platformAudioEnabled);
  if (enabled && menuScreen.classList.contains('active') && !appState.muted) {
    sound.startMenuMusic();
  }
});

ytPlayables.onPause(() => {
  isPaused = true;
  sound.stopEngine();
  sound.stopMenuMusic();
});

ytPlayables.onResume(() => {
  if (gameScreen.classList.contains('active') && sim && !sim.gameOver) {
    if (modalOverlay.classList.contains('hidden')) {
      isPaused = false;
      sound.startEngine();
    }
  } else if (menuScreen.classList.contains('active') && !appState.muted && platformAudioEnabled) {
    sound.startMenuMusic();
  }
});

window.addEventListener('load', async () => {
  ytPlayables.signalFirstFrame();
  const cloudRaw = await ytPlayables.loadCloudData();
  if (cloudRaw) {
    appState = parseSavedState(cloudRaw);
    sound.setMuted(appState.muted || !platformAudioEnabled);
  }
  updateCurrencies();
  switchTab('vehicle');

  let readySignaled = false;
  const finishSplash = () => {
    if (!splashScreen.classList.contains('active')) return;
    showScreen(menuScreen);
    renderVehicleCarousel();
    if (platformAudioEnabled && !appState.muted) {
      sound.startMenuMusic();
    }
    if (!readySignaled) {
      readySignaled = true;
      ytPlayables.signalGameReady();
    }
  };
  menuScreen.addEventListener('pointerdown', () => {
    if (menuScreen.classList.contains('active')) {
      sound.startMenuMusic();
    }
  }, { passive: true });

  splashScreen.addEventListener('click', finishSplash);
  setTimeout(finishSplash, 1100);
});

window.addEventListener('pointerdown', () => sound.init(), { passive: true });
window.addEventListener('keydown', () => sound.init(), { passive: true });
