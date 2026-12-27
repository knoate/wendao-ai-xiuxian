// 初局取决于命卷，预览和建档不依赖临时存档 ID。
export const worldFields={
  era:['出生地局势',{auto:'随命卷推演',peace:'山门鼎盛',balance:'两宗相持',strife:'边境动荡'}],
  house:['家门境况',{auto:'随命卷推演',rising:'家业兴旺',steady:'平稳度日',fallen:'家道中落'}],
  omen:['首轮风云',{auto:'随命卷推演',lake:'镜湖秘境',mine:'赤砂矿争',herb:'雪岭药劫',beast:'万妖渡江'}],
  patron:['家门靠山',{auto:'随命卷推演',local:'本方宗门',rival:'对方宗门'}]
};
const eras={peace:[1,2],balance:[0,0],strife:[-1,-2]};
const reputation={rising:20,steady:10,fallen:0};
const signed=n=>n>=0?'+'+n:String(n);

export function birthWorld(s,settings={}){
  const b=s.biography;
  // 同一世局中的宗门、时运不因玩家换了灵根或名字而重排。旧命卷保留原来的推演方式。
  const seed=settings?.societySeed?JSON.stringify([settings.societySeed,b.zone,b.site,settings.roll||0]):
    JSON.stringify([s.name,s.player.gender,s.player.roots,s.player.backgroundId,s.player.age,b.zone,b.site,b.family,b.past,b.vow,settings?.roll||0]);
  const pick=key=>{
    const options=Object.keys(worldFields[key][1]).slice(1);
    if(options.includes(settings?.[key])) return settings[key];
    let hash=0;
    for(const c of key+seed) hash=Math.imul(hash^c.codePointAt(0),16777619);
    hash^=hash>>>16;
    return options[(hash>>>0)%options.length];
  };
  const era=pick('era'),house=pick('house'),omen=pick('omen');
  const [order,power]=eras[era];
  return {seed,...(settings?.societySeed?{societySeed:settings.societySeed}:{}),era,house,omen,order,power,initial:reputation[house],side:pick('patron')==='local'?0:1,
    kind:['lake','mine','herb','beast'].indexOf(omen)};
}

export function worldOriginText(s){
  const w=s.birthWorld,b=s.biography;
  if(!w || !b || !w.sides) return '';
  const fame=s.factions.find(f=>f.name===b.clan)?.reputation??w.initial;
  const situation=worldFields.era[1][w.era]+'（初始治安 '+signed(w.order)+'）';
  const base=b.zone+' · '+situation+'。'+b.clan+'起初'+worldFields.house[1][w.house]+'，家门声望 '+fame+'，靠山为'+w.sides[w.side]+'。';
  const clash='首轮「'+worldFields.omen[1][w.omen]+'」：'+w.sides.join('与')+'相争。';
  const active=s.quests.some(q=>q.arc?.key==='familyFate' && ['active','ready'].includes(q.status));
  const followup=active?'「家门余波」已接取，请在任务簿查看。':'可在出生地九州榜接取「家门余波」。';
  return base+clash+(w.result?w.result+(w.ending||followup):'第 21 日决战，胜负与介入方式将影响家门。');
}

export function familyOutcome(s,r){
  const w=s.birthWorld;
  const prevailed=r.winner===w.side;
  const support=r.choice==='aid'?3:!r.choice?0:Number(r.choice)===w.side?5:-5;
  const change=(prevailed?5:-5)+support;
  const stance=r.choice==='aid'?'救助百姓':!r.choice?'未介入':'驰援'+r.sides[Number(r.choice)];
  return {change,prevailed,text:'靠山'+r.sides[w.side]+(prevailed?'得势':'失势')+'，你'+stance+'，家门声望 '+signed(change)+'。'};
}
