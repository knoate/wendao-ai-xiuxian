const QUOTE_PAIRS = {
  '“': '”',
  '「': '」',
  '『': '』',
  '"': '"'
};

const SPEAK_VERBS =
  '低声说道|沉声说道|轻声说道|淡淡说道|冷冷说道|缓缓说道|低声道|沉声道|轻声道|淡淡道|冷冷道|缓缓道|柔声道|冷声道|反问道|补充道|解释道|提醒道|劝说道|嘀咕道|喃喃道|嘟囔道|说道|问道|答道|笑道|喝道|叹道|叫道|吼道|骂道|开口道|应道|开口|嘀咕|喃喃|嘟囔|自语|冷笑|冷哼|摇头|点头|皱眉|回应|反问|说|道|问|答|喊|笑|叹|吼|骂';

const SPEAK_VERB_LIST = SPEAK_VERBS.split('|').sort((a, b) => b.length - a.length);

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

/** 通用人名兜底时不能当作说话人的词（动作、语气、泛指）。 */
const GENERIC_SPEAKER_STOP = new Set([
  '来人',
  '有人',
  '众人',
  '那人',
  '这人',
  '此人',
  '对方',
  '声音',
  '旁人',
  '随从',
  '同伴',
  '冷笑',
  '冷哼',
  '微笑',
  '苦笑',
  '大笑',
  '抬头',
  '点头',
  '摇头',
  '皱眉',
  '拱手',
  '抱拳',
  '叹气',
  '沉声',
  '低声',
  '轻声',
  '淡淡',
  '缓缓',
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
  '摆手',
  '接着',
  '随即',
  '当下',
  '于是',
  '不由',
  '不禁',
  '忽而',
  '只是',
  '却仍',
  '在旁',
  '一旁',
  '在侧',
  '身旁',
  '身边',
  '身后',
  '身前',
  '对面',
  '面前',
  '旁边'
]);

/** 未知人名兜底：2-4 字、不是动作/语气词、不是地名门派。 */
function isGenericSpeaker(name) {
  const value = String(name || '');
  if (!/^[\u4e00-\u9fa5]{2,4}$/.test(value)) return false;
  if (GENERIC_SPEAKER_STOP.has(value)) return false;
  if (/[他她我你俺咱]/.test(value)) return false;
  if (DESCRIPTORS.includes(value)) return true;
  if (SPEAKER_BAD_CHAR.test(value)) return false;
  if (SPEAKER_BAD_END.test(value)) return false;
  if (/(?:门|宗|派|谷|阁|殿|楼|堂|寺|观|府|城|镇|村|山|峰)$/.test(value)) return false;
  return true;
}

/**
 * 从未知文本开头找出「人名 + 说话动词」：由短到长尝试 2-4 字，
 * 保证「少年点点头」取到「少年」而不是「少年点」，四字人名也能取全。
 */
function findGenericSpeaker(source) {
  const text = String(source || '');
  if (!text) return null;
  const leadMatch = /^[\s，,、]*/.exec(text);
  const lead = leadMatch ? leadMatch[0].length : 0;
  const body = text.slice(lead);
  // 描述词（少年/老者/少女…）后面直接跟动作或说话动词时，它就是说话人
  for (const label of DESCRIPTORS) {
    if (!body.startsWith(label)) continue;
    const rest = body.slice(label.length);
    if (
      /^[了点摇微一抬伸回转过看低冷淡]/.test(rest) ||
      new RegExp(`^(?:${SPEAK_VERBS})`).test(rest)
    ) {
      return { name: label, length: lead + label.length };
    }
  }
  for (let len = 2; len <= 4; len += 1) {
    const name = body.slice(0, len);
    if (name.length < 2) break;
    if (!isGenericSpeaker(name)) continue;
    const verb = new RegExp(`^(?:${SPEAK_VERBS})`).exec(body.slice(len));
    if (!verb) continue;
    return { name, length: lead + len + verb[0].length };
  }
  return null;
}

