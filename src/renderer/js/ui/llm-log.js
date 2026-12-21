import { el, clear, fmtDate } from '../util/dom.js';
import { getApi } from '../core/api.js';
import { openModal, forceClose, toast, confirmDialog } from './modal.js';

const ROLE_LABELS = { system: '系统提示词', user: '用户输入', assistant: '模型回复' };
const STATUS_LABELS = { ok: '成功', error: '失败', aborted: '已中止' };

function copyText(text) {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function logToText(log) {
  const head = `【${log.label}】${log.model || '未知模型'} · ${fmtDate(log.time)}`;
  const body = log.messages
    .map((message) => `\n=== ${ROLE_LABELS[message.role] || message.role} ===\n${message.content}`)
    .join('\n');
  return `${head}${body}`;
}

/** LLM 调用日志：查看每次请求实际发送的完整提示词与参数。 */
export async function openLlmLog({ onClose = null } = {}) {
  const api = getApi();
  const listBox = el('div', { class: 'llm-log-list' });
  const countText = el('span', { class: 'field-hint' }, '正在读取……');

  const renderEntry = (log) => {
    const messagesBox = el('div', { class: 'llm-log-messages hidden' });
    let expanded = false;
    const toggleBtn = el(
      'button',
      {
        class: 'ghost small',
        onclick: () => {
          expanded = !expanded;
          messagesBox.classList.toggle('hidden', !expanded);
          toggleBtn.textContent = expanded ? '收起提示词' : '展开提示词';
        }
      },
      '展开提示词'
    );
    for (const message of log.messages) {
      messagesBox.append(
        el(
          'div',
          { class: `llm-log-message role-${message.role}` },
          el('span', { class: 'llm-log-role' }, ROLE_LABELS[message.role] || message.role),
          el('pre', { class: 'llm-log-content' }, message.content)
        )
      );
    }
    const chars = log.messages.reduce((sum, message) => sum + message.content.length, 0);
    const usage = log.usage;
    const tokenText = usage
      ? `${usage.totalTokens.toLocaleString()} tokens（提示 ${usage.promptTokens.toLocaleString()} / 回复 ${usage.completionTokens.toLocaleString()}${usage.estimated ? '，估算' : ''}）`
      : '';
    const meta = [
      `${log.messages.length} 条消息`,
      `${chars} 字`,
      tokenText,
      log.model ? `温度 ${log.temperature}` : '',
      `${(log.durationMs / 1000).toFixed(1)} 秒`,
      log.replyChars ? `回复 ${log.replyChars} 字` : ''
    ]
      .filter(Boolean)
      .join(' · ');
    return el(
      'div',
      { class: 'llm-log-item' },
      el(
        'div',
        { class: 'llm-log-head' },
        el('span', { class: 'mini-tag' }, log.label),
        el('b', { class: 'llm-log-model' }, log.model || '未知模型'),
        el('span', { class: `llm-log-status ${log.status}` }, STATUS_LABELS[log.status] || log.status),
        el('span', { class: 'llm-log-time' }, fmtDate(log.time)),
        el(
          'div',
          { class: 'llm-log-actions' },
          el(
            'button',
            {
              class: 'ghost small',
              onclick: () => {
                const ok = copyText(logToText(log));
                toast(ok ? '已复制本次提示词' : '复制失败', ok ? 'success' : 'warn');
              }
            },
            '复制'
          ),
          toggleBtn
        )
      ),
      el('div', { class: 'llm-log-meta' }, meta),
      log.status === 'error' && log.error ? el('div', { class: 'llm-log-error' }, log.error) : null,
      messagesBox
    );
  };

  const renderList = (logs) => {
    clear(listBox);
    const totalTokens = logs.reduce((sum, log) => sum + (Number(log.usage?.totalTokens) || 0), 0);
    countText.textContent = logs.length
      ? `最近 ${logs.length} 次调用 · 合计约 ${totalTokens.toLocaleString()} tokens（最多保留 60 次，仅存本机）`
      : '还没有调用记录。';
    if (!logs.length) {
      listBox.append(
        el('div', { class: 'empty-hint' }, '发起一次叙事或生成行动选项后，这里会显示实际发送的完整提示词。')
      );
      return;
    }
    for (const log of logs) listBox.append(renderEntry(log));
  };

  const load = async () => {
    try {
      const result = await api.llm.logs();
      renderList(result?.logs || []);
    } catch (error) {
      countText.textContent = `日志读取失败：${error.message}`;
      clear(listBox);
    }
  };

  const refreshBtn = el('button', { class: 'ghost small', onclick: () => load() }, '刷新');

  const clearBtn = el(
    'button',
    {
      class: 'ghost small danger-text',
      onclick: async () => {
        const ok = await confirmDialog({
          title: '清空日志',
          message: '确定清空全部模型调用日志吗？此操作不可撤销。',
          okText: '清空',
          danger: true
        });
        if (!ok) return openLlmLog({ onClose });
        await api.llm.clearLogs();
        toast('日志已清空', 'success');
        return openLlmLog({ onClose });
      }
    },
    '清空'
  );

  openModal({
    title: '模型调用日志',
    body: el(
      'div',
      { class: 'form' },
      el(
        'p',
        { class: 'field-hint' },
        '记录每次调用大模型时发送的完整消息与参数（含系统规则、当前状态与用户输入），便于核对提示词实际内容。日志只保存在本机数据目录。'
      ),
      el('div', { class: 'inline-row llm-log-toolbar' }, countText, el('div', { class: 'llm-log-toolbar-actions' }, refreshBtn, clearBtn)),
      listBox
    ),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    ),
    width: '960px',
    onClose
  });

  await load();
}
