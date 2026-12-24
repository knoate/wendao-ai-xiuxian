import { isEnglishPrompt } from './illustration.js';

const KEY_SCENE_PATTERN =
  /(突破|瓶颈|筑基|结丹|元婴|化神|渡劫|飞升|秘境|洞府|遗迹|法宝|异象|天劫|劫雷|雷云|血战|大战|厮杀|伏击|夺宝|传承|奇遇|妖兽|妖王|掌门|大典)/;

export function isKeyScene(narrative, delta = {}) {
  if (delta?.encounter) return true;
  return KEY_SCENE_PATTERN.test(String(narrative || ''));
}

export function shouldAutoIllustrate(state, settings, narrative, delta = {}, plans = null) {
  if (!settings?.image?.autoScene || !state) return false;
  const hasPlan = Array.isArray(plans) ? plans.length > 0 : Boolean(plans);
  // AI 明确标了插图位置时不受冷却限制
  if (hasPlan) return true;
  const relaxed = settings.image.sceneMode === 'relaxed';
  const cooldown = relaxed ? 1 : 3;
  const last = Number(state.flags?.lastAutoImageTurn);
  if (Number.isFinite(last) && Number(state.turn) - last < cooldown) return false;
  // 放宽模式不再要求命中战斗、突破等关键词，日常与氛围场景也交给画面段落筛选
  if (relaxed) return String(narrative || '').trim().length >= 16;
  return isKeyScene(narrative, delta);
}

export function buildScenePrompt(settings, state, narrative, plan = null) {
  const image = settings?.image || {};
  // NovelAI 模式（或模型已给出英文 tag）时直接用英文提示词，不再走中文→英文二次翻译
  if (isEnglishPrompt(plan?.prompt)) {
    const style = String(image.style || '').trim();
    const englishStyle = style && !/[\u4e00-\u9fff]/.test(style) ? style : '';
    return [englishStyle, String(plan.prompt).trim()].filter(Boolean).join(', ');
  }
  const scene = String(plan?.description || narrative || '')
    .split('【抉择】')[0]
    .replace(/<state>[\s\S]*?<\/state>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
  return [
    image.style || '',
    scene ? `场景：${scene}` : '',
    plan?.tags ? `画面气质：${plan.tags}` : '',
    state?.location ? `地点：${state.location}` : '',
    state?.name
      ? `人物：${state.name}（${state.player?.gender || '男'}）`
      : ''
  ]
    .filter(Boolean)
    .join('\n');
}
