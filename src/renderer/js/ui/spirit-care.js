import {el} from '../util/dom.js';
import {careOptions,tendPet,petStats,need,dailyRate,initPet,atLimit} from '../game/spirit-care.js';
import {realmTitle} from '../game/stats.js';
import {countItem} from '../game/state.js';
import {toast,forceClose} from './modal.js';

export function spiritPanel(s,b,ctx){
  const p=b.care||initPet(b),v=petStats(b);
  const meter=(name,n,max,color)=>el('div',{class:'pet-meter'},
    el('div',{},name,el('span',{},n+' / '+max)),
    el('div',{},el('i',{style:'width:'+Math.round(100*n/max)+'%;background:'+color})));
  const effect={poison:'持续施毒',stun:'震慑对手',shield:'为主人结盾',enrage:'增强当次攻击'}[v.kit.effect];
  const nature={温顺:'喂养额外增加亲密',勇猛:'攻击提高 10%',机敏:'每日额外修炼 1 点',忠勇:'分担更多伤害'}[p.temper];
  const box=el('section',{class:'pet-care'},
    el('header',{},el('strong',{},realmTitle(p)),el('span',{},p.temper+' · '+(p.human?(p.form==='human'?'化形 · 人形':'化形 · 原形'):p.passed?'已渡劫':p.awake?'血脉觉醒':'灵兽'))),
    el('div',{class:'pet-vitals'},meter('气血',p.hp,v.hp,'#d98871'),meter('灵力',p.spirit,v.spirit,'#72b7d6')),
    meter('修为',p.xp,need(p),'#dfbb77'),
    el('p',{},'亲密 '+p.bond+' · 忠诚 '+p.loyalty+' · 攻 '+v.atk+' · 防 '+v.def),
    el('small',{},'每日修为 +'+dailyRate(p)+'，恢复 15% 气血、20% 灵力。忠诚达到 60 可护主。'),
    el('p',{},'本命 · '+v.kit.attack+'　'+(p.awake?'已悟':'待觉醒')+' · '+v.kit.special),
    el('small',{},nature+' · '+v.kit.special+'可'+effect+'。'),
    el('small',{},'凝露草 '+countItem(s,'spirit_herb')+' · 一阶妖丹 '+countItem(s,'beast_core')+' · 灵石 '+s.player.stones+' · 精力 '+s.player.stamina));
  const buttons=el('div',{class:'pet-controls'});
  const tips={form:'保留契约、战力与记忆',feed:'恢复四成气血与全部灵力',heart:'亲密 +5 · 忠诚 +6',train:'修为 +18 · 亲密 +3',core:'修为 +35',rise:'修为归零，晋升一阶',awake:'强化体魄，解锁第二招',trial:'耗血 25% · 耗灵 10%',ward:'耗血 10% · 耗灵 25%',human:'保留本名，可交谈'};
  for(const [key,title,reason] of careOptions(s,b)){
    buttons.append(el('button',{class:'ghost',disabled:!!reason,dataset:{pet:key},onclick:()=>{
      const result=tendPet(s,b,key);
      toast(result.message,result.ok?'success':'warn');
      if(result.ok){ctx.onChanged?.();ctx.refresh();}
    }},title,el('small',{},reason||tips[key])));
  }
  if(p.realm>=3&&!p.passed) box.append(el('p',{},'化形雷劫 · 已过 '+p.bolts+' / 3 道，可中途休养。'));
  box.append(buttons);
  if(atLimit(p)) box.append(el('p',{},'已至境界上限。'));
  if(p.appearance) box.append(el('p',{},'人形相貌 · '+p.appearance));
  const last=p.journal?.at(-1);
  if(p.run) box.append(el('small',{},'第 '+p.run.turn+' 回合 · '+p.run.status));
  if(last){
    box.append(el('p',{},last.text),el('small',{},'打算 · '+last.next));
    const log=el('details',{},el('summary',{},'灵契记忆 · '+p.journal.length));
    for(const e of [...p.journal].reverse()){
      log.append(el('small',{},e.date+' · '+(e.form==='human'?'人形':'原形')),el('p',{},e.text));
    }
    box.append(log);
  }
  if(p.form==='human' && ctx.onTalk) box.append(el('button',{class:'ghost',onclick:()=>{forceClose();ctx.onTalk(b);}},'与'+b.name+'交谈 · 推进一回合'));
  return box;
}
