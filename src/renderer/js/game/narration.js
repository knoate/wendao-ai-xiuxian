import { ITEMS, SKILLS, getItemDef } from './stats.js';

// 选项名单同时用于桌面与移动设置。旧配置缺项时延用预设。
export const narrativeFields = {
  style: ['叙事文风','跟随预设','凡人修仙','古典仙侠','轻松日常','暗黑修真','热血玄幻'],
  person: ['叙事人称','跟随预设','第一人称','第二人称','第三人称'],
  length: ['正文篇幅','跟随预设','精简','标准','详细','长篇','自定义'],
  polish: ['去 AI 味','标准','增强','关闭'],
  pace: ['剧情节奏','自然','慢热','紧凑'],
  agency: ['玩家代演','禁止','仅简单动作','允许适度对白'],
  dialogue: ['对话比例','自然','较少','较多'],
  setting: ['环境描写','自然','精简','细致'],
  thought: ['心理描写','自然','关闭','少量','丰富'],
  surprises: ['奇遇频率','自然','稀少','丰富'],
  risk: ['世界危险度','正常','安逸','残酷'],
  clues: ['伏笔密度','自然','较低','较高'],
  romance: ['感情线','随缘','关闭','偏重'],
  choices: ['行动选项','自动','关闭','2','3','5']
};

export function narrativePrefs(raw) {
  const prefs = {};
  for (const [key,[,fallback,...rest]] of Object.entries(narrativeFields)) {
    const value = String(raw?.[key] ?? '');
    prefs[key] = rest.includes(value) ? value : fallback;
  }
  prefs.words = Math.min(3000, Math.max(100, Math.round(Number(raw?.words) || 800)));
  return prefs;
}

export function lengthRange(raw) {
  const {length,words} = narrativePrefs(raw);
  return { 精简:[200,350], 标准:[400,600], 详细:[600,1000], 长篇:[1000,1600],
    自定义:[Math.round(words * 0.9),words] }[length];
}

const styles = {
  凡人修仙:'从生计、资源与得失落笔。机缘有来路，强弱有代价，少用天命解释巧合。',
  古典仙侠:'古典白话，借山水器物写意，句有疏密，辞藻点到即止。',
  轻松日常:'从柴米、功课和交往的小摩擦中写趣味，少用宏大旁白。',
  暗黑修真:'用细节呈现戒备、利益与代价，克制猎奇，保留可信的善意。',
  热血玄幻:'写清攻守与抉择的代价，以短句提速，避免反复喊招。'
};
const agencyRules = {
  禁止:'只写玩家已明确的行动和原话；不增写其动作、台词、意图、情感结论或承诺。NPC 提问后留给玩家回答。',
  仅简单动作:'仅补足玩家明确行动必需的微小动作，不增写台词、意图或态度。',
  允许适度对白:'可按玩家已经表达的意思润色短对白，不替玩家泄密、表态或承诺。'
};
export function voiceRules(raw, name) {
  const p = narrativePrefs(raw);
  const person = { 第一人称:'第一人称“我”', 第二人称:'第二人称“你”',
    第三人称:'第三人称，以“' + name + '”指代主角' }[p.person];
  return [styles[p.style] ? p.style + '：' + styles[p.style] : '',
    person ? '旁白统一用' + person + '，限主角所见所闻。' : '',
    agencyRules[p.agency], '不替玩家作关键决定，不把尝试写成玩家主动追加的行动。'].filter(Boolean).join('\n');
}

// 只使用已完成的近期旁白。记录重复整句、句首和长句中复用的短语，不改写历史。
export function repeatedPhrases(history, enhanced = false) {
  const counts = new Map();
  for (const m of history.slice(-12)) {
    if (m.role !== 'assistant') continue;
    const sentences = String(m.content || '').slice(-2200).replace(/【抉择】[\s\S]*/g,'')
      .replace(/【[^】\n]+】[：:]?\s*「[^」]*」/g,'').split(/[。！？；\n]+/);
    for (let s of sentences) {
      s = s.replace(/\s/g,'');
      if (s.length < 6) continue;
      const parts = new Set([s.slice(0,18)]);
      if (enhanced) {
        for (const bit of s.split(/[，、：]/)) {
          if (bit.length >= 6) parts.add(bit.slice(0,12));
        }
        if (s.length > 12) parts.add(s.slice(0,7));
      }
      for (const part of parts) counts.set(part,(counts.get(part) || 0) + 1);
    }
  }
  const result = [];
  for (const [part,n] of [...counts].sort((a,b)=>b[1]-a[1] || b[0].length-a[0].length)) {
    if (n < 2 || result.length >= (enhanced ? 6 : 3)) break;
    if (!result.some(v=>v.includes(part))) result.push(part);
  }
  return result;
}

