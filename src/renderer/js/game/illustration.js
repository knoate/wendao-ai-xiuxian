const MARKER_RE = /\[\[插图[:：]\s*([\s\S]*?)\]\]/;
const MARKER_ALL_RE = /\[\[插图[:：][\s\S]*?\]\]/g;
const TAG_RULES = [
  { pattern: /雷|劫|天象|云海|苍穹/, tags: ['壮阔', '威压'] },
  { pattern: /飞|破空|疾|掠|遁|风|羽/, tags: ['轻快', '疾速'] },
  { pattern: /剑|刀|枪|斗法|厮杀|血战|杀|斩/, tags: ['凌厉', '肃杀'] },
  { pattern: /秘境|洞府|遗迹|古墓|幽|雾|深林/, tags: ['幽深', '神秘'] },
  { pattern: /妖兽|妖王|狰狞|凶|魔/, tags: ['凶险', '狰狞'] },
  { pattern: /突破|筑基|结丹|元婴|灵光|法相|大典/, tags: ['磅礴', '庄重'] },
  { pattern: /月|夜|灯|静|雪|清冷/, tags: ['清冷', '静谧'] }
];
const SCENE_BEAT_PATTERN =
  /(施展|祭出|飞出|破空|斩|轰|爆|冲|掠|踏|掌舵|剑光|雷光|突破|异象|妖兽|大战|厮杀|血战|秘境|洞府|遗迹|法宝|天劫|雷云)/;

/** 判断一段文字是否是任务清单/名录式的条目。 */
export function isListLikeBlock(text) {
  return /^(?:第[一二三四五六七八九十百]+条|其[一二三四五六七八九十百]+|[一二三四五六七八九十]+、|\d+[.、])/.test(
    String(text || '').trim()
  );
}

export function deriveTags(text) {
  const source = String(text || '');
  const tags = [];
  for (const rule of TAG_RULES) {
    if (rule.pattern.test(source)) {
      for (const tag of rule.tags) {
        if (!tags.includes(tag)) tags.push(tag);
      }
    }
  }
  return (tags.length ? tags : ['写意', '空灵']).slice(0, 4).join('、');
}

/** 是否已经是可直接喂给 NovelAI 的英文 tag 串。 */
export function isEnglishPrompt(text) {
  const value = String(text || '').trim();
  if (!value || /[\u4e00-\u9fff]/.test(value)) return false;
  return value.split(',').filter((tag) => tag.trim()).length >= 4;
}

