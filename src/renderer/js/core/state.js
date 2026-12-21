import { createGameState, ensureStateDefaults } from '../game/state.js';

let current = null;
const listeners = new Set();

export function getState() {
  return current;
}

export function setState(next) {
  current = next ? ensureStateDefaults(next) : null;
  notify();
  return current;
}

export function newGame(config) {
  current = createGameState(config);
  notify();
  return current;
}

export function subscribe(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function notify() {
  for (const callback of listeners) callback(current);
}
