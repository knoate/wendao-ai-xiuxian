import {el} from '../util/dom.js';
import {extras} from '../../../shared/chat-options.js';

export function chatOptions(settings,topP,baseURL,testVision){
  const fields={};
  const hint=text=>el('small',{class:'field-hint'},text);
  const field=(key,label,node,help)=> {
    fields[key]=node;
    node.id='api-'+key;
    return el('label',{class:'field'},el('span',{},label),node,help&&hint(help));
  };
  const number=(key,label,help)=>field(key,label,el('input',{class:'input',type:'number',min:1,step:1,max:2147483647,placeholder:'留空沿用默认值'}),help);
  const select=(key,label,options,help)=>field(key,label,el('select',{class:'input'},...options.map(([value,text])=>el('option',{value},text))),help);
  const toggle=(key,label,help)=>{
    const input=fields[key]=el('input',{type:'checkbox',id:'api-'+key});
    return el('div',{},el('label',{class:'checkbox-field'},input,label),hint(help));
  };
  const editor=(key,label,example)=>field(key,label,el('textarea',{class:'input',rows:3,maxlength:8192,spellcheck:false,placeholder:example}));
  const status=el('small',{class:'field-hint','aria-live':'polite'},'尚未测试看图能力');
  const vision=el('button',{class:'ghost small',type:'button',onclick:async()=>{
    vision.disabled=true;
    status.textContent='正在测试…';
    try{status.textContent=await testVision();}
    catch{status.textContent='测试失败，请检查接口设置。';}
    finally{vision.disabled=false;}
  }},'保存并测试看图');
  const custom=el('details',{class:'model-routes'},el('summary',{},'自定义请求参数'),
    hint('只填写额外的 JSON 字段。参数明文保存在本机，请勿填写密钥或密码。'),
    editor('body','Body','{"frequency_penalty": 0.2}'),editor('headers','Header','{"X-Client": "wendao"}'));
  const node=el('details',{class:'model-routes api-options'},el('summary',{},'高级参数'),
    el('div',{class:'inline-row'},vision,status),
    hint('仅发送随机生成的数字图片到当前正文接口。'),
    el('label',{class:'field'},'Top-p',topP,hint('范围 0 到 1，留空不发送。')),
    select('effort','推理强度',[['','接口默认'],['none','关闭'],['minimal','最低 · minimal'],['low','低 · low'],['medium','中 · medium'],['high','高 · high'],['xhigh','极高 · xhigh'],['max','最高 · max']],'关闭时 DeepSeek 官方接口禁用思考，其他接口使用 none。请按模型支持范围选择。'),
    number('inputLimit','最大输入 tokens','按消息估算，超限尝试备用接口。留空不限。'),
    number('outputLimit','最大输出 tokens','手动填写将覆盖该接口各功能的默认输出长度。'),
    number('rpm','RPM 上限','同一接口在最近 60 秒内可发送的请求数。留空不限。'),
    select('backup','备用接口',[['','不启用']],'仅在输入超限或频率满额时转发给所选方案，使用它自己的模型、密钥和参数。'),
    toggle('stream','优先使用流式传输','不兼容时尝试普通请求。关闭后等待完整回复。'),
    toggle('json','JSON mode','请求 json_object。仅用于要求 JSON 的任务，正文可能无法正常显示。'),
    toggle('userSystem','System 消息改为 User','仅在接口不支持 system 角色时开启。'),
    select('prefill','Assistant 预填充',[['','保留原消息'],['user','不支持 assistant prefill · 转为用户提示'],['beta','DeepSeek 前缀续写 beta']],'前缀续写仅用于 https://api.deepseek.com/beta。'),
    custom);
  let backup='';
  function load(a={}){
    backup=a.backup||'';
    for(const [key,input] of Object.entries(fields)){
      if(input.type==='checkbox') input.checked=a[key]??(key==='stream');
      else if(input.tagName==='TEXTAREA') input.value=Object.keys(a[key]||{}).length?JSON.stringify(a[key],null,2):'';
      else input.value=a[key]??'';
    }
  }
  load(settings.gen?.advanced);
  fields.backup.onchange=()=>{backup=fields.backup.value;};
  function profiles(list){
    fields.backup.replaceChildren(el('option',{value:''},'不启用'),...list.map(p=>el('option',{value:p.id,disabled:!p.hasKey},p.name)));
    fields.backup.value=backup;
  }
  function read(){
    const a={};
    if(topP.validity.badInput || topP.value!=='' && !(+topP.value>=0 && +topP.value<=1)) throw Error('Top-p 须在 0 到 1 之间');
    for(const [key,input] of Object.entries(fields)){
      if(input.type==='checkbox') a[key]=input.checked;
      else if(input.type==='number'){
        if(!input.validity.valid) throw Error('输入、输出和 RPM 上限请填写正整数或留空');
        if(input.value) a[key]=Number(input.value);
      }else if(input.tagName==='TEXTAREA'){
        try{a[key]=extras(input.value,key==='headers');}catch(e){custom.open=true;throw e;}
      }else a[key]=input.value;
    }
    if(a.prefill==='beta'&&!/^https:\/\/api\.deepseek\.com\/beta(?:\/chat\/completions)?\/?$/i.test(baseURL.value.trim()))
      throw Error('前缀续写需要 DeepSeek 官方 /beta 地址');
    return a;
  }
  return {node,profiles,load,read};
}

export function visionProbe(){
  const canvas=document.createElement('canvas');
  canvas.width=300;
  canvas.height=130;
  const ctx=canvas.getContext('2d');
  const code=String(1000+Math.floor(Math.random()*9000));
  ctx.fillStyle='white';
  ctx.fillRect(0,0,300,130);
  ctx.fillStyle='black';
  ctx.font='bold 86px monospace';
  ctx.fillText(code,45,95);
  return {code,messages:[{role:'user',content:[{type:'text',text:'读出图片中的四位数字，只返回 JSON 对象，字段为 code。'},
    {type:'image_url',image_url:{url:canvas.toDataURL()}}]}]};
}
