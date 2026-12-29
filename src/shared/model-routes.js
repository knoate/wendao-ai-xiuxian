// 两端共用的用途表。未指定时保留各功能原来的接口及生成参数。
export const modelTasks = [
  ['systemQuest','系统任务','narrative'],
  ['opening','身世推演','narrative'],
  ['action','行动润色与重写','narrative',true],
  ['choices','行动选项','narrative',true],
  ['battle','战斗叙事','narrative'],
  ['character','角色演化','summary'],
  ['map','地图更新','summary'],
  ['items','物品演化','summary'],
  ['skill','技能推演','narrative'],
  ['alchemy','炼丹描述','narrative',true],
  ['spirit','器灵对话','narrative',true],
  ['npc','人物近况','summary',true],
  ['news','世界动态','summary',true],
  ['digest','前情提要','summary',true],
  ['supplement','状态补全','summary'],
  ['repair','状态修正','summary'],
  ['audit','状态审查','summary'],
  ['scene','配图规划','summary',true],
  ['translate','配图提示词翻译','summary',true],
  ['mobileTags','手机生图标签补译','narrative',true]
].map(([id,label,base,light=false])=>({id,label,base,light}));

const tasks = new Map(modelTasks.map(task=>[task.id,task]));
export const taskLabel = route => tasks.get(route)?.label;

// 配置只存来源和模型名，接口地址与密钥由原有的方案管理负责。
export function normalizeRoutes(input) {
  const routes={};
  for (const {id} of modelTasks) {
    const entry=input?.[id];
    if (!entry || typeof entry!=='object') continue;
    const source=typeof entry.source==='string' && /^(narrative|summary|profile:[\w-]{1,100})$/.test(entry.source)
      ? entry.source : '';
    const model=typeof entry.model==='string'?entry.model.trim().slice(0,200):'';
    if (source || model) routes[id]={source,model};
  }
  return routes;
}

export function modelRoute(routes,route) {
  if(/^profile:[\w-]{1,100}$/.test(route)) return {source:route,model:''};
  const task=tasks.get(route);
  if(!task) return {source:route==='summary'?'summary':'narrative',model:''};
  const entry=normalizeRoutes(routes)[route];
  return {source:entry?.source||task.base,model:entry?.model||''};
}

export function configuredFor(settings,route) {
  const {source}=modelRoute(settings?.modelRoutes,route);
  if(source.startsWith('profile:')) return true; // 方案密钥由本机存储层核验
  return Boolean(settings?.hasKey || (source==='summary' && settings?.summary?.hasKey));
}

export function profileConfig(profile,apiKey,override) {
  if(!profile?.api?.baseURL || !apiKey || !(override||profile.api.model))
    return {error:'指定的接口方案不存在或没有可用密钥，请在设置中重新选择该功能的模型。'};
  return {baseURL:profile.api.baseURL,model:override||profile.api.model,apiKey,
    advanced:profile.gen?.advanced,channel:profile.id,temperature:profile.gen?.temperature,topP:profile.gen?.topP,maxTokens:profile.gen?.maxTokens};
}
