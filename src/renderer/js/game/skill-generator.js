import { createSkillDef, getSkillDef } from './skills.js';

// 仅解析技能对象，不执行模型给出的表达式或其他剧情变更。
export function generatedSkill(text, state) {
  const source = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
  const json = source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1);
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    try {
      data = JSON.parse(json.replace(/“|”/g, '"').replace(/,\s*([}\]])/g, '$1')
        .replace(/([{,]\s*)([a-zA-Z]+)\s*:/g, '$1"$2":'));
    } catch { return null; }
  }
  const raw = data?.skillDefs?.[0] ?? data?.skill ?? data;
  if (typeof raw?.name !== 'string' || raw.passive || (raw.kind && raw.kind !== 'active')) return null;
  const base = raw.name.trim().slice(0, 12);
  if (base.length < 2) return null;
  const used = name => getSkillDef(state, name) || state.player?.skills?.includes(name);
  let name = base;
  for (const suffix of ['初悟', '化境', '归真', '太虚', '无极', '天衍']) {
    if (!used(name)) break;
    name = base.slice(0, 9) + '·' + suffix;
  }
  if (used(name)) return null;
  try {
    return createSkillDef({ ...raw, name, kind: 'active', hits: raw.hits ?? 1 });
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}
