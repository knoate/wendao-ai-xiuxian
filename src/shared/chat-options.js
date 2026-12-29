import {estimateTokens} from './llm-log-core.js';

const reserved=/^(?:__proto__|constructor|prototype|model|messages|stream|stream_options|max_tokens|top_p|temperature|api_key)$/i;
const forbidden=/^(?:authorization|cookie|host|content-length|content-type|transfer-encoding|connection|proxy-authorization|__proto__|constructor|prototype)$/i;
export function extras(value,header=false){
  const label=header?'Header':'Body';
  let data=value??{};
  if(typeof data==='string'){
    try{data=JSON.parse(data.trim()||'{}');}catch{throw Error(label+' 需要合法 JSON');}
  }
  if(!data||Array.isArray(data)||typeof data!=='object') throw Error(label+' 必须为 JSON 对象');
  for(const [key,v] of Object.entries(data)){
    if(header){
      if(!/^[A-Za-z0-9_-]+$/.test(key)||forbidden.test(key)||typeof v!=='string'||/[\r\n]/.test(v))
        throw Error('请求头名称或值无效，不能覆盖认证和传输字段');
    }else if(reserved.test(key)) throw Error('Body 不能覆盖 '+key);
  }
  return data;
}

function adapt(messages,a){
  const list=messages.map(m=>a.userSystem&&m.role==='system'?{...m,role:'user'}:{...m});
  const tail=list.at(-1);
  if(tail?.role==='assistant'){
    if(a.prefill==='beta') tail.prefix=true;
    if(a.prefill==='user'){
      list.pop();
      const text='请从以下前缀继续生成：\n'+tail.content;
      const user=list.at(-1);
      if(user?.role==='user' && typeof user.content==='string') user.content+='\n'+text;
      else list.push({role:'user',content:text});
    }
  }
  return list;
}

const windows=new Map();
function reserve(id,rpm){
  if(!rpm) return true;
  const now=Date.now();
  const times=(windows.get(id)||[]).filter(t=>now-t<60000);
  if(times.length>=rpm) return false;
  times.push(now);
  windows.set(id,times);
  return true;
}

export async function prepareChat(store,messages,opts={}){
  let cfg=await store.getApiConfig(opts.route||'narrative');
  for(let pass=0;pass<2;pass++){
    if(cfg.error||!cfg.apiKey) throw Error(cfg.error||'尚未配置 API Key，请先在设置中填写。');
    const a=cfg.advanced||{};
    const model=(!pass && opts.model)||cfg.model;
    const input=adapt(messages,a);
    const endpoint=new URL(cfg.baseURL);
    const official=endpoint.origin==='https://api.deepseek.com';
    if(a.prefill==='beta' && (!official||!/^\/beta(?:\/chat\/completions)?\/?$/.test(endpoint.pathname)))
      throw Error('前缀续写需要 DeepSeek 官方 /beta 地址');
    const body={...extras(a.body)};
    if(a.json && !input.some(m=>/json/i.test(JSON.stringify(m.content)))){
      input.unshift({role:a.userSystem?'user':'system',content:'请仅返回合法的 JSON 对象。'});
    }
    const headers=extras(a.headers,true);
    if(a.json) body.response_format={type:'json_object'};
    if(a.effort){
      if(official) body.thinking={type:a.effort==='none'?'disabled':'enabled'};
      if(!official || a.effort!=='none') body.reasoning_effort=a.effort;
    }
    const size=input.reduce((n,m)=>n+4+estimateTokens(typeof m.content==='string'?m.content:JSON.stringify(m.content)||''),3);
    const id=cfg.channel||cfg.baseURL;
    const retry=()=>reserve(id,a.rpm);
    const error=a.inputLimit && size>a.inputLimit?'预计输入 '+size+' tokens，超过接口上限':!retry()?'接口已达到每分钟请求上限':'';
    if(!error) return {...cfg,model,messages:input,body,headers,retry,
      temperature:opts.temperature??cfg.temperature??0.9,
      topP:cfg.topP===null?null:cfg.advanced ? (cfg.topP??opts.topP??1) : (opts.topP??cfg.topP??1),
      maxTokens:a.outputLimit??opts.maxTokens??cfg.maxTokens??1200,stream:opts.stream??a.stream??true};
    if(pass||!a.backup||a.backup===cfg.channel||opts.testOnly) throw Error(error);
    cfg=await store.getApiConfig('profile:'+a.backup);
  }
}

export function chatPayload({model,messages,body,temperature,topP,maxTokens,stream}){
  return {...body,model,messages,temperature,...(topP==null?{}:{top_p:topP}),max_tokens:maxTokens,
    stream,...(stream?{stream_options:{include_usage:true}}:{})};
}