/** 「少年道：」「李掌柜冷冷道：」这类前置说话人，支持冒号前带说话动词。 */
function findGenericPrefixSpeaker(source) {
  const text = String(source || '');
  const trimmed = text.replace(/[ \t]+$/, '');
  if (!/[：:]$/.test(trimmed)) return null;
  const beforeColon = trimmed.replace(/[：:]$/, '');
  let name = beforeColon;
  for (const verb of SPEAK_VERB_LIST) {
    if (beforeColon.endsWith(verb)) {
      name = beforeColon.slice(0, -verb.length);
      break;
    }
  }
  const tail = /(?:^|[\s，,。！？；…：:、“”「」])([\u4e00-\u9fa5]{2,4})$/.exec(name);
  if (!tail) return null;
  const candidate = tail[1];
  if (!isGenericSpeaker(candidate)) return null;
  return {
    name: candidate,
    tag: '',
    length: text.length - (name.length - candidate.length)
  };
}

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

/** AI 显式标注的说话人：紧贴台词前面的【角色名】或【角色名（神态）】。 */
const SPEAKER_MARKER_TAIL = /【([^【】]{1,12})】\s*[：:]?\s*$/;
const SPEAKER_MARKER_SCAN = /【([^【】]{1,12})】\s*[：:]?\s*(?=[“「『"])/g;

/** 解析【角色名（神态）】里的名字与神态，非法时返回 null。 */
function parseSpeakerMarker(raw) {
  const value = String(raw || '').trim();
  const match = /^([^（(]{1,10})(?:[（(]([^）)]{0,8})[）)])?$/.exec(value);
  if (!match) return null;
  const name = match[1].trim();
  if (!name) return null;
  return { name, tag: cleanTag(match[2]) };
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

/** 段落里第一个位于句首的人名，通常就是整段的主语（施动者）。 */
function leadingActor(text, names) {
  const source = String(text || '');
  let best = null;
  for (const name of names) {
    const pattern = new RegExp(`(?:^|[。！？\\n])\\s*${escapeRegExp(name)}`, 'g');
    for (const match of source.matchAll(pattern)) {
      const index = match.index + (match[0].length - name.length);
      if (!best || index < best.index) best = { name, index };
    }
  }
  return best ? best.name : '';
}

/** 人名紧跟在「在/把/对/向…」之后时，它只是这句动作的对象，不是开口的人。 */
function isObjectMention(text, name) {
  const source = String(text || '');
  const index = source.lastIndexOf(name);
  if (index <= 0) return false;
  return /[在对向给朝跟与被把将和同]/.test(source.slice(index - 1, index));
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
  for (const match of String(text || '').matchAll(SPEAKER_MARKER_SCAN)) {
    const marker = parseSpeakerMarker(match[1]);
    if (marker && isSpeakerName(marker.name)) {
      counts.set(marker.name, (counts.get(marker.name) || 0) + 1);
    }
  }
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
    // 名字后带动作或方位修饰，例如「陆青在旁笑道：」
    match = new RegExp(`${escaped}[^。！？\\n]{0,4}(?:${SPEAK_VERBS})\\s*[：:]?\\s*$`).exec(source);
    if (match) return { name, tag: '', length: match[0].length };
  }

  const colonSpeaker = findGenericPrefixSpeaker(source);
  if (colonSpeaker) return colonSpeaker;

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

  const genericSuffix = findGenericSpeaker(source);
  if (genericSuffix) {
    return { name: genericSuffix.name, tag: '', length: genericSuffix.length };
  }

  let pronounMatch = new RegExp(
    `^[ \\t，,、]*(?:他|她)(?:(?:${SPEAK_VERBS}))+\\s*[，,。：:]?`
  ).exec(source);
  if (pronounMatch) {
    return { name: '', tag: '', pronoun: true, length: pronounMatch[0].length };
  }

  const tagSuffix = new RegExp(`^[ \\t，,、]*[（(]([^）)]{1,8})[）)]\\s*[，,。：:]?`).exec(source);
  if (tagSuffix) {
    const tag = cleanTag(tagSuffix[1]);
    if (tag) return { name: '', tag, length: tagSuffix[0].length };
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
  const knownNames = normalizeNames([...names, ...profiles.speakerNames, playerName]);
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
    // 最后提到的人名如果只是动作对象（「把草搁在萧听澜面前」），说话人应是本段主语
    if (nameHit.name && isObjectMention(paragraph, nameHit.name)) {
      const actor = leadingActor(paragraph, knownNames);
      if (actor && actor !== nameHit.name) {
        nameHit = { name: actor, index: paragraph.lastIndexOf(actor) };
      }
    }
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
    // AI 显式标注优先：紧贴台词的【角色名（神态）】直接决定说话人，不再猜测
    const markerTail = prev ? SPEAKER_MARKER_TAIL.exec(prev.text) : null;
    const marker = markerTail ? parseSpeakerMarker(markerTail[1]) : null;
    if (marker && prev) prev.text = prev.text.slice(0, markerTail.index);
    const prevHint = Boolean(
      prev && (lastNameInText(prev.text, inheritNames) || /[他她]/.test(prev.text))
    );
    const prefix = prev && !marker ? matchPrefix(prev.text, knownNames) : null;
    // 换行后的「某某答：」属于下一句的前置说话人，不能算作本句的后置标注
    const nextIsNewLine = next ? /^[ \t]*\n/.test(next.text) : false;
    const suffix = next && !marker && !nextIsNewLine ? matchSuffix(next.text, knownNames) : null;
    // 剥离动作描写之前的原文，用于判断这段台词前面到底有没有别的文字
    const prevRaw = prev ? prev.text : '';

    // 「你」+ 说话动词，说明开口的是主角本人
    const playerSpeaks =
      playerName &&
      ((prev &&
        new RegExp(`(?:^|[。！？；…\\s])(?:你|妳)(?:${SPEAK_VERBS})\\s*[，,。：:]?\\s*$`).test(
          prev.text
        )) ||
        (next &&
          new RegExp(`^[ \\t，,、]*(?:你|妳)(?:${SPEAK_VERBS})\\s*[，,。：:]?`).test(next.text)));

    let speaker = marker ? marker.name : playerSpeaks ? playerName : prefix?.name || suffix?.name || '';
    const tag = marker ? marker.tag : prefix?.tag || suffix?.tag || '';
    const pronoun = marker ? false : Boolean(prefix?.pronoun || suffix?.pronoun);

    if (prefix && prev && prefix.name) {
      const remainder = prev.text.slice(0, prev.text.length - prefix.length);
      if (prefix.strip !== false && canStripPrefix(remainder)) prev.text = remainder;
    }
    if (suffix && next) {
      const rest = next.text.slice(suffix.length);
      const trimmed = rest.trim();
      // 「…少年点点头。」这类纯动作尾巴直接吃掉，避免旁白留下「点点」碎片
      const isActionTail =
        suffix.name && trimmed.length <= 6 && !/[“”「」『』"]/.test(trimmed);
      next.text = isActionTail ? '' : rest;
    }

    // 「……少女的声音又响了起来」这类后置描写同样能确定说话人
    if (!speaker && next) speaker = leadingSpeechDescriptor(next.text);

    if (!speaker && (pronoun || (prevHint && looksLikeSpeech(part.text)))) {
      speaker = inheritSpeaker(prev?.text || '');
    }

    // 只有前面确实空无一物（连续空行分隔）时，才视为同一人接着说话；
    // 前一段只是被剥离了动作描写时不算，否则会把别人的台词全归给上一个说话人
    if (!speaker && lastDialogueSpeaker && (!prev || !prevRaw.trim())) {
      speaker = lastDialogueSpeaker;
    }

    // 台词里自报姓名是最可靠的信号，例如「我……我叫阿枣……」
    if (!marker && looksLikeSpeech(part.text)) {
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
