import test from 'node:test';
import assert from 'node:assert/strict';
import {evolveRoster} from '../src/renderer/js/game/npc-turn.js';
import {episodePrompt,profileFor,writeEpisode} from '../src/renderer/js/game/npc-episode.js';
import {parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {createGameState,ensureStateDefaults,advanceTime,applyStateDelta} from '../src/renderer/js/game/state.js';
import {advanceLives} from '../src/renderer/js/game/npc-destiny.js';
import {drawHousehold,householdFacts,kinProfile,rootLabel} from '../src/renderer/js/game/kinship.js';
import {parseBiography,biographyMessages} from '../src/renderer/js/game/ai-biography.js';
import {familyToday,biographyText} from '../src/renderer/js/game/biography.js';
import {npcRealmOf} from '../src/renderer/js/game/npcs.js';
import {ROOTS,startRealmLifespan} from '../src/renderer/js/game/stats.js';
import {present} from '../src/renderer/js/game/npc-scene.js';
const start=(biographyDraft=null,backgroundId='clan')=>createGameState({
  name:'沈遥',gender:'女',rootId:'dual',backgroundId,startSceneId:'qixuanmen_gate',creation:{},biographyDraft
});
const prose='你在山脚下的听潮坊修补旧伞。父亲沈景川和母亲柳秋教你读书识字，家中手足陪你去山中采药。你在溪边的一块石头上发现几道奇妙的纹路，顺着石纹找到了失落的栈道。';
function draft(state,plan){
  const family=plan.family.map((p,i)=>({
    relationship:p.role,name:['沈景川','柳秋','沈棠','沈宁','沈竹','沈晴'][i],realm:'凡人',
    status:i===1?'异地':'同地',location:i===1?'青牛镇':state.location
  }));
  return parseBiography(JSON.stringify({clan:'听潮坊',prose,family}),state,plan);
}
function example(s,test){
  for(let seed=1;seed<=5000;seed++){
    const plan=drawHousehold(s,seed);
    if(test(plan.family)) return plan;
  }
  assert.fail('未抽到预期样本');
}
test('出身改变家境分布。独生、多人手足、凡人、混合与全家修行均可出现',()=>{
  const ratios=[];
  for(const bg of ['mortal','rogue','clan']){
    const s=start(null,bg),sizes=new Set(),types=new Set();
    let mortal=0,mixed=0,allCult=0;
    for(let i=1;i<=1200;i++){
      const {family,house}=drawHousehold(s,i);
      const count=family.filter(p=>p.realm!=='凡人').length;
      if(!count)mortal++;
      else if(count===family.length)allCult++;
      else mixed++;
      sizes.add(family.length);
      types.add(house.name);
      if(bg==='clan')assert.ok(!['凡人家庭','散修家庭'].includes(house.name));
    }
    assert.ok(sizes.has(2)&&sizes.has(5)&&types.size>=3);
    assert.ok(mixed&&mortal&&allCult);
    ratios.push(mortal/1200);
  }
  assert.ok(ratios[0]>.75 && ratios[1]>.25 && ratios[1]<.65 && ratios[2]<.15);
});
test('年龄、寿元、亲缘、灵根及变异合理，奇命独立抽取，不占用战斗随机数',()=>{
  const s=start(),before=s.player.rngSeed;
  let inherited=0,mutated=0,core=0,unusual=0,genius=0;
  for(let seed=1;seed<=2000;seed++){
    const {family}=drawHousehold(s,seed);
    const line=new Set(family.slice(0,2).flatMap(p=>p.elements||[]));
    for(const p of family){
      const {realm,stage,mortal}=npcRealmOf(p);
      assert.ok(p.age>0&&p.age<startRealmLifespan(realm,stage,mortal));
      if(p.age<p.entryAge)assert.equal(p.realm,'凡人');
      if(realm>=2){core++;assert.ok(p.age>=40);}
      if(!p.root)continue;
      const root=ROOTS.find(r=>r.id===p.root);
      assert.equal(new Set(p.elements).size,root.elementSlots);
      assert.ok(p.elements.every(e=>root.allowedElements.includes(e)));
      if(p.root==='heaven')genius++;
      if(kinProfile(p).way.fate!=='ordinary')unusual++;
    }
    for(const p of family.slice(2)){
      assert.ok(/弟|妹/.test(p.role)?p.age<s.player.age:p.age>s.player.age);
      assert.ok(family.slice(0,2).every(n=>n.age-p.age>=18));
      if(p.root && line.size){
        if(p.elements.some(e=>line.has(e)))inherited++;
        else mutated++;
      }
    }
  }
  assert.ok(inherited>mutated && mutated && core && unusual && genius);
  assert.equal(s.player.rngSeed,before);
});
test('模型漏填或笼统填凡人时，预览、建档、异地亲人和读档沿用同一份家门推演',()=>{
  const s=start(),plan=example(s,f=>f.every(p=>p.realm!=='凡人')&&f.length>2);
  const facts=householdFacts(plan);
  const msgs=biographyMessages({家门推演:facts});
  assert.match(msgs[1].content,/灵根/);
  assert.doesNotMatch(msgs[1].content,/previousLife|fate|系统|重生者/);
  const d=draft(s,plan),a=start(d),b=ensureStateDefaults(JSON.parse(JSON.stringify(start(d))));
  for(const [i,p] of plan.family.entries()){
    const n=a.npcs[i];
    assert.equal(n.realm,p.realm);
    assert.equal(n.age,p.age);
    assert.equal(n.foundation.root,p.root);
    assert.deepEqual(n.foundation.elements,p.elements);
    assert.deepEqual(n.foundation,b.npcs[i].foundation);
    assert.deepEqual(n.way,b.npcs[i].way);
    assert.equal(familyToday(a)[i].rootLabel,rootLabel(p));
    assert.equal(present(a,n),i!==1);
  }
  assert.equal(a.npcs[1].location,'青牛镇');
  assert.ok(biographyText(b).includes(plan.house.name));
  assert.deepEqual(drawHousehold(s,plan.seed),plan);
});
function episode(n,kinAction,story='在山中访友时遇到一位故人，两人谈起近日的打算。'){
  return {name:n.name,task:'向故人请教',text:n.name+story,next:'回家整理笔记',kinAction};
}
test('亲属只随日历增长年龄，入道和修炼等待角色演化，寿尽不复活',()=>{
  const s=start(),plan=example(s,f=>f.some(n=>n.root&&n.age===n.entryAge-1));
  const index=plan.family.findIndex(n=>n.root&&n.age===n.entryAge-1);
  const a=start(draft(s,plan)),n=a.npcs[index];
  assert.equal(n.realm,'凡人');
  assert.ok(!n.way && !n.foundation);
  advanceLives(a,1);
  assert.equal(writeEpisode(a,n,episode(n,'入道')),false);
  advanceLives(a,360);
  assert.equal(n.realm,'凡人');
  assert.equal(writeEpisode(a,n,episode(n,'入道')),true);
  assert.ok(n.way && n.foundation && n.skills.length && n.traits.length);
  assert.equal(n.realm,'炼气期一层');
  assert.equal(familyToday(a)[index].realm,n.realm);
  advanceLives(a,30);
  assert.equal(n.destiny.effort,0);
  assert.ok(writeEpisode(a,n,episode(n,'修炼','照着先生的教导，在院中吐纳调息。'),{automatic:true}));
  assert.ok(n.destiny.effort>0);
  assert.equal(n.way.days,30);
  const p=a.npcs[0];
  p.age=1000;
  advanceLives(a,360);
  assert.equal(p.dead,true);
  assert.equal(familyToday(a)[0].status,'已故');
  assert.equal(familyToday(ensureStateDefaults(structuredClone(a)))[0].status,'已故');
});
test('不把失联、已故、身世不明的亲人带入现场，不强制填满家庭成员',()=>{
  const s=start(),plan=drawHousehold(s,3);
  const family=[{relationship:'父亲',name:'沈景川',status:'已故'},
    {relationship:'母亲',status:'身世不明'},{relationship:'妹妹',name:'沈竹',status:'失联'}];
  const d=parseBiography(JSON.stringify({prose,clan:'听潮坊',family}),s,plan);
  const a=start(d);
  assert.equal(a.npcs.length,0);
  assert.equal(a.biography.family.length,3);
  assert.equal(a.biography.family[1].realm,undefined);
  assert.ok(!biographyText(a).includes('undefined'));
});

test('亲属拜师遵守宗门名额，同一家庭分段推进不改变结果',()=>{
  const s=start();
  const d=draft(s,drawHousehold(s,4));
  const a=start(d);
  a.ensemble.seed='kin-6';
  const b=structuredClone(a);
  const closed=structuredClone(a);
  const school=closed.factionBook.find(r=>r.name==='七玄门');
  school.counts.炼气=0;
  school.fixed.push('炼气');
  advanceLives(a,360);
  advanceLives(b,180);
  // 与游戏推进日历的顺序相同，每月 30 天。
  b.time.month+=6;
  advanceLives(b,180);
  advanceLives(closed,360);
  const father=a.npcs.find(n=>n.relationship==='父亲');
  assert.ok(!father.faction);
  assert.equal(father.way.days,0);
  assert.deepEqual(father.kin,b.npcs[0].kin);
  assert.ok(writeEpisode(a,father,episode(father,'拜入·七玄门')));
  assert.ok(writeEpisode(b,b.npcs[0],episode(father,'拜入·七玄门')));
  assert.equal(writeEpisode(closed,closed.npcs[0],episode(father,'拜入·七玄门')),false);
  assert.equal(father.faction,'七玄门');
  assert.ok(a.factionBook.find(r=>r.name==='七玄门').members.some(m=>m.name===father.name));
  assert.notEqual(closed.npcs[0].faction,'七玄门');
  assert.equal(b.npcs[0].faction,father.faction);
  assert.equal(b.npcs[0].realm,father.realm);
  assert.equal(familyToday(a)[0].faction,'七玄门');
});
test('逐人演化失败保留进度，重试只结算一次，延续原状不自动修炼',async()=>{
  const s=start(),a=start(draft(s,drawHousehold(s,4))),n=a.npcs[0];
  const since={...a.time};
  advanceTime(a,30);
  let retry,attempts=0,failures=0;
  const tracker={start(){},finish(){},fail(key,error,again){failures++;again?.();}};
  const request=async messages=>{
    const {人物:p}=JSON.parse(messages[1].content);
    if(p.姓名!==n.name) return {ok:true,text:JSON.stringify({name:p.姓名,unchanged:true})};
    assert.match(messages[0].content,/kinAction/);
    assert.ok(p.亲属发展.可选行动.includes('修炼'));
    assert.ok(!p.亲属发展.可选行动.includes('冲关成功'));
    attempts++;
    const data=attempts===1?episode(n,'冲关成功'):attempts===2?episode(n,'修炼'):{name:n.name,unchanged:true};
    return {ok:true,text:JSON.stringify(data)};
  };
  const opts={since,request,tracker,onRetry:r=>{retry=r;}};
  await evolveRoster(a,opts);
  assert.equal(failures,1);
  assert.equal(n.turnLife.status,'失败');
  assert.equal(n.way.days,0);
  assert.equal(n.kin.elapsedDays,30);
  await evolveRoster(a,{...opts,retry});
  await evolveRoster(a,{...opts,retry});
  await evolveRoster(a,opts);
  assert.equal(attempts,2);
  assert.equal(n.turnLife.status,'已演化');
  assert.equal(n.way.days,30);
  assert.equal(n.kin.elapsedDays,0);
  assert.match(n.destiny.episode.text,/修炼积累/);
  assert.ok(!('kinAction' in n.destiny.episode));
  const effort=n.destiny.effort;
  a.turn++;
  advanceTime(a,30);
  await evolveRoster(a,opts);
  assert.equal(n.turnLife.status,'延续');
  assert.equal(n.destiny.effort,effort);
  assert.equal(n.way.days,30);
  assert.equal(ensureStateDefaults(structuredClone(a)).npcs[0].destiny.effort,effort);
});
test('合并演化按真实道路前往异地，拒绝瞬移、越权和重复消耗时间',()=>{
  const s=start(),a=start(draft(s,drawHousehold(s,4))),n=a.npcs[0];
  assert.equal(writeEpisode(a,n,episode(n,'前往·青牛镇')),false);
  advanceTime(a,30);
  assert.match(episodePrompt(a),/前往·青牛镇/);
  assert.equal(writeEpisode(a,n,episode(n,'前往·天外')),false);
  const {delta}=parseEvolutionDelta('character',JSON.stringify({npcEpisode:episode(n,'前往·青牛镇'),
    npcs:[{name:n.name,realm:'元婴期初期',location:'天外',faction:'天外门'}]}));
  assert.equal(delta.npcEpisode.kinAction,'前往·青牛镇');
  applyStateDelta(a,delta);
  assert.equal(n.location,'青牛镇');
  assert.equal(familyToday(a)[0].status,'异地');
  assert.equal(n.realm,'炼气期六层');
  assert.ok(!n.faction);
  assert.equal(writeEpisode(a,n,episode(n,'修炼','在渡口找到一处僻静的山崖。'),{automatic:true}),false);
  const other={name:'陈师傅',realm:'炼气期一层'};
  a.npcs.push(other);
  assert.equal(writeEpisode(a,other,episode(other,'修炼')),false);
  assert.equal(other.destiny,undefined);
});
test('冲关须先积累到门槛，AI 只可选择相邻境界的成败',()=>{
  const s=start(),a=start(draft(s,drawHousehold(s,4))),n=a.npcs[0];
  const path=profileFor(a,n).亲属发展.修行;
  n.destiny={...n.destiny,realm:n.realm,effort:path.所需-1};
  advanceTime(a,30);
  assert.ok(writeEpisode(a,n,episode(n,'修炼')));
  assert.equal(n.destiny.effort,path.所需);
  advanceTime(a,10);
  const b=ensureStateDefaults(structuredClone(a));
  const story='静坐数日，终于决定试着冲开那道关隘。';
  assert.ok(writeEpisode(a,n,episode(n,'冲关成功',story)));
  assert.equal(n.realm,path.下一境);
  assert.equal(n.destiny.effort,0);
  assert.equal(familyToday(a)[0].realm,n.realm);
  assert.ok(writeEpisode(b,b.npcs[0],episode(n,'冲关受阻',story)));
  assert.equal(b.npcs[0].realm,'炼气期六层');
  assert.equal(b.npcs[0].destiny.effort,Math.floor(path.所需/2));
});

test('旧身世只接管已有亲人，年龄、灵根和境界不重抽，近况写入身世',()=>{
  const s=start(),a=start(draft(s,drawHousehold(s,4))),father=a.npcs[0];
  delete father.kin;
  delete father.way;
  a.biography.family.push({name:'沈雾',relationship:'妹妹',status:'失联'});
  const b=ensureStateDefaults(structuredClone(a)),n=b.npcs[0];
  assert.ok(n.kin);
  assert.equal(n.age,father.age);
  assert.equal(n.realm,father.realm);
  assert.deepEqual(n.foundation,father.foundation);
  assert.ok(!b.npcs.some(p=>p.name==='沈雾'));
  advanceTime(b,20);
  assert.equal(n.destiny?.effort||0,0);
  assert.ok(writeEpisode(b,n,episode(n,'修炼')));
  assert.equal(n.destiny.effort,20);
  assert.equal(familyToday(b)[0].episode.text,n.destiny.episode.text);
  assert.match(biographyText(b),/修炼积累增加20/);
});
