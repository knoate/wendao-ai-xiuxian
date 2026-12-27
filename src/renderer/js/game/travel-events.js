const BANDIT_NAMES = ['剪径蟊贼', '蒙面劫修', '黑风寨探子', '游荡散修'];
const BEAST_NAMES = ['一阶妖狼', '赤目山猫', '铁背野猪', '灰羽妖禽'];

/**
 * 赶路事件：只负责生成事件描述，不直接改状态，便于测试与接入战斗。
 */
export function travelRisk(danger,weather) {
  return Math.min(0.65,(0.18+danger*0.06)*(weather?.travel || 1));
}

export function rollTravelEvent({ from, to, weather, routeDanger, player, random = Math.random } = {}) {
  const danger = routeDanger ?? Math.max(Number(from?.danger) || 0, Number(to?.danger) || 0);
  const lucky=player?.traits?.includes('fortune_child');
  const chance = travelRisk(danger,weather)*(lucky?1.8:1);
  if (random() > chance) return null;

  const blessed=player?.traits?.includes('world_child');
  if(!blessed && player?.traits?.includes('wheel_return') && random()<.2){
    return {kind:'ambush',text:'一名黑衣修士认出你前世的气息，追索旧债而来。',
      encounter:{name:'轮回宿敌',tier:1,desc:'循着前世因果，已追寻你多载。'}};
  }
  const pool = [
    { kind: 'ambush', weight: 4 + danger * 2 },
    { kind: 'find', weight: 4 },
    { kind: 'spring', weight: 2 },
    { kind: 'traveler', weight: 3 }
  ];
  if(blessed) pool.shift();
  else if(lucky) pool[0].weight*=.5;
  const total = pool.reduce((sum, item) => sum + item.weight, 0);
  let pick = random() * total;
  let kind = 'find';
  for (const item of pool) {
    pick -= item.weight;
    if (pick <= 0) {
      kind = item.kind;
      break;
    }
  }

  if(!blessed && player?.traits?.includes('ill_star')) kind='ambush';
  if (kind === 'ambush') {
    const beast = danger >= 3 && random() < 0.45;
    const names = beast ? BEAST_NAMES : BANDIT_NAMES;
    const name = names[Math.min(names.length - 1, Math.floor(random() * names.length))];
    const tier = danger >= 4 ? 1 : 0;
    return {
      kind,
      text: `行至半途，${name}忽然从道旁窜出，拦住去路。`,
      encounter: {
        name,
        tier,
        desc: beast ? '山林深处窜出的妖兽，目光凶戾。' : '拦路劫修，手中兵刃泛着寒光。'
      }
    };
  }

  if (kind === 'spring') {
    return {
      kind,
      text: '你在路边发现一眼灵泉，饮下泉水，气血与灵力都舒展了不少。',
      hpRatio: 0.15,
      spiritRatio: 0.15
    };
  }

  if (kind === 'traveler') {
    return {
      kind,
      text: '途中遇到一位同路的老修士，闲谈几句，倒让你对附近地势多了几分了解。',
      reputation: 1
    };
  }

  const foundStone = random() < 0.5;
  if (foundStone) {
    const stones = 3 + Math.floor(random() * 8);
    return {
      kind: 'find',
      text: `道旁草丛里散落着几只旧储物袋，你翻找片刻，得到 ${stones} 枚灵石。`,
      stones
    };
  }
  const qty = 1 + Math.floor(random() * 2);
  return {
    kind: 'find',
    text: `你在路边石缝间发现几株凝露草，小心采下收好。`,
    items: [{ id: 'spirit_herb', qty }]
  };
}
