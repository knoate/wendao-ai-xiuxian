import { $, $$, el, clear } from './util/dom.js';
import { uid } from './util/id.js';
import { extractSpeakerNames } from './util/dialogue.js';
import { getApi } from './core/api.js';
import { getState, setState, newGame as startGameState } from './core/state.js';
import {
  saveNow,
  getActiveSaveId,
  setActiveSaveId,
  getActivePresetId,
  setActivePresetId
} from './core/persist.js';
import { initModal, toast, confirmDialog, forceClose, openModal, isModalOpen } from './ui/modal.js';
import {
  initNarrative,
  clearNarrative,
  appendBubble,
  appendAssistantCard,
  appendSystem,
  startStream,
  updateStream,
  endStream,
  endStreamWithError,
  appendDeltaChips,
  appendStateCheck,
  appendIllustration,
  attachIllustrationAction,
  createIllustration,
  insertIllustrationAfterParagraph,
  setIllustrationImages,
  setIllustrationBusy,
  setIllustrationError,
  attachTurnActions,
  clearTurnActions,
  showChoices,
  clearChoices,
  setChoicesBusy
} from './ui/narrative.js';
import { renderLeftPanel, renderRightPanel } from './ui/panel.js';
import { openNewGame } from './ui/newgame.js';
import { openSettings } from './ui/settings.js';
import { openSaves } from './ui/saves.js';
import { openLorebook } from './ui/lorebook.js';
import { openGallery } from './ui/gallery.js';
import { openPresets } from './ui/presets.js';
import { openBag } from './ui/bag.js';
import { openBattle } from './ui/battle.js';
import { trimNarrativeBeforeBattle } from './game/battle.js';
import { autoCheckFor, rollCheck } from './game/check.js';
import { openSkillBook } from './ui/skillbook.js';
import { openCodex } from './ui/codex.js';
import { openArts } from './ui/arts.js';
import { openCave } from './ui/cave.js';
import { openImageGen } from './ui/imagegen.js';
import { openMap } from './ui/map.js';
import { openMarket } from './ui/market.js';
import { openNpcDetail } from './ui/npc.js';
import { openBeastDetail } from './ui/beast.js';
import { openDungeon } from './ui/dungeon.js';
import { openWorldMap } from './ui/worldmap.js';
import { openEnding } from './ui/ending.js';
import { buildMessages, buildChoiceMessages } from './game/prompt.js';
import {
  splitResponse,
  parseStateDelta,
  extractChoices,
  parseChoiceList,
  mergeStateDelta,
  needsResourceSupplement
} from './game/protocol.js';
import { detectStateIssues, hasTimePassage } from './game/state-check.js';
import { extractLearnedSkills } from './game/skills.js';
import {
  ensurePlanCount,
  extractIllustrationPlans,
  parseIllustrationReply
} from './game/illustration.js';
import {
  LEGACY_BOONS,
  endingOf,
  evaluateAchievements,
  legacyAward
} from './game/achievements.js';
import { ensureSectBoard, exchangeSectItem, acceptSectMission } from './game/sect.js';
import { createDungeon } from './game/dungeon.js';
import { weatherOf } from './game/weather.js';
import { advanceWorldPulse } from './game/world-pulse.js';
import {
  gatherAtNode,
  locationActions,
  meditateRest,
  restAtInn,
  searchRuin
} from './game/location-actions.js';
import {
  currentMapNode,
  pickStartScene,
  startSceneById,
  startSceneFromNode
} from './game/map.js';
import { startSceneFromWorldStart } from './game/worldstart.js';
import {
  applyStateDelta,
  addLog,
  addTimeline,
  advanceHours,
  advanceTime,
  enterMapPlace,
  leaveMapPlace,
  touch,
  travelTo,
  upsertNpc
} from './game/state.js';
import { periodOf } from './game/time.js';
import { pushHistory } from './game/history.js';
import {
  captureTurn,
  peekTurn,
  popTurn,
  restoreTurn,
  clearTurnStack
} from './game/snapshots.js';
import { forgetMemory } from './game/memory.js';
import { attemptBreakthrough, breakthroughInfo } from './game/breakthrough.js';
import { normalizePreset, pickPreset, resolvePresetId } from './game/presets.js';
import { buildScenePrompt, shouldAutoIllustrate } from './game/scene.js';
import { buildSummaryPrompt, cleanSummary, shouldRefreshSummary } from './game/summary.js';
import { isReadyToBreakthrough, realmTitle } from './game/stats.js';

let settings = null;
let loreEntries = [];
let presets = [];
let busy = false;
let rewinding = false;
let currentReqId = null;
let streamText = '';
let rightTab = 'world';


async function boot() {
  initModal();
  initNarrative($('#narrative'));
  bindEvents();
  renderQuickActions();

  try {
    const api = getApi();
    const [nextSettings, nextLore, nextPresets] = await Promise.all([
      api.settings.get(),
      api.lore.activeEntries(),
      api.presets.list()
    ]);
    settings = nextSettings;
    applyReadingSettings(settings?.reading);
    loreEntries = nextLore;
    presets = nextPresets.map(normalizePreset);

    api.llm.onDelta(({ reqId, text }) => {
      if (busy && reqId === currentReqId) {
        streamText += text;
        updateStream(streamText);
      }
    });

    api.update?.onAvailable?.((info) => {
      toast(`发现新版本 v${info.version}，可在「设置 → 软件更新」中下载`, 'info', 9000);
    });

    const saves = await api.saves.list();
    if (saves.length) {
      const activeId = getActiveSaveId();
      const target = saves.find((save) => save.id === activeId) || saves[0];
      const full = await api.saves.get(target.id);
      if (full) {
        setState(full);
        setActiveSaveId(full.id);
        syncPresetSelection(full);
        renderAll();
        renderNarrativeFromState();
        void maybeTriggerEnding(full);
        return;
      }
    }

    syncPresetSelection(null);
    renderAll();
    appendSystem('尚未开局。点击「新游戏」，选择灵根与出身，踏入仙途。', 'info');
    openNewGameDialog();
  } catch (error) {
    console.error(error);
    toast(`启动失败：${error.message}`, 'error', 6000);
  }
}

function bindEvents() {
  window.addEventListener('wendao:open-arts', () => openArtsDialog());
  const openers = {
    newgame: openNewGameDialog,
    saves: openSavesDialog,
    lore: () => openLorebook({ onChanged: reloadLore }),
    gallery: () => openGallery({ state: getState() }),
    presets: () =>
      openPresets({
        onChanged: onPresetChanged,
        getActiveId: () => syncPresetSelection(getState())
      }),
    settings: openSettingsDialog
  };

  for (const button of $$('[data-open]')) {
    button.addEventListener('click', () => {
      const key = button.dataset.open;
      openers[key]?.();
    });
  }

  $('#right-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tab]');
    if (!button) return;
    switchRightTab(button.dataset.tab);
  });

  document.addEventListener('keydown', (event) => {    if (isModalOpen()) return;
    const target = event.target;
    const tag = target?.tagName?.toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || target?.isContentEditable) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void manualSave();
      return;
    }
    if (mod || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'm') {
      event.preventDefault();
      openMapDialog();
    } else if (key === 'b') {
      event.preventDefault();
      openBagDialog();
    } else if (key === 'j') {
      event.preventDefault();
      switchRightTab('log');
    } else if (['1', '2', '3', '4'].includes(key)) {
      if (chooseVisibleOption(Number(key) - 1)) event.preventDefault();
    }
  });

  $('#send-btn').addEventListener('click', () => sendAction($('#action-input').value));
  $('#stop-btn').addEventListener('click', async () => {
    if (busy && currentReqId) {
      await getApi().llm.abort(currentReqId);
      toast('正在中止生成……', 'info');
    }
  });

  const input = $('#action-input');
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendAction(input.value);
    }
  });
}

async function reloadLore() {
  try {
    loreEntries = await getApi().lore.activeEntries();
  } catch (error) {
    toast(`世界书加载失败：${error.message}`, 'error');
  }
}

