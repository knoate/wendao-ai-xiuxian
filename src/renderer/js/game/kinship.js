import {createRng} from '../util/rng.js';
import {ROOTS,ROOT_ELEMENTS,normalizeRootElements,realmTitle,maxStageOf,startRealmLifespan} from './stats.js';
import {relativeWay} from './ensemble.js';

// 出身约束家境，不保证某一房有修士。衰落家门可能留有传承，却缺修行资粮。
const houses=[
  {name:'凡人家庭',elder:0,child:8,stock:1,story:'家中靠世俗营生糊口，子女入道须另有师缘。'},
  {name:'散修家庭',elder:54,child:32,stock:2,story:'各凭手艺谋生，所学零散，得法也未必有余财修习。'},
  {name:'修仙世家',elder:83,child:59,stock:5,story:'族中有传承，旁支与嫡系、修士与凡俗族人各有营生。'},
  {name:'衰败古族',elder:48,child:35,stock:2,story:'还有旧谱和残法，家底渐薄，不必遭遇灭门或血仇。'},
  {name:'隐世大族',elder:92,child:73,stock:8,story:'门中底蕴深，族人各有职责，主角未必有权动用族中财物。'}
];
const weights={
  mortal:[91,5,0,4,0], rogue:[39,37,8,15,1], clan:[0,0,76,18,6],
  sect:[25,35,26,12,2], merchant:[29,31,24,15,1], herbalist:[46,34,8,11,1],
  hunter:[65,24,2,9,0], outcast:[22,30,10,36,2]
};
function weighted(rng,values){
  let ticket=rng.next()*values.reduce((a,b)=>a+b,0);
  return values.findIndex(weight=>(ticket-=weight)<0);
}
const pick=(rng,list)=>list[rng.int(0,list.length-1)];
const parent=/^(父亲|母亲|生父|生母|养父|养母|继父|继母)$/;
const sibling=/哥|姐|兄|弟|妹/;
const older=/哥|姐|兄/;

function talent(rng,house,ancestry,parents,senior) {
  const blood=parents.filter(p=>p.root);
  if (rng.d100()>(senior?house.elder:house.child+8*blood.length)) return {};
  // 灵根品级与属性分开抽。只有血亲才有机会继承，仍可能隔代显现或变异。
  const bonus=blood.filter(p=>p.root!=='false').length;
  const root=ROOTS[weighted(rng,[1+bonus,4+bonus,25+bonus*5,70])];
  const inherited=blood.flatMap(p=>p.elements).filter(e=>root.allowedElements.includes(e));
  const ancestral=ancestry.filter(e=>root.allowedElements.includes(e));
  const source=inherited.length && rng.d100()<=65?inherited:ancestral.length && rng.d100()<=38?ancestral:root.allowedElements;
  const first=pick(rng,source);
  const elements=normalizeRootElements(root,[first,pick(rng,root.allowedElements.filter(e=>e!==first))]);
  return {root:root.id,elements};
}

function relative(rng,house,role,age,ancestry,parents,slot){
  const senior=!sibling.test(role);
  const kin=talent(rng,house,ancestry,parents,senior);
  const diligence=rng.int(40,99);
  const entryAge=rng.int(11,16)+(house.stock===1?rng.int(2,8):0);
  // 长寿修士可能晚得子女。多年修行仍需与寿元相符，不能先抽高境界再硬抬年龄。
  const start=kin.root && age>=entryAge;
  if(start && senior && age<80 && rng.d100()<=house.stock*4) {
    const delay=rng.int(20,house.stock>=5?122:58);
    age+=kin.root==='false'?Math.min(delay,91-age):delay;
  }
  let realm='凡人', lifespan=80;
  if(start){
    const aptitude=({false:.38,dual:.71,variant:1,heaven:1.28})[kin.root];
    const effort=(diligence/100)*(.66+house.stock*.075)*rng.float(.7,1.4);
    const experience=(age-entryAge)*aptitude*effort;
    const rank=experience>=180?3:experience>=56?2:experience>=15?1:0;
    const floor=[0,15,56,180][rank], span=[15,41,124,350][rank];
    const stage=Math.min(maxStageOf(rank),Math.floor((experience-floor)*(maxStageOf(rank)+1)/span));
    realm=realmTitle({realm:rank,stage});
    lifespan=startRealmLifespan(rank,stage);
  }
  const expired=age>=lifespan;
  return {role,age:expired?lifespan:age,realm,...kin,expired,
    entryAge,seed:rng.int(1,2147483646),diligence,slot,stock:house.stock,
    secluded:!!start && senior && rng.d100()<=8};
}

