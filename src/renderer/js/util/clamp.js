export function clamp(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

export function clampInt(value, min, max) {
  return Math.round(clamp(value, min, max));
}

export function num(value, fallback = 0) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

export function signed(value) {
  const n = Math.round(Number(value) || 0);
  return n > 0 ? `+${n}` : `${n}`;
}
