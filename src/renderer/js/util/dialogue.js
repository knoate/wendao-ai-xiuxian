const QUOTE_PAIRS = {
  '“': '”',
  '「': '」',
  '『': '』',
  '"': '"'
};

const SPEAK_VERBS =
  '低声说道|沉声说道|轻声说道|淡淡说道|冷冷说道|缓缓说道|低声道|沉声道|轻声道|淡淡道|冷冷道|缓缓道|柔声道|冷声道|反问道|补充道|解释道|提醒道|劝说道|嘀咕道|喃喃道|嘟囔道|说道|问道|答道|笑道|喝道|叹道|叫道|吼道|骂道|开口道|应道|开口|嘀咕|喃喃|嘟囔|自语|冷笑|冷哼|摇头|点头|皱眉|回应|反问|说|道|问|答|喊|笑|叹|吼|骂';

const TAG_BLOCK = /[他她你我它咱俺了着过吗呢吧啊呀，。！？、；：,.!?;:（）()【】\[\]"“”「」]/;

const SPEAKER_STOP = new Set([
  '来人',
  '有人',
  '众人',
  '那人',
  '这人',
  '此人',
  '对方',
  '老者',
  '老人',
  '少年',
  '少女',
  '青年',
  '中年人',
  '年轻人',
  '女子',
  '男子',
  '童子',
  '弟子',
  '执事',
  '长老',
  '掌柜',
  '守卫',
  '护卫',
  '修士',
  '道人',
  '和尚',
  '声音',
  '旁人',
  '随从',
  '同伴',
  '孩童',
  '黑衣人',
  '灰衣人',
  '青衫人',
  '冷笑',
  '冷哼',
  '微笑',
  '苦笑',
  '大笑',
  '抬头',
  '点头',
  '摇头',
  '皱眉',
  '开口',
  '拱手',
  '抱拳',
  '叹气',
  '沉声',
  '低声',
  '轻声',
  '淡淡',
  '缓缓',
  '凑趣',
  '闻言',
  '见状',
  '说完',
  '说罢',
  '心想',
  '暗道',
  '回头',
  '转身',
  '起身',
  '坐下',
  '站起',
  '伸手',
  '挥手',
  '摆手'
]);

const SPEAKER_BAD_CHAR = /[的了着过地得也把被让给向从对朝往将已才刚便却就还又很太更最没未不吗呢吧啊呀，。！？、；：,.!?;:（）()【】\[\]"“”「」]/;
const SPEAKER_BAD_END = /(?:说|道|问|答|笑|叹|喊|吼|骂|哼)$/;

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeNames(names) {
  if (!Array.isArray(names)) return [];
  return [...new Set(names.map((name) => String(name || '').trim()).filter(Boolean))].sort(
    (a, b) => b.length - a.length
  );
}

/** 叙事里常见的「描述型说话人」，用于没有名字时给出正确归属。 */
const DESCRIPTORS = [
  '少女',
  '女子',
  '姑娘',
  '女孩',
  '妇人',
  '老妇',
  '女修',
  '侍女',
  '丫鬟',
  '女童',
  '少年',
  '男子',
  '汉子',
  '青年',
  '老者',
  '老人',
  '童子',
  '孩童'
];

/** 取文本里最后出现的描述型说话人，例如「少女的声音又响了起来」。 */
function lastDescriptorInText(text) {
  const source = String(text || '');
  let found = null;
  for (const label of DESCRIPTORS) {
    const index = source.lastIndexOf(label);
    if (index >= 0 && (!found || index > found.index)) {
      found = { label, index };
    }
  }
  return found;
}

/** 描述词直接连着「说/道/声音」时，说话人几乎可以确定是它。 */
function lastSpeechDescriptor(text) {
  const source = String(text || '');
  let found = '';
  let lastIndex = -1;
  for (const label of DESCRIPTORS) {
    const pattern = new RegExp(
      `${label}(?:的声音|声音|[^。！？\\n]{0,4}(?:说|道|问|答|喊|叫|开口|低语|喃喃))`,
      'g'
    );
    for (const match of source.matchAll(pattern)) {
      if (match.index > lastIndex) {
        lastIndex = match.index;
        found = label;
      }
    }
  }
  return found;
}

/** 台词后面紧跟的段落开头如果写着「少女的声音……」，就是她在说话。 */
function leadingSpeechDescriptor(text) {
  const paragraph = String(text || '').split(/\n\s*\n/).filter((item) => item.trim())[0] || '';
  const label = lastSpeechDescriptor(paragraph);
  if (!label) return '';
  return paragraph.indexOf(label) <= 12 ? label : '';
}

/** 角色档案：用于判断性别、区分兽类，避免把兽宠当成说话人。 */
function buildCharacterIndex(characters) {
  const gender = new Map();
  const inheritNames = [];
  const speakerNames = [];
  for (const item of Array.isArray(characters) ? characters : []) {
    const name = String(item?.name || '').trim();
    if (!name) continue;
    speakerNames.push(name);
    if (item.gender === '男' || item.gender === '女') gender.set(name, item.gender);
    if (item.kind === 'beast' || item.species) continue;
    inheritNames.push(name);
  }
  return { gender, inheritNames, speakerNames };
}

function cleanTag(value) {
  const tag = String(value || '').trim();
  if (!tag || tag.length > 5) return '';
  if (TAG_BLOCK.test(tag)) return '';
  return tag;
}

function looksLikeSpeech(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  return /[。！？…，、；：!?.,;:]$/.test(value) || value.length >= 12;
}

function splitQuotes(text) {
  const source = String(text ?? '');
  const parts = [];
  let buffer = '';
  let index = 0;
  while (index < source.length) {
    const open = source[index];
    const close = QUOTE_PAIRS[open];
    if (close) {
      const end = source.indexOf(close, index + 1);
      if (end > index + 1) {
        if (buffer) {
          parts.push({ type: 'text', text: buffer });
          buffer = '';
        }
        parts.push({ type: 'quote', text: source.slice(index + 1, end), open, close });
        index = end + 1;
        continue;
      }
    }
    buffer += open;
    index += 1;
  }
  if (buffer) parts.push({ type: 'text', text: buffer });
  return parts;
}

/** 从给定文本中找出最后出现的已知人名。 */
function lastNameInText(text, names) {
  if (!names.length) return '';
  let found = '';
  let lastIndex = -1;
  for (const name of names) {
    const index = String(text || '').lastIndexOf(name);
    if (index > lastIndex) {
      lastIndex = index;
      found = name;
    }
  }
  return found;
}

function isSpeakerName(name) {
  const value = String(name || '').trim();
  if (value.length < 2 || value.length > 4) return false;
  if (SPEAKER_STOP.has(value)) return false;
  if (SPEAKER_BAD_CHAR.test(value)) return false;
  if (SPEAKER_BAD_END.test(value)) return false;
  if (/(?:门|宗|派|谷|阁|殿|楼|堂|寺|观|府|城|镇|村|山|峰)$/.test(value)) return false;
  return true;
}

/**
 * 从叙事中提取明确的说话人名，用于自动补录人物档案。
 * 只识别「角色名（神态）：“台词”」与「角色名：“台词”」这类可靠格式，
 * 不猜测散文里的代词或动作描写。
 */
export function extractSpeakerNames(text) {
  const parts = splitQuotes(text);
  const counts = new Map();
  let prevText = '';
  for (const part of parts) {
    if (part.type === 'text') {
      prevText = part.text;
      continue;
    }
    const tail = prevText.slice(Math.max(0, prevText.lastIndexOf('\n') + 1));
    let match = /(?:^|[。！？；…\s])([\u4e00-\u9fa5]{2,4})\s*[（(]([^）)]{1,6})[）)]\s*[：:]\s*$/.exec(
      tail
    );
    if (!match) {
      match = /(?:^|[。！？；…\s])([\u4e00-\u9fa5]{2,4})\s*[：:]\s*$/.exec(tail);
    }
    let counted = false;
    if (match && isSpeakerName(match[1])) {
      const name = match[1];
      counts.set(name, (counts.get(name) || 0) + 1);
      counted = true;
    }
    if (!counted) {
      const intro =
        /^(?:我是|我叫|在下|鄙人|姓)([\u4e00-\u9fa5]{2,3})/.exec(part.text) ||
        /^([\u4e00-\u9fa5]{2,4})[，,](?:东峰|南峰|西峰|北峰|中峰|来自|是)/.exec(part.text);
      if (intro && isSpeakerName(intro[1])) {
        counts.set(intro[1], (counts.get(intro[1]) || 0) + 1);
      }
    }
    prevText = '';
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

function matchPrefix(text, names) {
  const source = String(text || '');
  if (!source) return null;

  for (const name of names) {
    const escaped = escapeRegExp(name);
    let match = new RegExp(`${escaped}\\s*[（(]([^）)]{1,8})[）)]\\s*[：:]\\s*$`).exec(source);
    if (match) {
      const tag = cleanTag(match[1]);
      return { name, tag, length: match[0].length, strip: Boolean(tag) };
    }
    match = new RegExp(`${escaped}\\s*[：:]\\s*$`).exec(source);
    if (match) return { name, tag: '', length: match[0].length };
    match = new RegExp(`${escaped}(?:${SPEAK_VERBS})\\s*[，,。：:]?\\s*$`).exec(source);
    if (match) return { name, tag: '', length: match[0].length };
  }

  let match = new RegExp(`(?:他|她)(?:${SPEAK_VERBS})\\s*[，,。：:]?\\s*$`).exec(source);
  if (match) return { name: '', tag: '', pronoun: true, length: match[0].length };

  match = new RegExp(`^[\\s，,、]*[（(]([^）)]{1,8})[）)]\\s*[：:]\\s*$`).exec(source);
  if (match) {
    const tag = cleanTag(match[1]);
    if (tag) return { name: '', tag, length: match[0].length };
  }

  return null;
}

function matchSuffix(text, names) {
  const source = String(text || '');
  if (!source) return null;

  for (const name of names) {
    const escaped = escapeRegExp(name);
    let match = new RegExp(
      `^[ \\t，,、]*${escaped}\\s*[（(]([^）)]{1,8})[）)]\\s*[，,。：:]?`
    ).exec(source);
    if (match) {
      const tag = cleanTag(match[1]);
      return { name, tag, length: match[0].length };
    }
    match = new RegExp(`^[ \\t，,、]*${escaped}(?:${SPEAK_VERBS})\\s*[，,。：:]?`).exec(source);
    if (match) return { name, tag: '', length: match[0].length };
    match = new RegExp(`^[ \\t，,、]*${escaped}\\s*[：:]`).exec(source);
    if (match) return { name, tag: '', length: match[0].length };
  }

  let match = new RegExp(`^[ \\t，,、]*(?:他|她)(?:${SPEAK_VERBS})\\s*[，,。：:]?`).exec(source);
  if (match) return { name: '', tag: '', pronoun: true, length: match[0].length };

  match = new RegExp(`^[ \\t，,、]*[（(]([^）)]{1,8})[）)]\\s*[，,。：:]?`).exec(source);
  if (match) {
    const tag = cleanTag(match[1]);
    if (tag) return { name: '', tag, length: match[0].length };
  }

  return null;
}

function canStripPrefix(remainder) {
  const value = String(remainder || '').trim();
  if (!value) return true;
  return /[，,。！？…；;：:\n]\s*$/.test(value);
}

/**
 * 将叙事文本拆分为旁白与角色对话。
 * 支持：
 *   陈松（平静）：“你来了。”
 *   陈松说："你来了。"
 *   “你来了。”陈松淡淡道。
 *   叙述 + 引号台词 + 叙述
 * 无角色名的引号内容会保留在旁白里，不会生成空角色卡。
 */
export function parseNarrative(text, { names = [], characters = [], playerName = '' } = {}) {
  const profiles = buildCharacterIndex(characters);
  const knownNames = normalizeNames([...names, ...profiles.speakerNames]);
  // 只有人物才能从上下文继承归属，兽宠只在显式写出名字时才算说话人
  const inheritNames = profiles.inheritNames.length
    ? normalizeNames(profiles.inheritNames)
    : knownNames;
  const parts = splitQuotes(text);
  let lastMentioned = '';
  let lastDialogueSpeaker = '';

  const genderOf = (name) => profiles.gender.get(name) || '';

  /** 判断无名台词该归给谁：紧邻上一段的描述型说话人优先于更早提到的名字。 */
  const inheritSpeaker = (hintText) => {
    const source = String(hintText || '');
    // 只看紧邻台词的那一段，避免把前面段落里的人当成说话人
    const paragraph = source.split(/\n\s*\n/).filter((item) => item.trim()).pop() || source;
    const descriptor = lastDescriptorInText(paragraph);
    const speechDescriptor = lastSpeechDescriptor(paragraph);
    // 上一句的主语是「你」，说明说话的是主角本人
    const lastSentence = paragraph.split(/[。！？\n]/).filter((item) => item.trim()).pop() || '';
    if (
      playerName &&
      /^[\s，,]*(?:你|妳)/.test(lastSentence) &&
      !lastDescriptorInText(lastSentence)
    ) {
      return playerName;
    }
    if (speechDescriptor) return speechDescriptor;
    let nameHit = { name: '', index: -1 };
    for (const name of knownNames) {
      const index = paragraph.lastIndexOf(name);
      if (index > nameHit.index) nameHit = { name, index };
    }
    if (descriptor && descriptor.index > nameHit.index) return descriptor.label;
    // 紧邻段落里没有任何人，就看再上一段是谁在做动作
    const hasActor = Boolean(descriptor || nameHit.name || /[他她]/.test(paragraph));
    if (playerName && !hasActor) {
      const paragraphs = source.split(/\n\s*\n/).filter((item) => item.trim());
      const before = paragraphs[paragraphs.length - 2] || '';
      const sentence = before.split(/[。！？\n]/).filter((item) => item.trim()).pop() || '';
      if (/^[\s，,]*(?:你|妳)/.test(sentence)) return playerName;
    }
    const candidate = nameHit.name || lastMentioned;
    if (!candidate) return '';
    const tail = source.slice(-30);
    const candidateGender = genderOf(candidate);
    if (/她/.test(tail) && candidateGender === '男') return '';
    if (/他/.test(tail) && candidateGender === '女') return '';
    return candidate;
  };

  for (let cursor = 0; cursor < parts.length; cursor += 1) {
    const part = parts[cursor];
    if (part.type === 'text') {
      const mentioned = lastNameInText(part.text, inheritNames);
      if (mentioned) lastMentioned = mentioned;
      continue;
    }

    const prev = cursor > 0 && parts[cursor - 1].type === 'text' ? parts[cursor - 1] : null;
    const next =
      cursor + 1 < parts.length && parts[cursor + 1].type === 'text' ? parts[cursor + 1] : null;
    const prevHint = Boolean(
      prev && (lastNameInText(prev.text, inheritNames) || /[他她]/.test(prev.text))
    );
    const prefix = prev ? matchPrefix(prev.text, knownNames) : null;
    const suffix = next ? matchSuffix(next.text, knownNames) : null;

    // 「你」+ 说话动词，说明开口的是主角本人
    const playerSpeaks =
      playerName &&
      ((prev &&
        new RegExp(`(?:^|[。！？；…\\s])(?:你|妳)(?:${SPEAK_VERBS})\\s*[，,。：:]?\\s*$`).test(
          prev.text
        )) ||
        (next &&
          new RegExp(`^[ \\t，,、]*(?:你|妳)(?:${SPEAK_VERBS})\\s*[，,。：:]?`).test(next.text)));

    let speaker = playerSpeaks ? playerName : prefix?.name || suffix?.name || '';
    const tag = prefix?.tag || suffix?.tag || '';
    const pronoun = Boolean(prefix?.pronoun || suffix?.pronoun);

    if (prefix && prev && prefix.name) {
      const remainder = prev.text.slice(0, prev.text.length - prefix.length);
      if (prefix.strip !== false && canStripPrefix(remainder)) prev.text = remainder;
    }
    if (suffix && next) next.text = next.text.slice(suffix.length);

    // 「……少女的声音又响了起来」这类后置描写同样能确定说话人
    if (!speaker && next) speaker = leadingSpeechDescriptor(next.text);

    if (!speaker && (pronoun || (prevHint && looksLikeSpeech(part.text)))) {
      speaker = inheritSpeaker(prev?.text || '');
    }

    // 紧挨着的连续台词（中间只有空行）视为同一人接着说话
    if (!speaker && lastDialogueSpeaker && (!prev || !prev.text.trim())) {
      speaker = lastDialogueSpeaker;
    }

    // 台词里自报姓名是最可靠的信号，例如「我……我叫阿枣……」
    if (looksLikeSpeech(part.text)) {
      const intro = /^(?:我)?[^我]{0,4}(?:我叫|我是|在下|鄙人|小女子)([\u4e00-\u9fa5]{2,3})/.exec(
        String(part.text || '').trim()
      );
      const descriptive = DESCRIPTORS.includes(speaker);
      if (intro && isSpeakerName(intro[1]) && (!speaker || descriptive)) speaker = intro[1];
    }

    part.speaker = speaker;
    part.tag = speaker ? tag : '';
    if (speaker) {
      lastMentioned = speaker;
      lastDialogueSpeaker = speaker;
    }
  }

  const segments = [];
  let narration = '';

  const flush = () => {
    const value = narration.trim();
    narration = '';
    if (!value) return;
    if (/^[\s，,、。；;：:…—\-]+$/.test(value)) return;
    segments.push({ type: 'narration', text: value });
  };

  for (const part of parts) {
    if (part.type === 'text') {
      narration += part.text;
      continue;
    }
    if (part.speaker) {
      flush();
      segments.push({
        type: 'dialogue',
        name: part.speaker,
        tag: part.tag || '',
        text: String(part.text || '').trim()
      });
    } else {
      narration += `${part.open}${part.text}${part.close}`;
    }
  }
  flush();

  return segments;
}