const sceneRules = {
  余韵:'承接已结算的伤势、在场者和现实后果，留出善后与喘息，不紧接着空降强敌。',
  沉淀:'尊重休整或修炼时长，以一处可见变化交代经过，不强塞打断或额外机缘。',
  日常:'聚焦眼前小事和实际反馈，不强造危机或天降宝物。',
  探索:'交代方位、可见痕迹和能验证的一条信息，不揭晓隐情。',
  紧张:'先写威胁距离、出路与行动窗口，不替玩家迎敌。交手时服从战斗协议。',
  高潮:'聚焦这一次行动及检定，不连续跨过多个决定点，战斗交给系统。',
  交谈:'接住上一句问答，用不同语气、动作与言外之意体现立场，不复述整段对话。',
  铺垫:'明确眼下目标和一个可接触的人或物，不一次铺开多条支线。',
  发展:'兑现刚才行动的反馈，推进眼前目标，避免原地重述相同信息。'
};
export function scenePhase(history, input) {
  const last = history.filter(m=>m.role==='assistant').at(-1);
  if (/打听|询问|问道|请教|交谈|回答|追问|说道|道谢|[？?]/.test(input)) return '交谈';
  if (/决战|迎战|出剑|挥剑|发动攻击|突破瓶颈|渡劫/.test(input)) return '高潮';
  if (/躲避|戒备|逃跑|潜伏|闪避|逃离/.test(input)) return '紧张';
  if (/闭关|打坐|休息|休整|疗伤|睡觉|静修|修炼|歇息|养伤/.test(input)) return '沉淀';
  if (/调查|搜寻|查探|查看|搜查|探索|观察|辨认|探查/.test(input)) return '探索';
  if (/购买|买下|售卖|逛|做饭|交易|种植|浇水|炼丹|整理/.test(input)) return '日常';
  if (last?.kind === 'battle') return '余韵';
  if (!last) return '铺垫';
  if (/杀机|伏击|扑来|剑拔弩张|逼近|追兵/.test(last.content?.slice(-100))) return '紧张';
  return '发展';
}

export function choiceLimit(raw) {
  const value = narrativePrefs(raw).choices;
  return value === '关闭' ? 0 : value === '自动' ? 4 : Number(value);
}

export function choiceRules(raw) {
  const p = narrativePrefs(raw);
  if (!choiceLimit(p)) return '本回合关闭行动选项。不要列出抉择、编号建议或追问玩家下一步。';
  return '提供' + (p.choices === '自动' ? '二至三个' : p.choices + '个') +
    '具体行动，区分目的与代价，如试探、推进、保留退路；按场景取舍，不凑同义选项。' +
    '只使用确实在场的人物、已有物品与已习术法，资源不足时换方案。不得预告成败、泄露隐藏信息或代替玩家决定。';
}

// 只拦截开头明确消耗已有资源的行动，不推断购买、借取、研习或剧情道具。
function feasibleAction(text, state) {
  const action = text.replace(/[「」『』《》【】\s]/g,'').replace(/^(?:我|你)?(?:选择|决定|立刻|立即)?/,'');
  const cast = action.match(/^(?:施展|催动|使出|发动)(.+)/);
  if (cast) {
    const known = [...Object.keys(SKILLS), ...Object.keys(state.customSkills || {})];
    const name = known.filter(n=>cast[1].startsWith(n)).sort((a,b)=>b.length-a.length)[0];
    if (name && !state.player.skills?.includes(name)) return false;
  }
  const use = action.match(/^(?:服下|吞下|服用|使用|消耗|捏碎|祭出)(?:一[颗枚张瓶份])?(.+)/);
  if (!use) return true;
  const names = Object.keys({...ITEMS,...state.customItems}).map(id=>getItemDef(state,id))
    .filter(d=>d?.kind === 'consumable' && d.name && use[1].startsWith(d.name))
    .map(d=>d.name).sort((a,b)=>b.length-a.length);
  return !names.length || state.inventory?.some(item=>item.qty > 0 && getItemDef(state,item.id)?.name === names[0]);
}

