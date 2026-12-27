import {el} from '../util/dom.js';
import {lives} from '../game/lives.js';
import {openModal} from './modal.js';

export function openLives(state){
  const {count,options,chosen,history}=lives(state);
  const body=el('div',{class:'form lives-book'},
    el('div',{class:'ending-banner'},el('div',{class:'ending-title'},'第 '+(count+1)+' 世 · '+state.name),
      chosen?'此生承「'+chosen.name+'」印 · '+chosen.effect:'初入红尘，尚无前世道印。'),
    el('p',{class:'muted'},'结局时按当时的经历解锁道印。点「再入轮回」可任选一枚带入新档，历世道印一直保留。'),
    ...options.map(o=>el('div',{class:'life-row'},
      el('b',{},o.name),el('div',{},o.goal,el('div',{class:'muted'},o.effect)),
      el('small',{},o.old?'已收录':o.met?'已达成':'待修成'))),
    el('h4',{},'百世谱 · 已历 '+count+' 世'),
    el('div',{class:'muted'},'历满 3、10、30、60、100 世，每过一关新生多得 10 灵石。谱中留存最近百世。'),
    ...history.map(h=>el('div',{class:'trial-summary'},'第 '+h.life+' 世 · '+h.name+' · '+h.ending,
      el('div',{class:'muted'},h.realm+' · '+h.age+' 岁 · 斗法 '+h.wins+' 胜'))));
  openModal({title:'百世长生',body,width:'540px'});
}
