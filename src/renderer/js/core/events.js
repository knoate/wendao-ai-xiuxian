const listeners = new Map();

export function on(event, callback) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(callback);
  return () => listeners.get(event)?.delete(callback);
}

export function emit(event, payload) {
  for (const callback of listeners.get(event) || []) {
    try {
      callback(payload);
    } catch (error) {
      console.error('事件处理失败', event, error);
    }
  }
}
