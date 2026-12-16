/**
 * HeaderForge Storage Manager
 * Manages local extension state via chrome.storage.local (or injected storage for tests).
 */

import { DEFAULT_PRESETS } from './preset-manager.js';

export const STORAGE_KEY = 'headerforge_state';

export function createDefaultState() {
  return {
    version: '1.0.0',
    globalEnabled: true,
    emergencyDisabled: false,
    activeProfileId: null,
    activeProfileDomain: '',
    activeProfileIncludeSubdomains: false,
    headers: [],
    domains: [],
    presets: DEFAULT_PRESETS.map((p) => ({ ...p, headers: p.headers.map((h) => ({ ...h })) })),
    activityLog: [],
    requestHistory: [],
    analyses: [],
    settings: {
      theme: 'dark',
      defaultProfileId: '',
      requestRetention: 200,
      redactSensitiveHeaders: true,
      notificationsEnabled: false
    }
  };
}

export async function loadState(storageArea = globalThis.chrome?.storage?.local) {
  if (!storageArea) {
    return createDefaultState();
  }
  const result = await storageArea.get(STORAGE_KEY);
  const saved = result?.[STORAGE_KEY];
  if (!saved || typeof saved !== 'object') {
    const initial = createDefaultState();
    await storageArea.set({ [STORAGE_KEY]: initial });
    return initial;
  }

  const defaults = createDefaultState();
  return {
    ...defaults,
    ...saved,
    settings: { ...defaults.settings, ...(saved.settings || {}) },
    presets: Array.isArray(saved.presets) && saved.presets.length > 0 ? saved.presets : defaults.presets,
    headers: Array.isArray(saved.headers) ? saved.headers : [],
    domains: Array.isArray(saved.domains) ? saved.domains : [],
    activityLog: Array.isArray(saved.activityLog) ? saved.activityLog : [],
    requestHistory: Array.isArray(saved.requestHistory) ? saved.requestHistory : [],
    analyses: Array.isArray(saved.analyses) ? saved.analyses : []
  };
}

export async function saveState(state, storageArea = globalThis.chrome?.storage?.local) {
  if (!storageArea) return state;
  await storageArea.set({ [STORAGE_KEY]: state });
  return state;
}

export function appendActivity(state, message, category = 'info') {
  const entry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    category,
    message: String(message)
  };
  state.activityLog = [entry, ...(state.activityLog || [])].slice(0, 100);
  return entry;
}
