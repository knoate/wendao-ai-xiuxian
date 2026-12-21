export const SUMMARY_INTERVAL = 5;

export function shouldRefreshSummary(state, settings) {
  if (!state || settings?.summary?.enabled === false) return false;
  const turn = Math.max(0, Number(state.turn) || 0);
  const last = Number(state.flags?.lastSummaryTurn);
  if (!Number.isFinite(last)) return turn >= 3;
  return turn - last >= SUMMARY_INTERVAL;
}

export function buildSummaryPrompt(state) {
  const history = (state.history || [])
    .slice(-10)
    .map((message) => {
      const role = message.role === 'user' ? '玩家' : '叙事';
      return `${role}：${String(message.content || '').slice(0, 300)}`;
    })
    .join('\n');
  return [
    {
      role: 'system',
      content:
        '你是修仙小说的剧情摘要器。把前情与最近回合压缩成一段 120-180 字的中文摘要，保留人物、目标、地点、恩怨与未了伏笔，不添加新情节，不使用列表或标题。'
    },
    {
      role: 'user',
      content: `现有前情：${state.summary || '无'}\n\n最近回合：\n${history || '无'}`
    }
  ];
}

export function cleanSummary(text) {
  return String(text || '')
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 800);
}
