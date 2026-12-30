import { el, clear, paragraphHtml } from '../util/dom.js';
import { isListLikeBlock, stripIllustrationMarkers } from '../game/illustration.js';
import { parseNarrative } from '../util/dialogue.js';
import { getState } from '../core/state.js';

const AVATAR_COLORS = ['#5f8a72', '#b0763f', '#7a6aa8', '#4f7f9e', '#a45f5f', '#8a8a4f', '#5b7f8a'];

let container = null;
let streamEl = null;
let streamBuffer = '';
let choicesEl = null;

function narrativeNames() {
  try {
    const state = getState();
    return [
      state?.name,
      ...(state?.npcs || []).map((npc) => npc?.name),
      ...(state?.beasts || []).map((beast) => beast?.name)
    ].filter(Boolean);
  } catch {
    return [];
  }
}

/** 角色档案：附带性别与是否兽宠，供说话人归属判断使用。 */
function narrativeCharacters() {
  try {
    const state = getState();
    return [
      ...(state?.npcs || []).map((npc) => ({
        name: npc?.name,
        kind: 'npc',
        gender: npc?.gender
      })),
      ...(state?.beasts || []).map((beast) => ({
        name: beast?.name,
        kind: 'beast'
      }))
    ].filter((item) => item.name);
  } catch {
    return [];
  }
}