/** 清洗模型给出的英文 tag：去掉代码块、中文、标点与换行。 */
export function sanitizeEnglishPrompt(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<state>[\s\S]*$/i, ' ')
    .replace(/^\s*(english|tags?|prompt)\s*[:：]\s*/i, '')
    .replace(/[“”"'`]/g, '')
    .replace(/[\r\n]+/g, ', ')
    .replace(/[。；;！？、]/g, ', ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[,\s]+|[,\s]+$/g, '')
    .slice(0, 900);
}

export function deriveTitle(text) {
  const clean = String(text || '')
    .replace(/[“”"'「」『』]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^\s*(?:第[一二三四五六七八九十百]+条|其[一二三四五六七八九十百]+|[一二三四五六七八九十]+、|\d+[.、])\s*/, '')
    .replace(/^(?:就)?(?:写着|写道|是|为)\s*[：:，,、\s]*/, '')
    .replace(/^(?:只见|随后|紧接着|然后|却见)\s*/, '')
    .trim();
  if (!clean) return '';
  let sentence = clean.split(/[。！？；]/)[0] || clean;
  if (sentence.includes('：')) sentence = sentence.split('：').pop();
  const clause = (sentence.split(/[，,]/)[0] || sentence).trim();
  return clause.slice(0, 12);
}

/** 移除流式中可能还没闭合的插图标记。 */
export function stripIllustrationMarkers(text, { streaming = false } = {}) {
  let result = String(text || '').replace(MARKER_ALL_RE, '');
  if (streaming) result = result.replace(/\[\[插图[\s\S]*$/, '');
  return result.replace(/\n{3,}/g, '\n\n');
}

/**
 * 从叙事中取出 AI 指定的插图位置。
 * 标记形如：[[插图：画面描述｜标题｜标签]]
 */
export function extractIllustrationPlans(narrative) {
  const text = String(narrative || '');
  const plans = [];
  const re = new RegExp(MARKER_RE.source, 'g');
  let match = re.exec(text);
  while (match) {
    const parts = match[1]
      .split(/[｜|]/)
      .map((part) => part.trim())
      .filter(Boolean);
    const description = parts[0] || '';
    if (description) {
      const rawTitle = (parts[1] || '').trim();
      const title = rawTitle
        ? /^(?:第[一二三四五六七八九十百]+条|其[一二三四五六七八九十百]+|\d+[.、])/.test(rawTitle) ||
          rawTitle.includes('：') ||
          rawTitle.length > 16
          ? deriveTitle(rawTitle)
          : rawTitle
        : deriveTitle(description);
      const tags = parts[2] || deriveTags(description);
      const before = text.slice(0, match.index);
      const beforeBlocks = before.split(/\n{2,}/).filter((block) => block.trim());
      const anchorText = (beforeBlocks[beforeBlocks.length - 1] || '').trim().slice(-32);
      const paragraphIndex = Math.max(-1, beforeBlocks.length - 1);
      plans.push({ description, title, tags, paragraphIndex, anchorText });
    }
    match = re.exec(text);
  }
  if (!plans.length) return { body: text, plans: [] };
  return { body: stripIllustrationMarkers(text).trim(), plans: plans.slice(0, 4) };
}

export function extractIllustrationPlan(narrative) {
  const { body, plans } = extractIllustrationPlans(narrative);
  return { body, plan: plans[0] || null };
}

/**
 * 解析「AI 配图」时模型返回的分镜 JSON，支持单场景与多场景两种结构。
 * 返回 { need:false } 表示没有合适画面，{ plans } 为可直接插入的插图信息。
 */
export function parseIllustrationReply(reply, narrative, limit = 4) {
  const source = String(reply || '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let data;
  try {
    data = JSON.parse(source.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!data || data.need === false) return { need: false, plans: [] };
  const scenes = Array.isArray(data.scenes) && data.scenes.length ? data.scenes : [data];
  const body = String(narrative || '');
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  const normalize = (value) => String(value || '').replace(/\s+/g, '');
  const used = new Set();
  const fallbacks = buildFallbackIllustrationPlans(body, Math.max(2, limit));
  const plans = [];
  for (const scene of scenes.slice(0, Math.max(1, limit))) {
    const description = String(scene?.description || '').trim().slice(0, 240);
    if (description.length < 6) continue;
    let anchorText = normalize(String(scene.anchor || '')).slice(-40);
    let paragraphIndex = -1;
    if (anchorText) {
      paragraphIndex = blocks.findIndex(
        (block, index) => !used.has(index) && normalize(block).includes(anchorText)
      );
    }
    // 锚点对不上或与前面的场景重叠时，用尚未使用、最有画面感的段落
    if (paragraphIndex < 0) {
      const fallback = fallbacks.find((item) => !used.has(item.paragraphIndex));
      if (fallback) {
        paragraphIndex = fallback.paragraphIndex;
        anchorText = normalize(fallback.anchorText).slice(-40);
      }
    }
    if (paragraphIndex >= 0) used.add(paragraphIndex);
    const rawTitle = String(scene.title || '').trim();
    const rawTags = String(scene.tags || '').trim();
    const englishPrompt = sanitizeEnglishPrompt(scene.prompt);
    plans.push({
      description,
      title: (rawTitle || deriveTitle(description)).slice(0, 12),
      tags: rawTags || deriveTags(description),
      prompt: isEnglishPrompt(englishPrompt) ? englishPrompt : '',
      paragraphIndex: Math.max(0, paragraphIndex),
      anchorText
    });
  }
  if (!plans.length) return null;
  return { need: true, plans };
}

/** 把分镜补到要求的最少场景数；不足时从有画面的段落里补。 */
export function ensurePlanCount(narrative, plans = [], min = 1) {
  const need = Math.min(4, Math.max(1, Math.round(Number(min) || 1)));
  const result = (Array.isArray(plans) ? plans : []).slice(0, 4);
  if (result.length >= need) return result;
  const used = new Set(result.map((plan) => plan.paragraphIndex));
  for (const plan of buildFallbackIllustrationPlans(narrative, 4)) {
    if (result.length >= need) break;
    if (used.has(plan.paragraphIndex)) continue;
    used.add(plan.paragraphIndex);
    result.push(plan);
  }
  return result;
}

/** 没有 AI 标记时，从正文里挑出若干最有画面感的段落。 */
export function buildFallbackIllustrationPlans(narrative, count = 1) {
  const blocks = String(narrative || '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  const candidates = [];
  blocks.forEach((block, index) => {
    if (block.length < 16 || block.length > 360) return;
    if (/^[“"「]/.test(block) && block.length < 80) return;
    // 任务清单、名录、说明性文字不是画面，不插画，避免把正文拆成“标题”
    if (isListLikeBlock(block)) return;
    if (/(第一条|第二条|第三条|第四条|其一|其二|其三)/.test(block)) return;
    if (/(写着|写道|记载|名录|清单|任务如下)/.test(block)) return;
    let score = 0;
    if (SCENE_BEAT_PATTERN.test(block)) score += 10;
    if (/[，。！？]/.test(block)) score += 1;
    score += Math.min(3, block.length / 100);
    candidates.push({ block, index, score });
  });
  if (!candidates.length) return [];
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  return candidates
    .slice(0, Math.min(4, Math.max(1, Math.round(Number(count) || 1))))
    .sort((a, b) => a.index - b.index)
    .map(({ block, index }) => ({
      description: block,
      title: deriveTitle(block),
      tags: deriveTags(block),
      paragraphIndex: index,
      anchorText: block.slice(0, 32)
    }));
}

export function buildFallbackIllustrationPlan(narrative) {
  return buildFallbackIllustrationPlans(narrative, 1)[0] || null;
}

/**
 * 汇总存档里所有已落盘的绘卷记录，供图库浏览：
 * 每条包含图片引用 keys、标题、标签、段落锚点与当次使用的提示词。
 */
export function collectIllustrationHistory(state) {
  const items = [];
  for (const message of state?.history || []) {
    const list = message?.illustrations?.items;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const keys = Array.isArray(item?.keys) ? item.keys.filter(Boolean) : [];
      if (!keys.length) continue;
      items.push({
        key: String(item.id || keys[0]),
        keys,
        title: String(item.title || ''),
        tags: String(item.tags || ''),
        anchor: String(item.anchorText || ''),
        prompt: String(item.request?.prompt || ''),
        negative: String(item.request?.negative || ''),
        size: String(item.request?.size || ''),
        excerpt: String(message.content || '').slice(0, 120)
      });
    }
  }
  return items;
}

