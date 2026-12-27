export const grades=['凡','灵','玄','地','天','仙'];
export const milestones=[
 [10,'初窥仙途','灵石 ×100'],[30,'小有所成','破境丹 ×3'],[50,'名动一方','称号 · 物防 +5%'],
 [80,'仙途纵横','命格 · 破境 +2%'],[100,'大道有成','轮回道印 · 破境丹与聚气丹各 2'],
 [130,'超凡入圣','转世额外灵石 +100'],[160,'万古长生','仙品称号 · 物攻、法攻 +10%']
];
export function count(s,key,n=1){
  s.feats??={};
  s.feats[key]=(Number(s.feats[key])||0)+n;
}
export function expand(list){
  let cat='修行';
  const won=s=>s.flags?.battlesWon, clear=s=>s.flags?.dungeonClears;
  const done=s=>s.quests?.filter(q=>q.status==='done').length;
  const places=s=>new Set(s.visited||[]).size, friends=s=>s.npcs?.filter(n=>n.companion).length;
  const realm=s=>s.player.realm, wealth=s=>s.player.stones, fame=s=>s.player.reputation;
  const feat=k=>s=>s.feats?.[k];
  const lives=s=>s.lineage?.count;
  const old=[
    ...[1,2,3,4].map(n=>[cat,realm,n]),[cat,s=>+!!s.flags?.ascended,1],
    ['斗法',won,1],['斗法',won,10],['探索',done,5],['探索',done,15],[cat,wealth,1000],[cat,wealth,5000],
    ['众生',friends,1],['众生',s=>s.npcs?.length,8],['探索',places,6],['探索',clear,1],['探索',clear,5],
    ['众生',s=>s.player.sect?.contribution,400],[cat,s=>s.turn,100]
  ];
  list.forEach((a,i)=>{
    const [group,read,target]=old[i];
    Object.assign(a,{group,read,target,grade:[2,3,4,5,10].filter(v=>a.points>=v).length});
  });
  function add(id,name,desc,read,target=1,grade=1,hint){
    list.push({id,name,desc,read,target,group:cat,grade,hint,points:[1,2,3,5,8,12][grade],
      check:s=>Number(read(s))>=target});
  }
  function series(key,label,read,targets,names,start=0){
    names.split(' ').forEach((name,i)=>add(key+'_'+targets[i],name,label+' · '+targets[i],read,targets[i],Math.min(5,start+i)));
  }
  series('step','踏入大境界（炼气为一）',s=>realm(s)+1,[6,7,8,9],'炼虚合道 身合天地 大乘圆融 劫云压境',2);
  series('turn','经历回合',s=>s.turn,[5,30,300],'初涉红尘 三十回眸 仙途漫漫');
  cat='斗法';
  series('win','斗法获胜',won,[3,30,50,100],'三战扬威 威震四野 金戈铁马 百战成名',1);
  series('form','实战施展绝式',feat('form'),[1,10,50],'一式惊鸿 斗势如虹 万法争锋',1);
  ['散修','剑修','体修','法修','符修','丹修','阵修','御兽','魂修','血修'].forEach((path,i)=>{
    const key=['free','sword','body','mage','rune','pill','array','beast','soul','blood'][i];
    add('path_'+key,'论道·'+path,'以'+path+'流派赢得斗法',feat('win_'+key),1,2);
  });
  add('sword100','剑道通神','剑修胜场 · 100',feat('win_sword'),100,4);
  cat='功法';
  const practice=s=>Object.values(s.player.skillPractice||{});
  series('skills','掌握功法',s=>s.player.skills?.length,[4,8,12,20],'兼收并蓄 博览群经 融会贯通 万法归一');
  series('uses','单门功法实战使用',s=>Math.max(0,...practice(s).map(r=>r.uses||0)),[3,10,20,30],'初试神通 驾轻就熟 千锤百炼 出神入化');
  series('temper','淬炼过的功法数',s=>practice(s).filter(r=>r.tempering>0).length,[1,2,3,5],'淬法 磨砺 双袖藏经 藏经阁主',1);
  cat='百艺';
  Object.entries({talisman:'符箓',formation:'阵法',alchemy:'炼丹',forge:'炼器',puppet:'傀儡',beast:'御兽',cooking:'灵膳',planting:'种植',medicine:'医修'}).forEach(([k,n])=>{
    add(k+'10',n+'入门',n+'熟练度 · 10',s=>s.player.proficiency?.[k],10,0);
    if(k==='alchemy') add('alchemy100','丹道宗师','炼丹百艺成功 · 100',s=>s.player.artCounts?.alchemy?.successes,100,4);
    else add(k+'600',n+'宗师',n+'熟练度 · 600',s=>s.player.proficiency?.[k],600,4);
  });
  cat='探索';
  series('visit','到访地点',places,[2,4,10,15],'走出山门 四方游历 行万里路 踏遍山河');
  series('cave','通关秘境',clear,[3,10,30],'探幽寻胜 洞天行者 九死一生',2);
  series('task','完成任务',done,[1,3,10],'初受所托 不负所托 行侠仗义');
  cat='众生';
  series('npc','结识人物',s=>s.npcs?.length,[3,12,20,30],'萍水相逢 高朋满座 八方来客 天下识君');
  series('friend','当前同伴',friends,[2,3,5],'结伴同行 同舟共济 红尘知己',2);
  series('fame','个人声望',fame,[10,50,100],'薄有声名 名满一方 德高望重',1);
  series('close','好感达到 80 的人物',s=>s.npcs?.filter(n=>n.affinity>=80).length,[1,3],'莫逆之交 肝胆相照',2);
  cat='因果';
  series('reply','回复因果来信',feat('reply'),[1,3,10,30],'鸿雁传书 纸短情长 因果缠身 因果轮转');
  series('relay','托人转助他人',feat('relay'),[1,5],'薪火相传 善行不息',2);
  series('thread','已了结因果',s=>s.threads?.filter(r=>r.status==='done').length,[1,5],'尘缘已了 五蕴皆空',1);
  ['赠礼','饶命','得罪','索赔'].forEach((name,i)=>{
    const k=['gift','mercy','offend','levy'][i];
    add('letter_'+k,'回响·'+name,'回复'+name+'引出的来信',feat('letter_'+k),1,2);
  });
  cat='风云';
  ['scout','side','aid','supply','claim'].forEach((key,i)=>series('world_'+key,
    ['打听援军','驰援宗门','中立救助','物资增援','领取余泽'][i],feat(key),[1,5],
    ['耳听八方 洞察先机','仗剑驰援 乱世枭雄','济世安民 悬壶天下','雪中送炭 粮草先行','风云余泽 天地风云'][i],1));
  cat='问道';
  ['固本','燃寿','斩念','明心','雷炼体','雷铸魂'].forEach((name,i)=>add('trial'+i,'破劫·'+name,'以「'+name+'」成功破境',feat('trial'+i),1,3));
  series('chain','连续破境成功',feat('chain'),[2,3,5],'势如破竹 一气冲霄 天命之子',2);
  add('retry','百折不挠','破境失利后再度成功',feat('retry'),1,2);
  cat='轮回';
  series('life','已历世数',lives,[1,2,3,5,10,20,30,50,60,100],'前尘如梦 再续仙缘 三生石上 五世修行 十世轮回 廿世问心 三十世缘 半百春秋 一甲子劫 百世仙尊');
  series('seal','收录道印',s=>s.lineage?.unlocked?.length,[2,4,7],'印照前尘 四象轮转 七印归真',2);
  cat='隐藏';
  const secrets=[
    ['命悬一线','余寿一年时突破成功',feat('lastYear'),'寿元将尽，或有转机……'],
    ['百万家财','持有百万灵石',s=>wealth(s)>=1000000,'富可敌宗。'],
    ['险胜','仅剩一点气血赢得斗法',feat('narrow'),'生死之间，只差一线。'],
    ['百岁金丹','百岁内达到结丹',s=>realm(s)>=2&&s.player.age<=100,'金丹不等白头。'],
    ['无瑕道心','无心魔且已化神',s=>realm(s)>=4&&!s.player.heartDemon,'化神时，心如明镜。'],
    ['散尽千金','筑基后身无灵石',s=>realm(s)>=1&&wealth(s)===0,'修为有成，两袖清风。'],
    ['恶名远播','声望低至 −30',s=>fame(s)<=-30,'街巷间都是骂声。'],
    ['逆风翻盘','增援后所助一方取胜',feat('supplyWin'),'一批物资或可定乾坤。'],
    ['左右逢源','两方阵营均曾驰援',s=>s.feats?.left&&s.feats?.right,'换个方向看看。'],
    ['恩怨交织','回复过赠礼与得罪来信',s=>s.feats?.letter_gift&&s.feats?.letter_offend,'一纸谢礼，一封战帖。'],
    ['双雷淬身','两种雷劫皆成功过',s=>s.feats?.trial4&&s.feats?.trial5,'魂体皆受天雷。'],
    ['三劫齐渡','燃寿、斩念、引雷同时成功',feat('triple'),'一场豪赌，三劫皆险。'],
    ['丹器双绝','炼丹与炼器熟练度皆达 300',s=>s.player.proficiency?.alchemy>=300&&s.player.proficiency?.forge>=300,'两座炉火齐燃。'],
    ['九艺傍身','九艺均达 10',s=>Object.values(s.player.proficiency||{}).filter(v=>v>=10).length>=9,'行行皆可入门。'],
    ['十法同源','十流派均有胜场',s=>Object.keys(s.feats||{}).filter(k=>k.startsWith('win_')).length>=10,'换尽天下流派。'],
    ['凡尘十世','最近十世均止于炼气',s=>s.lineage?.history?.slice(0,10).filter(h=>h.realm.includes('炼气')).length===10,'十度徘徊仙门外。'],
    ['前世今生','与上一世同名',s=>!!s.name&&s.lineage?.history?.[0]?.name===s.name,'似曾相识的名姓。'],
    ['天门再开','收录天门印后再度飞升',s=>s.flags?.ascended&&s.lineage?.unlocked?.includes('sky'),'天门不止开一次。'],
    ['沙场老友','三位同伴且斗法十胜',s=>friends(s)>=3&&won(s)>=10,'并肩看尽战火。'],
    ['大道独行','飞升时没有同伴',s=>s.flags?.ascended&&!friends(s),'独自踏过天门。']
  ];
  secrets.forEach(([name,desc,read,hint],i)=>add('secret'+i,name,desc,read,1,i%3+3,hint));
}