async function reloadPresets() {
  try {
    presets = (await getApi().presets.list()).map(normalizePreset);
  } catch (error) {
    toast(`预设加载失败：${error.message}`, 'error');
  }
}

/** 实际生效的预设：优先当前存档，其次界面选择，最后回退内置默认。 */
function effectivePresetId(state = getState()) {
  return resolvePresetId(presets, state?.presetId, getActivePresetId());
}

/** 让界面选择与实际注入保持一致，并修正失效的预设 id。 */
function syncPresetSelection(state = getState()) {
  if (!presets.length) return state?.presetId || getActivePresetId();
  const id = effectivePresetId(state);
  setActivePresetId(id);
  if (state && id && state.presetId !== id) state.presetId = id;
  return id;
}

async function onPresetChanged(activeId) {
  if (activeId) {
    setActivePresetId(activeId);
    const current = getState();
    if (current) current.presetId = activeId;
  }
  await reloadPresets();
  const state = getState();
  syncPresetSelection(state);
  renderComposerHint();
  if (state) {
    try {
      await saveNow(state);
    } catch (error) {
      toast(`存档失败：${error.message}`, 'error');
    }
  }
}

function openSettingsDialog() {
  openSettings({
    onSaved: (next) => {
      settings = next;
      applyReadingSettings(next?.reading);
      renderComposerHint();
    }
  });
}

function applyReadingSettings(reading = {}) {
  const body = document.body;
  body.dataset.readingFont = reading.fontSize || 'medium';
  body.dataset.readingLine = reading.lineHeight || 'normal';
  body.dataset.readingWidth = reading.width || 'normal';
  body.classList.toggle('theme-amber', reading.theme === 'amber');
  for (const name of ['bg-paper', 'bg-jade', 'bg-sunset']) body.classList.remove(name);
  if (reading.background && reading.background !== 'ink') {
    body.classList.add(`bg-${reading.background}`);
  }
  body.classList.toggle('reduce-motion', Boolean(reading.reduceMotion));
}

function switchRightTab(tab) {
  rightTab = tab;
  for (const button of $$('#right-tabs button')) {
    button.classList.toggle('active', button.dataset.tab === tab);
  }
  renderRightPanel($('#right-body'), getState(), rightTab, rightPanelHandlers(getState()));
}

async function manualSave() {
  const state = getState();
  if (!state) {
    toast('尚未开局', 'warn');
    return;
  }
  try {
    await saveNow(state);
    toast('已手动保存', 'success');
  } catch (error) {
    toast(`保存失败：${error.message}`, 'error');
  }
}

function chooseVisibleOption(index) {
  const groups = document.querySelectorAll('#narrative .choices');
  const last = groups[groups.length - 1];
  if (!last) return false;
  const target = last.querySelectorAll('.choice-btn')[index];
  if (!target) return false;
  target.click();
  return true;
}

function openSavesDialog() {
  openSaves({
    currentState: getState(),
    onLoad: async (full) => {
      clearTurnStack(full.id);
      setState(full);
      setActiveSaveId(full.id);
      syncPresetSelection(full);
      renderAll();
      renderNarrativeFromState();
      toast('存档已读取', 'success');
    },
    onChanged: () => renderAll()
  });
}

