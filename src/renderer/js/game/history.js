export function pushHistory(state, role, content) {
  const text = String(content || '').trim();
  if (!text) return;
  state.history.push({ role, content: text });
  compactHistory(state);
}

export function buildRecentHistory(state, limit = 8) {
  return state.history.slice(-limit).map((message) => ({
    role: message.role === 'assistant' ? 'assistant' : 'user',
    content: [message.content,...(Array.isArray(message.interludes)?message.interludes:[])].join('\n\n')
  }));
}

/**
 * 机械式压缩：保留最近 12 条，较早的用户行动归档进前情提要。
 */
export function compactHistory(state, max = 26) {
  if (!Array.isArray(state.history) || state.history.length <= max) return false;
  const dropCount = state.history.length - 12;
  const dropped = state.history.splice(0, dropCount);
  const actions = dropped
    .filter((message) => message.role === 'user')
    .map((message) => message.content.replace(/\s+/g, ' ').slice(0, 48))
    .filter(Boolean);
  if (actions.length) {
    const extra = `此前经历：${actions.join('；')}`;
    state.summary = `${state.summary ? `${state.summary} ` : ''}${extra}`.slice(-800);
  }
  return true;
}
