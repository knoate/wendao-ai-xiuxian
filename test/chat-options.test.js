import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareChat, chatPayload, extras} from '../src/shared/chat-options.js';
import {streamChat} from '../src/main/llm.js';

const cfg={baseURL:'https://api.deepseek.com/beta',model:'model-a',apiKey:'fake'};
const messages=[{role:'system',content:'规则'},{role:'user',content:'问题'},{role:'assistant',content:'开头'}];
const request=(advanced,opts={},config={})=>prepareChat({getApiConfig:()=>({...cfg,...config,advanced})},messages,opts);

test('高级参数保留零值、空值与原始消息，兼容预填充和 DeepSeek 思考开关',async()=>{
 const first=chatPayload(await request({effort:'none',prefill:'beta',userSystem:true,json:true,outputLimit:65536},{temperature:0,maxTokens:10},{topP:0}));
 assert.equal(first.temperature,0);
 assert.equal(first.top_p,0);
 assert.equal(first.max_tokens,65536);
 assert.equal(first.thinking.type,'disabled');
 assert.equal(first.reasoning_effort,undefined);
 assert.equal(first.messages[0].role,'user');
 assert.ok(first.messages.at(-1).prefix);
 assert.deepEqual(first.response_format,{type:'json_object'});
 const second=chatPayload(await request({effort:'none',prefill:'user',stream:false},{},{topP:null,baseURL:'https://other.invalid'}));
 assert.equal(second.reasoning_effort,'none');
 assert.ok(!('top_p' in second)&&!('stream_options' in second));
 assert.equal(second.messages.at(-1).role,'user');
 assert.match(second.messages.at(-1).content,/问题.*开头/s);
 assert.equal(messages[0].role,'system');
 assert.equal(messages[1].content,'问题');
 assert.equal(messages.at(-1).prefix,undefined);
 await assert.rejects(request({prefill:'beta'},{},{baseURL:'https://other.invalid/beta'}),/DeepSeek/);
});
test('输入和频率限制只使用指定备用接口，跨用途并发共享配额',async()=>{
 const main={...cfg,channel:'rpm-test',advanced:{rpm:1,backup:'other',headers:{'X-Main':'a'}}};
 const store={getApiConfig:id=>id==='profile:other'?{...cfg,model:'other',apiKey:'other-key'}:main};
 const calls=await Promise.all(['opening','map'].map(route=>prepareChat(store,messages,{route})));
 assert.deepEqual(calls.map(x=>x.model),['model-a','other']);
 assert.deepEqual(calls[1].headers,{});
 assert.equal(calls[1].apiKey,'other-key');
 main.advanced.inputLimit=1;
 assert.equal((await prepareChat(store,messages)).model,'other');
 await assert.rejects(prepareChat(store,messages,{testOnly:true}),/超过接口上限/);
});
test('自定义参数防止覆盖关键字段或注入换行，桌面端流式不兼容回退普通请求',async t=>{
 for(const obj of ['[]','{','{"messages":[]}','{"stream":false}']) assert.throws(()=>extras(obj));
 for(const obj of [{Authorization:'bad'},{x:'a\nb'},{test:1}]) assert.throws(()=>extras(obj,true));
 const orig=globalThis.fetch,requests=[];
 t.after(()=>{globalThis.fetch=orig;});
 globalThis.fetch=async(url,options)=>{
   requests.push({headers:options.headers,body:JSON.parse(options.body)});
   if(requests.length<3) return new Response('',{status:400});
   return Response.json({choices:[{message:{content:'好'}}]});
 };
 const result=await streamChat(await request({headers:{'X-Client':'game'},body:{seed:123},effort:'high'}));
 assert.equal(result.text,'好');
 assert.deepEqual(requests.map(r=>r.body.stream),[true,true,false]);
 assert.equal(requests[2].headers['X-Client'],'game');
 assert.equal(requests[2].body.seed,123);
 assert.equal(requests[2].body.reasoning_effort,'high');
});