function avatarColor(name) {
  let hash = 0;
  for (const char of String(name || '')) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function avatarInitial(name) {
  const chars = [...String(name || '').trim()];
  return chars.length ? chars[0] : '？';
}

function createDialogueCard(segment) {
  return el(
    'div',
    { class: 'dialogue-card' },
    el(
      'div',
      { class: 'dialogue-avatar', style: `--avatar-color:${avatarColor(segment.name)}` },
      avatarInitial(segment.name)
    ),
    el(
      'div',
      { class: 'dialogue-main' },
      el(
        'div',
        { class: 'dialogue-head' },
        el('span', { class: 'dialogue-name' }, segment.name),
        segment.tag ? el('span', { class: 'dialogue-tag' }, segment.tag) : null
      ),
      el('div', { class: 'dialogue-bubble', html: paragraphHtml(segment.text) })
    )
  );
}

/** 将叙事文本渲染为「旁白 + 角色对话卡片」，返回是否包含对话卡片。 */
function renderNarrativeContent(body, text) {
  const segments = parseNarrative(text, {
    names: narrativeNames(),
    characters: narrativeCharacters(),
    playerName: getState()?.name || ''
  });
  const hasDialogue = segments.some((segment) => segment.type === 'dialogue');
  body.replaceChildren();
  for (const segment of segments) {
    if (segment.type === 'dialogue') {
      body.append(createDialogueCard(segment));
    } else {
      body.append(el('div', { class: 'narrative-text', html: paragraphHtml(segment.text) }));
    }
  }
  return hasDialogue;
}

export function initNarrative(node) {
  container = node;
}

export function clearNarrative() {
  if (!container) return;
  clear(container);
  streamEl = null;
  streamBuffer = '';
  choicesEl = null;
}

export function renderNarrative(messages) {
  clearNarrative();
  for (const message of messages || []) {
    if (message.role === 'assistant') appendBubble('assistant', message.content);
    else if (message.role === 'user') appendBubble('user', message.content);
  }
  scrollToBottom(true);
}

export function appendBubble(role, text) {
  if (!container) return null;
  const isUser = role === 'user';
  if (isUser) {
    const bubble = el(
      'div',
      { class: 'bubble user' },
      el('div', { class: 'bubble-role' }, '你'),
      el('div', { class: 'bubble-body', html: paragraphHtml(text) })
    );
    container.append(bubble);
    scrollToBottom();
    return bubble;
  }
  const bubble = el(
    'div',
    { class: 'bubble assistant' },
    el('div', { class: 'bubble-role' }, '说书人'),
    el('div', { class: 'bubble-body' })
  );
  const hasDialogue = renderNarrativeContent(bubble.querySelector('.bubble-body'), text);
  bubble.classList.toggle('with-dialogue', hasDialogue);
  container.append(bubble);
  scrollToBottom();
  return bubble;
}

export function appendActionReceipt(text){
  if(!container) return;
  container.append(el('details',{class:'action-receipt'},el('summary',{},'查看行动详情'),el('div',{},text)));
  scrollToBottom();
}

export function appendSystem(text, kind = 'info') {
  if (!container) return null;
  const node = el('div', { class: `system-line ${kind}` }, text);
  container.append(node);
  scrollToBottom();
  return node;
}

/**
 * 在剧情下方显示“状态检测”结果，并提供补全入口。
 */
export function appendStateCheck(issues, { onFix = null, onIgnore = null } = {}) {
  if (!container || !Array.isArray(issues) || !issues.length) return null;
  const list = el('ul', { class: 'state-check-list' });
  for (const issue of issues) {
    list.append(
      el('li', { class: issue.severity === 'error' ? 'error' : 'warn' }, issue.text)
    );
  }
  const fixBtn = onFix
    ? el(
        'button',
        {
          class: 'ghost small state-check-fix',
          onclick: async () => {
            fixBtn.disabled = true;
            fixBtn.textContent = '补全中…';
            let ok = false;
            try {
              ok = await onFix();
              if (ok && wrap.isConnected) wrap.remove();
            } finally {
              if (!ok && fixBtn.isConnected) {
                fixBtn.disabled = false;
                fixBtn.textContent = '尝试补全';
              }
            }
          }
        },
        '尝试补全'
      )
    : null;
  const ignoreBtn = el(
    'button',
    {
      class: 'text-btn state-check-ignore',
      onclick: () => {
        wrap.remove();
        onIgnore?.();
      }
    },
    '忽略'
  );
  const wrap = el(
    'div',
    { class: 'state-check' },
    el(
      'div',
      { class: 'state-check-head' },
      el('span', { class: 'state-check-title' }, '状态检测'),
      el('span', { class: 'state-check-count' }, `${issues.length} 处可能未同步`)
    ),
    list,
    el('div', { class: 'state-check-tools' }, fixBtn, ignoreBtn)
  );
  for (const node of container.querySelectorAll('.state-check')) node.remove();
  container.append(wrap);
  scrollToBottom(true);
  return wrap;
}

export function startStream() {
  if (!container) return;
  for (const node of container.querySelectorAll('.state-check')) node.remove();
  streamBuffer = '';
  streamEl = el(
    'div',
    { class: 'bubble assistant streaming' },
    el('div', { class: 'bubble-role' }, '说书人'),
    el('div', { class: 'bubble-body' }, el('span', { class: 'cursor' }))
  );
  container.append(streamEl);
  scrollToBottom(true);
}

export function updateStream(text) {
  if (!streamEl) return;
  streamBuffer = text;
  const narrative = text.split('<state>')[0];
  // [[交手]] 之后的内容交由斗法系统，流式输出时不再展示
  const gateIndex = narrative.indexOf('[[交手]]');
  const visibleSource = gateIndex === -1 ? narrative : narrative.slice(0, gateIndex);
  const visible = stripIllustrationMarkers(visibleSource, { streaming: true })
    .replace(/\[\[交手\]\]/g, '')
    .replace(/\[\[交[\s\S]*$/, '');
  const body = streamEl.querySelector('.bubble-body');
  const hasDialogue = renderNarrativeContent(body, visible);
  streamEl.classList.toggle('with-dialogue', hasDialogue);
  body.append(el('span', { class: 'cursor' }));
  scrollToBottom();
}

export function endStream(text) {
  if (!streamEl) {
    streamEl = appendBubble('assistant', text);
    if (!streamEl) return null;
  }
  const bubble = streamEl;
  bubble.classList.remove('streaming');
  const body = bubble.querySelector('.bubble-body');
  const hasDialogue = renderNarrativeContent(body, text || '（无内容）');
  bubble.classList.toggle('with-dialogue', hasDialogue);
  streamEl = null;
  streamBuffer = '';
  scrollToBottom();
  return bubble;
}

export function appendBattleCard(message) {
  const bubble = appendAssistantCard('');
  if (!bubble) return null;
  bubble.classList.add('battle-story');
  const report = message.battleReport;
  bubble.querySelector('.bubble-role').textContent = report.title;
  const body = bubble.querySelector('.bubble-body');
  const details = el('details', { class: 'battle-review' },
    el('summary', {}, '交手记录 · ' + report.rounds + ' 回合 · ' + report.path),
    el('div', {}, '造成伤害 ' + report.stats.dealt + '　承受伤害 ' + report.stats.taken +
      '　战后气血 ' + report.hp + '　灵力 ' + report.spirit),
    el('p', {}, report.facts),
    report.moments.map(text => el('p', {}, text))
  );
  body.replaceChildren(
    el('div', { class: 'battle-lead' }, report.location, el('span', { class: 'battle-source' })),
    el('div', { class: 'battle-prose' }),
    el('div', { class: 'battle-conclusion' }, report.conclusion),
    report.karma ? el('div', { class: 'battle-cause' }, '因果 · ' + report.karma) : el('span', {}),
    details
  );
  updateBattleCard(bubble, report);
  scrollToBottom();
  return bubble;
}

export function updateBattleCard(bubble, report, label) {
  if (!bubble) return;
  bubble.querySelector('.battle-source').textContent = label || (report.scene ? 'AI 纪事' : '本地战报');
  const prose = bubble.querySelector('.battle-prose');
  if (report.scene && !prose.childElementCount) {
    bubble.querySelector('.battle-conclusion').hidden = true;
    prose.append(el('p', {}, report.scene), el('p', { class: 'battle-aftermath' }, report.aftermath));
  }
}

export function appendAssistantCard(text) {
  return appendBubble('assistant', text);
}

export function attachIllustrationAction(bubble, onIllustrate) {
  if (!bubble || !onIllustrate) return;
  let wrap = bubble.querySelector('.bubble-actions');
  if (!wrap) {
    wrap = el('div', { class: 'bubble-actions' });
    bubble.append(wrap);
  }
  if (wrap.querySelector('.bubble-action.illustrate')) return;
  wrap.prepend(
    el(
      'button',
      {
        class: 'bubble-action illustrate',
        title: '让 AI 重读这一回合，挑一个合适的画面重新配图',
        onclick: () => onIllustrate()
      },
      'AI 配图'
    )
  );
}

export function attachTurnActions(bubble, { onRegenerate, onUndo, onIllustrate } = {}) {
  if (!bubble) return;
  bubble.querySelector('.bubble-actions')?.remove();
  const wrap = el('div', { class: 'bubble-actions' });
  if (onRegenerate) {
    wrap.append(
      el(
        'button',
        {
          class: 'bubble-action',
          title: '回到本回合开始，重新生成这一段叙事',
          onclick: onRegenerate
        },
        '重生成'
      )
    );
  }
  if (onIllustrate) {
    wrap.append(
      el(
        'button',
        {
          class: 'bubble-action illustrate',
          title: '让 AI 重读这一回合，挑一个合适的画面重新配图',
          onclick: () => onIllustrate()
        },
        'AI 配图'
      )
    );
  }
  if (onUndo) {
    wrap.append(
      el(
        'button',
        {
          class: 'bubble-action danger',
          title: '撤回本回合的行动、叙事与数值变化',
          onclick: onUndo
        },
        '撤回本回合'
      )
    );
  }
  if (wrap.children.length) bubble.append(wrap);
}

export function clearTurnActions() {
  if (!container) return;
  for (const node of container.querySelectorAll('.bubble-actions')) node.remove();
}

export function clearChoices() {
  if (choicesEl) {
    choicesEl.remove();
    choicesEl = null;
  }
}

/**
 * 在剧情下方渲染独立的行动选项区。
 * choices 为空时仍可显示「生成选项」按钮。
 */
export function showChoices(
  choices,
  { onChoice = null, onRegenerate = null, onConfigure = null, keepPosition = false } = {}
) {
  clearChoices();
  if (!container) return null;
  const items = (Array.isArray(choices) ? choices : [])
    .filter((choice) => typeof choice === 'string' && choice.trim())
    .slice(0, 5);
  if (!items.length && !onRegenerate) return null;

  const head = el(
    'div',
    { class: 'choices-head' },
    el('div', { class: 'choices-label' }, '行动选项'),
    el(
      'div',
      { class: 'choices-tools' },
      onConfigure
        ? el(
            'button',
            {
              class: 'ghost small',
              title: '配置生成行动选项的提示词',
              onclick: onConfigure
            },
            '选项设置'
          )
        : null,
      onRegenerate
        ? el(
            'button',
            {
              class: 'ghost small choice-refresh',
              title: '根据当前剧情重新生成行动选项',
              onclick: onRegenerate
            },
            items.length ? '重新生成选项' : '生成选项'
          )
        : null
    )
  );

  const list = el('div', { class: 'choices-list' });
  if (!items.length) {
    list.append(el('div', { class: 'choices-empty' }, '本回合没有可用的行动选项。'));
  }
  items.forEach((choice, index) => {
    list.append(
      el(
        'button',
        {
          class: 'choice-btn',
          onclick: () => {
            if (onChoice) onChoice(choice);
          }
        },
        el('span', { class: 'choice-index' }, ['一', '二', '三', '四', '五'][index] || '·'),
        el('span', {}, choice)
      )
    );
  });

  const wrap = el('div', { class: 'choices' }, head, list);
  container.append(wrap);
  choicesEl = wrap;
  if (!keepPosition) scrollToBottom(true);
  return wrap;
}

/** 重新生成选项时禁用按钮，避免重复请求。 */
export function setChoicesBusy(busy) {
  if (!choicesEl) return;
  choicesEl.classList.toggle('busy', Boolean(busy));
  for (const button of choicesEl.querySelectorAll('.choice-btn')) {
    button.disabled = Boolean(busy);
  }
  const refresh = choicesEl.querySelector('.choice-refresh');
  if (refresh) {
    refresh.disabled = Boolean(busy);
    const hasChoices = choicesEl.querySelectorAll('.choice-btn').length > 0;
    refresh.textContent = busy ? '生成中…' : hasChoices ? '重新生成选项' : '生成选项';
  }
}

export function endStreamWithError(message) {
  if (streamEl) {
    streamEl.remove();
    streamEl = null;
  }
  streamBuffer = '';
  return appendSystem(message, 'error');
}

export function createIllustration({
  title = '',
  tags = '',
  caption = '',
  status = '绘卷生成中……',
  onRegenerate = null
} = {}) {
  const label = title || caption;
  return el(
    'figure',
    { class: 'scene-illustration inline' },
    el('div', { class: 'illustration-frame' }, el('div', { class: 'illustration-loading' }, status)),
    label || tags
      ? el(
          'figcaption',
          { class: 'illustration-caption' },
          label ? el('span', { class: 'illustration-title' }, label) : null,
          tags ? el('span', { class: 'illustration-tags' }, tags) : null
        )
      : null,
    onRegenerate
      ? el(
          'div',
          { class: 'illustration-actions' },
          el(
            'button',
            {
              class: 'ghost small illustration-regenerate',
              title: '按同一场景与数量重新生成',
              onclick: onRegenerate
            },
            '重新生成'
          )
        )
      : null
  );
}

export function insertIllustrationAfterParagraph(bubble, plan = {}, node) {
  const body = bubble?.querySelector('.bubble-body');
  if (!body || !node) return false;
  const paragraphs = Array.from(body.querySelectorAll('p'));
  const normalize = (value) => String(value || '').replace(/\s+/g, '');
  const placeAfter = (index) => {
    let target = Math.min(Math.max(index, 0), paragraphs.length - 1);
    // 若落点在任务清单里，把插图移到整段清单之后，避免把条目拆开
    if (isListLikeBlock(paragraphs[target].textContent)) {
      while (
        target + 1 < paragraphs.length &&
        isListLikeBlock(paragraphs[target + 1].textContent)
      ) {
        target += 1;
      }
    }
    paragraphs[target].after(node);
  };
  const anchor = normalize(plan.anchorText || '');
  if (anchor) {
    for (let index = paragraphs.length - 1; index >= 0; index -= 1) {
      if (paragraphs[index].closest('.dialogue-card')) continue;
      if (normalize(paragraphs[index].textContent).includes(anchor)) {
        placeAfter(index);
        scrollToBottom();
        return true;
      }
    }
  }
  const paragraphIndex = Number(plan.paragraphIndex);
  if (!paragraphs.length) {
    body.append(node);
  } else if (Number.isFinite(paragraphIndex) && paragraphIndex >= 0) {
    placeAfter(paragraphIndex);
  } else {
    paragraphs[0].before(node);
  }
  scrollToBottom();
  return true;
}

export function appendIllustration({
  caption = '',
  title = '',
  tags = '',
  status = '绘卷生成中……',
  onRegenerate = null
} = {}) {
  if (!container) return null;
  const node = createIllustration({ title, caption, tags, status, onRegenerate });
  container.append(node);
  scrollToBottom();
  return node;
}

export function setIllustrationBusy(node, busy, status = '绘卷生成中……') {
  if (!node) return;
  const button = node.querySelector('.illustration-regenerate');
  if (button) button.disabled = Boolean(busy);
  if (!busy) return;
  node.classList.remove('ready', 'error');
  const frame = node.querySelector('.illustration-frame');
  if (frame) frame.replaceChildren(el('div', { class: 'illustration-loading' }, status));
}

export function setIllustrationImages(node, dataUrls, caption = '') {
  if (!node) return;
  const frame = node.querySelector('.illustration-frame');
  if (!frame) return;
  const images = (Array.isArray(dataUrls) ? dataUrls : [dataUrls]).filter(Boolean);
  if (!images.length) return;
  const grid = el(
    'div',
    { class: `illustration-grid${images.length === 1 ? ' single' : ''}` },
    ...images.map((dataUrl, index) =>
      el('img', { src: dataUrl, alt: `${caption || '场景绘卷'}${images.length > 1 ? ` ${index + 1}` : ''}` })
    )
  );
  frame.replaceChildren(grid);
  node.classList.remove('error');
  node.classList.add('ready');
  let captionNode = node.querySelector('figcaption');
  if (caption) {
    if (!captionNode) {
      captionNode = el(
        'figcaption',
        { class: 'illustration-caption' },
        el('span', { class: 'illustration-title' }, caption)
      );
      node.append(captionNode);
    } else {
      const titleNode = captionNode.querySelector('.illustration-title');
      if (titleNode) titleNode.textContent = caption;
      else captionNode.textContent = caption;
    }
  }
  scrollToBottom();
}

export function setIllustrationError(node, text) {
  if (!node) return;
  const frame = node.querySelector('.illustration-frame');
  if (!frame) return;
  frame.replaceChildren(el('div', { class: 'illustration-error' }, text || '绘卷生成失败'));
  node.classList.add('error');
  scrollToBottom();
}

export function appendDeltaChips(changes) {
  if (!container || !changes?.length) return;
  const wrap = el('div', { class: 'delta-row' });
  for (const change of changes) {
    const negative = change.includes('-');
    wrap.append(el('span', { class: `delta-chip ${negative ? 'down' : 'up'}` }, change));
  }
  container.append(wrap);
  scrollToBottom();
}

export function getStreamBuffer() {
  return streamBuffer;
}

// Once prose is complete, leave the reader at its first line even if choices arrive later.
export function readFromStart(bubble) {
  if (!container || !bubble?.isConnected) return;
  container.scrollTop += bubble.getBoundingClientRect().top - container.getBoundingClientRect().top - 12;
}

function scrollToBottom(force = false) {
  if (!container) return;
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 160;
  if (force || nearBottom) {
    container.scrollTop = container.scrollHeight;
  }
}