export const titles={
 battle_1:['初试锋芒','物攻 +2%'],sword100:['剑道通神','物攻 +5%'],alchemy100:['丹道宗师','炼丹成功率 +5%'],
 chain_5:['天命之子','破境 +3%'],secret2:['绝处逢生','物防 +6%'],friend_5:['红尘知己','交往好感 +10%'],
 life_100:['百世仙尊','修炼 +10%'],realm_jindan:['金丹真人','法攻 +5%'],win_30:['百战余生','物防 +4%'],
 m50:['名动一方','物防 +5%'],m160:['万古长生','物攻、法攻 +10%']
};
export function collection(s){
  return new Set([...(s.lineage?.marks||[]),...(s.achievements||[]).map(a=>a.id)]);
}
export function available(s){
  const ids=collection(s);
  return Object.keys(titles).filter(k=>!s.daoSkipped?.includes(k) &&
    (ids.has(k)||k==='m50'&&ids.size>=50||k==='m160'&&ids.size>=160));
}
export function equip(s,key){
  if(key && !available(s).includes(key)) return false;
  s.player.daoTitle=key;
  return true;
}
export function renown(s){
  const t=titles[s.player?.daoTitle];
  const recent=(s.achievements||[]).slice(-3).map(a=>a.name).join('、');
  return t||recent ? '道途留痕（仅知情者可自然提及，不得据此虚构战绩或发奖） · 称号 '+(t?.[0]||'无')+' · 本世近绩 '+(recent||'无') : '';
}
