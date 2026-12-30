import {craftSummon} from './game/summons.js';
import {canRetryPet,evolvePets} from './game/pet-turn.js';
import {bonded} from './game/spirit-care.js';
import { showIntro } from './ui/intro.js';
import { settleScene } from './game/npc-scene.js';
import {evolveRoster,canRetryPerson} from './game/npc-turn.js';
import {findPerson} from './game/npc-details.js';
import {wildEncounter,matchWild} from './game/ecology.js';
import {staminaOf} from './game/stats.js';
import {openFactionBook} from './ui/faction-book.js';
import {syncFactions,factionConflict,registerFactions,factionContext,profileRule,factionEvidence} from './game/faction-book.js';
import {invokeLegend} from './game/legend-actions.js';
import {configuredFor} from '../../shared/model-routes.js';
import {planStoryAction,performStoryAction,actionMessages,actionProse,localActionProse,ruleChoices} from './game/story-actions.js';
import {storyBatch,storyEvent,acknowledgeEvents,deliverScenes} from './game/story-events.js';
import { liteEffects } from './ui/battle-quality.js';
import { settleDao,gifts } from './game/dao.js';
import { play as daoSound } from './sfx.js';
import { count as tally, equip } from './game/marks.js';
import { inheritLife } from './game/lives.js';
import { openLives } from './ui/lives.js';
import { gates } from './game/tribulation.js';
import { intervene } from './game/tempest.js';
import { tempestPanel } from './ui/tempest.js';
import { answer } from './game/causality.js';
import { ledger } from './ui/causality.js';
import { exploreSite, settleSiteHunt } from './game/exploration.js';
import { ambush, settleHunt } from './game/relic-history.js';
import { choiceLimit, cleanChoices, lengthRange } from './game/narration.js';
import { $, $$, el, clear } from './util/dom.js';
import { battleReport, followUps, storyMessages, requestBattleStory, storyStillCurrent } from './game/battle-story.js';
import { uid } from './util/id.js';
import { extractSpeakerNames } from './util/dialogue.js';
import { getApi } from './core/api.js';
import { getState, setState, newGame as startGameState } from './core/state.js';
import {
  saveNow as persistSave,
  getActiveSaveId,
  setActiveSaveId,
  getActivePresetId,
  setActivePresetId
} from './core/persist.js';
import {
  initModal,
  toast,
  confirmDialog,
  forceClose,
  openModal,
  isModalOpen,
  promptDialog
} from './ui/modal.js';
import { initFpsMeter } from './ui/fps-meter.js';
import { createRunTracker } from './ui/run-status.js';
import {
  EVOLUTION_STAGES,
  buildEvolutionMessages,
  parseEvolutionDelta
} from './game/evolution.js';
import {
  initNarrative,
  clearNarrative,
  appendBubble,
  appendAssistantCard,
  appendBattleCard,
  updateBattleCard,
  appendSystem,
  appendActionReceipt,
  startStream,
  updateStream,
  endStream,
  readFromStart,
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
import { acceptSaga, settleSagaFight, questAction, takeQuestNotices } from './game/state.js';
import { pending, tracked, nextGoal, questDestination, questNode, questDay } from './game/quest-progress.js';
import { WORLD_POIS } from './game/worldmap.js';
import { questBook, renderLeftPanel, renderRightPanel } from './ui/panel.js';
import { localOpening } from './game/opening.js';
import { openNewGame } from './ui/newgame.js';
import { openSettings } from './ui/settings.js';
import { openSaves } from './ui/saves.js';
import { openLorebook } from './ui/lorebook.js';
import { openGallery } from './ui/gallery.js';
import { openPresets } from './ui/presets.js';
import { openBag } from './ui/bag.js';
import { openBattle } from './ui/battle.js';
import { storyBattle, matchSpar } from './game/battle-trigger.js';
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
import { openTimeEditDialog } from './ui/time-edit.js';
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
import { reconcileStory } from './game/story-sync.js';
import {
  ensurePlanCount,
  extractIllustrationPlans,
  isEnglishPrompt,
  parseIllustrationReply,
  sanitizeEnglishPrompt
} from './game/illustration.js';
import {
  LEGACY_BOONS,
  endingOf,
  ACHIEVEMENT_MAP,
  legacyAward
} from './game/achievements.js';
import { ensureSectBoard, exchangeSectItem, acceptSectMission } from './game/sect.js';
import { createDungeon } from './game/dungeon.js';
import { weatherOf } from './game/weather.js';
import { worldNewsPrompt, writeWorldNews } from './game/world-news.js';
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
  applyStateDelta, confirmedSkillDelta,
  addLog,
  addTimeline,
  advanceHours,
  advanceTime,
  enterMapPlace,
  leaveMapPlace,
  syncRealmFromNarration,
  touch,
  travelTo,
  meetWanderer, upsertNpc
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
import { forgetMemory, toggleMemoryPin, resolveMemory, PIN_LIMIT } from './game/memory.js';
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
let runTracker = null;
let rosterJob=null;
function perPerson(){
  return settings?.gen?.individualNpcs!==false && configuredFor(settings,'npc');
}
function perPet(state){
  return settings?.gen?.individualPets!==false && state.beasts?.some(bonded) && configuredFor(settings,'npc');
}
async function retryPerson(state,since,story,tracker,target){
  if(busy) return toast('请等本轮推演结束后再重试','warn');
  if(getState()!==state || runTracker!==tracker || !(target.pet?canRetryPet:canRetryPerson)(state,target))
    return toast('回合或人物状态已变化，不能重试旧近况','warn');
  busy=true;
  updateComposerState();
  try{
    await runRoster(state,since,story,tracker,target);
    if(getState()!==state) return;
    renderAll();
    await saveNow(state).catch(error=>toast('存档失败：'+error.message,'error'));
  }finally{
    busy=false;
    tracker.complete();
    updateComposerState();
  }
}

async function runRoster(state,since,story,tracker,retry){
  const job=rosterJob={stop:false,id:null};
  currentReqId=null;
  try{
    const options={since,story,tracker,retry,
      onRetry:target=>retryPerson(state,since,story,tracker,target),
      active:()=>!job.stop&&state===getState(),
      request:async messages=>{
        const id=job.id=uid('npc-life');
        let timer;
        try{
          return await Promise.race([getApi().llm.chat(id,messages,{route:'npc',temperature:0.65,maxTokens:500}),
            new Promise(resolve=>{timer=setTimeout(()=>{
              resolve({ok:false,error:'推演超时'});
              Promise.resolve(getApi().llm.abort(id)).catch(()=>{});
            },90000);})]);
        }finally{clearTimeout(timer);job.id=null;}
      }};
    if(retry ? retry.npc : perPerson()) await evolveRoster(state,options);
    if(retry ? retry.pet : perPet(state)) await evolvePets(state,options);
    if(getState()===state) touch(state);
  }finally{rosterJob=null;}
}

/** 分阶段演化：正文只写故事，随后并行结算角色/地图/物品。默认开启，可在设置关闭回退到单请求模式。 */
export function stagedEvolutionEnabled() {
  try {
    return localStorage.getItem('wendao:staged-evolution') !== '0';
  } catch {
    return true;
  }
}


let intro;
async function boot() {
  initModal();
  initNarrative($('#narrative'));
  bindEvents();
  renderQuickActions();
  initFpsMeter();

  try {
    const api = getApi();
    const [nextSettings, nextLore, nextPresets] = await Promise.all([
      api.settings.get(),
      api.lore.activeEntries(),
      api.presets.list()
    ]);
    settings = nextSettings;
    applyReadingSettings(settings?.reading);
    intro=showIntro(() => openNewGameDialog(),openSavesDialog,openSettingsDialog,settings?.reading?.reduceMotion);
    delete document.body.dataset.launch;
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
        if(full.fromBackup) toast('主存档损坏，已恢复上次完整进度','warn',5000);
        loadWithSkills(full);
        setActiveSaveId(full.id);
        syncPresetSelection(full);
        renderAll();
        renderNarrativeFromState();
        intro.ready(() => { intro.close(); void maybeTriggerEnding(full); });
        return;
      }
    }

    syncPresetSelection(null);
    renderAll();
    appendSystem('尚未开局。点击「新游戏」，选择灵根与出身，踏入仙途。', 'info');
    intro.ready();
  } catch (error) {
    console.error(error);
    delete document.body.dataset.launch;
    intro?.close();
    document.getElementById('dao-intro')?.remove();
    toast(`启动失败：${error.message}`, 'error', 6000);
  }
}

