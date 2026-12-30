import { living } from './npc-destiny.js';

export const sceneRule = '按本轮正文结束时判定人物进出。发生变化时用 npcs:[{"name":"姓名","present":true}]，到场为 true，离场为 false，确知去向才填 location。回忆、传闻、传音、书信和他人口述不算到场，未发言不算离场。换地点前出现的人不能自动跟来。';

const key = place => String(place || '').replace(/\s/g, '').replace(/[·／/›→>]+/g, '·');
function samePlace(state, place) {
  const here = key(state.location), there = key(place);
  if (!here || !there) return false;
  if (here === there) return true;
  // 仅已知的本地子地点可以省略上级地名。
  const [parent, room, extra] = here.split('·');
  if (extra !== undefined || !room || room !== there) return false;
  const matches = state.map?.nodes?.filter(node => node.places?.some(p => key(p.name) === room));
  return matches?.length === 1 && key(matches[0].name) === parent;
}

export function present(state, npc) {
  if (!living(npc) || !state) return false;
  if (npc.sceneAbsentAt && key(npc.sceneAbsentAt) === key(state.location)) return false;
  return !!npc.companion || (!npc.inferred?.location && samePlace(state, npc.location));
}

export function markAtScene(state, npc) {
  if (!state.location || !living(npc)) return;
  npc.location = state.location;
  if (npc.inferred) delete npc.inferred.location;
  delete npc.sceneAbsentAt;
}

export function sceneLocation(state, npc) {
  if (present(state, npc)) return state.location;
  if (npc.sceneAbsentAt && (samePlace(state,npc.location) || key(npc.sceneAbsentAt) === key(npc.location))) return '已离场，去向未明';
  return npc.inferred?.location || !npc.location ? '行踪未明' : npc.location;
}

export function sceneContext(state) {
  const people = (state.npcs || []).filter(living);
  if (!people.length) return '';
  const here = people.filter(n => present(state, n)).map(n => n.name);
  const away = people.filter(n => !present(state, n)).map(n => n.name);
  return '在场人物：' + (here.join('、') || '无') + '。离场人物：' + (away.join('、') || '无') +
    '。离场者须有合理抵达过程才能当面互动，不能知晓现场私事。';
}

// 没有进出标记时，仅用明确的近身动作和发言补判。屏蔽引语，保留发言人。
const remote = /回想|记得|记忆中|回忆|想起|忆起|的消息|的传言|梦中|梦里|昨日|昨天|曾经|往日|从前|明日|明天|假若|想象|昔日|当年|听说|据说|传闻|听闻|说起|提到|提及|转述|传音|传讯|来信|信中|书信|玉简|留影|幻象|若是|如果|假如/;

export function witnessedStory(state, npc, story) {
  if (!present(state,npc)) return '';
  // 同行也听不到独白或私密传讯。同一别称可能属于多人。
  const alias=npc.alias && !(state.npcs||[]).some(n=>n!==npc && (n.name===npc.alias || n.alias===npc.alias))
    ? npc.alias : '';
  return story.split(/[。！？\n]/).filter(line =>
    line.trim() && !remote.test(line) && !/心想|暗想|心中|暗自|默念|心底|心头暗|腹诽|心道|内心|暗忖|识海|悄悄盘算|不动声色地想|心里|心下|系统提示|系统面板|只有.{1,8}能[听看]见/.test(line) &&
    (npc.companion || [npc.name,alias].some(x => x && line.includes(x)))
  ).join('。').slice(-600);
}

const leave = /^(?:已然|已经|早已|已|便|又|随即|随后|旋即|终于|独自|悄然|转身|转头|起身|拱手|先行|告辞|御剑|驾剑|匆匆|缓缓|径直|拂袖|而)*(?:离去|离开|退下|退出|走远|走出(?:了)?(?:门|房|屋|殿|大厅|院|山门|大门|客栈|视野)|远去|离席|离场|告退|遁去|飞走|不在场|不在此|消失在|走了$|拂袖而去|御剑而去|转身而去)/;
const arrive = /^(?:又|已|正|也|随后|忽然|突然|重新|再次|迎面|缓缓|快步|悄然|从门外|从远处)*(?:走来|走近|走进|走入|进门|推门而入|现身|上前|折返|回来|归来|返回此处|来到你|回到你|站在你|坐在你|朝你(?:走|招手|点头)|向你(?:走|招手|点头|行礼)|递给你|对你说|说道|开口道|笑道|答道|问道|[：:]\s*…)/;
function signals(state, story, origin) {
  const result = new Map(), names = new Map();
  for (const npc of state.npcs || []) {
    for (const name of new Set([npc.name, npc.alias])) {
      if (name) names.set(name, names.has(name) ? null : npc);
    }
  }
  if (!names.size || !story) return result;
  let text = story.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/g, '…');
  if (key(origin) !== key(state.location)) {
    const last = [...text.matchAll(/你[^，。！？\n]{0,12}?(?:抵达|来到|进入|走进|踏入|回到|返回|赶到)/g)].at(-1);
    if (!last) return result;
    text = text.slice(last.index + last[0].length);
  }
  const escaped = [...names.keys()].sort((a,b) => b.length-a.length).map(x => x.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'));
  const actor = new RegExp(escaped.join('|'), 'g');
  let indirect = false;
  for (const sentence of text.split(/[。！？；\n]/)) {
    if (!sentence.trim()) continue;
    if (remote.test(sentence)) {
      indirect = true;
      continue;
    }
    if (indirect && /^\s*【/.test(sentence)) continue;
    indirect = false;
    const hits = [...sentence.matchAll(actor)];
    hits.forEach((hit, i) => {
      const npc = names.get(hit[0]);
      if (!living(npc)) return;
      const before = sentence.slice(0, hit.index);
      const after = sentence.slice(hit.index + hit[0].length, hits[i+1]?.index).trim();
      const speaker = before.endsWith('【') && /^(?:[（(][^】]*[）)])?】\s*…/.test(after);
      if (speaker || arrive.test(after) || /你(?:遇见|见到|碰见|迎面撞见)了?$/.test(before)) result.set(npc, true);
      if (leave.test(after)) result.set(npc, false);
      // 同一主语后续动作，如「沈衡拱手，转身离去」或「沈衡离开后，又折返回来」。
      const actions = speaker ? after.slice(after.indexOf('…') + 1).split(/[，,]/) : after.split(/[，,]/).slice(1);
      for (const clause of actions) {
        const action = clause.trim();
        if (leave.test(action)) result.set(npc, false);
        else if (/^(?:又|随后|旋即|随即|再次|重新)/.test(action) && arrive.test(action)) result.set(npc, true);
      }
    });
  }
  return result;
}

// 角色和地图可能分阶段返回，等最终地点确定后才绑定人物。
export function settleScene(state, story, reports = [], origin = state.location) {
  const changes = signals(state, story, origin);
  for (const report of reports) {
    const npc = state.npcs.find(n => n.name === report.name);
    if (!living(npc)) continue;
    if (typeof report.present === 'boolean') changes.set(npc, report.present);
    else if (report.location && !samePlace(state, report.location) && !npc.companion) changes.delete(npc);
  }
  for (const [npc, here] of changes) {
    if (here) {
      if (!state.location || ((npc.way || npc.kin) && !npc.companion && !samePlace(state, npc.location))) continue;
      markAtScene(state, npc);
    } else if (npc.companion || samePlace(state, npc.location)) {
      npc.sceneAbsentAt = state.location;
    }
  }
}
