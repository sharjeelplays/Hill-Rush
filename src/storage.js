import { ytPlayables } from './ytplayables.js';
import { VEHICLES } from './data.js';

const STORAGE_KEY = 'hill_rush_save_v1';

export function createDefaultState() {
  const upgrades = {};
  for (const v of VEHICLES) {
    upgrades[v.id] = { engine: 1, suspension: 1, tires: 1, awd: 1 };
  }
  return {
    coins: 5000,
    gems: 5,
    boosters: 1,
    unlockedStages: ['countryside'],
    unlockedVehicles: ['jeep'],
    selectedStage: 'countryside',
    selectedVehicle: 'jeep',
    records: { countryside: 0 },
    stagePlayTime: {},
    completedStages: [],
    upgrades,
    muted: false,
    volume: 0.8,
    totalFlips: 0,
    totalRuns: 0,
  };
}

export function parseSavedState(raw) {
  const fallback = createDefaultState();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    const mergedUpgrades = { ...fallback.upgrades, ...(parsed.upgrades || {}) };
    for (const v of VEHICLES) {
      mergedUpgrades[v.id] = {
        ...fallback.upgrades[v.id],
        ...(mergedUpgrades[v.id] || {}),
      };
    }
    return {
      ...fallback,
      ...parsed,
      upgrades: mergedUpgrades,
      records: { ...fallback.records, ...(parsed.records || {}) },
      stagePlayTime: { ...(parsed.stagePlayTime || {}) },
      completedStages: Array.isArray(parsed.completedStages) ? parsed.completedStages : [],
    };
  } catch {
    return fallback;
  }
}

export function loadState() {
  const fallback = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const mergedUpgrades = { ...fallback.upgrades, ...(parsed.upgrades || {}) };
    for (const v of VEHICLES) {
      mergedUpgrades[v.id] = {
        ...fallback.upgrades[v.id],
        ...(mergedUpgrades[v.id] || {}),
      };
    }
    return {
      ...fallback,
      ...parsed,
      upgrades: mergedUpgrades,
      records: { ...fallback.records, ...(parsed.records || {}) },
      stagePlayTime: { ...(parsed.stagePlayTime || {}) },
      completedStages: Array.isArray(parsed.completedStages) ? parsed.completedStages : [],
    };
  } catch {
    return fallback;
  }
}

export function saveState(state) {
  const serialized = JSON.stringify(state);
  ytPlayables.saveCloudData(serialized);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function resetState() {
  const fresh = createDefaultState();
  saveState(fresh);
  return fresh;
}