function openNpcDetailDialog(npc) {
  const state = getState();
  if (!state) return;
  openNpcDetail(state, npc, {
    settings,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

function openBeastDetailDialog(beast) {
  const state = getState();
  if (!state) return;
  openBeastDetail(state, beast, {
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

function forgetMemoryEntry(key, id) {
  const state = getState();
  if (!state) return;
  const removed = forgetMemory(state, key, id);
  if (!removed) return;
  renderAll();
  saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
  toast('已从忆海中抹去', 'success');
}

async function openNewGameDialog() {
  const state = getState();
  if (state && state.history?.length) {
    const ok = await confirmDialog({
      title: '开启新游戏',
      message: '当前进度已自动保存，确定要开始另一段仙途吗？',
      okText: '开启新游戏'
    });
    if (!ok) return;
  }
  let legacy = { points: 0 };
  try {
    legacy = await getApi().legacy.get();
  } catch {
    /* 无传承数据时按零处理 */
  }
  openNewGame({ legacy, onStart: startNewGame });
}

async function startNewGame(config) {
  let legacyBoonId = '';
  if (config.legacyBoonId) {
    const boon = LEGACY_BOONS.find((item) => item.id === config.legacyBoonId);
    if (boon) {
      try {
        const spent = await getApi().legacy.spend(boon.cost);
        if (spent?.ok) legacyBoonId = boon.id;
        else toast('传承点不足，未能带入遗泽。', 'warn', 4000);
      } catch {
        /* 传承存储不可用时忽略 */
      }
    }
  }
  const worldScene = config.worldStart ? startSceneFromWorldStart(config.worldStart) : null;
  const scene =
    worldScene ||
    startSceneById(config.startSceneId) ||
    startSceneFromNode(config.startSceneId) ||
    pickStartScene(config.backgroundId);
  const state = startGameState({
    ...config,
    startScene: scene,
    legacyBoonId,
    startSceneId: scene.id,
    presetId: resolvePresetId(presets, getActivePresetId())
  });
  syncPresetSelection(state);
  const opening = scene.text;

  pushHistory(state, 'assistant', opening);
  addLog(state, 'system', `仙途伊始：${state.name}。`);
  touch(state);
  setActiveSaveId(state.id);
  clearTurnStack(state.id);

  renderAll();
  renderNarrativeFromState();

  try {
    await saveNow(state);
  } catch (error) {
    toast(`存档写入失败：${error.message}`, 'error');
  }
  toast('仙途已启，愿道心澄明。', 'success');
}

function renderNarrativeFromState() {
  const state = getState();
  clearNarrative();
  if (!state) return;

  const messages = state.history || [];
  if (!messages.length) {
    appendSystem('点击「新游戏」，踏入仙途。', 'info');
    return;
  }

  let lastAssistantBubble = null;
  let lastAssistantMessage = null;
  let lastChoices = [];
  messages.forEach((message, index) => {
    if (message.role === 'assistant') {
      const isLast = index === messages.length - 1;
      const parsed = extractChoices(message.content);
      const bubble = appendAssistantCard(parsed.body);
      restoreIllustration(state, message, bubble);
      attachIllustrationAction(bubble, () => reillustrateTurn(state, message, bubble));
      if (isLast) {
        lastAssistantBubble = bubble;
        lastAssistantMessage = message;
        lastChoices =
          Array.isArray(message.choices) && message.choices.length
            ? message.choices
            : parsed.choices;
      }
    } else {
      appendBubble('user', message.content);
    }
  });

  const canRewind =
    lastAssistantBubble && !state.flags?.dead && !state.flags?.ascended && peekTurn(state);
  if (canRewind) {
    attachTurnActions(lastAssistantBubble, {
      onRegenerate: regenerateLastTurn,
      onUndo: undoLastTurn,
      onIllustrate: () =>
        reillustrateTurn(state, lastAssistantMessage, lastAssistantBubble)
    });
  }

  if (state.flags?.dead) appendSystem('寿元已尽，你的意识沉入无边黑暗……请开启新游戏。', 'error');
  else if (state.flags?.ascended) appendSystem('天门洞开，你已渡劫飞升，此界故事告一段落。', 'info');
  else showChoices(lastChoices, choiceHandlers());
}

function handleChoice(choice) {
  sendAction(choice);
}

function choiceHandlers() {
  return {
    onChoice: handleChoice,
    onRegenerate: regenerateChoices,
    onConfigure: openSettingsDialog
  };
}

async function requestChoices(state, story) {
  try {
    settings = await getApi().settings.get();
  } catch (error) {
    return { choices: [], error: `设置读取失败：${error.message}` };
  }
  if (!settings.hasKey) {
    return { choices: [], error: '尚未配置 API Key，无法生成行动选项' };
  }
  try {
    const result = await getApi().llm.chat(
      uid('choice'),
      buildChoiceMessages({
        state,
        story,
        prompt: settings?.gen?.choicePrompt || ''
      }),
      {
        temperature: Math.min(1.2, Number(settings?.gen?.temperature) || 0.8),
        maxTokens: 600
      }
    );
    if (!result.ok) {
      return { choices: [], error: result.error || '生成行动选项失败' };
    }
    const choices = parseChoiceList(result.text || '');
    return {
      choices,
      error: choices.length ? '' : '模型未返回有效的行动选项'
    };
  } catch (error) {
    return { choices: [], error: error.message };
  }
}

/**
 * 剧情回复后主模型没有给出可用选项时，自动补一次选项生成。
 */
async function autoGenerateChoices(state, message, story, turn) {
  showChoices([], choiceHandlers());
  setChoicesBusy(true);
  const { choices, error } = await requestChoices(state, story);
  if (state.turn !== turn) return;
  if (busy) {
    setChoicesBusy(false);
    return;
  }
  setChoicesBusy(false);
  if (!choices.length) {
    if (error) toast(error, 'warn', 3600);
    return;
  }
  message.choices = choices;
  touch(state);
  showChoices(choices, choiceHandlers());
  try {
    await saveNow(state);
  } catch (saveError) {
    toast(`行动选项保存失败：${saveError.message}`, 'error');
  }
}

async function regenerateChoices() {
  if (busy || rewinding) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  const state = getState();
  if (!state) return;
  const lastAssistant = [...(state.history || [])]
    .reverse()
    .find((message) => message.role === 'assistant');
  if (!lastAssistant) {
    toast('暂无剧情，无法生成行动选项', 'warn');
    return;
  }

  setChoicesBusy(true);
  const { choices, error } = await requestChoices(state, lastAssistant.content || '');
  setChoicesBusy(false);
  if (!choices.length) {
    if (!settings?.hasKey) openSettingsDialog();
    toast(error || '未能生成有效的行动选项，请重试或调整提示词', 'warn', 4200);
    return;
  }
  lastAssistant.choices = choices;
  touch(state);
  if (state.history.filter((message) => message.role === 'assistant').pop() === lastAssistant) {
    showChoices(choices, choiceHandlers());
  }
  try {
    await saveNow(state);
  } catch (saveError) {
    toast(`行动选项保存失败：${saveError.message}`, 'error');
  }
  toast('行动选项已更新', 'success');
}

async function regenerateLastTurn() {
  if (busy || rewinding) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  const current = getState();
  const record = peekTurn(current);
  if (!record) {
    toast('没有可重生成的回合', 'warn');
    return;
  }
  try {
    const next = await getApi().settings.get();
    settings = next;
    if (!next.hasKey) {
      toast('尚未配置 API Key，无法重生成', 'warn', 3600);
      openSettingsDialog();
      return;
    }
  } catch (error) {
    toast(`设置读取失败：${error.message}`, 'error');
    return;
  }

  rewinding = true;
  try {
    const restored = restoreTurn(current, record);
    if (!restored) {
      toast('回合快照已损坏，无法重生成', 'error');
      return;
    }
    popTurn(current);
    setState(restored);
    clearTurnActions();
    renderAll();
    renderNarrativeFromState();
    const extraInstruction = [
      record.extraInstruction,
      '本轮为重新生成：保持既定设定与数值不变，换一种写法与细节展开，不要与上一版雷同。'
    ]
      .filter(Boolean)
      .join('\n');
    await sendAction(record.userText, { extraInstruction });
  } finally {
    rewinding = false;
  }
}

async function undoLastTurn() {
  if (busy || rewinding) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  const current = getState();
  const record = peekTurn(current);
  if (!record) {
    toast('没有可撤回的回合', 'warn');
    return;
  }
  const ok = await confirmDialog({
    title: '撤回本回合',
    message: '将撤销本回合的行动、叙事与数值变化，回到回合开始前。确定撤回吗？',
    okText: '撤回',
    danger: true
  });
  if (!ok) return;

  rewinding = true;
  try {
    const restored = restoreTurn(current, record);
    if (!restored) {
      toast('回合快照已损坏，无法撤回', 'error');
      return;
    }
    popTurn(current);
    setState(restored);
    clearTurnActions();
    renderAll();
    renderNarrativeFromState();
    try {
      await saveNow(restored);
    } catch (error) {
      toast(`存档写入失败：${error.message}`, 'error');
    }
    toast('已撤回本回合', 'success');
  } finally {
    rewinding = false;
  }
}

function pushStory() {
  sendAction('我收拢心神，顺势推动眼前之事。', {
    extraInstruction:
      '本轮请推动剧情向前发展，保持节奏紧凑，并在正文末尾用「【抉择】1. … 2. … 3. …」列出三个具体、互不相同的行动选项。'
  });
}

async function sendAction(rawText, { extraInstruction = '' } = {}) {
  const state = getState();
  const text = String(rawText || '').trim();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  const sectRankBefore = state.player?.sect?.rank || '';
  if (busy) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  if (state.flags?.dead || state.flags?.ascended) {
    toast('此局已终，请开启新游戏', 'warn');
    return;
  }
  if (!text) return;

  const api = getApi();
  try {
    settings = await api.settings.get();
  } catch (error) {
    toast(`设置读取失败：${error.message}`, 'error');
    return;
  }
  if (!settings.hasKey) {
    toast('尚未配置 API Key，请先在设置中填写', 'warn', 3600);
    openSettingsDialog();
    return;
  }

  const preset = pickPreset(presets, syncPresetSelection(state));
  // 行动检定改为自动：从本轮行动里推断属性与难度，掷骰后直接写进本轮提示词
  const autoCheck = autoCheckFor(text);
  const check = autoCheck ? rollCheck(state, autoCheck) : null;
  const { messages } = buildMessages({
    state,
    loreEntries,
    preset,
    userInput: text,
    choicePrompt: settings?.gen?.choicePrompt || '',
    check
  });
  if (extraInstruction) {
    messages.push({ role: 'system', content: extraInstruction });
  }

  captureTurn(state, { userText: text, extraInstruction });
  clearTurnActions();
  clearChoices();
  busy = true;
  streamText = '';
  currentReqId = uid('req');
  updateComposerState();

  const userBubble = appendBubble('user', text);
  if (check) appendSystem(`【行动检定】${check.text}`, check.success ? 'good' : 'warn');
  $('#action-input').value = '';
  startStream();
  pushHistory(state, 'user', text);
  state.turn += 1;
  addLog(state, 'action', `第 ${state.turn} 回合：${text}`);

  let result;
  try {
    result = await api.llm.chat(currentReqId, messages, {
      temperature: preset.params?.temperature,
      topP: preset.params?.topP,
      maxTokens: preset.params?.maxTokens
    });
  } catch (error) {
    result = { ok: false, error: error.message };
  }

  if (!result.ok || !String(result.text || '').trim()) {
    state.turn = Math.max(0, state.turn - 1);
    state.history.pop();
    if (state.log[0]?.type === 'action') state.log.shift();
    popTurn(state, state.turn);
    userBubble?.remove();
    if (result.aborted) {
      endStreamWithError('（已中止本回合）');
    } else {
      const message = result.ok ? '模型未返回任何内容' : result.error;
      endStreamWithError(`（生成失败：${message}）`);
      addLog(state, 'danger', `生成失败：${message}`);
      toast(message || '生成失败', 'error', 5000);
    }
    busy = false;
    currentReqId = null;
    updateComposerState();
    renderAll();
    return;
  }

  const split = splitResponse(result.text || '');
  let parsed = parseStateDelta(split.rawState, { customItems: state.customItems });

  if (parsed.errors.length) {
    const fixed = await requestStateFix(result.text || '', state);
    if (fixed) {
      parsed = fixed;
    } else {
      addLog(state, 'danger', '状态块解析失败，本回合数值未更新。');
      toast('状态块解析失败，剧情继续推进', 'warn', 3600);
    }
  }

  if (!parsed.errors.length && needsResourceSupplement(split.narrative, parsed.delta)) {
    const supplement = await requestStateSupplement(result.text || '', state, split.narrative, split.rawState);
    if (supplement) mergeStateDelta(parsed.delta, supplement.delta);
  }

  const encounter = parsed.delta.encounter || null;
  // 出现遭遇战时正文只保留交手前的内容，战斗过程与结果由斗法系统接管
  const narrativeText = encounter
    ? trimNarrativeBeforeBattle(split.narrative || '', encounter)
    : split.narrative || '';
  const mainParsed = extractChoices(narrativeText);
  const illustration = extractIllustrationPlans(mainParsed.body || '');
  const body = (illustration.body || '').replace(/\[\[交手\]\]/g, '').trim();
  const illustrationPlans = illustration.plans;
  const choices = encounter
    ? []
    : mainParsed.choices.length
      ? mainParsed.choices
      : extractChoices(split.trailing || '').choices;
  pushHistory(state, 'assistant', body || '（沉默）');
  const lastMessage = state.history[state.history.length - 1];
  if (lastMessage && choices.length) lastMessage.choices = choices;

  const realmBefore = realmTitle(state.player);
  const applied = applyStateDelta(state, parsed.delta);
  const learningIntent = /(练习|研习|研读|修炼|参悟|学习|请教|尝试|施展|练成|习得)/.test(
    String(text || '')
  );
  if (
    learningIntent &&
    !Array.isArray(parsed.delta.skills) &&
    !Array.isArray(parsed.delta.skillDefs)
  ) {
    const learnedNames = extractLearnedSkills(`${text || ''}\n${body || ''}`);
    for (const name of learnedNames.slice(0, 1)) {
      if (state.player.skills.includes(name)) continue;
      const learned = applyStateDelta(state, { skills: [name] });
      if (learned.changes.length) {
        applied.changes.push(...learned.changes);
        toast(`从剧情中习得「${name}」`, 'success', 3200);
      }
    }
  }
  let autoNpcAdded = 0;
  for (const { name, count } of extractSpeakerNames(body || '')) {
    if (autoNpcAdded >= 2) break;
    if (count < 2 || name === state.name) continue;
    if (state.npcs.some((npc) => npc.name === name)) continue;
    if (upsertNpc(state, { name, note: '剧情中已相识，并非初次见面', relationship: '陌生', affinity: 0 })) {
      applied.changes.push(`结识「${name}」`);
      autoNpcAdded += 1;
    }
  }
  const hasTimeAdvance = Number(parsed.delta.timeAdvance) > 0;
  const hasTimeHours = Number(parsed.delta.timeHours) > 0;
  if (!hasTimeAdvance && !hasTimeHours && !hasTimePassage(body || '')) {
    applied.events.push(...advanceHours(state, 1));
  }
  for (const eventText of applied.events) addLog(state, 'story', eventText);
  if (applied.changes.length) addLog(state, 'state', `数值变化：${applied.changes.join('、')}`);
  if (parsed.warnings.length) addLog(state, 'system', `解析提示：${parsed.warnings.join('；')}`);
  touch(state);

  if (!state.flags?.dead && !state.flags?.ascended) {
    for (const pulse of advanceWorldPulse(state)) {
      addLog(state, 'world', pulse.text, { pulseKind: pulse.kind, location: pulse.location });
    }
  }

  const bubble = endStream(body || '（此番无话。）');
  if (bubble && !state.flags?.dead && !state.flags?.ascended && peekTurn(state)) {
    const message = state.history?.[state.history.length - 1];
    attachTurnActions(bubble, {
      onRegenerate: regenerateLastTurn,
      onUndo: undoLastTurn,
      onIllustrate: () => reillustrateTurn(state, message, bubble)
    });
  }
  appendDeltaChips(applied.changes);
  const realmAfter = realmTitle(state.player);
  if (realmAfter !== realmBefore) {
    const advanceEvent = applied.events.find((item) => item.includes('晋入'));
    appendSystem(
      advanceEvent
        ? `修为精进：${advanceEvent}。`
        : `修为精进：你已由${realmBefore}晋入${realmAfter}。`,
      'good'
    );
  }
  maybeAutoSceneImage(state, body || '', parsed.delta, {
    bubble,
    plans: illustrationPlans
  });
  const stateIssues = detectStateIssues(body || '', parsed.delta, {
    parseErrors: parsed.errors.length,
    hasStateBlock: split.hadStateBlock
  });
  if (stateIssues.length) {
    const checkTurn = state.turn;
    appendStateCheck(stateIssues, {
      onFix: () => fixStateIssues(stateIssues, body || '', state, parsed.delta, checkTurn),
      onIgnore: () => addLog(state, 'system', '状态检测：已忽略本回合的未同步提示。')
    });
  }
  if (state.flags?.dead) appendSystem('寿元已尽，你的意识沉入无边黑暗……', 'error');
  if (state.flags?.ascended) appendSystem('天门洞开，你已渡劫飞升。', 'info');
  if (!state.flags?.dead && !state.flags?.ascended && !encounter) {
    if (choices.length >= 2) {
      showChoices(choices, choiceHandlers());
    } else {
      void autoGenerateChoices(state, lastMessage, body || '', state.turn);
    }
  }

  busy = false;
  currentReqId = null;
  updateComposerState();
  renderAll();

  for (const item of evaluateAchievements(state)) {
    toast(`成就「${item.name}」 +${item.points} 传承点`, 'success', 3600);
  }
  checkSectRankUp(state, sectRankBefore);

  try {
    await saveNow(state);
  } catch (error) {
    toast(`自动存档失败：${error.message}`, 'error');
  }

  if (encounter) {
    window.setTimeout(() => startEncounterBattle(encounter), 150);
    return;
  }
  maybeRefreshSummary(state);
  void maybeTriggerEnding(state);
}

async function maybeRefreshSummary(state) {
  if (!shouldRefreshSummary(state, settings)) return;
  state.flags = state.flags || {};
  state.flags.lastSummaryTurn = state.turn;
  try {
    const result = await getApi().llm.chat(uid('sum'), buildSummaryPrompt(state), {
      route: 'summary',
      temperature: settings?.summary?.temperature ?? 0.2,
      maxTokens: settings?.summary?.maxTokens ?? 400
    });
    if (!result.ok) return;
    const text = cleanSummary(result.text);
    if (!text) return;
    state.summary = text;
    await saveNow(state);
  } catch {
    /* 摘要失败不影响主流程 */
  }
}

const SCENE_PLAN_SYSTEM = [
  '你是仙侠小说的插画分镜师。阅读给定的一回合叙事，挑出最值得配图的场景，只输出一个 JSON 对象，不要解释，不要代码块。',
  '{"need":true,"scenes":[{"description":"画面描述","title":"标题","tags":"标签","anchor":"原文插入点"}]}',
  '规则：',
  '1. 只有存在可画的具体画面（人物动作、交锋、器物、环境异象）时才 need=true；纯对话、说明、心理活动、清点物品输出 {"need":false}。',
  '2. scenes 按出现顺序排列，同一段落只取一处；场景确实不够时可少于要求数量，不要硬凑。',
  '3. description 写清人物、动作、法器或术法、环境与光影，40-120 字，不要出现“本回合”“玩家”等元叙述。',
  '4. anchor 必须逐字摘自原文，取插入点所在段落末尾 15-30 个字，用于定位。',
  '5. title 不超过 12 字；tags 2-4 个，用顿号分隔。'
].join('\n');

function minSceneCount() {
  return Math.min(4, Math.max(1, Math.round(Number(settings?.image?.count) || 1)));
}

/** 让模型重读一回合叙事，给出若干配图分镜；失败时返回 { error }。 */
async function requestIllustrationPlans(narrative, limit) {
  const story = String(narrative || '')
    .replace(/<state>[\s\S]*?<\/state>/g, '')
    .trim()
    .slice(-3500);
  if (!story) return { need: false, plans: [] };
  try {
    const result = await getApi().llm.chat(
      uid('scene'),
      [
        { role: 'system', content: `${SCENE_PLAN_SYSTEM}\n本次最多给出 ${limit} 处场景。` },
        { role: 'user', content: story }
      ],
      { route: 'summary', temperature: 0.2, maxTokens: 600 }
    );
    if (!result.ok) return { error: result.error || '配图解析失败' };
    const parsed = parseIllustrationReply(result.text, story, limit);
    return parsed || { error: '配图解析结果不可用' };
  } catch (error) {
    return { error: error.message || '配图解析失败' };
  }
}

/** AI 重读指定回合并重新配图；没有合适画面时保留原图。 */
async function reillustrateTurn(state, message, bubble) {
  if (!state || !message || !bubble?.isConnected) return;
  if (bubble.dataset.illustrating === '1') return;
  bubble.dataset.illustrating = '1';
  const button = bubble.querySelector('.bubble-action.illustrate');
  if (button) {
    button.disabled = true;
    button.textContent = '解析中…';
  }
  try {
    const min = minSceneCount();
    const parsed = await requestIllustrationPlans(message.content, min);
    if (parsed?.error) {
      toast(parsed.error, 'error', 3600);
      return;
    }
    if (!parsed?.plans?.length) {
      toast('这一回合没有找到适合配图的画面', 'warn', 3200);
      return;
    }
    const plans = ensurePlanCount(message.content, parsed.plans, min);
    // 重新配图时整组替换，避免新旧插图叠在一起
    for (const old of Array.from(bubble.querySelectorAll('.scene-illustration'))) old.remove();
    const items = [];
    for (const plan of plans) {
      const item = await drawScene(state, message, message.content, plan, bubble);
      if (item?.keys?.length) items.push(item);
    }
    if (!items.length) {
      toast('绘卷生成失败，请检查生图服务', 'error', 3400);
      return;
    }
    await persistIllustrations(state, message, items);
  } catch (error) {
    toast(error.message || '重新配图失败', 'error', 3600);
  } finally {
    bubble.dataset.illustrating = '0';
    if (button?.isConnected) {
      button.disabled = false;
      button.textContent = 'AI 配图';
    }
  }
}

function sceneRequest(state, narrative, plan) {
  const image = settings?.image || {};
  return {
    prompt: buildScenePrompt(settings, state, narrative, plan),
    negative: image.negative || '',
    size: image.size || '1024x1024',
    width: Math.round(Number(image.width) || 768),
    height: Math.round(Number(image.height) || 512),
    count: 1
  };
}

/** 把绘卷写入数据目录，只把引用留在 item 上，避免存档膨胀。 */
async function saveSceneImages(item, images) {
  const keys = [];
  for (const image of images) {
    if (!image?.dataUrl) continue;
    try {
      const saved = await getApi().illustrations.save(uid('ill'), image.dataUrl);
      if (saved?.ok) keys.push(saved.key);
    } catch {
      /* 单张写入失败不影响其余图片 */
    }
  }
  if (keys.length) item.keys = keys;
  return keys.length > 0;
}

async function generateScene(node, item) {
  if (!node?.isConnected || !item?.request) return false;
  setIllustrationBusy(node, true, '场景绘卷生成中……');
  try {
    const result = await getApi().images.generate(uid('img'), item.request);
    const images = Array.isArray(result.images) && result.images.length ? result.images : [result];
    if (!result.ok) {
      setIllustrationError(node, result.error || '绘卷生成失败');
      return false;
    }
    setIllustrationImages(node, images.map((entry) => entry.dataUrl), item.title);
    await saveSceneImages(item, images);
    return true;
  } catch (error) {
    setIllustrationError(node, error.message || '绘卷生成失败');
    return false;
  } finally {
    setIllustrationBusy(node, false);
  }
}

async function persistIllustrations(state, record, items) {
  if (!record) return;
  const valid = (items || []).filter((item) => item?.keys?.length);
  if (valid.length) record.illustrations = { items: valid };
  else delete record.illustrations;
  if ((state.history || []).includes(record)) {
    try {
      await saveNow(state);
    } catch {
      /* 存档失败时保留内存中的引用 */
    }
  }
}

/** 创建一个插图节点；已有 item 时用于读档恢复。 */
function createSceneFigure(state, record, narrative, plan, bubble, item = null) {
  const target =
    item ||
    {
      id: uid('scene'),
      keys: [],
      title: plan.title,
      tags: plan.tags,
      anchorText: plan.anchorText,
      paragraphIndex: plan.paragraphIndex,
      request: sceneRequest(state, narrative, plan)
    };
  let node = null;
  const regenerate = async () => {
    if (!node?.isConnected || !target.request) return;
    const ok = await generateScene(node, target);
    if (!ok) return;
    const items = record?.illustrations?.items || [];
    if (!items.includes(target)) items.push(target);
    items.sort((a, b) => (Number(a.paragraphIndex) || 0) - (Number(b.paragraphIndex) || 0));
    await persistIllustrations(state, record, items);
  };
  node = createIllustration({
    title: target.title,
    tags: target.tags,
    status: '场景绘卷生成中……',
    onRegenerate: regenerate
  });
  if (!insertIllustrationAfterParagraph(bubble, plan, node)) {
    node = appendIllustration({
      title: target.title,
      tags: target.tags,
      status: '场景绘卷生成中……',
      onRegenerate: regenerate
    });
  }
  return { node, item: target };
}

async function drawScene(state, record, narrative, plan, bubble) {
  const { node, item } = createSceneFigure(state, record, narrative, plan, bubble);
  await generateScene(node, item);
  return item;
}

async function maybeAutoSceneImage(state, narrative, delta, { bubble = null, plans = null } = {}) {
  if (!shouldAutoIllustrate(state, settings, narrative, delta, plans)) return;
  const image = settings?.image || {};
  if (image.provider === 'openai' && !image.hasKey && !settings?.hasKey) return;
  const chosen = ensurePlanCount(narrative, Array.isArray(plans) ? plans : [], minSceneCount());
  if (!chosen.length) return;
  state.flags = state.flags || {};
  state.flags.lastAutoImageTurn = state.turn;
  const record = state.history?.[state.history.length - 1];
  const items = [];
  for (const plan of chosen) {
    const item = await drawScene(state, record, narrative, plan, bubble);
    if (item?.keys?.length) items.push(item);
  }
  if (items.length) await persistIllustrations(state, record, items);
}

/** 读档后按存档里的引用还原绘卷，并保留重新生成能力。 */
function restoreIllustration(state, message, bubble) {
  const data = message?.illustrations;
  const items = Array.isArray(data?.items)
    ? data.items
    : data?.keys?.length
      ? [data]
      : [];
  for (const item of items) {
    if (!item?.keys?.length) continue;
    const { node } = createSceneFigure(state, message, message.content, item, bubble, item);
    void (async () => {
      try {
        const loaded = await getApi().illustrations.load(item.keys);
        const images = item.keys.map((key) => loaded?.images?.[key]).filter(Boolean);
        if (!images.length) {
          node.remove();
          return;
        }
        setIllustrationImages(node, images, item.title);
      } catch {
        node.remove();
      }
    })();
  }
}

async function requestStateSupplement(fullText, state, narrative, rawState) {
  try {
    const messages = [
      {
        role: 'system',
        content: '你是状态提取器。只输出一个合法的 JSON 对象，不要任何解释，不要代码块。'
      },
      {
        role: 'user',
        content: `叙事中明确提到资源或物品增减，但状态块遗漏了对应字段。请只补充遗漏的增量；若无法确定或实际没有变化，输出 {}。允许字段：stones, exp, addItems, removeItems, skills, itemDefs，数值为增量。

规则：
1. 只补充正文确实发生的获得或失去；只是清点已有物品、没有变化时输出 {}。
2. 正文首次出现的物品必须先写 itemDefs，再用 addItems 引用；itemDefs 格式为 [{"id":"英文id","name":"正文原名","kind":"consumable|material|equipment","desc":"一句描述","value":10}]，addItems 格式为 [{"id":"英文id","qty":1}]。丹药 kind 用 consumable，玉简与材料用 material。
3. 同一段列出多件物品时逐件输出，不能只写第一件。
4. 已有自定义物品：${Object.entries(state?.customItems || {})
          .slice(0, 30)
          .map(([id, def]) => `${id}（${def?.name || id}）`)
          .join('、') || '无'}

【已有状态块】${String(rawState || '{}').slice(0, 1200)}\n\n【叙事】\n${String(
          narrative || fullText
        ).slice(-2200)}`
      }
    ];
    const result = await getApi().llm.chat(uid('supp'), messages, {
      route: 'summary',
      temperature: 0.1,
      maxTokens: 500
    });
    if (!result.ok) return null;
    const raw = splitResponse(result.text).rawState ?? result.text;
    const parsed = parseStateDelta(raw, { customItems: state?.customItems });
    return parsed.errors.length ? null : parsed;
  } catch {
    return null;
  }
}

async function requestStateFix(fullText, state = null) {
  const api = getApi();
  const messages = [
    {
      role: 'system',
      content: '你是 JSON 修正器。只输出一个合法的 JSON 对象，不要任何解释，不要代码块。'
    },
    {
      role: 'user',
      content: `以下叙事文本末尾的状态块无法解析。请根据叙事推断本回合发生的数值变化，并只输出 JSON 对象。允许字段：hp, spirit, exp, stones, age, reputation, karma, attrs, itemDefs, addItems, removeItems, skills, flags, npcs, memoryAdd, memoryResolve, encounter, quests, sect, factions, timelineAdd, timeAdvance, summary。若无法判断，输出 {}。\n\n${String(fullText).slice(-2500)}`
    }
  ];
  const result = await api.llm.chat(uid('fix'), messages, {
    route: 'summary',
    temperature: 0.2,
    maxTokens: 320
  });
  if (!result.ok) return null;
  const raw = splitResponse(result.text).rawState ?? result.text;
  const parsed = parseStateDelta(raw, { customItems: state?.customItems });
  return parsed.errors.length ? null : parsed;
}

async function fixStateIssues(issues, narrative, state, baseDelta, checkTurn) {
  if (
    !state ||
    state !== getState() ||
    busy ||
    currentReqId ||
    Number(checkTurn) !== Number(state.turn)
  ) {
    toast('该状态检测已过期，请在当前回合内补全', 'warn', 2600);
    return false;
  }
  busy = true;
  updateComposerState();
  try {
    const patch = await requestStateAudit(narrative, state, issues, baseDelta);
    if (!patch) {
      toast('没有找到可补全的状态数据', 'warn', 2600);
      return false;
    }
    if (state !== getState() || Number(checkTurn) !== Number(state.turn)) {
      toast('状态检测已过期，补全结果未写入', 'warn', 2600);
      return false;
    }
    const applied = applyStateDelta(state, patch);
    if (!applied.changes.length) {
      toast('没有找到可补全的状态数据', 'warn', 2600);
      return false;
    }
    touch(state);
    renderAll();
    appendDeltaChips(applied.changes);
    appendSystem(`状态检测：已补全 ${applied.changes.join('、')}。`, 'info');
    addLog(state, 'state', `状态检测补全：${applied.changes.join('、')}`);
    try {
      await saveNow(state);
    } catch {
      /* 自动存档失败时保留内存中的补全结果 */
    }
    return true;
  } finally {
    busy = false;
    updateComposerState();
  }
}

async function requestStateAudit(narrative, state, issues, baseDelta) {
  try {
    const issueText = (issues || []).map((issue) => `- ${issue.text}`).join('\n');
    const messages = [
      {
        role: 'system',
        content: '你是状态补全器。只输出一个合法的 JSON 对象，不要任何解释，不要代码块。'
      },
      {
        role: 'user',
        content: `状态检测发现以下可能遗漏：\n${issueText}\n\n【已有状态块】${JSON.stringify(
          baseDelta || {}
        ).slice(0, 1200)}\n\n请只补充确实发生、且已有状态块没有包含的增量；已有字段不要重复输出。允许字段：timeAdvance, timeHours, proficiency, memoryAdd, stones, exp, addItems, removeItems, skills, npcs, quests。数值为增量；无法判断或没有变化则输出 {}。\n\n【叙事】\n${String(
          narrative || ''
        ).slice(-2400)}`
      }
    ];
    const result = await getApi().llm.chat(uid('audit'), messages, {
      route: 'summary',
      temperature: 0.1,
      maxTokens: 400
    });
    if (!result.ok) return null;
    const raw = splitResponse(result.text).rawState ?? result.text;
    const parsed = parseStateDelta(raw, { customItems: state?.customItems });
    if (parsed.errors.length) return null;
    return sanitizeAuditPatch(parsed.delta, baseDelta);
  } catch {
    return null;
  }
}

function sanitizeAuditPatch(patch, baseDelta) {
  if (!patch || typeof patch !== 'object') return null;
  const allowed = new Set([
    'timeAdvance',
    'timeHours',
    'proficiency',
    'memoryAdd',
    'stones',
    'exp',
    'addItems',
    'removeItems',
    'skills',
    'npcs',
    'quests'
  ]);
  const result = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.has(key)) continue;
    if (baseDelta && Object.prototype.hasOwnProperty.call(baseDelta, key)) {
      if (key !== 'proficiency') continue;
    }
    result[key] = value;
  }
  if (result.proficiency && typeof result.proficiency === 'object') {
    const existing =
      baseDelta?.proficiency && typeof baseDelta.proficiency === 'object'
        ? baseDelta.proficiency
        : {};
    for (const id of Object.keys(result.proficiency)) {
      if (Number(existing[id]) > 0) delete result.proficiency[id];
    }
    if (!Object.keys(result.proficiency).length) delete result.proficiency;
  }
  return Object.keys(result).length ? result : null;
}

function renderQuickActions() {
  const wrap = $('#quick-actions');
  clear(wrap);
  const state = getState();
  const addButton = (label, run, className = 'quick-btn') => {
    wrap.append(
      el(
        'button',
        {
          class: className,
          onclick: () => {
            if (!getState()) {
              toast('请先开启新游戏', 'warn');
              return;
            }
            run();
          }
        },
        label
      )
    );
  };

  if (state) {
    for (const action of locationActions(state)) {
      addButton(action.label, () => runLocationAction(action), 'quick-btn location');
    }
  }

  const actions = [
    { label: '推动剧情', run: pushStory },
    {
      label: '打坐修炼',
      run: () => {
        const current = getState();
        const weather = current ? weatherOf(current) : null;
        sendAction(`（此刻天色${weather?.name || '晴'}）我盘膝坐下，运转功法，缓缓吐纳灵气。`);
      }
    },
    { label: '探查四周', run: () => sendAction('我留神观察四周的动静。') },
    { label: '历练寻敌', run: openBattleDialog },
    { label: '探索秘境', run: openDungeonDialog },
    { label: '演武测试', run: openSandboxBattle },
    { label: '功法与技能', run: openSkillBookDialog },
    { label: '储物袋', run: openBagDialog },
    { label: '知识书', run: openCodexDialog },
    { label: '洞府', run: openCaveDialog },
    { label: '查看舆图', run: openMapDialog },
    { label: '绘制画卷', run: openImageGenDialog },
    { label: '冲击瓶颈', run: openBreakthroughDialog }
  ];
  for (const action of actions) addButton(action.label, action.run);
}

function runLocationAction(action) {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  if (busy) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  if (state.flags?.dead || state.flags?.ascended) {
    toast('此局已终，请开启新游戏', 'warn');
    return;
  }
  if (action.kind === 'market') {
    openMarketDialog();
    return;
  }
  if (action.kind === 'sect-mission') {
    handleSectMission();
    return;
  }
  if (action.kind === 'sect-exchange') {
    handleSectExchange();
    return;
  }

  let result = null;
  if (action.id === 'rest') result = restAtInn(state);
  else if (action.id === 'meditate') result = meditateRest(state);
  else if (action.id === 'gather') result = gatherAtNode(state);
  else if (action.id === 'ruin') result = searchRuin(state);
  if (!result) return;
  toast(result.message, result.ok ? 'success' : 'warn', result.ok ? 3200 : 2600);
  if (!result.ok) return;
  appendSystem(result.message, 'good');
  renderAll();
  saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
  if (result.encounter) {
    window.setTimeout(() => startEncounterBattle(result.encounter), 350);
  }
}

function openBagDialog() {
  const state = getState();
  if (!state) return;
  openBag({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

function openCodexDialog() {
  const state = getState();
  if (!state) return;
  openCodex({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

function openArtsDialog() {
  const state = getState();
  if (!state) return;
  openArts({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

function openCaveDialog() {
  const state = getState();
  if (!state) return;
  openCave({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    },
    onEncounter: (encounter) => startEncounterBattle(encounter),
    onNarrate: (message, kind = 'info') => appendSystem(message, kind === 'warn' ? 'warn' : 'good')
  });
}

function openMapDialog(selectedId) {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  if (busy) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  openMap({
    state,
    selectedId,
    onOpenMarket: openMarketDialog,
    onEnterPlace: (node, place) => {
      const result = enterMapPlace(state, place.id);
      if (!result.ok) return result;
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      return result;
    },
    onLeavePlace: () => {
      const result = leaveMapPlace(state);
      if (!result.ok) return result;
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      return result;
    },
    onTravel: (node) => {
      const result = travelTo(state, node.id);
      if (!result.ok) return result;
      appendSystem(result.message, 'good');
      if (result.event) {
        appendSystem(result.event.text, result.event.encounter ? 'warn' : 'info');
      }
      for (const item of evaluateAchievements(state)) {
        toast(`成就「${item.name}」 +${item.points} 传承点`, 'success', 3600);
      }
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      if (result.event?.encounter) {
        window.setTimeout(() => startEncounterBattle(result.event.encounter), 350);
      }
      void maybeTriggerEnding(state);
      return result;
    }
  });
}

function openMarketDialog() {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  openMarket({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

async function openImageGenDialog() {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  try {
    settings = await getApi().settings.get();
  } catch {
    /* 使用缓存设置 */
  }
  openImageGen({ state, settings, onNeedSettings: openSettingsDialog });
}

function openDungeonDialog() {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  if (busy) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  if (state.flags?.dead || state.flags?.ascended) {
    toast('此局已终，请开启新游戏', 'warn');
    return;
  }
  if (state.player.hp <= 1) {
    toast('气血不足，先服丹药或休整一二。', 'warn');
    return;
  }

  if (!state.dungeon || state.dungeon.status !== 'active') {
    const node = currentMapNode(state.map);
    createDungeon(state, {
      name: `${node?.name || '无名之地'}秘境`,
      danger: Math.max(1, Number(node?.danger) || 1)
    });
    saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
  }

  let battleWon = false;
  openDungeon({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      void maybeTriggerEnding(state);
    },
    onBattle: (encounter, done) => {
      battleWon = false;
      openBattle({
        state,
        encounter,
        onFinished: (result) => {
          recordBattleOutcome(state, result);
          battleWon = result.winner === 'player';
        },
        onClosed: () => done(battleWon),
        onChanged: (finished) => {
          renderAll();
          if (finished) {
            saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
          }
        }
      });
    }
  });
}

function openBattleDialog() {
  const state = getState();
  if (!state) return;
  if (state.player.hp <= 1) {
    toast('气血不足，先服丹药或休整一二。', 'warn');
    return;
  }
  openBattle({
    state,
    onFinished: (result) => recordBattleOutcome(state, result),
    onChanged: (finished) => {
      renderAll();
      if (finished) {
        saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      }
    }
  });
}

function startEncounterBattle(encounter) {
  const state = getState();
  if (!state || !encounter?.name) return;
  if (state.flags?.dead || state.flags?.ascended) return;
  const enrich = (enemy) => {
    const npc = (state.npcs || []).find((item) => item.name === enemy?.name);
    return npc?.skills?.length && !enemy.skills ? { ...enemy, skills: npc.skills } : enemy;
  };
  const enriched = {
    ...enrich(encounter),
    enemies: (encounter.enemies || []).map(enrich)
  };
  openBattle({
    state,
    encounter: enriched,
    onFinished: (result) => recordBattleOutcome(state, result),
    onChanged: (finished) => {
      renderAll();
      if (finished) {
        saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      }
    }
  });
}

function recordBattleOutcome(state, result) {
  if (!state || !result?.narrative) return;
  if (result.winner === 'player') {
    state.flags.battlesWon = (Number(state.flags.battlesWon) || 0) + 1;
  }
  pushHistory(state, 'assistant', result.narrative);
  const lastMessage = state.history[state.history.length - 1];
  if (lastMessage) lastMessage.kind = 'battle';
  clearChoices();
  appendAssistantCard(result.narrative);
  if (result.winner === 'fled') {
    appendSystem('你已脱离战斗，可以继续行动。', 'info');
  }
  if (!state.flags?.dead && !state.flags?.ascended) {
    void autoGenerateChoices(state, lastMessage, result.narrative, state.turn);
  }
  addTimeline(state, {
    kind: 'battle',
    title:
      result.winner === 'player'
        ? '斗法得胜'
        : result.winner === 'enemy'
          ? '斗法落败'
          : '全身而退',
    text: result.narrative
  });
  for (const item of evaluateAchievements(state)) {
    toast(`成就「${item.name}」 +${item.points} 传承点`, 'success', 3600);
  }
  touch(state);
  void maybeTriggerEnding(state);
}

function checkSectRankUp(state, beforeRank) {
  const sect = state?.player?.sect;
  if (!sect?.name || !beforeRank || !sect.rank || sect.rank === beforeRank) return;
  const index = Math.max(0, ['记名弟子', '外门弟子', '内门弟子', '真传弟子', '执事', '长老'].indexOf(sect.rank));
  const bonus = (index + 1) * 60;
  state.player.stones += bonus;
  addTimeline(state, {
    kind: 'sect',
    title: `晋升${sect.rank}`,
    text: `${sect.name}念你贡献卓著，赐下灵石 ${bonus}。`
  });
  addLog(state, 'quest', `晋升${sect.rank}，得宗门赏赐灵石 ${bonus}。`);
  toast(`晋升${sect.rank}，宗门赏赐灵石 ${bonus}`, 'success', 4000);
}

function handleSectExchange(entryId) {
  const state = getState();
  if (!state) return;
  const result = exchangeSectItem(state, entryId);
  toast(result.message, result.ok ? 'success' : 'warn', 3600);
  if (!result.ok) return;
  for (const item of evaluateAchievements(state)) {
    toast(`成就「${item.name}」 +${item.points} 传承点`, 'success', 3600);
  }
  renderAll();
  saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
}

function handleSectMission(boardId) {
  const state = getState();
  if (!state) return;
  const result = acceptSectMission(state, boardId);
  toast(result.message, result.ok ? 'success' : 'warn', 3600);
  if (!result.ok) return;
  renderAll();
  saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
}

let endingPending = false;

async function maybeTriggerEnding(state) {
  if (!state || state.ending || endingPending) return false;
  const ending = endingOf(state);
  if (!ending) return false;

  endingPending = true;
  try {
    for (const item of evaluateAchievements(state)) {
      toast(`成就「${item.name}」 +${item.points} 传承点`, 'success', 3600);
    }
    const award = legacyAward(state);
    let total = award.points;
    try {
      const result = await getApi().legacy.award({
        points: award.points,
        realm: state.player?.realm || 0,
        unlocked: (state.achievements || []).map((item) => item.id)
      });
      if (result?.ok) total = result.points;
    } catch {
      /* 传承存储失败不影响结局展示 */
    }
    state.ending = {
      type: ending.type,
      title: ending.title,
      text: ending.text,
      turn: Math.max(0, Number(state.turn) || 0),
      legacyEarned: award.points,
      legacyTotal: total
    };
    addTimeline(state, { kind: 'event', title: ending.title, text: ending.text });
    addLog(state, ending.type === 'ascended' ? 'system' : 'danger', `仙途终章：${ending.title}。`);
    touch(state);
    try {
      await saveNow(state);
    } catch (error) {
      toast(`存档失败：${error.message}`, 'error');
    }
    renderAll();
    openEnding({ state, onRestart: openNewGameDialog });
    return true;
  } finally {
    endingPending = false;
  }
}

function openSandboxBattle() {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  if (busy) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  openBattle({
    state,
    sandbox: true,
    onChanged: () => renderAll()
  });
}

function openSkillBookDialog(initialFilter = 'all') {
  const state = getState();
  if (!state) {
    toast('请先开启新游戏', 'warn');
    return;
  }
  openSkillBook({
    state,
    initialFilter,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

function openBreakthroughDialog() {
  const state = getState();
  if (!state) return;
  if (!isReadyToBreakthrough(state.player)) {
    toast('修为未至圆满，尚不能冲击瓶颈', 'warn');
    return;
  }

  let useElixir = false;
  const infoBox = el('div', { class: 'breakdown' });
  const elixirBox = el('input', { type: 'checkbox' });
  const elixirLabel = el('label', { class: 'checkbox-field' }, elixirBox, '服用破境丹（成功率 +18%）');

  const updateInfo = () => {
    const info = breakthroughInfo(state, { useElixir });
    clear(infoBox);
    infoBox.append(
      ...[
        breakdownRow('基础成功率', `${info.base}%`),
        breakdownRow('伤势影响', `-${info.injury}%`),
        breakdownRow('心魔影响', `-${info.heartDemon}%`),
        breakdownRow('灵根加成', `+${info.root}%`),
        breakdownRow('命格加成', `${info.trait >= 0 ? '+' : ''}${info.trait}%`),
        breakdownRow('悟性加成', `+${info.wit}%`),
        info.formation ? breakdownRow('阵法加成', `+${info.formation}%`) : null,
        info.cave ? breakdownRow('洞府加成', `+${info.cave}%`) : null,
        breakdownRow('丹药加成', `+${info.elixir}%`),
        breakdownRow('合计成功率', `${info.chance}%`, true)
      ].filter(Boolean)
    );
    elixirBox.disabled = !info.hasElixir;
  };

  elixirBox.addEventListener('change', () => {
    useElixir = elixirBox.checked;
    updateInfo();
  });
  updateInfo();

  const body = el(
    'div',
    { class: 'form' },
    el('p', { class: 'muted' }, `当前境界：${realmTitle(state.player)}。失败将折损寿元与修为，并滋生心魔。`),
    infoBox,
    elixirLabel
  );

  const footer = el(
    'div',
    { class: 'modal-actions' },
    el('button', { class: 'ghost', onclick: () => forceClose() }, '再等等'),
    el(
      'button',
      {
        class: 'primary',
        onclick: async () => {
          const result = attemptBreakthrough(state, { useElixir });
          if (!result.ok) {
            toast(result.message, 'warn');
            return;
          }
          forceClose();
          appendSystem(
            `【冲击瓶颈】掷出 ${result.roll}，成功率 ${result.chance}%。`,
            result.success ? 'good' : 'error'
          );
          for (const message of result.messages) {
            appendSystem(message, result.success ? 'good' : 'error');
          }
          touch(state);
          for (const item of evaluateAchievements(state)) {
            toast(`成就「${item.name}」 +${item.points} 传承点`, 'success', 3600);
          }
          renderAll();
          try {
            await saveNow(state);
          } catch (error) {
            toast(`存档失败：${error.message}`, 'error');
          }
          void maybeTriggerEnding(state);
        }
      },
      '冲击瓶颈'
    )
  );

  openModal({ title: '冲击瓶颈', body, footer, width: '560px' });
}
function breakdownRow(label, value, highlight = false) {
  return el(
    'div',
    { class: `breakdown-row ${highlight ? 'highlight' : ''}` },
    el('span', {}, label),
    el('b', {}, value)
  );
}

function rightPanelHandlers(state) {
  return {
    onOpenMap: openMapDialog,
    onOpenWorldMap: () => {
      const node = currentMapNode(state?.map);
      openWorldMap({ state, focusName: node?.name || state?.startScene?.name || '' });
    },
    onOpenNpc: openNpcDetailDialog,
    onOpenBeast: openBeastDetailDialog,
    onForgetMemory: forgetMemoryEntry,
    onSectExchange: handleSectExchange,
    onSectMission: handleSectMission,
    onOpenEnding: () => openEnding({ state, onRestart: openNewGameDialog })
  };
}

function renderAll() {
  const state = getState();
  if (state) ensureSectBoard(state);
  renderLeftPanel($('#left-panel'), state, {
    onBreakthrough: openBreakthroughDialog,
    onBag: openBagDialog,
    onSkills: openSkillBookDialog,
    onSandbox: openSandboxBattle,
    onMeditate: () => sendAction('我盘膝坐下，运转功法，缓缓吐纳灵气。')
  });
  renderRightPanel($('#right-body'), state, rightTab, rightPanelHandlers(state));
  renderSceneBar(state);
  renderQuickActions();
  updateComposerState();

  $('#save-name').textContent = state ? state.name : '未开局';
  $('#save-time').textContent = state
    ? `第 ${state.turn} 回合 · ${new Date(state.updatedAt).toLocaleString('zh-CN')}`
    : '选择灵根与出身，踏入仙途';
}

function renderSceneBar(state) {
  if (!state) {
    $('#scene-location').textContent = '尚未开局';
    $('#scene-time').textContent = '—';
    $('#scene-weather').textContent = '—';
    $('#scene-realm').textContent = '—';
    return;
  }
  const weather = weatherOf(state);
  const period = periodOf(state.time);
  $('#scene-location').textContent = `所在：${state.location}`;
  $('#scene-time').textContent = `第 ${state.time.year} 年 ${state.time.month} 月 ${state.time.day} 日 · ${period.name}`;
  $('#scene-time').title = `${period.name}（${period.range}）`;
  $('#scene-weather').textContent = `天色：${weather.name}`;
  $('#scene-weather').title = weather.desc;
  $('#scene-realm').textContent = `${state.name} · ${realmTitle(state.player)}`;
}

function updateComposerState() {
  const state = getState();
  const terminal = !state || state.flags?.dead || state.flags?.ascended;
  const input = $('#action-input');
  const send = $('#send-btn');
  const stop = $('#stop-btn');

  input.disabled = terminal || busy;
  send.disabled = terminal || busy;
  stop.classList.toggle('hidden', !busy);

  if (!state) input.placeholder = '尚未开局……';
  else if (terminal) input.placeholder = '此局已终，请开启新游戏。';
  else if (busy) input.placeholder = '正在推演……';
  else input.placeholder = '写下你的行动……（Enter 发送，Shift+Enter 换行）';

  renderComposerHint();
}

function renderComposerHint() {
  const state = getState();
  const hint = $('#composer-hint');
  if (!state) {
    hint.textContent = '尚未开局。';
  } else if (state.flags?.dead) {
    hint.textContent = '此局已终，请开启新游戏。';
  } else if (state.flags?.ascended) {
    hint.textContent = '你已渡劫飞升，此界故事告一段落。';
  } else if (busy) {
    hint.textContent = '正在推演……';
  } else if (!settings?.hasKey) {
    hint.textContent = '未配置 API Key：请打开「设置」填写，否则无法生成剧情。';
    hint.classList.add('warn');
  } else {
    hint.textContent =
      'Enter 发送 · Shift + Enter 换行 · Ctrl + S 保存 · M 舆图 · B 储物袋 · J 日志 · 每回合自动存档';
    hint.classList.remove('warn');
  }
}

boot();