function bindEvents() {
  const readingToggle = $('#reading-toggle');
  readingToggle.addEventListener('click', () => {
    const story = $('#narrative');
    const atEnd = story.scrollHeight - story.scrollTop - story.clientHeight < 32;
    const top = story.getBoundingClientRect().top;
    const anchor = [...story.children].find(node => node.getBoundingClientRect().bottom > top);
    const offset = anchor?.getBoundingClientRect().top;
    const active = $('.workspace').classList.toggle('reading-only');
    document.body.classList.toggle('story-focus',active);
    readingToggle.setAttribute('aria-pressed', String(active));
    readingToggle.textContent = active ? '退出静读' : '静读';
    readingToggle.title = active ? '退出静读' : '静读正文';
    if (atEnd) story.scrollTop = story.scrollHeight;
    else if (anchor) story.scrollTop += anchor.getBoundingClientRect().top - offset;
  });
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

  // 顶栏入口统一走委托，底部「更多」里动态生成的按钮也能用
  document.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-open]');
    if (!button) return;
    openers[button.dataset.open]?.();
  });

  $('#right-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tab]');
    if (!button) return;
    switchRightTab(button.dataset.tab);
  });

  document.addEventListener('keydown', (event) => {
    if (isModalOpen() || event.isComposing || event.keyCode === 229) return;
    const target = event.target;
    const tag = target?.tagName?.toLowerCase();
    if (target !== input && (['input', 'textarea', 'select'].includes(tag) || target?.isContentEditable)) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!event.repeat) void manualSave();
      return;
    }
    if (target === input || mod || event.altKey) return;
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
    } else if (['1', '2', '3', '4', '5'].includes(key)) {
      if (chooseVisibleOption(Number(key) - 1)) event.preventDefault();
    }
  });

  $('#scene-time').addEventListener('click', () => {
    const state = getState();
    if (!state) return;
    openTimeEditDialog(state, {
      onConfirm: () => {
        renderAll();
        saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      }
    });
  });

  $('#send-btn').addEventListener('click', () => sendAction($('#action-input').value));
  $('#stop-btn').addEventListener('click', async () => {
    if(busy && rosterJob){
      rosterJob.stop=true;
      if(rosterJob.id) await getApi().llm.abort(rosterJob.id);
      toast('已停止后续人物推演，保留本轮已完成的结果。','info');
      return;
    }
    if (busy && currentReqId) {
      await getApi().llm.abort(currentReqId);
      toast('正在中止生成……', 'info');
    }
  });

  const input = $('#action-input');
  input.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) sendAction(input.value);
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
      const oldLimit = choiceLimit(settings?.gen?.narration);
      settings = next;
      const last = getState()?.history?.at(-1);
      if (!busy && oldLimit !== choiceLimit(next?.gen?.narration) && last?.role === 'assistant' &&
          !getState().flags?.dead && !getState().flags?.ascended) {
        presentChoices(last.choices || extractChoices(last.content).choices, true);
      }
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
  body.classList.toggle('fx-lite', liteEffects());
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

function loadWithSkills(full){
  const known=new Set(full.player?.skills||[]);
  const migrate=!full.flags?.storySkills76;
  setState(full);
  const added=full.player.skills.filter(name=>!known.has(name));
  if(added.length) toast('旧档补录技能：'+added.join('、'),'success',5500);
  if(awardDao(full)||migrate) persistSave(full).catch(e=>toast('补录存档失败：'+e.message,'error'));
}

function openSavesDialog() {
  openSaves({
    currentState: getState(),
    onLoad: async (full) => {
      intro.close();
      clearTurnStack(full.id);
      loadWithSkills(full);
      setActiveSaveId(full.id);
      syncPresetSelection(full);
      renderAll();
      renderNarrativeFromState();
      if(full.fromBackup) toast('主存档损坏，已恢复上次完整进度','warn',5000);
      else toast('存档已读取', 'success');
      void maybeTriggerEnding(full);
    },
    onChanged: () => renderAll()
  });
}

async function openRenameDialog() {
  const state = getState();
  if (!state) return;
  const next = await promptDialog({
    title: '改换道号',
    label: '道号（最多 12 字）',
    value: state.name || '',
    okText: '确定'
  });
  if (!next) return;
  if (next.length > 12) {
    toast('道号最多 12 个字', 'warn');
    return;
  }
  if (next === state.name) return;
  state.name = next;
  renderAll();
  saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
  toast(`道号已改为「${next}」`, 'success');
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
    onTalk:b=>{
      if(getState()!==state || b.care?.form!=='human' || b.status!=='bonded') return;
      return sendAction('我与已经化形的灵兽「'+b.name+'」谈起一路所见。',{extraInstruction:'让这只'+b.species+'以'+b.care.temper+'的性情回应，保留原契约和身份，不另建人物。'});
    },
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
    }
  });
}