export function cleanChoices(values, raw, state) {
  const seen = new Set();
  const result = [];
  for (const value of values || []) {
    if (typeof value !== 'string') continue;
    const text = value.trim();
    const key = text.replace(/[\s，。！？、,.!?]/g,'').replace(/^(?:我|你)?(?:选择|决定)/,'');
    if (!key || seen.has(key) || /^(自由行动|自由输入|其他|自定义行动)$/.test(key)) continue;
    if (state?.player && !feasibleAction(text,state)) continue;
    seen.add(key);
    result.push(text);
  }
  return result.slice(0,choiceLimit(raw));
}

// 从对话历史推断节拍。回溯和读档直接使用当时的历史，不另存可能过期的阶段标记。
function momentum(history, phase) {
  const recent = history.slice(-8);
  const lastFight = recent.findLastIndex(m=>m.kind === 'battle');
  const turns = recent.slice(lastFight + 1).filter(m=>m.role === 'user').slice(-2);
  if (lastFight >= 0 && turns.length <= 1 && phase !== '余韵' && phase !== '高潮') {
    return '刚经历斗法，延续伤势、消耗与善后，除非已有明确威胁，不立刻引入另一场遭遇。';
  }
  if (turns.length === 2 && turns.every(m=>scenePhase([],m.content) === phase)) {
    if (phase === '交谈') return '已连续交谈。让对方给出明确答复、拒绝或可核实的条件，避免反问兜圈。';
    if (phase === '探索') return '已连续查探。给出具体发现或明确排除一条路径，不以又一个模糊异响敷衍。';
    if (phase === '沉淀') return '连续修行时略去重复步骤，写这一轮与此前的细微差别，不能擅自晋境。';
  }
  const endings = recent.filter(m=>m.role==='assistant').slice(-2);
  if (endings.length === 2 && endings.every(m=>/突然|忽然|骤然|陡然|不简单|就在此时/.test(m.content?.slice(-90)))) {
    return '前两段收尾已有突变，本轮先回应既有变化，避免再次强行转折。';
  }
  return '';
}

export function narrativeGuide(state, input, raw) {
  const p = narrativePrefs(raw);
  const history = state.history || [];
  const phase = scenePhase(history,input);
  const last = history.filter(m=>m.role==='assistant').at(-1);
  const length = lengthRange(p);
  const repeated = p.polish === '关闭' ? [] : repeatedPhrases(history,p.polish === '增强');
  const mood = ['dialogue','setting','thought','surprises','risk','clues','romance']
    .filter(key=>p[key] !== narrativeFields[key][1]).map(key=>narrativeFields[key][0] + p[key]);
  const tempo = { 慢热:'细写一个过程，给人物反应与留白，不急于揭底。', 自然:'按行动复杂度取舍，普通动作可直接完成。', 紧凑:'略过重复赶路和寒暄，尽快写到新的有效信息或阻碍。' };
  return [
    '【本回合叙事指引】明确设置的偏好优先于预设同类文风要求，其余沿用预设。检定、既有事实和战斗协议优先。以下标签不写入正文。',
    voiceRules(p,state.name),
    length ? '正文约 ' + length.join('～') + ' 字，不含选项与结算，不以复述凑字。' : '',
    mood.length ? mood.join('，') + '。只调整描写倾向，不改变实际判定和收益。' : '',
    '节奏 · ' + p.pace + ' · ' + phase + '：' + tempo[p.pace] + sceneRules[phase],
    last ? '从' + (state.location || '当前地点') + '的当前状态续写。延续人物位置、称谓、手持物与尚未完成的动作，先回应玩家最新行动。明确转场则交代过渡，不将已离场者留在场内。' : '',
    momentum(history,phase),
    p.polish !== '关闭' ? '用可观察的动作、声音、器物细节传递情绪。避开“心中一凛”“意味深长”“事情没那么简单”等套语，避免总结升华和强行悬念。' : '',
    p.polish === '增强' ? '变换段首与长短句，省去同义复述、空泛比喻和连续神态标签。平静处可自然收笔。' : '',
    repeated.length ? '近期反复出现的措辞（仅供避重，专名及必要事实保留）：' + repeated.join('／') : '',
    choiceRules(p),
    choiceLimit(p) ? '涉及关键选择时，正文停在决定之前。选项必须是下一步行动，不要把同一动作换词重写。' : ''
  ].filter(Boolean).join('\n');
}
