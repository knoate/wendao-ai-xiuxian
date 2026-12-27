import { el } from '../util/dom.js';
import { modelTasks, normalizeRoutes } from '../../../shared/model-routes.js';

export function routeEditor({settings, isAndroid, model, summaryModel, baseURL, summaryBase}){
  const tasks=modelTasks.filter(t=>isAndroid || t.id!=='mobileTags');
  const rows=[];
  let profiles=[];
  const saved=normalizeRoutes(settings.modelRoutes);
  const hint=text=>el('p',{class:'field-hint'},text);
  const select=label=>el('select',{class:'input','aria-label':label});
  const option=(value,title,disabled=false)=>el('option',{value,disabled},title);
  const modelField=label=>el('input',{class:'input','aria-label':label+'模型名',type:'text',maxLength:200,
    autocomplete:'off',placeholder:'沿用接口模型',list:'model-options'});
  const count=el('span',{class:'mini-tag'});
  const status=el('small',{class:'field-hint','aria-live':'polite'});
  const batchSource=select('轻量任务接口');
  const batchModel=modelField('轻量任务');
  batchSource.id='light-source';
  batchModel.id='light-model';
  const testRoute=select('保存并测试的功能');
  testRoute.id='model-test-route';
  testRoute.append(option('narrative','正文叙事'),...tasks.map(t=>option(t.id,t.label)));

  function fillSources(field,value,base){
    field.replaceChildren();
    if(base) field.append(option('','默认 · '+(base==='summary'?'摘要':'正文')));
    field.append(option('narrative','正文接口'),option('summary','摘要接口'));
    for(const p of profiles) field.append(option('profile:'+p.id,'方案 · '+p.name+(p.hasKey?'':'（缺密钥）'),!p.hasKey));
    if(value && !Array.from(field.options).some(o=>o.value===value)) field.append(option(value,'方案已失效，请重选'));
    field.value=value;
  }

  function refresh(){
    let n=0;
    for(const {task,source,input,preview} of rows){
      const selected=source.value||task.base;
      const profile=profiles.find(p=>'profile:'+p.id===selected);
      const missing=selected.startsWith('profile:') && !profile?.hasKey;
      const fallback=selected==='summary' ? summaryModel.value.trim()||model.value.trim() :
        selected==='narrative'?model.value.trim():profile?.model;
      const url=selected==='summary' ? summaryBase.value.trim()||baseURL.value.trim() :
        selected==='narrative'?baseURL.value.trim():profile?.baseURL;
      input.placeholder=fallback||'沿用接口模型';
      input.setAttribute('list',selected==='narrative'?'model-options':'');
      preview.textContent=missing?'接口方案失效，调用将暂停':(input.value.trim()||fallback||'未设模型')+' · '+(url||'未设地址');
      preview.classList.toggle('error',missing);
      if(source.value||input.value.trim()) n++;
    }
    count.textContent=n?'已自定义 '+n+' 项':'沿用默认';
  }

  function applyBatch(){
    let changed=0;
    for(const {task,source,input} of rows){
      if(!task.light || source.value || input.value.trim()) continue;
      source.value=batchSource.value;
      input.value=batchModel.value.trim();
      changed++;
    }
    status.textContent=changed?'已填入 '+changed+' 项，保存后生效。':'轻量任务均已单独设置。';
    refresh();
  }

  const table=el('div',{class:'route-table'});
  for(const task of tasks){
    const source=select(task.label+'接口');
    const input=modelField(task.label);
    const preview=el('small',{class:'field-hint'});
    source.id='route-'+task.id;
    input.id='route-model-'+task.id;
    source.onchange=refresh;
    input.oninput=refresh;
    rows.push({source,input,task,preview});
    table.append(el('div',{class:'route-row'},
      el('label',{for:source.id},task.label,task.light?el('small',{},'轻量'):null),
      source,input,preview));
  }
  for(const field of [model,summaryModel,baseURL,summaryBase]) field.addEventListener('input',refresh);

  function setProfiles(list,reset=false){
    profiles=list||[];
    fillSources(batchSource,batchSource.value||'summary');
    for(const {task,source,input} of rows){
      const entry=saved[task.id];
      fillSources(source,reset?entry?.source||'':source.value,task.base);
      if(reset) input.value=entry?.model||'';
    }
    refresh();
  }
  setProfiles([],true);
  const root=el('details',{class:'model-routes',id:'model-routes'},
    el('summary',{},'按功能分配模型 ',count),
    hint('正文继续使用上方叙事模型。每项可以单独选择接口，模型名留空时沿用该接口的模型。不同服务商请先在下方保存带密钥的接口方案。'),
    el('strong',{},'批量设置轻量任务'),
    hint('只填写标为轻量且仍用默认配置的项目。摘要接口留空时沿用正文接口，可直接填写同一服务商的小模型名。'),
    el('div',{class:'route-batch'},batchSource,batchModel,el('button',{type:'button',class:'ghost small',id:'apply-light',onclick:applyBatch},'填入轻量任务')),
    status,
    hint('角色、地图、物品仅在开启分阶段演化后单独请求。行动选项只影响单独生成或换一批，正文内的选项仍随正文生成。配图设置只影响文字规划与翻译。'),
    table,
    el('button',{type:'button',class:'ghost small',onclick:()=>{
      for(const r of rows){r.source.value='';r.input.value='';}
      status.textContent='已恢复默认分配，保存后生效。';
      refresh();
    }},'恢复默认分配'),
    el('label',{class:'field'},'底部「保存并测试」的测试对象',testRoute),
    hint('每次仅测试所选功能，会发送一次简短请求。测试对象不会改变正文模型。'));
  root.ontoggle=refresh;
  function collect(){
    const result={...saved};
    for(const r of rows) result[r.task.id]={source:r.source.value,model:r.input.value};
    return normalizeRoutes(result);
  }
  return {root,setProfiles,collect,refresh,testRoute};
}
