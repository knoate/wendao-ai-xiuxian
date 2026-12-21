import { getApi } from './api.js';

const ACTIVE_SAVE_KEY = 'wendao.activeSaveId';
const ACTIVE_PRESET_KEY = 'wendao.activePresetId';

export function getActiveSaveId() {
  return localStorage.getItem(ACTIVE_SAVE_KEY) || '';
}

export function setActiveSaveId(id) {
  if (id) localStorage.setItem(ACTIVE_SAVE_KEY, id);
  else localStorage.removeItem(ACTIVE_SAVE_KEY);
}

export function getActivePresetId() {
  return localStorage.getItem(ACTIVE_PRESET_KEY) || '';
}

export function setActivePresetId(id) {
  if (id) localStorage.setItem(ACTIVE_PRESET_KEY, id);
  else localStorage.removeItem(ACTIVE_PRESET_KEY);
}

export async function saveNow(state) {
  if (!state?.id) return false;
  await getApi().saves.put(state);
  setActiveSaveId(state.id);
  return true;
}
