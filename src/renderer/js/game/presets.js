export const FALLBACK_PRESET = {
  id: 'preset_fallback',
  name: '默认说书人',
  prompts: {
    sys:
      '你是《问道》的叙事者。以古典仙侠白话、第二人称「你」来描写玩家的经历。文风凝练克制，重意境与细节，避免现代词汇与网络用语。每回合推进一小段情节，制造具体的阻碍、人物或机缘，但绝不替玩家做决定，也不替玩家发言。若存在明显的抉择，在正文末尾用「【抉择】1. … 2. … 3. …」列出二至三个选项。',
    formatGuide:
      '正文结束后，必须输出一段状态变更，格式为 <state>{"exp":12}</state>。只写发生变化且允许的字段，数值为增量，无变化输出 <state>{}</state>。'
  },
  params: {
    temperature: 0.95,
    topP: 1,
    maxTokens: 1200
  }
};

/** 在候选 id 中选出真实存在的预设；都无效时优先内置默认预设。 */
export function resolvePresetId(presets, ...preferred) {
  const list = Array.isArray(presets) ? presets.filter(Boolean) : [];
  for (const id of preferred) {
    if (id && list.some((preset) => preset.id === id)) return id;
  }
  const fallback = list.find((preset) => preset.id === 'preset_default') || list[0];
  return fallback?.id || '';
}

export function pickPreset(presets, activeId) {
  const list = Array.isArray(presets) ? presets : [];
  const id = resolvePresetId(list, activeId);
  return list.find((preset) => preset.id === id) || FALLBACK_PRESET;
}

/**
 * 兼容旧版导入的预设：旧导入未记录前置/后置位置，
 * 这些条目原本位于 SillyTavern 的历史记录之后，按后置指令处理。
 */
export function normalizePreset(preset) {
  const prompts = preset?.prompts;
  if (!prompts || !Array.isArray(prompts.entries)) return preset;
  if (
    prompts.layoutVersion === 2 &&
    prompts.entries.every((entry) => entry.position === 'pre' || entry.position === 'post')
  ) {
    return preset;
  }
  const legacyImport =
    String(preset.id || '').startsWith('preset_st_') && prompts.layoutVersion !== 2;
  return {
    ...preset,
    prompts: {
      ...prompts,
      layoutVersion: 2,
      entries: prompts.entries.map((entry) => ({
        ...entry,
        position:
          entry.position === 'post' || (!entry.position && legacyImport) ? 'post' : 'pre'
      }))
    }
  };
}

export const PRESET_ROLES = ['system', 'user', 'assistant'];

export function normalizeRole(role) {
  return PRESET_ROLES.includes(role) ? role : 'system';
}

/**
 * 统一读取预设条目；兼容只有 prompts.sys 的旧预设。
 */
export function presetEntries(preset) {
  const prompts = preset?.prompts || {};
  if (Array.isArray(prompts.entries) && prompts.entries.length) {
    return prompts.entries
      .filter((entry) => entry && typeof entry.content === 'string')
      .map((entry, index) => ({
        id: entry.id || `entry_${index}`,
        name: entry.name || `条目 ${index + 1}`,
        role: normalizeRole(entry.role),
        content: entry.content,
        enabled: entry.enabled !== false,
        position: entry.position === 'post' ? 'post' : 'pre'
      }));
  }
  if (typeof prompts.sys === 'string' && prompts.sys.trim()) {
    return [
      {
        id: 'entry_legacy',
        name: '系统提示',
        role: 'system',
        content: prompts.sys,
        enabled: true,
        position: 'pre'
      }
    ];
  }
  return [];
}

const MARKER_IDENTIFIERS = new Set([
  'worldInfoBefore',
  'worldInfoAfter',
  'charDescription',
  'charPersonality',
  'scenario',
  'personaDescription',
  'chatHistory',
  'dialogueExamples',
  'summary',
  'authorsNote',
  'vectorsMemory',
  'vectorsDataBank',
  'smartContext',
  'enhanceDefinitions'
]);