async function changeMemory(state, key, id, entry = null) {
  if (busy || rewinding) return toast('请等本轮推演结束。','warn');
  if (entry) {
    const ok = await confirmDialog({title:'了结旧事',message:'将「' + entry.text + '」记为已了结并移入旧卷？此操作不会改变任务和奖励。',okText:'移入旧卷'});
    if (!ok || state !== getState() || busy || rewinding || !resolveMemory(state,id).length) return;
  } else if (!toggleMemoryPin(state,key,id)) {
    return toast('至多铭记 ' + PIN_LIMIT + ' 条，请先取消一条。','warn');
  }
  touch(state);
  renderAll();
  saveNow(state).catch(error=>toast('存档失败：' + error.message,'error'));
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

async function openNewGameDialog(rebirth) {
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
  const generateLife=configuredFor(settings,'opening')?async messages=>{
    const id=uid('biography');
    let timer;
    try{
      const result=await Promise.race([
        getApi().llm.chat(id,messages,{route:'opening',temperature:0.95,maxTokens:3600}),
        new Promise(resolve=>{timer=setTimeout(()=>{
          resolve(null);
          Promise.resolve(getApi().llm.abort(id)).catch(()=>{});
        },90000);})
      ]);
      return result?.ok?result.text:'';
    }finally{clearTimeout(timer);}
  }:null;
  openNewGame({ legacy,generateLife, quiet:!!rebirth?.previous?.daoQuiet, onStart: config=>startNewGame(config,rebirth?.previous===state && state?.ending ? rebirth : null) });
}

async function startNewGame(config,rebirth) {
  let legacyBoonId = '';
  if (config.legacyBoonId) {
    const boon = LEGACY_BOONS.find((item) => item.id === config.legacyBoonId);
    if (boon) {
      try {
        const spent = await getApi().legacy.spend(boon.cost);
        if (spent?.ok) legacyBoonId = boon.id;
        else toast('传承点不足，未能带入遗泽。', 'warn', 4000);
      } catch {
        toast('传承点扣除未确认，本局未带入遗泽。','warn',5000);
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
  const echo=rebirth && inheritLife(rebirth.previous,state,rebirth.seal);
  if(echo) state.lineage.echo=echo;
  state.daoQuiet=!!config.daoQuiet;
  const opening=localOpening(state);
  registerFactions(state,opening.text);
  pushHistory(state,'assistant',echo ? echo+'\n\n'+opening.text : opening.text);
  const first=state.history.at(-1);
  first.choices=opening.choices;
  state.opening.source='local';
  addLog(state, 'system', `仙途伊始：${state.name}。`);
  touch(state);
  setActiveSaveId(state.id);
  clearTurnStack(state.id);
  intro.close();

  renderAll();
  renderNarrativeFromState();

  try {
    await saveNow(state);
  } catch (error) {
    toast(`存档写入失败：${error.message}`, 'error');
  }
  toast('仙途已启，愿道心澄明。','info');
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
      const bubble = message.battleReport ? appendBattleCard(message) : appendAssistantCard(parsed.body);
      restoreIllustration(state, message, bubble);
      if(message.actionFacts && message.actionFacts!==message.content) appendActionReceipt(message.actionFacts);
      if(Array.isArray(message.interludes)) for(const line of message.interludes) appendSystem(line,'interlude');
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

  if (state.flags?.dead) appendSystem(state.flags.deathType === 'battle' ? '你已在斗法中陨落，请开启新游戏。' : '寿元已尽，你的意识沉入无边黑暗……请开启新游戏。', 'error');
  else if (state.flags?.ascended) appendSystem('天门洞开，你已渡劫飞升，此界故事告一段落。', 'info');
  else presentChoices(lastChoices);
}

function handleChoice(choice) {
  sendAction(choice);
}

function presentChoices(values, keepPosition = false) {
  const prefs = settings?.gen?.narration;
  if (!choiceLimit(prefs)) return clearChoices();
  return showChoices(cleanChoices(values,prefs,getState()), { ...choiceHandlers(), keepPosition });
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
  if (!choiceLimit(settings.gen?.narration)) return { choices: [], error: '' };
  if (!configuredFor(settings,'choices')) {
    return { choices: [], error: '尚未配置 API Key，无法生成行动选项' };
  }
  try {
    const result = await getApi().llm.chat(
      uid('choice'),
      buildChoiceMessages({
        state,
        story,
        narration: settings.gen?.narration,
        previous: state.history.at(-1)?.choices || [],
        prompt: settings?.gen?.choicePrompt || ''
      }),
      {
        route:'choices',
        temperature: Math.min(1.2, Number(settings?.gen?.temperature) || 0.8),
        maxTokens: 600
      }
    );
    if (!result.ok) {
      return { choices: [], error: result.error || '生成行动选项失败' };
    }
    const choices = cleanChoices(parseChoiceList(result.text || ''), settings.gen?.narration, state);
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
  presentChoices([]);
  setChoicesBusy(true);
  const { choices, error } = await requestChoices(state, story);
  if (getState() !== state || state.turn !== turn || state.history.at(-1) !== message) return;
  if (busy || message.interludes?.length) {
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
  presentChoices(choices,true);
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

  pendingStories.delete(lastAssistant);
  setChoicesBusy(true);
  const { choices, error } = await requestChoices(state, lastAssistant.content || '');
  if (getState() !== state || state.history.at(-1) !== lastAssistant || busy) return;
  setChoicesBusy(false);
  if (!choices.length) {
    if (!configuredFor(settings,'choices')) openSettingsDialog();
    toast(error || '未能生成有效的行动选项，请重试或调整提示词', 'warn', 4200);
    return;
  }
  lastAssistant.choices = choices;
  touch(state);
  if (state.history.filter((message) => message.role === 'assistant').pop() === lastAssistant) {
    presentChoices(choices);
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
    if (!configuredFor(next,current.history.at(-1)?.actionFacts?'action':'narrative')) {
      toast('尚未配置 API Key，无法重生成', 'warn', 3600);
      openSettingsDialog();
      return;
    }
  } catch (error) {
    toast(`设置读取失败：${error.message}`, 'error');
    return;
  }

  const last=current.history.at(-1);
  if(last?.actionFacts){
    // 重写只改文字。不能重掷途中遭遇、闭关收益或代替玩家再选一次。
    if(getState()!==current || busy) return;
    busy=true;
    currentReqId=uid('rewrite');
    updateComposerState();
    try{
      const messages=actionMessages({...current,history:record.state.history},record.userText,{facts:last.actionFacts},[],settings?.gen?.narration);
      const reply=await getApi().llm.chat(currentReqId,messages,{route:'action',temperature:0.7,maxTokens:450});
      const prose=reply?.ok && !reply.aborted && actionProse(reply.text);
      if(!prose || current!==getState() || current.history.at(-1)!==last) return;
      if(factionConflict(current,prose)) return toast('重写与势力志冲突，已保留原文','warn');
      registerFactions(current,prose);
      last.content=prose;
      renderNarrativeFromState();
      await persistSave(current);
    }catch(error){toast('重写未完成：'+error.message,'warn');}
    finally{busy=false;currentReqId=null;updateComposerState();}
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

/** 限流时返回需要等待的秒数（0 表示不是限流）。 */
function rateLimitDelay(message) {
  const text = String(message || '');
  if (!(/429|rate.?limit|too many requests|限流/i.test(text))) return 0;
  const matched =
    text.match(/retry in\s*(\d+)\s*s/i) || text.match(/retry[-_ ]after["':\s]+(\d+)/i);
  const seconds = matched ? Number(matched[1]) : 5;
  return Math.min(30, Math.max(1, Math.round(Number(seconds) || 5)));
}

/** 把接口原始报错翻译成一句能看懂的话。 */
function describeLlmError(message) {
  const text = String(message || '').replace(/\s+/g, ' ').trim();
  if (!text) return '模型未返回任何内容';
  if (/429|rate.?limit|too many requests|限流/i.test(text)) {
    return '模型接口限流（429），稍等片刻再试';
  }
  if (/401|unauthorized|invalid api key|incorrect api key|api key/i.test(text)) {
    return 'API Key 无效或未授权，请到设置里检查';
  }
  if (/403|forbidden/i.test(text)) return '接口拒绝访问（403），请检查账号权限或模型名';
  if (/404|model not found|no such model/i.test(text)) return '模型不存在，请到设置里检查模型名';
  if (/timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|network|socket/i.test(text)) {
    return '网络连接失败，请检查网络或代理后重试';
  }
  if (/\b5\d\d\b/.test(text) && /error|code|status/i.test(text)) {
    return '模型服务暂时不可用（5xx），请稍后再试';
  }
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

/** 单路演化：限流自动重试一次，其余错误由运行详情里的「重试」单独重跑。 */
async function callEvolutionStage(stage, ctx, tracker) {
  tracker.start(stage.key, stage.label);
  const startedAt = Date.now();
  let result;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const messages = buildEvolutionMessages(stage.key, ctx);
      result = await getApi().llm.chat(uid(`evo-${stage.key}`), messages, {
        route: stage.key,
        temperature: 0.1,
        maxTokens: 1200
      });
    } catch (error) {
      result = { ok: false, error: error.message };
    }
    if (result?.aborted) break;
    if (result?.ok) {
      const parsed = parseEvolutionDelta(stage.key, result.text, {
        customItems: ctx.state.customItems, battlePending: ctx.battlePending
      });
      if (!parsed.errors.length) {
        if (stage.key==='map') ctx.journey=parsed.delta;
        return () => {
          if(ctx.individualNpcs) delete parsed.delta.npcEpisode;
          const notes = reconcileStory(parsed.delta,ctx,stage.key);
          for (const note of [...(parsed.warnings || []),...notes]) addLog(ctx.state,'system',note);
          const applied = applyStateDelta(ctx.state, parsed.delta,{narrative:ctx.narrative,sceneReports:ctx.sceneReports,journey:ctx.journey,commissionBatch:ctx.commissionBatch});
          Object.assign(ctx.delta, parsed.delta);
          if (stage.key === 'map') ctx.mapReady = true;
          tracker.finish(stage.key, {
            ms: Date.now() - startedAt, response: parsed.raw, changes: applied.changes
          });
          return applied;
        };
      }
      result = { ok: false, error: '演化结果不是有效 JSON' };
    }
    const wait = rateLimitDelay(result?.error);
    if (attempt === 2) break;
    if (wait) {
      tracker.note(stage.key, `限流，${wait} 秒后自动重试`);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    } else if (result?.error === '演化结果不是有效 JSON') {
      // JSON 被截断或掺了说明文字：立刻重跑一次，不必等限流
      tracker.note(stage.key, '返回不是有效 JSON，自动重试一次');
    } else {
      break;
    }
  }
  const message = describeLlmError(result?.error || '演化失败');
  tracker.fail(stage.key, message, () => void retryEvolutionStage(stage, ctx, tracker));
  addLog(ctx.state, 'danger', `${stage.label}失败：${message}（可在运行详情中重试）`);
  return null;
}

async function retryEvolutionStage(stage, ctx, tracker) {
  if (busy) {
    toast('正在推演，请稍候', 'warn');
    return;
  }
  const current = getState();
  if (!current || current.id !== ctx.state.id || current.turn !== ctx.turn) {
    toast('该回合已过去，请直接继续游戏', 'warn');
    return;
  }
  busy = true;
  updateComposerState();
  try {
    const commit = await callEvolutionStage(stage, ctx, tracker);
    const applied = commit?.();
    if (applied) {
      if (stage.key === 'map') settleStoryTime(ctx);
      if (stage.key === 'map' || stage.key === 'character') settleScene(ctx.state,ctx.narrative,ctx.sceneReports,ctx.sceneOrigin);
      for (const eventText of applied.events) addLog(current, 'story', eventText);
      toast(`${stage.label}已更新`, 'success');
    }
    tracker.complete();
    renderAll();
    if (isModalOpen()) tracker.open();
    await saveNow(current).catch((error) => toast(`存档失败：${error.message}`, 'error'));
  } finally {
    busy = false;
    updateComposerState();
  }
}

/** 正文之后并行跑三路演化，返回合并后的事件供日志展示。 */
async function runEvolutionStages(ctx, tracker) {
  const results = await Promise.all(
    EVOLUTION_STAGES.map((stage) => callEvolutionStage(stage, ctx, tracker))
  );
  const events = [];
  const changes = [];
  ctx.commissionBatch=[];
  // 请求并行，按角色、地图、物品顺序写入，获得地点与境界不受网络响应先后影响。
  for (const commit of results) {
    if (!commit) continue;
    const applied = commit();
    events.push(...applied.events);
    changes.push(...applied.changes);
  }
  // 角色路未返回有效结果时，仍以已落版正文中的明确习得为准。
  if(!results[EVOLUTION_STAGES.findIndex(stage=>stage.key==='character')]){
    const fallback=confirmedSkillDelta(ctx.state,ctx.narrative);
    if(Object.keys(fallback).length){
      const applied=applyStateDelta(ctx.state,fallback,{narrative:ctx.narrative,sceneReports:ctx.sceneReports});
      Object.assign(ctx.delta,fallback);
      changes.push(...applied.changes);
      events.push(...applied.events);
    }
  }
  const quests=ctx.commissionBatch;
  delete ctx.commissionBatch;
  if(quests.length){
    const applied=applyStateDelta(ctx.state,{quests});
    changes.push(...applied.changes);
    events.push(...applied.events);
  }
  return { events, changes };
}

function settleStoryTime({ state, since, narrative, delta, encounter }) {
  if (state.flags?.dead || state.flags?.ascended) return;
  if (!delta.journeySettled && !(delta.timeAdvance > 0 || delta.timeHours > 0) && !hasTimePassage(narrative)) {
    for (const event of advanceHours(state, 1)) addLog(state, 'story', event);
  }
  if (state.flags?.dead || state.flags?.ascended) return;
  const reserved = [encounter, ...(encounter?.enemies || []), ...(delta.npcs || [])].map(n => n?.name);
  for (const pulse of advanceWorldPulse(state, { since, reserved:reserved.concat([].concat(delta.npcEpisode||[]).map(e=>e.name)), worldNews:delta.worldNews })) {
    addLog(state, 'world', pulse.text, { pulseKind: pulse.kind, location: pulse.location });
  }
}

// 确定性行动只执行一次。先在临时副本上跑规则，模型仅润色，绝不再次运行状态演化。
async function playRuleAction(state,text,planned){
  const stamp=state.updatedAt;
  if(planned.confirm && !await confirmDialog({title:'定下此念',message:planned.confirm,okText:'确定',cancelText:'再想想'})) return;
  if(getState()!==state || busy || stamp!==state.updatedAt) return;
  const draft=JSON.parse(JSON.stringify(state,(key,value)=>key==='lastTurn'?undefined:value));
  const plan=planStoryAction(draft,text);
  if(!plan || plan.confirm!==planned.confirm) return toast('局势有变，请重新确认行动。','warn');
  const since={...draft.time};
  const batch=storyBatch(draft);
  draft.turn++;
  const result=performStoryAction(draft,plan);
  if(!result.ok){
    appendSystem(result.message,'warn');
    if(plan.options?.length) presentChoices(plan.options);
    return;
  }
  busy=true;
  clearTurnActions();
  clearChoices();
  $('#action-input').value='';
  appendBubble('user',text);
  startStream();
  updateComposerState();
  let committed=false, bubble;
  try{
    const terminal=draft.flags.dead || draft.flags.ascended;
    let prose='';
    if(configuredFor(settings,'action') && !terminal && !result.encounter){
      streamText='';
      currentReqId=uid('action');
      try{
        const reply=await getApi().llm.chat(currentReqId,actionMessages(draft,text,result,batch,settings?.gen?.narration),{route:'action',temperature:0.55,maxTokens:450});
        if(reply?.aborted) return;
        if(reply?.ok) prose=actionProse(reply.text);
      }catch{ /* 失败时使用本地结果，不重做行动。 */ }
    }
    if(state!==getState() || stamp!==state.updatedAt) return;
    if(prose) acknowledgeEvents(draft,batch);
    if(!terminal && !result.encounter && questDay(draft)!==questDay({time:since})){
      for(const pulse of advanceWorldPulse(draft,{since})) addLog(draft,'world',pulse.text);
    }
    pushHistory(draft,'user',text);
    if(prose&&factionConflict(draft,prose)) prose='';
    if(prose) registerFactions(draft,prose);
    pushHistory(draft,'assistant',prose||localActionProse(draft,plan.kind,result));
    const last=draft.history.at(-1);
    last.actionFacts=result.facts;
    if(!terminal && !result.encounter && choiceLimit(settings?.gen?.narration)) last.choices=ruleChoices(draft);
    addLog(draft,'action','第 '+draft.turn+' 回合：'+text);
    touch(draft);
    captureTurn(state,{userText:text});
    Object.assign(state,draft);
    committed=true;
    bubble=endStream(last.content);
    if(!terminal && ((perPerson() && state.npcs.length)||perPet(state))){
      runTracker=createRunTracker();
      await runRoster(state,since,last.content,runTracker);
      runTracker.complete();
      if(state!==getState()) return;
    }
    if(last.content!==result.facts) appendActionReceipt(result.facts);
    if(!terminal && !result.encounter){
      attachTurnActions(bubble,{onRegenerate:regenerateLastTurn,onUndo:undoLastTurn,onIllustrate:()=>reillustrateTurn(state,last,bubble)});
      presentChoices(last.choices||[]);
    }
  }finally{
    busy=false;
    currentReqId=null;
    if(state===getState()){
      if(!committed){
        renderNarrativeFromState();
        $('#action-input').value=text;
      }
      renderAll();
      readFromStart(bubble);
    }
  }
  const saving=saveNow(state).catch(error=>toast('自动存档失败：'+error.message,'error'));
  if(getState()===state && result.encounter) startEncounterBattle(result.encounter);
  await saving;
  if(getState()===state && !result.encounter) void maybeTriggerEnding(state);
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

  const planned=planStoryAction(state,text);
  if(planned) return playRuleAction(state,text,planned);
  const api = getApi();
  try {
    settings = await api.settings.get();
  } catch (error) {
    toast(`设置读取失败：${error.message}`, 'error');
    return;
  }
  if (busy || getState()!==state) return;
  if (!settings.hasKey) {
    toast('尚未配置 API Key，请先在设置中填写', 'warn', 3600);
    openSettingsDialog();
    return;
  }

  const preset = pickPreset(presets, syncPresetSelection(state));
  const staged = stagedEvolutionEnabled();
  const individualNpcs=perPerson();
  // 行动检定改为自动：从本轮行动里推断属性与难度，掷骰后直接写进本轮提示词
  const autoCheck = autoCheckFor(text,state);
  const check = autoCheck ? rollCheck(state, autoCheck) : null;
  const pendingFacts=storyBatch(state);
  const { messages } = buildMessages({
    state,
    loreEntries,
    preset,
    userInput: text,
    choicePrompt: settings?.gen?.choicePrompt || '',
    check,
    narration: settings.gen?.narration,
    individualNpcs, narrativeOnly: staged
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
  const previousBattle = state.history?.at(-1)?.battleReport;
  pushHistory(state, 'user', text);
  state.turn += 1;
  addLog(state, 'action', `第 ${state.turn} 回合：${text}`);

  runTracker = createRunTracker();
  runTracker.start('narrative', '正文生成');
  const narrativeStart = Date.now();
  let result;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      result = await api.llm.chat(currentReqId, messages, {
        temperature: preset.params?.temperature,
        topP: preset.params?.topP,
        maxTokens: lengthRange(settings.gen?.narration) ? settings.gen?.maxTokens ?? 1200 : preset.params?.maxTokens
      });
    } catch (error) {
      result = { ok: false, error: error.message };
    }
    if (result.aborted) break;
    if (result.ok && String(result.text || '').trim()){
      const prose=extractChoices(splitResponse(result.text).narrative||'').body||'';
      const issue=factionConflict(state,prose);
      if(!issue) break;
      if(attempt===1){
        messages.push({role:'system',content:'本轮草稿与势力志冲突，请按原格式重新生成。'+issue});
        runTracker?.note('narrative','名册冲突，正在重写正文');
        streamText='';
        updateStream('（正在按势力志校正正文……）');
        continue;
      }
      result={ok:false,error:'正文与势力志冲突，未结算。'+issue};
      break;
    }
    const waitSeconds = rateLimitDelay(result.error);
    if (!waitSeconds || attempt === 3) break;
    runTracker?.note('narrative', `限流，${waitSeconds} 秒后自动重试（第 ${attempt + 1} 次）`);
    updateStream(`（模型接口限流，${waitSeconds} 秒后自动重试……）`);
    await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
    streamText = '';
  }

  if (!result.ok || !String(result.text || '').trim()) {
    state.turn = Math.max(0, state.turn - 1);
    state.history.pop();
    if (state.log[0]?.type === 'action') state.log.shift();
    popTurn(state, state.turn);
    userBubble?.remove();
    if (result.aborted) {
      runTracker?.note('narrative', '已中止，本回合不进入演化');
      runTracker?.complete();
      endStreamWithError('（已中止本回合）');
    } else {
      const message = result.ok ? '模型未返回任何内容' : describeLlmError(result.error);
      // 正文失败：标记失败并直接结束，不再触发角色/地图/物品演化
      runTracker?.fail('narrative', message, () => void sendAction(text));
      runTracker?.complete();
      const node = endStreamWithError(`（生成失败：${message}）`);
      if (node) {
        node.append(
          el(
            'button',
            {
              class: 'ghost small system-retry-btn',
              onclick: () => void sendAction(text)
            },
            '重新生成'
          )
        );
      }
      addLog(state, 'danger', `生成失败：${message}`);
      toast(message || '生成失败', 'error', 5000);
    }
    busy = false;
    currentReqId = null;
    updateComposerState();
    renderAll();
    return;
  }

  const narrativeMs = Date.now() - narrativeStart;
  const split = splitResponse(result.text || '');
  runTracker?.finish('narrative', {
    ms: narrativeMs,
    response: String(result.text || '').slice(0, 2000)
  });
  // 分阶段模式下正文不含状态块，角色/地图/物品由随后三路演化分别结算
  let parsed = staged
    ? { delta: {}, errors: [], warnings: [] }
    : parseStateDelta(split.rawState, { customItems: state.customItems });

  if (!staged && parsed.errors.length) {
    const fixed = await requestStateFix(result.text || '', state);
    if (fixed) {
      parsed = fixed;
    } else {
      addLog(state, 'danger', '状态块解析失败，本回合数值未更新。');
      toast('状态块解析失败，剧情继续推进', 'warn', 3600);
    }
  }

  if (!staged && !parsed.errors.length && needsResourceSupplement(split.narrative, parsed.delta)) {
    const supplement = await requestStateSupplement(result.text || '', state, split.narrative, split.rawState);
    if (supplement) mergeStateDelta(parsed.delta, supplement.delta);
  }

  const trigger = storyBattle(state, text, split.narrative, previousBattle);
  let encounter = parsed.delta.encounter || trigger?.encounter || null;
  const spar=matchSpar(state,text,trigger?.prose ?? split.narrative,encounter);
  if (spar) encounter=spar;
  const battlePending = Boolean(encounter);
  // 出现遭遇战时正文只保留交手前的内容，战斗过程与结果由斗法系统接管
  const narrativeText = encounter
    ? trimNarrativeBeforeBattle(trigger?.prose ?? split.narrative ?? '', encounter)
    : split.narrative || '';
  const mainParsed = extractChoices(narrativeText);
  const illustration = extractIllustrationPlans(mainParsed.body || '');
  const body = (illustration.body || '').replace(/\[\[交手\]\]/g, '').trim();
  const illustrationPlans = illustration.plans;
  const proposedChoices = encounter ? [] :
    mainParsed.choices.length ? mainParsed.choices : extractChoices(split.trailing || '').choices;
  acknowledgeEvents(state,pendingFacts);
  pushHistory(state, 'assistant', body || '（沉默）');
  const lastMessage = state.history[state.history.length - 1];
  if (lastMessage) lastMessage.narrativeMs = narrativeMs;

  const realmBefore = realmTitle(state.player);
  const previousSkills=new Set(state.player.skills);
  if(individualNpcs) delete parsed.delta.npcEpisode;
  const ctx = { individualNpcs,state, sceneReports:[],sceneOrigin:state.location, input: text, narrative: body || '', turn: state.turn, battlePending,
    previousBattle, since: { ...state.time }, delta: parsed.delta, mapReady: !staged, encounter };
  if (!staged) parsed.warnings.push(...reconcileStory(parsed.delta,ctx));
  const applied = applyStateDelta(state, parsed.delta,{narrative:body,sceneReports:ctx.sceneReports});
  let autoNpcAdded = 0;
  for (const { name, count } of extractSpeakerNames(body || '')) {
    if (autoNpcAdded >= 2) break;
    if (count < 2 || name === state.name) continue;
    if (findPerson(state,name)) continue;
    if (upsertNpc(state, { name, note: '剧情中已相识，并非初次见面', relationship: '陌生', affinity: 0 },body)) {
      applied.changes.push(`结识「${findPerson(state,name)?.name||name}」`);
      autoNpcAdded += 1;
    }
  }
  for (const eventText of applied.events) addLog(state, 'story', eventText);
  if (applied.changes.length) addLog(state, 'state', `数值变化：${applied.changes.join('、')}`);
  if (parsed.warnings.length) addLog(state, 'system', `解析提示：${parsed.warnings.join('；')}`);
  touch(state);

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
  if (staged && !state.flags?.dead && !state.flags?.ascended) {
    // 正文已落版，角色演化、地图更新、物品演化并行结算；单路失败不影响其他两路
    const evolution = await runEvolutionStages(
      ctx,
      runTracker
    );
    for (const eventText of evolution.events) addLog(state, 'story', eventText);
    if (evolution.changes.length) {
      addLog(state, 'state', `演化结算：${evolution.changes.join('、')}`);
      appendDeltaChips(evolution.changes);
    }
    applied.events.push(...evolution.events);
    touch(state);
  }
  const evolved=ctx.delta.encounter || encounter;
  encounter = ctx.encounter = spar
    ? {...spar,name:evolved?.name && evolved.name!=='拦路敌手' ? evolved.name : spar.name,tier:evolved?.tier??spar.tier}
    : evolved;
  for (const event of syncRealmFromNarration(state, body || '')) {
    applied.events.push(event);
    addLog(state, 'story', event);
  }
  if (ctx.mapReady) settleStoryTime(ctx);
  settleScene(state,ctx.narrative,ctx.sceneReports,ctx.sceneOrigin);
  if(individualNpcs||perPet(state)){
    await runRoster(state,ctx.since,body,runTracker);
    if(getState()!==state){busy=false;currentReqId=null;updateComposerState();return;}
  }
  // 角色与物品演化都落地后再校验，允许使用刚获得的丹药或新学会的术法。
  if (!encounter && ctx.mapReady) {
    encounter = ambush(state);
    if (encounter) {
      addLog(state,'danger',encounter.desc);
      appendSystem(encounter.desc,'warn');
    }
  }
  const choices = encounter ? [] : cleanChoices(proposedChoices, settings.gen?.narration, state);
  if (lastMessage && choices.length) lastMessage.choices = choices;
  const realmAfter = realmTitle(state.player);
  if (realmAfter !== realmBefore) {
    const advanceEvent = applied.events.find((item) => item.includes('晋入'));
    appendSystem(
      advanceEvent
        ? `${advanceEvent}。`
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
        hasStateBlock: staged || split.hadStateBlock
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
  if (!state.flags?.dead && !state.flags?.ascended && !encounter && choiceLimit(settings.gen?.narration)) {
    if (choices.length >= 2) {
      presentChoices(choices);
    } else {
      void autoGenerateChoices(state, lastMessage, body || '', state.turn);
    }
  }

  runTracker?.complete();
  busy = false;
  currentReqId = null;
  updateComposerState();
  awardDao(state);
  renderAll();
  const learned=state.player.skills.filter(name=>!previousSkills.has(name));
  if(learned.length) toast('新习得「'+learned.join('」「')+'」 · 角色 → 技能','success',4200);
  checkSectRankUp(state, sectRankBefore);
  readFromStart(bubble);

  try {
    await saveNow(state);
  } catch (error) {
    toast(`自动存档失败：${error.message}`, 'error');
  }

  if (encounter && !state.flags?.dead && !state.flags?.ascended) {
    window.setTimeout(() => {
      if (getState() === state && state.turn === ctx.turn) startEncounterBattle(encounter);
    }, 150);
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
      route: 'digest',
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

/** NovelAI 模式下分镜直接产出英文 tag，避免中文提示词二次翻译后跑偏。 */
const SCENE_PLAN_NOVELAI_RULES = [
  '6. 每个场景必须额外给出 prompt 字段：NovelAI 可用的英文 Danbooru tag，30-60 个，英文逗号分隔的全小写标签。',
  '7. prompt 必须覆盖：人数与性别（1boy/1girl/2girls 等）、发型发色、服饰、动作姿势、表情、手持道具、场景建筑、天气、光线、镜头构图，并带 2-3 个画风 tag；把抽象描写落成看得见的元素。',
  '8. prompt 只写画面里真实存在的东西，不要写 best quality、masterpiece 这类质量词（系统会自动追加），不要中文、不要句子、不要引号。',
  '示例："prompt":"1boy, solo, black hair, long hair, high ponytail, white hanfu, holding wooden sword, standing, rainy courtyard, wet stone floor, ancient chinese building, weapon rack, overcast sky, soft light, from side, medium shot, chinese ink wash painting, xianxia"'
].join('\n');

const SCENE_PROMPT_TRANSLATE_SYSTEM = [
  '你是 Danbooru 标签写手，把一段中文仙侠画面描述转写成 NovelAI 可用的英文 tag。',
  '只输出英文 tag，用英文逗号分隔；不要句子、解释、引号、编号或换行。',
  '必须覆盖：人数与性别、发型发色、服饰、动作姿势、表情、手持道具、场景建筑、天气、光线、镜头构图。',
  '至少 18 个 tag，最多 60 个；不要输出 best quality 一类质量词。'
].join('\n');

function minSceneCount() {
  return Math.min(4, Math.max(1, Math.round(Number(settings?.image?.count) || 1)));
}

function needsEnglishScenePrompt() {
  return settings?.image?.provider === 'novelai';
}

/** 让模型重读一回合叙事，给出若干配图分镜；失败时返回 { error }。 */
async function requestIllustrationPlans(narrative, limit) {
  const story = String(narrative || '')
    .replace(/<state>[\s\S]*?<\/state>/g, '')
    .trim()
    .slice(-3500);
  if (!story) return { need: false, plans: [] };
  const novelai = needsEnglishScenePrompt();
  const system = [
    SCENE_PLAN_SYSTEM,
    novelai ? SCENE_PLAN_NOVELAI_RULES : '',
    `本次最多给出 ${limit} 处场景。`
  ]
    .filter(Boolean)
    .join('\n');
  try {
    const result = await getApi().llm.chat(
      uid('scene'),
      [
        { role: 'system', content: system },
        { role: 'user', content: story }
      ],
      { route: 'scene', temperature: 0.2, maxTokens: novelai ? 1400 : 900 }
    );
    if (!result.ok) return { error: result.error || '配图解析失败' };
    const parsed = parseIllustrationReply(result.text, story, limit);
    return parsed || { error: '配图解析结果不可用' };
  } catch (error) {
    return { error: error.message || '配图解析失败' };
  }
}

/** NovelAI 模式下把中文画面补写成英文 tag，供内联标记与旧计划使用。 */
async function translateScenePrompt(state, plan) {
  const scene = [
    String(plan?.description || '').trim(),
    plan?.tags ? `画面气质：${plan.tags}` : '',
    state?.location ? `地点：${state.location}` : '',
    state?.name ? `人物：${state.name}（${state.player?.gender || '男'}）` : ''
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 800);
  if (!scene) return '';
  try {
    const result = await getApi().llm.chat(
      uid('nai'),
      [
        { role: 'system', content: SCENE_PROMPT_TRANSLATE_SYSTEM },
        { role: 'user', content: scene }
      ],
      { route: 'translate', temperature: 0.3, maxTokens: 600 }
    );
    if (!result.ok) return '';
    const tags = sanitizeEnglishPrompt(result.text);
    return isEnglishPrompt(tags) ? tags : '';
  } catch {
    return '';
  }
}

/** 给缺少英文 prompt 的分镜补 tag；失败则保持中文，交给生图端兜底翻译。 */
async function fillEnglishPrompts(state, narrative, plans) {
  if (!needsEnglishScenePrompt()) return plans;
  const list = Array.isArray(plans) ? plans : [];
  const missing = list.filter((plan) => !isEnglishPrompt(plan?.prompt));
  if (!missing.length) return list;
  // 先让分镜模型一次性给出全部场景，再按顺序补到缺 tag 的计划上
  const parsed = await requestIllustrationPlans(narrative, Math.max(minSceneCount(), list.length));
  const prompts = (parsed?.plans || []).map((plan) => plan.prompt).filter(isEnglishPrompt);
  if (prompts.length) {
    let cursor = 0;
    for (const plan of missing) {
      if (cursor >= prompts.length) break;
      plan.prompt = prompts[cursor];
      cursor += 1;
    }
  }
  await Promise.all(
    list
      .filter((plan) => !isEnglishPrompt(plan?.prompt))
      .map(async (plan) => {
        const tags = await translateScenePrompt(state, plan);
        if (tags) plan.prompt = tags;
      })
  );
  return list;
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
    const plans = await fillEnglishPrompts(
      state,
      message.content,
      ensurePlanCount(message.content, parsed.plans, min)
    );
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
    const used = images[0] || {};
    if (used.prompt) {
      item.usedPrompt = used.prompt;
      item.usedNegative = used.negative || '';
    }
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
  const chosen = await fillEnglishPrompts(
    state,
    narrative,
    ensurePlanCount(narrative, Array.isArray(plans) ? plans : [], minSceneCount())
  );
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
      route: 'supplement',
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
      content: `以下叙事文本末尾的状态块无法解析。请根据叙事推断本回合发生的数值变化，并只输出 JSON 对象。允许字段：hp, spirit, exp, stones, age, reputation, karma, itemDefs, addItems, removeItems, skills, flags, npcs, memoryAdd, memoryResolve, encounter, quests, sect, factions, timelineAdd, timeAdvance, summary。若无法判断，输出 {}。\n\n${String(fullText).slice(-2500)}`
    }
  ];
  const result = await api.llm.chat(uid('fix'), messages, {
    route: 'repair',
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
    if (patch.skills) {
      reconcileStory(patch,{state,narrative},'character');
      delete patch.storyPractice;
      delete patch.studyUpdates;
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
      route: 'audit',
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
    { label: '探查四周', run: () => sendAction('我留神观察四周的动静。') },
    { label: '历练寻敌', run: openBattleDialog },
    { label: '探索秘境', run: openDungeonDialog },
    { label: '储物袋', run: openBagDialog },
    { label: '知识书', run: openCodexDialog },
    { label: '洞府', run: openCaveDialog },
    { label: '查看舆图', run: openMapDialog }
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
  else if (action.id === 'ruin' || action.id === 'search') result = searchRuin(state);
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

function openBagDialog(initialMode) {
  const state = getState();
  if (!state) return;
  openBag({
    initialMode: ['guild','alchemy', 'forge', 'talisman'].includes(initialMode) ? initialMode : 'items',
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
    onWorld:()=>showAtlas(state),
    onExplore: (id) => {
      if (busy || state!==getState()) return;
      const result=exploreSite(state,id);
      if (!result.ok) return toast(result.message,'warn');
      forceClose();
      if (result.dungeon) return openDungeonDialog();
      if (result.message) appendSystem(result.message,'info');
      renderAll();
      saveNow(state).catch(error=>toast('存档失败：'+error.message,'error'));
      if (state.flags.dead || state.flags.ascended) return void maybeTriggerEnding(state);
      if (result.encounter) return startEncounterBattle(result.encounter);
      openMapDialog();
      toast(result.message,'info');
    },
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
    onTravel:(target,mode)=>depart(state,target,mode)
  });
}

function showAtlas(state,focusName) {
  if (!state || busy) return toast('请在当前回合结算后查看地图','warn');
  const node=currentMapNode(state.map);
  openWorldMap({state,focusName:focusName || node?.name || state.startScene?.name || '',
    onTravel:(target,mode)=>depart(state,target,mode)});
}

function depart(state,target,mode) {
  if (busy || state!==getState()) return {ok:false,message:'当前存档或回合已变化，请重新打开地图。'};
  const result=travelTo(state,Number.isInteger(target.index)?target:target.id,mode);
  if (!result.ok) return result;
  appendSystem(result.message,'good');
  if (result.event) appendSystem(result.event.text,result.event.encounter?'warn':'info');
  awardDao(state);
  renderAll();
  saveNow(state).catch(error=>toast('存档失败：'+error.message,'error'));
  if (result.event?.encounter) window.setTimeout(()=>{
    if (getState()===state && currentMapNode(state.map)===result.node) startEncounterBattle(result.event.encounter);
  },350);
  void maybeTriggerEnding(state);
  return result;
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

  openDungeon({
    state,
    onChanged: () => {
      renderAll();
      saveNow(state).catch((error) => toast(`存档失败：${error.message}`, 'error'));
      void maybeTriggerEnding(state);
    },
    onBattle: (encounter, settleNode) => {
      let resumeDungeon;
      openBattle({
        state,
        encounter,
        onFinished: (result, battle) => {
          resumeDungeon = settleNode(result.winner === 'player');
          if (state.flags.dead) result.narrative = '你在秘境守关者手下陨落，仙途止步于此。';
          recordBattleOutcome(state, result, battle);
        },
        onClosed: () => resumeDungeon?.(),
        onChanged: () => renderAll()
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
    onFinished: (result, battle) => recordBattleOutcome(state, result, battle),
    onChanged: () => renderAll()
  });
}

function startEncounterBattle(encounter) {
  const state = getState();
  if (!state || !encounter?.name) return;
  if (state.flags?.dead || state.flags?.ascended) return;
  encounter=matchWild(state,encounter);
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
    onFinished: (result, battle) => {
      if (result && !battle.testMode && !encounter.spar) {
        const bounty=settleSagaFight(state,encounter,result.winner) || settleSiteHunt(state,encounter,result.winner);
        if (bounty) result.karma=[result.karma,bounty].filter(Boolean).join('。');
      }
      if (encounter.huntTurn != null && result && !battle.testMode) {
        const note = settleHunt(state,encounter.huntTurn,
          result.winner === 'player' ? '你击退夺宝客' : result.winner === 'enemy' ? '你不敌夺宝客' : '双方脱离交战');
        if (note) {
          result.karma = [result.karma,note].filter(Boolean).join('。');
          addLog(state,'story',note);
        }
      }
      recordBattleOutcome(state,result,battle);
    },
    onChanged: () => renderAll()
  });
}

const pendingStories = new WeakMap();

function recordBattleOutcome(state, result, battle) {
  if (!state || !result?.narrative || battle.testMode) return;
  if (result.winner === 'player') {
    tally(state,'win_'+battle.path);
    if(battle.playerHp===1) tally(state,'narrow');
    state.flags.battlesWon = (Number(state.flags.battlesWon) || 0) + 1;
  }
  if(battle.formCount) tally(state,'form',battle.formCount);
  const report = battleReport(state, battle, result);
  storyEvent(state,'battle:'+state.turn,report.facts,{priority:2});
  pushHistory(state, 'assistant', report.conclusion);
  const message = state.history.at(-1);
  const terminal = state.flags.dead || state.flags.ascended;
  Object.assign(message, { kind: 'battle', battleReport: report, choices: terminal ? [] : cleanChoices(followUps(report),settings?.gen?.narration) });
  clearChoices();
  clearTurnActions();
  const bubble = appendBattleCard(message);
  if (!terminal) presentChoices(message.choices);
  const entry = addTimeline(state, { kind: 'battle', title: report.title, text: report.facts });
  awardDao(state);
  touch(state);
  void saveAndTellBattle(state, message, bubble, entry, !terminal);
  void maybeTriggerEnding(state);
}

async function saveAndTellBattle(state, message, bubble, entry, playable) {
  const turn = state.turn;
  const seed = state.player.rngSeed;
  const report = message.battleReport;
  const enabled = playable && configuredFor(settings,'battle') && settings.gen?.battleStory !== false;
  const request = uid('battle-story');
  const current = () => storyStillCurrent(state, getState(), message, turn, seed) &&
    !busy && !rewinding &&
    pendingStories.get(message) === request && bubble?.isConnected && settings?.gen?.battleStory !== false;
  if (enabled) {
    pendingStories.set(message, request);
    updateBattleCard(bubble, report, '正在写斗法纪事…');
  }
  try {
    // 先保存本地结算和可用行动，再等待可选的叙事请求。
    await saveNow(state);
    if (!enabled || !current()) return;
    const prefs = settings.gen?.narration;
    const messages = storyMessages(state, report, settings.gen?.choicePrompt, prefs);
    const story = await requestBattleStory(getApi().llm, request, messages, report, 25000, prefs);
    if (!story || !current()) return;
    const prose=story.scene+'。'+story.aftermath;
    if(factionConflict(state,prose)) return;
    registerFactions(state,prose);

    const reader = $('#narrative');
    const atEnd = reader.scrollHeight - reader.scrollTop - reader.clientHeight < 100;
    report.scene = story.scene;
    report.aftermath = story.aftermath;
    message.content = [story.scene, story.aftermath, report.conclusion].join('\n\n');
    message.choices = cleanChoices(story.choices, settings.gen?.narration, state);
    if (entry) entry.text = (report.facts + ' ' + story.aftermath).slice(0, 200);
    updateBattleCard(bubble, report);
    presentChoices(message.choices,true);
    if (atEnd) {
      reader.scrollTop += bubble.getBoundingClientRect().top - reader.getBoundingClientRect().top - 12;
    }
    touch(state);
    await saveNow(state);
  } catch (error) {
    if (getState() === state) toast('斗法纪事保存失败：' + error.message, 'warn');
  } finally {
    pendingStories.delete(message);
    if (bubble?.isConnected) updateBattleCard(bubble, report);
  }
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
  awardDao(state);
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
    awardDao(state);
    const award = legacyAward(state);
    // 先保存终局事实，异常退出后读档可安全重试。
    let total;
    try {
      await saveNow(state);
      if(getState()!==state) return false;
    } catch(error){
      toast('结局尚未保存，请重试：'+error.message,'error');
      return false;
    }
    try {
      const result = await getApi().legacy.award({
        runId: state.id,
        points: award.points,
        realm: state.player?.realm || 0,
        unlocked: (state.achievements || []).map((item) => item.id)
      });
      if (!result?.ok) throw new Error('传承记录未写入');
      total=result.points;
    } catch(error) {
      toast('传承尚未结算，可在世界 · 道途重试：'+error.message,'error',5000);
      return false;
    }
    if(getState()!==state) return false;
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
    if(getState()===state) openEnding({ state, onRestart: openNewGameDialog });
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
  const ready = isReadyToBreakthrough(state.player);
  const choices = [0,0,0];
  const summary = el('div',{class:'trial-summary','aria-live':'polite'});
  const trialBox = el('div',{class:'trial-box'});
  const rows = gates.map(([name,...options],i)=>{
    const hint = el('small',{class:'muted'});
    const buttons = options.map(([title],j)=>el('button',{class:'ghost',onclick:()=>{
      choices[i]=j;
      updateInfo();
    }},title));
    trialBox.append(el('div',{},el('strong',{},name),...buttons),hint);
    return {buttons,hint,options};
  });
  let useElixir = false;
  const infoBox = el('div', { class: 'breakdown' });
  const elixirBox = el('input', { type: 'checkbox' });
  const best = breakthroughInfo(state).best;
  const elixirLabel = el('label', { class: 'checkbox-field' }, elixirBox,
    best ? '服用' + best.name + '（成功率 +' + best.bonus + '%）' : '无破境丹');

  const updateInfo = () => {
    const info = breakthroughInfo(state, { useElixir, choices });
    rows.forEach(({buttons,hint,options},i)=>{
      buttons.forEach((btn,j)=>btn.setAttribute('aria-pressed',String(choices[i]===j)));
      hint.textContent=options[choices[i]][1];
    });
    const t=info.trial;
    summary.textContent=`破境 ${info.chance}% · ${t.blocked || ((t.spirit?'耗灵 '+t.spirit+' · ':'')+'败则气血减半，折寿至多 '+t.years+' 年，留 '+t.keep+'% 修为，心魔 +'+t.demon)}`;
    footer.querySelector('.primary').disabled=!ready || Boolean(t.blocked);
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
        info.dao ? breakdownRow('道途加成','+'+info.dao+'%') : null,
        breakdownRow('三劫取舍', info.trial.bonus+'%'),
        breakdownRow('合计成功率', `${info.chance}%`, true)
      ].filter(Boolean)
    );
    elixirBox.disabled = !info.hasElixir;
  };

  elixirBox.addEventListener('change', () => {
    useElixir = elixirBox.checked;
    updateInfo();
  });

  const body = el(
    'div',
    { class: 'form' },
    el('p', { class: 'muted' }, `当前境界：${realmTitle(state.player)}。${ready?"三劫各择一法。":"修为未满，仅供预演，不消耗资源。"}`),
    trialBox, elixirLabel, summary,
    el('details',{},el('summary',{},'查看成功率明细'),infoBox)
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
          const result = attemptBreakthrough(state, { useElixir, choices });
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
          awardDao(state);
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

  updateInfo();
  openModal({ title: '逆天问道 · 三劫破境', body, footer, width: '560px' });
}
function breakdownRow(label, value, highlight = false) {
  return el(
    'div',
    { class: `breakdown-row ${highlight ? 'highlight' : ''}` },
    el('span', {}, label),
    el('b', {}, value)
  );
}

function pursueLead(state,lead){
  if(busy || state!==getState()) return toast('请等待回合结束','warn');
  forceClose();
  const o=lead.objectives[0];
  const action='我打听「'+lead.title+'」的缘由，若条件相符就接下差事：'+o.text+(o.count>1?'×'+o.count:'')+'。';
  return sendAction(action,{extraInstruction:'按此地已有线索写委托洽谈，交代对象、数量、地点和与境界相称的报酬，不跳过执行过程。若谈妥，沿用下列目标并起一个独有任务名，可约定一件有来历的谢礼。线索资料：'+JSON.stringify(lead)});
}

function openQuestBook(state){
  if(!state || getState()!==state || busy) return toast('请等待回合结束','warn');
  openModal({title:'仙途任务簿',width:'680px',body:questBook(state,{
    onSaga:offer=>handleQuest(state,offer,'accept',true),
    onLead:lead=>pursueLead(state,lead),
    onQuest:(q,action)=>handleQuest(state,q,action,true)
  })});
}

async function handleQuest(state,q,action,modal=false){
  if(busy || getState()!==state) return toast('请等待回合结束','warn');
  if(action==='route'){
    const name=questDestination(state,q);
    const local=questNode(state,name);
    if(local?.discovered===false) return toast('此处尚未探明，请先探查周边','warn');
    if(local) return openMapDialog(local.id);
    if(WORLD_POIS.some(p=>p.name===name)) return showAtlas(state,name);
    return toast('舆图尚未记载此处，需先打听线索','warn');
  }
  if(action==='abandon'){
    const ok=await confirmDialog({title:'放弃任务',message:'放弃「'+q.title+'」后，本次任务将结束且无法领取奖励。',okText:'放弃',danger:true});
    if(!ok) return modal && openQuestBook(state);
    if(getState()!==state || busy) return;
  }
  if(['light','dark'].includes(action)){
    const ok=await confirmDialog({title:'因果抉择',message:'「'+q.title+'」将走向'+(action==='light'?'善缘':'魔因')+'结局，另一条路将关闭。确定吗？',okText:'定下此念'});
    if(!ok) return modal && openQuestBook(state);
    if(getState()!==state || busy) return;
  }
  const result=action==='accept'?acceptSaga(state,q):questAction(state,q.id,action);
  if(result.encounter){
    forceClose();
    return startEncounterBattle(result.encounter);
  }
  if(!result.ok) return toast(result.message,'warn');
  renderAll();
  if(action!=='deliver') toast(result.message,'success');
  if(modal) openQuestBook(state);
  saveNow(state).catch(error=>toast('存档失败：'+error.message,'error'));
}

function renderQuestTrack(state){
  const bar=$('#quest-track');
  const q=state && tracked(state);
  const waiting=state?.threads?.some(r=>r.status==='ready');
  $('#right-tabs [data-tab="world"]').classList.toggle('karma-ready',Boolean(waiting));
  document.querySelector('#mobile-nav [data-view="world"]')?.classList.toggle('karma-ready',Boolean(waiting));
  bar.hidden=!state;
  if(!state) return;
  bar.textContent=q?'◆ '+q.title+' · '+nextGoal(q)+(q.deadline?' · 余'+(q.deadline-questDay(state))+'日':'')
    :'任务簿 · '+state.quests.filter(pending).length+' 项在途  ›';
  bar.title=bar.textContent;
  bar.onclick=()=>openQuestBook(state);
  const notices=takeQuestNotices(state);
  if(notices.length) toast(notices.join(' · '),'info',4800);
}

function openTempest(state) {
  if (getState()!==state || busy) return toast('请等待回合结束','warn');
  const round=state.tempest.round;
  const body=tempestPanel(state,async action=>{
    if (getState()!==state || busy) return;
    const ok=await confirmDialog({
      title:action.label, message:action.hint+'。'+(action.cost?'花费 '+action.cost+' 灵石。':'')+
        (['aid','0','1'].includes(action.id)?'本轮定下立场后不能改选。':''),
      okText:'确定',cancelText:'返回'
    });
    if (getState()!==state || busy) return;
    if (!ok) return openTempest(state);
    const result=intervene(state,round,action.id);
    if (result.ok) {
      addLog(state,'world',result.message);
      touch(state);
      renderAll();
      saveNow(state).catch(error=>toast('存档失败：'+error.message,'error'));
    }
    openTempest(state);
    toast(result.message,result.ok?'success':'warn');
  });
  openModal({title:'天地风云',body,width:'620px'});
}

function openLedger(state) {
  if (!state || getState()!==state || busy) return toast('请等待回合结束','warn');
  const body=ledger(state,async (id,index,description)=>{
    if (getState()!==state || busy) return toast('请等待回合结束','warn');
    const confirmed=await confirmDialog({
      title:'落笔无悔', message:description+'。回信后不能改选。', okText:'确认回信', cancelText:'再想想'
    });
    if (getState()!==state || busy) return;
    if (!confirmed) return openLedger(state);
    const result=answer(state,id,index);
    if (!result.ok) return toast(result.message,'warn');
    addLog(state,'world',result.message);
    touch(state);
    renderAll();
    openLedger(state);
    toast(result.message,'success');
    saveNow(state).catch(error=>toast('存档失败：'+error.message,'error'));
  });
  openModal({title:'因果簿',body,width:'600px'});
}

async function saveNow(state){
  if(state && !state.ending && !busy) {
    const changed=awardDao(state);
    if(changed && state===getState()) renderAll();
  }
  return persistSave(state);
}

function awardDao(state){
  const items=settleDao(state);
  if(!items.length) return false;
  const best=items.sort((a,b)=>b.points-a.points)[0];
  const grade=ACHIEVEMENT_MAP[best.id].grade;
  if(state.daoQuiet){
    toast('已记录「'+best.name+'」'+(items.length>1?' 等 '+items.length+' 项':'')+' · 不领奖励','info',3200);
    return true;
  }
  const text='「'+best.name+'」 · '+gifts[grade][0]+(items.length>1?' 等 '+items.length+' 项成就':' · 成就点 +'+best.points);
  if(grade>=3){
    daoSound('victory');
    const flash=el('div',{class:'dao-flash',role:'status'},text);
    document.body.append(flash);
    setTimeout(()=>flash.remove(),3200);
  }else toast(text,'success',3200);
  return true;
}

const factionPending=new WeakSet();
async function inferFaction(state,row){
  const turn=state.turn;
  const stamp=state.updatedAt;
  const stale=()=>busy||rewinding||getState()!==state||state.turn!==turn||state.updatedAt!==stamp||
    state.battle?.active||state.ending||row.source!=='local'||!state.factionBook.includes(row);
  if(stale()||factionPending.has(state)) return toast('请在空闲回合推演势力','warn');
  factionPending.add(state);
  try{
    const recent=state.history.filter(m=>m.role==='assistant'&&m.content?.includes(row.name)).slice(-2);
    const result=await getApi().llm.chat(uid('faction'),[
      {role:'system',content:'只返回含 factionProfiles 的 JSON 对象，仅推演指定势力。'+profileRule+'\n'+factionContext(state,row.name,true)},
      {role:'user',content:JSON.stringify({指定势力:row.name,地图依据:factionEvidence(state,row),近期正文:recent.map(m=>m.content.slice(-650))})}
    ],{route:'character',temperature:0.25,maxTokens:550});
    if(stale()) return toast('回合已变化，未改动势力志','warn');
    if(!result?.ok) return toast('推演未完成，保留已有名册','warn');
    const profiles=parseEvolutionDelta('character',result.text).delta.factionProfiles;
    const profile=profiles?.find(f=>f.name===row.name);
    if(!profile) return toast('未得到该势力的有效编制，保留已有名册','warn');
    registerFactions(state,row.name,{factionProfiles:[profile]});
    touch(state);
    renderAll();
    await saveNow(state);
    toast(row.name+'已收入势力志');
  }catch(error){
    toast('势力志更新失败：'+error.message,'error');
  }finally{factionPending.delete(state);}
}

const newsPending = new WeakSet();
async function requestWorldNews(state) {
  const turn=state.turn;
  const unavailable=()=>busy || getState()!==state || state.turn!==turn || state.battle?.active ||
    state.flags?.dead || state.flags?.ascended || state.worldPulse.some(e=>e.ai && e.turn===turn);
  if (newsPending.has(state) || unavailable()) return toast('请在空闲回合推演','warn');
  newsPending.add(state);
  try {
    const story=state.history.filter(m=>m.role==='assistant').at(-1)?.content || '';
    const result=await getApi().llm.chat(uid('news'),[
      {role:'system',content:'只返回含 worldNews 的 JSON 对象。'+worldNewsPrompt(state)+'\n'+factionContext(state,story)},
      {role:'user',content:'近期正文：'+story.slice(-1200)}
    ],{route:'news',temperature:0.6,maxTokens:550});
    if (unavailable()) return toast('回合已变化，未写入动态','warn');
    const entry=writeWorldNews(state,parseEvolutionDelta('map',result.text).delta.worldNews);
    if (!entry) return toast('暂无可信的新进展','warn');
    addLog(state,'world',entry.text,{pulseKind:entry.kind,location:entry.location});
    touch(state);
    renderAll();
    await saveNow(state);
  } catch (error) {
    toast('世界动态更新失败：'+error.message,'error');
  } finally {
    newsPending.delete(state);
  }
}

import {invokeGift} from './game/mythic-actions.js';
import {dispatchOrder} from './game/system-orders.js';

async function requestOrder(messages){
  const id=uid('systemQuest');
  let timer;
  try{
    const result=await Promise.race([
      getApi().llm.chat(id,messages,{route:'systemQuest',temperature:0.85,maxTokens:700}),
      new Promise(resolve=>{timer=setTimeout(()=>{
        resolve(null);
        Promise.resolve(getApi().llm.abort(id)).catch(()=>{});
      },45000);})
    ]);
    return result?.ok?result.text:'';
  }finally{clearTimeout(timer);}
}

async function issueOrder(state,useAI){
  if(useAI&&!configuredFor(settings,'systemQuest')) return toast('请配置系统任务模型，或选择本地任务。','warn');
  const task=dispatchOrder(state,useAI?requestOrder:null,()=>state===getState()&&!busy&&!rewinding);
  if(useAI) renderAll();
  const error=await task;
  if(state!==getState()) return;
  renderAll();
  if(error) return toast(error,'warn');
  toast('新任务已派发，请在命格页查看。');
  saveNow(state).catch(e=>toast('存档失败：'+e.message,'error'));
}

import {openEnsemble} from './ui/ensemble.js';
import {initEnsemble} from './game/ensemble.js';

function showEnsemble(state){
  const ready=()=>getState()===state && !busy && !rewinding && !state.battle?.active && !state.ending;
  if(!ready()) return toast('请在回合结束后查看众生谱','warn');
  const save=()=>{
    renderAll();
    saveNow(state).catch(e=>toast('存档失败：'+e.message,'error'));
  };
  if(!state.ensemble){
    initEnsemble(state);
    if(!state.ensemble) return toast('此地尚无行迹','warn');
    touch(state);
    save();
  }
  openEnsemble(state,{
    onNpc:openNpcDetailDialog,
    onLocate:name=>{
      const node=state.map.nodes.find(n=>n.name===name);
      if(node) openMapDialog(node.id);
      else showAtlas(state,name);
    },
    onMeet:name=>{
      if(!ready()) return toast('请在回合结束后重新打开众生谱','warn');
      const result=meetWanderer(state,name);
      if(!result.ok) return toast(result.message,'warn');
      save();
      toast(result.message);
      openNpcDetailDialog(state.npcs.find(n=>n.name===name));
    }
  });
}

function rightPanelHandlers(state) {
  return {
    onExplore:p=>{
      if(busy || state!==getState() || state.battle?.active || state.ending) return toast("当前无法探查","warn");
      return sendAction("我仔细观察"+p.dir+"的"+p.name+"，留意周围动静。");
    },
    onWorldNews:()=>requestWorldNews(state),
    onRetryEnding:()=>{if(!busy && getState()===state) void maybeTriggerEnding(state);},
    onQuiet:quiet=>{
      if(getState()!==state || busy || state.ending || state.battle?.active){
        toast('请在回合结束后设置','warn');
        return false;
      }
      state.daoQuiet=quiet;
      touch(state);
      renderAll();
      saveNow(state).catch(e=>toast('存档失败：'+e.message,'error'));
      return true;
    },
    onTitle:key=>{
      if(busy || getState()!==state || state.ending || state.battle?.active) return toast('当前无法更换称号','warn');
      if(!equip(state,key)) return;
      touch(state);
      renderAll();
      saveNow(state).catch(e=>toast(e.message,'error'));
    },
    onLedger:()=>openLedger(state),
    onTempest:()=>openTempest(state),
    onEnsemble:()=>showEnsemble(state),
    onLead:lead=>pursueLead(state,lead),
    onSaga:offer=>handleQuest(state,offer,'accept'),
    onQuest:(q,action)=>handleQuest(state,q,action),
    onFactions:initial=>{
      syncFactions(state);
      openFactionBook(state,{initial,onNpc:openNpcDetailDialog,onMap:openMapDialog,onInfer:r=>inferFaction(state,r)});
    },
    onOpenMap: openMapDialog,
    onOpenWorldMap: () => showAtlas(state),
    onOpenNpc: openNpcDetailDialog,
    onTrackWild:async id=>{
      const ready=()=>getState()===state && !busy && !state.flags.dead && !state.flags.ascended && staminaOf(state.player)>=8;
      if(!ready()) return toast('请在回合结束且精力不少于 8 时追踪','warn');
      const wild=wildEncounter(state,id);
      if(!wild) return toast('兽踪已失','warn');
      if(!await confirmDialog({title:'追踪'+wild.name,message:wild.desc+'。气血 '+wild.hp+'/'+wild.maxHp+'。消耗 8 精力进入真实斗法，有受伤和陨落风险。',okText:'开始斗法',cancelText:'暂避'})) return;
      const next=wildEncounter(state,id);
      if(ready() && next) startEncounterBattle(next);
    },
    onSummonCraft:async row=>{
      if(busy||rewinding||getState()!==state) return toast('请等本轮结束','warn');
      if(!await confirmDialog({title:row.name,message:row.desc,okText:row.body?'炼制':'参悟'})) return;
      if(busy||rewinding||getState()!==state) return;
      const result=craftSummon(state,row.key);
      toast(result.message,result.ok?'success':'warn');
      if(result.ok){renderAll();await saveNow(state).catch(e=>toast(e.message,'error'));}
    },
    onDiscardHusk:async body=>{
      if(!await confirmDialog({title:'舍弃遗骸',message:'确认舍弃「'+body.name+'」遗骸？',okText:'舍弃'})) return;
      if(busy||rewinding||getState()!==state||state.player.husks?.[0]!==body) return;
      state.player.husks.shift();touch(state);renderAll();
      await saveNow(state).catch(e=>toast(e.message,'error'));
    },
    onOpenBeast: openBeastDetailDialog,
    onForgetMemory: forgetMemoryEntry,
    onPinMemory: (key,id)=>changeMemory(state,key,id),
    onResolveMemory: entry=>changeMemory(state,null,entry.id,entry),
    onSectExchange: handleSectExchange,
    onSectMission: handleSectMission,
    onOpenEnding: () => openEnding({ state, onRestart: openNewGameDialog })
  };
}

function renderAll() {
  const state = getState();
  if (state) ensureSectBoard(state);
  if(state && !busy){
    const scenes=deliverScenes(state);
    for(const line of scenes) appendSystem(line,'interlude');
    if(scenes.length && !state.history.at(-1)?.battleReport){
      const choices=ruleChoices(state);
      if(choices.length){
        state.history.at(-1).choices=choices;
        presentChoices(choices);
      }
    }
  }

  renderLeftPanel($('#left-panel'), state, {
    onLegend:(id,a,b)=>{
      if(busy||rewinding||state!==getState()||state.battle?.active||state.ending) return toast('请在回合结束后使用命格','warn');
      const result=invokeLegend(state,id,a,b);
      if(!result.ok) return toast(result.message,'warn');
      renderAll();
      saveNow(state).catch(e=>toast('存档失败：'+e.message,'error'));
      toast(result.message);
    },
    onMiracle:(id,a,b)=>{
      if(busy||rewinding||state!==getState()||state.battle?.active||state.ending) return toast('请在回合结束后使用神迹','warn');
      if(!state.player.traits?.includes(id)) return;
      if(id==='world_trade') return openMarketDialog();
      if(id==='void_walker'){
        const trip=depart(state,{id:a},'blink');
        if(!trip.ok) toast(trip.message,'warn');
        return;
      }
      if(id==='quest_system' && (a==='dispatch'||a==='local')) return issueOrder(state,a==='dispatch');
      const result=invokeGift(state,id,a,b);
      if(!result.ok) return toast(result.message,'warn');
      renderAll();
      saveNow(state).catch(e=>toast('存档失败：'+e.message,'error'));
      toast(result.message);
    },
    onLives:()=>openLives(state),
    onBreakthrough: openBreakthroughDialog,
    onBag: openBagDialog,
    onSkills: openSkillBookDialog,
    onSandbox: openSandboxBattle,
    onRename: openRenameDialog,
    onMeditate: () => runLocationAction({ id: 'meditate', label: '打坐调息', kind: 'rest' })
  });
  renderRightPanel($('#right-body'), state, rightTab, rightPanelHandlers(state));
  renderSceneBar(state);
  renderQuestTrack(state);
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
  $('#scene-time').title = `${period.name}（${period.range}）· 点按校正时序`;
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
  else input.placeholder = '写下行动，如「服下聚气丹」「前往青牛镇」……';

  renderComposerHint();
}

function renderComposerHint() {
  const state = getState();
  const hint = $('#composer-hint');
  hint.classList.remove('warn');
  hint.removeAttribute('title');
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
    hint.textContent = window.matchMedia('(pointer: coarse)').matches
      ? '每回合自动存档'
      : 'Enter 发送 · Shift + Enter 换行 · Ctrl + S 保存 · 每回合自动存档';
    hint.title = 'M 舆图 · B 储物袋 · J 日志 · 1–5 选择行动';
  }
}

boot();
