import {el} from '../util/dom.js';
import {ELEMENT_CHOICES} from '../game/legend.js';
import {foresee,legendTargets} from '../game/legend-actions.js';

export function legendControls(s,id,run){
  const p=s.player;
  const body=el('div',{class:'miracle-controls'});
  const button=(label,onclick)=>el('button',{type:'button',class:'ghost small',onclick},label);
  if(id==='element_body') body.append('本命元素 · '+ELEMENT_CHOICES[p.immuneElement]);
  else if(id==='phoenix_line') body.append(p.phoenixSpent?'涅槃已用尽':'涅槃尚余一次');
  else if(id==='long_blood'||id==='spirit_link'){
    if(id==='spirit_link') body.append('同心灵镜 · 灵契 '+(p.relicBonds?.heart_mirror?.level||0)+'/5 ');
    body.append('寿元 '+p.lifespan+' 年 · 情欲 '+p.desire);
  }else if(id==='cause_sight'){
    const input=el('input',{class:'input',placeholder:'如「调息」「闭关三日」',maxlength:80,'aria-label':'欲推演的行动'});
    const output=el('small',{'aria-live':'polite'});
    body.append(input,button('推演',()=>{output.textContent=foresee(s,input.value);}),output);
  }else if(id==='dream_walker'||id==='charm_body'){
    const dream=id==='dream_walker';
    const targets=legendTargets(s,id);
    if(!targets.length) return el('small',{},dream?'尚未结识他人。':'附近暂无可参修之人。');
    const select=el('select',{'aria-label':dream?'入梦对象':'同地修士'},...targets.map(n=>el('option',{value:n.name},n.name)));
    const choices=dream?[['read','入梦探秘'],['haunt','种下心魔']]:[['share','共同参修'],['drain','汲取修为（好感 −15）']];
    body.append(select,...choices.map(([a,label])=>button(label,()=>run(id,a,select.value))));
  }else return null;
  return body;
}