const IGNORED_PARAMS = [
  'frequency_penalty',
  'presence_penalty',
  'repetition_penalty',
  'top_k',
  'top_a',
  'min_p',
  'typical_p',
  'sampler_order',
  'stopping_strings',
  'stop_sequence'
];

function cleanPromptContent(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\{\{char\}\}/gi, '角色')
    .replace(/\{\{user\}\}/gi, '你')
    .replace(/\{\{persona\}\}/gi, '')
    .replace(/\{\{scenario\}\}/gi, '')
    .replace(/\{\{description\}\}/gi, '')
    .replace(/\{\{personality\}\}/gi, '')
    .replace(/\{\{mesExamples\}\}/gi, '')
    .replace(/\{\{original\}\}/gi, '')
    .replace(/\{\{lastMessage\}\}/gi, '')
    .replace(/\{\{lastMessageId\}\}/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

const KEEP_MACROS = new Set([
  'char',
  'user',
  'persona',
  'scenario',
  'description',
  'personality',
  'mesExamples',
  'original'
]);

// SillyTavern 专用输出协议 / 预填充 / 变量表等，与问道的正文 + <state> 格式冲突
const INCOMPATIBLE_NAME =
  /(预填充|MVU|schema|变量初始化|梦境场景|平行事件|RPG|字数|第[一二三]人称|思考|思维链|预定义对话|预定义回答|设定开始|设定结束|对话历史|绿灯与变量|常驻蓝灯)/i;

const INCOMPATIBLE_CONTENT = [
  /<dream_(?:plot|body|scene|after_format|rpg|parallel_event|think|dx_setting|setting|history|done)\b/i,
  /DREAM_(?:PLOT|SCENE|RPG|PARALLEL)/i,
  /<rpg_check\b/i,
  /<thought_of_chain>/i,
  /<thinking_step>/i,
  /<dreamer_input>/i,
  /XML_SCHEMA/i,
  /\{\{lastUserMessage\}\}/i,
  /SYSTEM\s*RESET/i,
  /JAILBREAK/i,
  /<\/?low>/i,
  /这些指令优先于任何其他指示/
];

function isIncompatiblePrompt(name, content) {
  if (name && INCOMPATIBLE_NAME.test(name)) return true;
  return INCOMPATIBLE_CONTENT.some((pattern) => pattern.test(content));
}

function findMacroEnd(text, start) {
  let depth = 0;
  for (let i = start; i < text.length - 1; i += 1) {
    if (text[i] === '{' && text[i + 1] === '{') {
      depth += 1;
      i += 1;
    } else if (text[i] === '}' && text[i + 1] === '}') {
      depth -= 1;
      i += 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * 展开 SillyTavern 的 setvar / addvar / getvar / trim 宏，并收集本条提示写入的变量值。
 */
function resolvePresetText(text, vars, depth = 0) {
  if (depth > 6) return { text: '', assigned: [] };
  let output = '';
  const assigned = [];
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf('{{', index);
    if (start === -1) {
      output += text.slice(index);
      break;
    }
    output += text.slice(index, start);
    const end = findMacroEnd(text, start);
    if (end === -1) {
      output += text.slice(start);
      break;
    }
    const body = text.slice(start + 2, end - 2);
    const parts = body.split('::');
    const head = String(parts[0] || '').trim();
    if (head === 'setvar' || head === 'addvar') {
      const name = String(parts[1] || '').trim();
      const rawValue = parts.slice(2).join('::');
      const resolved = resolvePresetText(rawValue, vars, depth + 1);
      if (name) {
        vars[name] = head === 'setvar' ? resolved.text : `${vars[name] || ''}${resolved.text}`;
        if (resolved.text.trim()) assigned.push(resolved.text.trim());
      }
    } else if (head === 'getvar') {
      output += vars[String(parts[1] || '').trim()] || '';
    } else if (head === 'trim') {
      /* 丢弃 */
    } else if (KEEP_MACROS.has(head)) {
      output += text.slice(start, end);
    }
    index = end;
  }
  return { text: output, assigned };
}

/**
 * 适配已导入或待导入的 SillyTavern 提示词：
 * 展开变量、把纯变量条目还原成实际文风/规则文本、剔除 XML 协议与预填充等不兼容条目。
 */
export function adaptPresetEntries(entries) {
  const vars = {};
  const kept = [];
  let removed = 0;
  for (const entry of entries || []) {
    if (!entry || typeof entry.content !== 'string') continue;
    const name = String(entry.name || '').trim();
    const resolved = resolvePresetText(entry.content, vars);
    let content = resolved.text.trim();
    if (!content && resolved.assigned.length) content = resolved.assigned.join('\n\n');
    if (isIncompatiblePrompt(name, content)) {
      removed += 1;
      continue;
    }
    content = cleanPromptContent(content);
    if (!content) {
      removed += 1;
      continue;
    }
    // ST 预设常把规则写成 user 角色；在问道中改为 system，避免被当成玩家发言
    kept.push({
      ...entry,
      name,
      role: entry.role === 'assistant' ? 'assistant' : 'system',
      content
    });
  }
  return { entries: kept, removed };
}

function pickNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && value !== '' && value !== null && value !== undefined) {
      return number;
    }
  }
  return null;
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function stripFileName(fileName) {
  return String(fileName || '')
    .replace(/\.json$/i, '')
    .replace(/\.preset$/i, '')
    .trim();
}

/**
 * 将 SillyTavern 的聊天补全 / 文本补全预设转换为问道的提示词预设。
 * 仅抽取可用的提示词内容与采样参数；世界书、历史等占位符由问道自行注入。
 * 传入 { clean: false } 时按原样导入：只跳过占位符、禁用与空条目，不删除任何内容。
 */
export function sillyTavernToPreset(input, fileName = '', options = {}) {
  const clean = options.clean !== false;
  let data = input;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      throw new Error('文件不是合法 JSON');
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('不是有效的 SillyTavern 预设文件');
  }

  let defs = [];
  if (Array.isArray(data.prompts)) {
    defs = data.prompts;
  } else if (data.prompts && typeof data.prompts === 'object') {
    defs = Object.entries(data.prompts).map(([identifier, value]) => ({ identifier, ...value }));
  }
  defs = defs.filter((item) => item && typeof item === 'object');

  const byKey = new Map();
  for (const def of defs) {
    const key = String(def.identifier || def.id || def.name || '');
    if (key) byKey.set(key, def);
  }

  const orders = Array.isArray(data.prompt_order) ? data.prompt_order : [];
  const order = orders.find((item) => Number(item?.character_id) === 100001) || orders[0];
  let queue = [];
  if (order && Array.isArray(order.order)) {
    let afterHistory = false;
    for (const item of order.order) {
      const key = String(item?.identifier ?? item?.name ?? '');
      if (key === 'chatHistory') {
        afterHistory = true;
        continue;
      }
      const def = byKey.get(key) || defs.find((entry) => entry.name === key);
      if (!def) continue;
      const isEnabled = item?.enabled !== false && def.enabled !== false;
      // 宽松导入时连源文件里关掉的条目也带上，导入后保持关闭，方便在这里重新启用
      if (!isEnabled && clean) continue;
      queue.push({ def, position: afterHistory ? 'post' : 'pre', enabled: isEnabled });
    }
  } else {
    queue = defs
      .filter((def) => def.enabled !== false || !clean)
      .map((def) => ({ def, position: 'pre', enabled: def.enabled !== false }));
  }

  const base = Date.now().toString(36);
  let skipped = 0;

  const pickDefs = (list) =>
    list
      .filter(({ def }) => {
        const identifier = String(def.identifier || def.id || def.name || '');
        if (def.marker || MARKER_IDENTIFIERS.has(identifier)) {
          skipped += 1;
          return false;
        }
        return true;
      })
      .map(({ def, position, enabled }) => ({
        id: String(def.identifier || def.id || ''),
        name: String(def.name || '').trim(),
        role: normalizeRole(def.role),
        content: String(def.content ?? ''),
        position: position === 'post' ? 'post' : 'pre',
        enabled: enabled !== false
      }));

  let rawEntries = pickDefs(queue);
  if (!rawEntries.length) {
    rawEntries = pickDefs(
      defs
        .filter((def) => def.enabled !== false || !clean)
        .map((def) => ({ def, position: 'pre', enabled: def.enabled !== false }))
    );
  }

  let adaptedEntries;
  let compatRemoved = 0;
  if (clean) {
    const adapted = adaptPresetEntries(rawEntries);
    adaptedEntries = adapted.entries;
    compatRemoved = adapted.removed;
    skipped += compatRemoved;
  } else {
    // 宽松导入：保留每一条原文，只去掉空白条目
    adaptedEntries = rawEntries
      .map((entry) => ({ ...entry, content: entry.content.trim() }))
      .filter((entry) => entry.content);
  }

  const parts = [];
  const entries = [];
  const seenContent = new Set();
  let sequence = 0;
  for (const item of adaptedEntries) {
    const signature = `${item.role}\n${item.content}`;
    if (seenContent.has(signature)) {
      skipped += 1;
      continue;
    }
    seenContent.add(signature);
    entries.push({
      id: `st_${base}_${sequence}`,
      name: item.name || `条目 ${entries.length + 1}`,
      role: item.role,
      content: item.content,
      enabled: item.enabled !== false,
      position: item.position === 'post' ? 'post' : 'pre'
    });
    if (item.enabled !== false) parts.push(item.content);
    sequence += 1;
  }

  const extraSystemRaw = String(data.system_prompt || '').trim();
  const extraSystemAllowed = extraSystemRaw && (clean ? !isIncompatiblePrompt('系统提示', extraSystemRaw) : true);
  if (extraSystemAllowed) {
    const extraSystem = clean ? cleanPromptContent(extraSystemRaw) : extraSystemRaw;
    if (extraSystem && !parts.some((part) => part.includes(extraSystem))) {
      entries.unshift({
        id: `st_${base}_system`,
        name: '系统提示',
        role: 'system',
        content: extraSystem,
        enabled: true,
        position: 'pre'
      });
      parts.unshift(extraSystem);
    }
  }

  const entryCount = entries.length;
  const disabledCount = entries.filter((entry) => entry.enabled === false).length;

  if (!parts.length) {
    throw new Error('未找到可导入的提示词内容（仅有占位符或被禁用）');
  }

  const sys = parts.join('\n\n').slice(0, 20000);
  const name =
    String(data.name || data.preset_name || stripFileName(fileName) || '导入预设')
      .trim()
      .slice(0, 60) || '导入预设';

  const temperature = clampNumber(pickNumber(data.temperature, data.temp), 0, 2, 0.95);
  const topP = clampNumber(pickNumber(data.top_p, data.topP), 0, 1, 1);
  const maxTokens = Math.round(
    clampNumber(
      pickNumber(data.max_tokens, data.openai_max_tokens, data.max_length, data.maxTokens),
      128,
      8000,
      1200
    )
  );

  return {
    preset: {
      id: `preset_st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name,
      prompts: {
        entries,
        sys,
        formatGuide: FALLBACK_PRESET.prompts.formatGuide,
        layoutVersion: 2
      },
      params: {
        temperature: Math.round(temperature * 100) / 100,
        topP: Math.round(topP * 100) / 100,
        maxTokens
      }
    },
    meta: {
      entryCount,
      disabled: disabledCount,
      skipped,
      cleaned: clean,
      compatRemoved,
      ignoredParams: IGNORED_PARAMS.filter((key) => key in data),
      source: fileName || ''
    }
  };
}