// 每次点「推演」只抽一次。不消耗存档中的战斗、地图或群像随机序列。
export function drawHousehold(state,seed=Math.floor(Math.random()*4294967296)){
  const rng=createRng(seed);
  const {backgroundId,age,rootElements=[]}=state.player;
  const house=houses[weighted(rng,weights[backgroundId]||weights.rogue)];
  const family=[];
  const siblings=[];
  const count=weighted(rng,[30,38,22,8,2]);
  let olderGap=0,youngerGap=0;
  for(let i=0;i<count;i++){
    const gap=rng.int(1,4);
    const elder=youngerGap+gap>=age || rng.next()<.5;
    const role=pick(rng,elder?['哥哥','姐姐']:['弟弟','妹妹']);
    if(elder) olderGap+=gap;
    else youngerGap+=gap;
    siblings.push([role,elder?age+olderGap:age-youngerGap]);
  }
  for(const role of ['父亲','母亲']){
    const years=age+olderGap+rng.int(19,36);
    family.push(relative(rng,house,role,years,rootElements,[],-1-family.length));
  }
  const parents=family.slice();
  siblings.sort((a,b)=>b[1]-a[1]);
  for(const [role,years] of siblings){
    family.push(relative(rng,house,role,years,rootElements,parents,-1-family.length));
  }
  return {seed,house,family};
}

export function rootLabel(person){
  const root=ROOTS.find(r=>r.id===person?.root);
  if(!root) return '';
  return (person.elements||[]).map(e=>ROOT_ELEMENTS[e]?.name).join('')+root.name;
}

export function householdFacts(plan){
  return {家境:plan.house.name,家风:plan.house.story,亲族:plan.family.map(p=>({
    亲缘:p.role,年龄:p.age,境界:p.realm,灵根:rootLabel(p)||'无',
    现状:p.expired?'寿尽，年龄为享年':p.secluded?'隐修，外人不知其实力':undefined,
    日常:p.realm!=='凡人'?(p.diligence>=85?'勤修不辍':p.diligence<60?'另有所好':'循序修习'):undefined
  }))};
}

function roleGroup(role){
  if(/^生[父母]$/.test(role)) return role[1]+'亲';
  if(!sibling.test(role)) return role;
  return older.test(role)?(/姐/.test(role)?'姐姐':'哥哥'):(/妹/.test(role)?'妹妹':'弟弟');
}

// 称谓、顺序和人数由正文决定，不凭空补人。养亲、祖辈等另抽，不能冒用生父母的血脉。
export function familyResolver(plan,state){
  const unused=plan.family.slice().sort((a,b)=>b.age-a.age);
  let extra=0;
  return person=>{
    const role=person.relationship;
    const group=roleGroup(role);
    let i=unused.findIndex(p=>p.role===group && p.age===person.age);
    if(i<0) i=unused.findIndex(p=>p.role===group);
    if(i>=0) return unused.splice(i,1)[0];
    const rng=createRng(plan.seed+97*(++extra));
    const biological=!/养|继/.test(role);
    const base=state.player.age;
    const years=sibling.test(role)?(older.test(role)?Math.min(base+12,person.age):Math.max(base-14,person.age)):
      person.age>0?Math.min(person.age,base+100):base+rng.int(20,40);
    const eldest=Math.max(base,...plan.family.slice(2).map(p=>p.age));
    const parentAge=plan.family[role.startsWith('外')?1:0].age;
    const age=/祖/.test(role)?Math.max(years,parentAge+18,eldest+36):
      parent.test(role)?Math.max(years,eldest+18):years;
    return relative(rng,plan.house,role,age,biological?state.player.rootElements||[]:[],
      sibling.test(role)?plan.family.slice(0,2):[],-10-extra);
  };
}

export function kinProfile(p){
  return {seed:p.seed,entryAge:p.entryAge,secluded:p.secluded,
    ...(p.root?{way:relativeWay(p),elements:p.elements}: {})};
}
