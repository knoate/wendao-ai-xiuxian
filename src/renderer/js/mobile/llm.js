import {prepareChat,chatPayload} from '../../../shared/chat-options.js';
import {
  llmCallLabel,
  estimateMessagesTokens,
  estimateTokens,
  mergeLlmLog,
  normalizeLlmLogList,
  LLM_LOG_LIMIT
} from '../../../shared/llm-log-core.js';
import { getWendao } from './http.js';

const LOG_PATH = 'llm-logs.json';

/**
 * 手机端模型调用：流式增量由 Android 插件通过 llmDelta 事件推送，
 * 日志沿用桌面端结构，界面无需改动。
 */
export function createLlm({ store, fs }) {
  const listeners = new Set();
  let listenerBound = false;

  async function bindListener() {
    if (listenerBound) return;
    const plugin = getWendao();
    if (!plugin?.addListener) return;
    listenerBound = true;
    await plugin.addListener('llmDelta', (event) => {
      if (!event?.text) return;
      for (const callback of listeners) {
        try {
          callback({ reqId: event.reqId, text: event.text });
        } catch {
          /* 单个订阅异常不影响其它订阅 */
        }
      }
    });
  }

  async function readLogs() {
    try {
      const text = await fs.readText(LOG_PATH);
      if (!text) return [];
      return normalizeLlmLogList(JSON.parse(text));
    } catch {
      return [];
    }
  }

  async function writeLogs(list) {
    await fs.writeText(LOG_PATH, JSON.stringify(list, null, 2));
  }

  // 三路演化可能同时完成，依次写入以免同一份旧日志覆盖其他请求。
  let logWrites=Promise.resolve();
  function appendLog(entry) {
    logWrites=logWrites.then(async()=>{
      await writeLogs(mergeLlmLog(entry, await readLogs(), LLM_LOG_LIMIT));
    }).catch(()=>{ /* 日志写入失败不影响对话 */ });
    return logWrites;
  }

  async function chat(reqId, messages, opts = {}) {
    const route = opts.route || 'narrative';
    let cfg;
    try { cfg=await prepareChat(store,messages,opts); }
    catch(error){return {ok:false,error:error.message};}
    const {model,temperature,topP,maxTokens}=cfg;
    messages=cfg.messages;
    const startedAt = Date.now();
    let status = 'ok';
    let errorText = '';
    let replyText = '';

    await bindListener();
    try {
      const payload=chatPayload(cfg);
      const send=()=>getWendao().chat({reqId,baseURL:cfg.baseURL,apiKey:cfg.apiKey,model,messages,
        temperature,topP:topP??1,maxTokens,payload,headers:cfg.headers});
      let result=await send();
      if(payload.stream && result?.incompatible && cfg.retry()){
        delete payload.stream_options;
        result=await send();
        if(result?.incompatible && cfg.retry()){
          payload.stream=false;
          result=await send();
        }
      }
      if (!result?.ok) {
        status = result?.aborted ? 'aborted' : 'error';
        errorText = result?.error || '模型请求失败';
        return { ok: false, aborted: Boolean(result?.aborted), error: errorText };
      }
      replyText = String(result.text || '');
      return { ok: true, text: replyText };
    } catch (error) {
      status = 'error';
      errorText = error?.message || String(error);
      return { ok: false, error: errorText };
    } finally {
      await appendLog({
        id: reqId,
        time: new Date().toISOString(),
        label: llmCallLabel(reqId, route),
        route,
        model,
        temperature,
        topP,
        maxTokens,
        messages,
        status,
        error: errorText,
        durationMs: Date.now() - startedAt,
        replyChars: replyText.length,
        usage: {
          promptTokens: estimateMessagesTokens(messages),
          completionTokens: estimateTokens(replyText),
          totalTokens: estimateMessagesTokens(messages) + estimateTokens(replyText),
          estimated: true
        }
      });
    }
  }

  async function abort(reqId) {
    try {
      await getWendao().abortChat({ reqId });
    } catch {
      /* 无进行中的请求时忽略 */
    }
    return true;
  }

  function onDelta(callback) {
    listeners.add(callback);
    void bindListener();
    return () => listeners.delete(callback);
  }

  return {
    chat,
    abort,
    onDelta,
    logs: async () => ({ ok: true, logs: await readLogs() }),
    clearLogs: async () => {
      await logWrites;
      await fs.remove(LOG_PATH);
      return { ok: true, logs: [] };
    }
  };
}
