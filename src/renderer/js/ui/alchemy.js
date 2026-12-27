import { el } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { grades, methods, effects, formula, registerFormula } from '../game/alchemy.js';
import { touch } from '../game/state.js';

const note = text => el('div',{class:'atelier-note'},text);
const row = (...nodes) => el('div',{class:'atelier-row'},...nodes);
function choice(title, options, value, change) {
  const select = el('select',{class:'input','aria-label':title,onchange:e=>change(e.target.value)},
    Object.entries(options).map(([key,label])=>el('option',{value:key,selected:key===String(value)},label)));
  return row(el('span',{},title),select);
}

function editor(state,selection,show,changed) {
  const draft = selection.draft ??= {name:'',main:'spirit_herb',type:'heal',lore:''};
  const preview = formula(state,draft);
  const name = el('input',{class:'input',placeholder:'丹名 · 2 至 10 字',maxlength:10,value:draft.name,
    oninput:e=>draft.name=e.target.value});
  const lore = el('input',{class:'input',placeholder:'丹诀或意象（可选）',maxlength:60,value:draft.lore,
    oninput:e=>draft.lore=e.target.value});
  const status = note('可直接收录，或用已配置的模型拟名写诀。');
  const ai = el('button',{class:'ghost',onclick:async()=>{
    ai.disabled=true;
    status.textContent='推演丹诀中…';
    try {
      const prompt = '为修仙游戏拟一个丹名和一句炼制口诀。只返回两行纯文本，首行2至10个汉字丹名，次行不超过40字，不要数值。'+
        '主药'+(draft.main==='beast_core'?'一阶妖丹':'凝露草')+'，功效'+effects[draft.type]+'。意象：'+draft.name+' '+draft.lore;
      const res = await getApi().llm.chat(uid('dan'),[{role:'user',content:prompt}],{route:'alchemy',maxTokens:256,temperature:.8});
      if (!ai.isConnected) return;
      const [title,verse] = (res.text||'').trim().split(/\n+/);
      if (!res.ok || !/^[\u3400-\u9fff]{2,10}$/.test(title.trim()) || !verse) throw Error();
      draft.name=name.value=title.trim();
      draft.lore=lore.value=verse.trim().slice(0,60);
      status.textContent='已拟好，可修改后收录。';
    } catch {status.textContent='未得到可用丹诀，可手动填写或重试。';}
    finally {ai.disabled=false;}
  }},'AI 推演');
  return el('div',{class:'atelier-card'},
    choice('主药',{spirit_herb:'凝露草 ×3 · 妖丹 ×1',beast_core:'妖丹 ×2 · 凝露草 ×1'},draft.main,v=>{draft.main=v;show();}),
    choice('功效',effects,draft.type,v=>{draft.type=v;show();}),
    note('凡品 · '+preview.desc.split('。')[0]+' · 每炉 '+preview.stones+' 灵石'),name,lore,status,
    row(ai,el('button',{class:'primary',onclick:()=>{
      const result=registerFormula(state,draft);
      if (!result.ok) {status.textContent=result.message;return;}
      Object.assign(selection,{draft:null,edit:false,manual:null,times:1,result:result.message,filter:'全部'});
      touch(state);
      changed();
    }},'收录丹方')));
}

export function danRoom(state,selection,show,changed) {
  const m = selection.manual;
  const controls = el('div',{class:'dan-room'},
    row(el('strong',{},'丹道通玄'),note('丹毒 '+(state.player.pillToxicity||0)+' / 100')),
    row(...['自动开炉','手动控火','自创丹方'].map((title,i)=>el('button',{
      class:'ghost '+((selection.edit?2:m?1:0)===i?'selected':''),
      onclick:()=>{
        selection.edit=i===2;
        if (i!==2) selection.manual=i===1?m||{main:0,refine:0,fire:0,finish:0}:null;
        selection.result='';
        show();
      }
    },title))));
  if (selection.edit) controls.append(editor(state,selection,show,changed));
  else if (m) {
    for (const [key,[label,...options]] of Object.entries(methods)) {
      controls.append(choice(label,options,m[key],v=>{m[key]=Number(v);show();}));
    }
    controls.append(note('每炉额外投药 1 份。草稳丹性，妖丹提品。武火与冲品易出下品，灵火冲品可现丹云。'));
  }
  controls.append(el('details',{},el('summary',{},'品阶、丹毒与耐药'),
    ...Object.values(grades).map(([label,k,tox])=>note(label+' · 药效 '+Math.round(k*100)+'% · 丹毒 +'+tox)),
    note('上品多得 1 枚，极品及以上多得 2 枚。丹毒最多削弱含毒丹药一半药效。每服同方耐药 +5%，上限 25%。每日丹毒和耐药各减 5，调息另减 8 点丹毒。清毒丹不产生丹毒与耐药。')));
  return controls;
}
