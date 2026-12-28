import {ELEMENT_CHOICES,legendConflict} from '../game/legend.js';
import {stoneText} from '../game/mythic.js';
import { biographyMessages,parseBiography } from '../game/ai-biography.js';
import { lifeSettings } from '../game/biography.js';
import { worldFields, worldOriginText } from '../game/birth-world.js';
import { forecast } from '../game/tempest.js';
import { lifeRecord } from './biography.js';
import { createGameState } from '../game/state.js';
import { sagaOffers } from '../game/quest-sagas.js';
import { prologues, prologueOffer, modes, creationRules, traitCost, openingFacts, localOpening } from '../game/opening.js';
import { startSceneFromWorldStart } from '../game/worldstart.js';
import { currentCombatOf, baselineCombat } from '../game/stats.js';
import { el, clear } from '../util/dom.js';
import {
  ROOTS,
  ROOT_ELEMENTS,
  ROOT_ELEMENT_KEYS,
  COMBAT_LABELS,
  startCombatBand,
  rollStartCombat,
  BACKGROUNDS,
  TRAITS,
  TRAIT_TIERS,
  traitTierOf,
  traitSummary,
  ITEMS,
  normalizeRootElements,
  startRealmOptions,
  startRealmById,
  REALMS
} from '../game/stats.js';
import { LEGACY_BOONS } from '../game/achievements.js';
import { START_SCENES, startSceneIdsFor } from '../game/map.js';
import { openWorldMap } from './worldmap.js';
import { openLifePathDialog } from './life-path.js';
import { openModal, forceClose, toast } from './modal.js';
import { createTraitEditor } from './trait-editor.js';
import {
  loadCustomTraits,
  upsertCustomTrait,
  deleteCustomTrait
} from './custom-traits.js';

function backgroundRewards(background) {
  const parts = [];
  if (background.skills?.length) parts.push(`功法 ${background.skills.join('、')}`);
  if (background.items?.length) {
    parts.push(
      background.items
        .map((item) => `${ITEMS[item.id]?.name || item.id}×${item.qty}`)
        .join('、')
    );
  }
  return parts.join(' · ');
}

const NAMES_MALE = [
  '沈青崖',
  '陆归尘',
  '陈无咎',
  '林惊蛰',
  '顾长风',
  '谢停云',
  '秦墨',
  '魏无涯',
  '裴照',
  '段长歌',
  '楚怀沙',
  '卫长风',
  '姜辞',
  '赵孤鸿',
  '周野',
  '许听澜',
  '韩照野',
  '徐鹤归',
  '方寸',
  '宋砚',
  '程孤舟',
  '贺兰缺',
  '云中鹤',
  '洛惊鸿',
  '柳三更',
  '祝玄机',
  '南宫瑾',
  '上官珩',
  '司徒朗',
  '西门策',
  '独孤衍',
  '闻人舟',
  '夏侯陵',
  '唐见山',
  '燕归梁',
  '谢玄衣',
  '顾寒江',
  '沈听松',
  '陆观棋',
  '裴听寒',
  '苏问渠',
  '江停舟',
  '楚云归',
  '林见鹿',
  '白守拙',
  '孟临渊',
  '韩不器',
  '叶知秋'
];

const NAMES_FEMALE = [
  '苏晚照',
  '白夜阑',
  '叶听雨',
  '宁采薇',
  '温如玉',
  '阮青萝',
  '沈照微',
  '云知意',
  '水灵珑',
  '顾雪衣',
  '陆清欢',
  '苏合香',
  '林疏影',
  '江采萍',
  '唐小棠',
  '白露',
  '阿芜',
  '柳含烟',
  '祝扶摇',
  '孟红药',
  '薛青黛',
  '花南枝',
  '谢依依',
  '叶灼灼',
  '程初霁',
  '许眠雪',
  '裴衔月',
  '温折枝',
  '宋照水',
  '云岫',
  '洛清商',
  '燕双双',
  '沈青梧',
  '苏半夏',
  '姜白芷',
  '顾辛夷',
  '林忘忧',
  '阮疏桐',
  '江晚吟',
  '陆听雪'
];

const NAMES_NEUTRAL = [
  '江见月',
  '云归',
  '沈知微',
  '陆离',
  '苏叶',
  '谢无衣',
  '顾朝夕',
  '沈不语',
  '云听白',
  '江照雪'
];

const DAO_HAO_MALE = [
  '玄清子',
  '无涯子',
  '归尘道人',
  '长风居士',
  '墨云子',
  '照夜真人',
  '孤鸿散人',
  '守拙道人',
  '临渊子',
  '清欢真人'
];

const DAO_HAO_FEMALE = [
  '青萝真人',
  '听雨散人',
  '灵珑仙子',
  '扶光仙子',
  '白露仙子',
  '折枝仙子',
  '照微真人',
  '疏影散人'
];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function randomName(gender = '男') {
  if (Math.random() < 0.12) {
    return pick(gender === '女' ? DAO_HAO_FEMALE : DAO_HAO_MALE);
  }
  const pool = gender === '女' ? NAMES_FEMALE : NAMES_MALE;
  return pick([...pool, ...NAMES_NEUTRAL]);
}

export function openNewGame({
  legacy = null, quiet=false,
  initial = null, generateLife=null,
  onStart
}) {
  const preset = initial && typeof initial === 'object' ? initial : null;
  const initialGender = preset?.gender === '女' ? '女' : '男';
  let name =
    (preset?.name && String(preset.name).trim()) || randomName(initialGender);
  const legacyPoints = Math.max(0, Math.round(Number(legacy?.points) || 0));
  let daoQuiet=preset?.daoQuiet??quiet;
  let legacyBoonId = preset?.legacyBoonId || '';
  const initialRoot = ROOTS.find((root) => root.id === preset?.rootId) || null;
  let rootId = initialRoot?.id || 'dual';
  let rootElements = normalizeRootElements(
    ROOTS.find((root) => root.id === rootId),
    Array.isArray(preset?.rootElements) && preset.rootElements.length
      ? preset.rootElements
      : ['wood', 'fire']
  );
  // 灵根分「随机」与「自选」两种：随机直接掷出，自选才展开品阶与属性名册
  let rootMode = preset?.rootMode === 'random' ? 'random' : 'manual';
  let backgroundId = BACKGROUNDS.some((bg) => bg.id === preset?.backgroundId)
    ? preset.backgroundId
    : 'rogue';
  let worldStart = preset?.worldStart && Number.isInteger(preset.worldStart.index)
    ? { ...preset.worldStart }
    : null;
  let startSceneId =
    worldStart?.index !== undefined
      ? `world_${worldStart.index}`
      : preset?.startSceneId || startSceneIdsFor(backgroundId)[0] || START_SCENES[0].id;
  let startSceneCustomName = worldStart?.name || preset?.startSceneCustomName || '';
  let traitIds = Array.isArray(preset?.traitIds)
    ? preset.traitIds.filter((id) => typeof id === 'string')
    : preset?.traitId
      ? [preset.traitId]
      : ['keen'];
  let customTraits = loadCustomTraits();
  traitIds=traitIds.filter(id=>[...TRAITS,...customTraits].some(t=>t.id===id));
  let lifePath = preset?.lifePath || null;
  let lifeStrategy = preset?.lifeStrategy || 'fill';
  let startRealmId = startRealmById(preset?.startRealmId)?.id || 'r0-0';
  const startRealmSelect = el('select', { class: 'input', id: 'newgame-start-realm' });
  {
    const options = startRealmOptions();
    const mortal = options.find((option) => option.mortal);
    if (mortal) startRealmSelect.append(el('option', { value: mortal.id }, mortal.label));
    REALMS.forEach((realm, realmIndex) => {
      const group = el('optgroup', { label: realm.name });
      options
        .filter((option) => !option.mortal && option.realm === realmIndex)
        .forEach((option) => group.append(el('option', { value: option.id }, option.label)));
      startRealmSelect.append(group);
    });
    startRealmSelect.value = startRealmId;
  }
  const startRealmHint = el('span', { class: 'field-hint' }, '');
  const renderStartRealmHint = () => {
    const option = startRealmById(startRealmSelect.value) || startRealmById('r0-0');
    startRealmHint.textContent = option.mortal
      ? '凡人开局：无修为、无额外属性，寿元 80 年，需要在剧情中寻到修行法门。'
      : `以${option.label.split(' · ')[0]}开局，属性按逐层修行补齐，修为从该层 0 起步。`;
  };
  startRealmSelect.addEventListener('change', () => {
    startRealmId = startRealmSelect.value;
    renderStartRealmHint();
  });
  renderStartRealmHint();

  // ---- 开局属性随机 + 加点 ----
  const START_POINTS = 10;
  let allocSeed = (preset?.allocSeed || Date.now()) >>> 0;
  let startPoints = Number.isFinite(preset?.startPoints)
    ? Math.max(0, Math.min(START_POINTS, Math.round(preset.startPoints)))
    : START_POINTS;
  let startCombat = preset?.startCombat ? { ...preset.startCombat } : null;

  const allocRealm = () => startRealmById(startRealmSelect.value) || startRealmById('r0-0');
  const allocBand = () => startCombatBand(allocRealm().realm, allocRealm().stage);

  const rerollAllocation = () => {
    allocSeed = (allocSeed + 1) >>> 0;
    startCombat = allocRealm().mortal?baselineCombat(0,0):rollStartCombat(allocRealm().realm, allocRealm().stage, allocSeed);
    startPoints = START_POINTS;
  };
  if (!startCombat) rerollAllocation();

  const allocHint = el('span', { class: 'field-hint' }, '');
  const allocRows = el('div', { class: 'alloc-grid' });
  const renderAllocation = () => {
    const realm = allocRealm();
    const band = allocBand();
    const low = startRealmById(`r${realm.realm}-${Math.max(0, realm.stage - 1)}`);
    const high = startRealmById(`r${realm.realm}-${realm.stage + 1}`);
    allocHint.textContent = realm.mortal
      ? '凡人开局属性固定，无点数可分配。'
      : `随机区间：${low?.label.split(' · ')[0] || '当前层'}～${high?.label.split(' · ')[0] || '下一层'}，剩余点数 ${startPoints}，加点不能超过区间上限。`;
    allocRows.replaceChildren();
    for (const key of Object.keys(COMBAT_LABELS)) {
      const value = Math.round(Number(startCombat[key]) || 0);
      const max = band[key]?.max ?? value;
      const plus = el(
        'button',
        {
          type: 'button',
          class: 'alloc-plus',
          disabled: realm.mortal || startPoints <= 0 || value >= max,
          title: `上限 ${max}`,
          onclick: () => {
            if (startPoints <= 0) return;
            if ((startCombat[key] || 0) >= max) return;
            startCombat[key] = Math.min(max, (startCombat[key] || 0) + 1);
            startPoints -= 1;
            renderAllocation();
          }
        },
        '+'
      );
      allocRows.append(
        el(
          'div',
          { class: 'alloc-row' },
          el('span', { class: 'alloc-label' }, COMBAT_LABELS[key]),
          el('span', { class: 'alloc-value' }, String(value)),
          plus
        )
      );
    }
  };
  startRealmSelect.addEventListener('change', () => {
    rerollAllocation();
    renderAllocation();
  });
  renderAllocation();

  let touched = preset?.lifeTouched
    ? { ...preset.lifeTouched }
    : { name: Boolean(preset), gender: Boolean(preset), root: Boolean(preset), background: Boolean(preset), trait: Boolean(preset), start: Boolean(preset) };

  const nameInput = el('input', { class: 'input', type: 'text', value: name, maxlength: '12' });
  nameInput.addEventListener('input', () => {
    touched.name = true;
    clearLifePath();
  });
  const genderSelect = el(
    'select',
    { class: 'input' },
    el('option', { value: '男' }, '男'),
    el('option', { value: '女' }, '女')
  );
  if (initialGender === '女') genderSelect.value = '女';
  genderSelect.addEventListener('change', () => {
    touched.gender = true;
    clearLifePath();
  });

  const randomNameBtn = el(
    'button',
    {
      class: 'ghost small',
      onclick: () => {
        let next = randomName(genderSelect.value);
        for (let i = 0; i < 6 && next === nameInput.value; i += 1) {
          next = randomName(genderSelect.value);
        }
        name = next;
        nameInput.value = name;
        touched.name = true;
        clearLifePath();
      }
    },
    '换个道号'
  );

  const rootWrap = el('div', { class: 'option-grid' });
  for (const root of ROOTS) {
    rootWrap.append(
      el(
        'button',
        {
          type: 'button',
          class: `option-card ${root.id === rootId ? 'selected' : ''}`,
          onclick: () => {
            rootId = root.id;
            rootElements = normalizeRootElements(root, []);
            touched.root = true;
            clearLifePath();
            for (const node of rootWrap.children) {
              node.classList.toggle('selected', node.dataset.id === rootId);
            }
            renderElements();
          },
          dataset: { id: root.id }
        },
        el('div', { class: 'option-title' }, root.name),
        el('div', { class: 'option-desc' }, root.desc),
        el(
          'div',
          { class: 'option-meta' },
          root.elementSlots > 1 ? `可选 ${root.elementSlots} 种灵根属性` : '可选 1 种灵根属性'
        )
      )
    );
  }

  const elementWrap = el('div', { class: 'element-grid' });
  const elementHint = el('span', { class: 'field-hint' });
  const elementSummary = el('div', { class: 'field-hint' });
  const currentRoot = () => ROOTS.find((root) => root.id === rootId) || ROOTS[2];

  const toggleElement = (key) => {
    const root = currentRoot();
    const slots = Math.max(1, root.elementSlots || 1);
    if (slots <= 1) {
      rootElements = [key];
    } else if (rootElements.includes(key)) {
      if (rootElements.length > 1) {
        rootElements = rootElements.filter((item) => item !== key);
      }
    } else if (rootElements.length >= slots) {
      rootElements = [...rootElements.slice(1), key];
    } else {
      rootElements = [...rootElements, key];
    }
    renderElements();
  };

  const renderElements = () => {
    const root = currentRoot();
    clear(elementWrap);
    elementHint.textContent = root.elementSlots > 1
      ? `选择 ${root.elementSlots} 种灵根属性，先选为主属性。`
      : '选择一种本命灵根属性。';
    for (const key of root.allowedElements || []) {
      const element = ROOT_ELEMENTS[key];
      if (!element) continue;
      elementWrap.append(
        el(
          'button',
          {
            type: 'button',
            class: `option-card element-card ${rootElements.includes(key) ? 'selected' : ''}`,
            onclick: () => toggleElement(key),
            dataset: { id: key }
          },
          el(
            'div',
            { class: 'option-title', style: `color:${element.color}` },
            `${element.name}灵根`
          ),
          el('div', { class: 'option-meta' }, element.desc)
        )
      );
    }
    elementSummary.textContent = `已选：${rootElements
      .map((key) => `${ROOT_ELEMENTS[key]?.name || key}灵根`)
      .join('、')}。契合属性的术法伤害 +15%。`;
  };
  renderElements();

  /** 随机灵根：品阶与属性一起掷出，掷完仍可切到自选细调。 */
  const rootRandomText = el('div', { class: 'root-random-text' });
  const rootRandomBox = el(
    'div',
    { class: 'root-random-box' },
    rootRandomText,
    el(
      'div',
      { class: 'root-random-actions' },
      el('button', { type: 'button', class: 'primary small', onclick: () => rollRoot() }, '掷一次灵根'),
      el('button', { type: 'button', class: 'ghost small', onclick: () => setRootMode('manual') }, '改为自选')
    )
  );

  const renderRootRandom = () => {
    const root = currentRoot();
    const picked = rootElements.map((key) => `${ROOT_ELEMENTS[key]?.name || key}灵根`).join('、');
    rootRandomText.textContent = `你测出的是「${root.name}」：${picked || '暂未显化属性'}。${root.desc}`;
  };

  const rollRoot = () => {
    const root = pick(ROOTS);
    const pool = [...(root.allowedElements || ROOT_ELEMENT_KEYS)];
    const slots = Math.max(1, Math.min(pool.length, root.elementSlots || 1));
    const drawn = [];
    while (drawn.length < slots && pool.length) {
      drawn.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    rootId = root.id;
    rootElements = normalizeRootElements(root, drawn);
    touched.root = true;
    clearLifePath();
    for (const node of rootWrap.children) {
      node.classList.toggle('selected', node.dataset.id === rootId);
    }
    renderElements();
    renderRootRandom();
  };

  const manualRootPanel = el(
    'div',
    { class: 'root-manual-panel' },
    el('h4', { class: 'form-title' }, '灵根品阶'),
    rootWrap,
    el('div', { class: 'form-title-row' }, el('h4', { class: 'form-title' }, '灵根属性'), elementHint),
    elementWrap,
    elementSummary
  );

  const rootModeRow = el('div', { class: 'root-mode-row' });
  const modeButton = (mode, label, hint) =>
    el(
      'button',
      {
        type: 'button',
        class: 'root-mode-btn',
        dataset: { mode },
        onclick: () => setRootMode(mode)
      },
      el('span', { class: 'root-mode-label' }, label),
      el('span', { class: 'root-mode-hint' }, hint)
    );
  rootModeRow.append(
    modeButton('random', '随机灵根', '听天由命，一次掷定品阶与属性'),
    modeButton('manual', '自选灵根', '在名册里挑选品阶与灵根属性')
  );

  function setRootMode(mode) {
    rootMode = mode === 'random' ? 'random' : 'manual';
    for (const node of rootModeRow.children) {
      node.classList.toggle('active', node.dataset.mode === rootMode);
    }
    manualRootPanel.classList.toggle('hidden', rootMode !== 'manual');
    rootRandomBox.classList.toggle('hidden', rootMode !== 'random');
    renderRootRandom();
    touched.root = true;
  }
  setRootMode(rootMode);

  const sceneDisplayName = (id) => {
    const scene = START_SCENES.find((item) => item.id === id);
    if (scene) return scene.name;
    return worldStart?.name || startSceneCustomName || '未知之地';
  };
  const isMapScene = () =>
    Boolean(worldStart) || !START_SCENES.some((scene) => scene.id === startSceneId);

  const startHint = el('p', { class: 'field-hint' });
  const renderStartHint = () => {
    if (isMapScene()) {
      const region = [worldStart?.mainRegion, worldStart?.subRegion].filter(Boolean).join(' · ');
      startHint.textContent = `已在世界地图选定出生点：${
        region ? `${region} · ` : ''
      }${sceneDisplayName(startSceneId)}。`;
      return;
    }
    const names = startSceneIdsFor(backgroundId)
      .map((id) => START_SCENES.find((scene) => scene.id === id)?.name)
      .filter(Boolean);
    startHint.textContent = names.length
      ? `推荐落脚点：${names.join(' / ')}，也可在下方自选。`
      : '推荐落脚点：七玄门，也可在下方自选。';
  };

  const bgWrap = el('div', { class: 'option-grid' });
  for (const background of BACKGROUNDS) {
    bgWrap.append(
      el(
        'button',
        {
          type: 'button',
          class: `option-card ${background.id === backgroundId ? 'selected' : ''}`,
          onclick: () => {
            backgroundId = background.id;
            touched.background = true;
            clearLifePath();
            for (const node of bgWrap.children) {
              node.classList.toggle('selected', node.dataset.id === backgroundId);
            }
            renderStartHint();
            startSceneId = startSceneIdsFor(backgroundId)[0] || startSceneId;
            startSceneCustomName = '';
            worldStart = null;
            renderSceneOptions();
          },
          dataset: { id: background.id }
        },
        el('div', { class: 'option-title' }, background.name),
        el('div', { class: 'option-desc' }, background.desc),
        el(
          'div',
          { class: 'option-meta' },
          `灵石 ${background.stones} · 声望 ${background.reputation}`
        ),
        backgroundRewards(background)
          ? el('div', { class: 'option-meta' }, backgroundRewards(background))
          : null
      )
    );
  }

  let immuneElement=preset?.immuneElement||rootElements[0]||'metal';
  let traitMode = 'random';
  let lastDrawn = null;
  const openTiers = new Set();
  const traitWrap = el('div', { class: 'trait-selected' });
  const traitModeBox = el('div', { class: 'trait-mode-box' });
  const traitEditorBox = el('div', { class: 'trait-editor-slot' });
  const traitHint = el(
    'span',
    { class: 'field-hint' },
    '随机抽中后点「加入命格」即可拥有；自选按品阶展开。命格只带属性与道具，不带灵石。'
  );

  const traitPool = () => [...TRAITS, ...customTraits];

  const traitCard = (trait, actionLabel, onAction) => {
    const tier = traitTierOf(trait);
    return el(
      'div',
      { class: `option-card trait-card ${traitIds.includes(trait.id) ? 'selected' : ''}` },
      el(
        'div',
        { class: 'option-title trait-title' },
        el('span', { class: 'trait-name' }, trait.name),
        el(
          'span',
          { class: 'trait-tier', style: `color:${tier.color};border-color:${tier.color}` },
          `${tier.name} ${tier.points}点`
        )
      ),
      el('div', { class: 'option-desc' }, trait.desc || ''),
      el('div', { class: 'option-meta' }, traitSummary(trait)),
      actionLabel
        ? el(
            'button',
            { type: 'button', class: 'ghost small trait-card-action', onclick: onAction },
            actionLabel
          )
        : null
    );
  };

  const renderSelected = () => {
    clear(traitWrap);
    if (!traitIds.length) {
      traitWrap.append(el('span', { class: 'field-hint' }, '尚未选择命格，可随机抽取或按品阶自选。'));
      return;
    }
    for (const id of traitIds) {
      const trait = traitPool().find((item) => item.id === id);
      if (!trait) continue;
      const tier = traitTierOf(trait);
      traitWrap.append(
        el(
          'span',
          { class: 'trait-chip', style: `border-color:${tier.color}` },
          el('span', { class: 'trait-chip-name' }, trait.name),
          el('span', { class: 'trait-chip-tier', style: `color:${tier.color}` }, tier.name),
          el(
            'button',
            {
              type: 'button',
              class: 'trait-chip-remove',
              title: '移除这个命格',
              onclick: () => {
                traitIds = traitIds.filter((item) => item !== id);
                touched.trait = true;
                renderTraits();
              }
            },
            '×'
          )
        )
      );
    }
  };

  const drawOne = () => {
    const pool = traitPool();
    const available = pool.filter((trait) => !traitIds.includes(trait.id));
    const source = available.length ? available : pool;
    lastDrawn = source[Math.floor(Math.random() * source.length)];
    renderTraits();
  };

  const addTrait = (id) => {
    if (!traitIds.includes(id)) traitIds = [...traitIds, id];
    touched.trait = true;
    clearLifePath();
    renderTraits();
  };

  const renderRandomPanel = () => {
    const box = el('div', { class: 'trait-random-panel' });
    box.append(
      el(
        'button',
        { type: 'button', class: 'primary trait-draw-btn', onclick: drawOne },
        '随机抽取'
      )
    );
    if (lastDrawn) {
      const added = traitIds.includes(lastDrawn.id);
      box.append(
        el(
          'div',
          { class: 'trait-drawn' },
          el('div', { class: 'field-hint' }, added ? '最近抽中 · 已加入' : '最近抽中'),
          traitCard(lastDrawn, added ? '再抽一张' : '加入命格', () => {
            if (added) drawOne();
            else addTrait(lastDrawn.id);
          })
        )
      );
    } else {
      box.append(el('div', { class: 'field-hint' }, '点上方按钮抽一张命格，满意就加入，不满意继续抽。'));
    }
    return box;
  };

  const renderManualPanel = () => {
    const box = el('div', { class: 'trait-manual-panel' });
    for (const tier of TRAIT_TIERS) {
      const list = traitPool().filter((trait) => traitTierOf(trait).id === tier.id);
      if (!list.length) continue;
      const open = openTiers.has(tier.id);
      const body = el('div', { class: 'option-grid trait-tier-grid' });
      if (open) {
        for (const trait of list) {
          const selected = traitIds.includes(trait.id);
          const card = traitCard(trait, selected ? '移除' : '加入命格', () => {
            traitIds = selected ? traitIds.filter((id) => id !== trait.id) : [...traitIds, trait.id];
            touched.trait = true;
            clearLifePath();
            renderTraits();
          });
          if (trait.custom) {
            card.append(
              el(
                'button',
                {
                  type: 'button',
                  class: 'ghost small trait-card-action',
                  onclick: () => {
                    deleteCustomTrait(trait.id);
                    customTraits = loadCustomTraits();
                    traitIds = traitIds.filter((id) => id !== trait.id);
                    renderTraits();
                  }
                },
                '删除此命格'
              )
            );
          }
          body.append(card);
        }
      }
      box.append(
        el(
          'div',
          { class: `trait-tier-group ${open ? 'open' : ''}` },
          el(
            'button',
            {
              type: 'button',
              class: 'trait-tier-head',
              onclick: () => {
                if (openTiers.has(tier.id)) openTiers.delete(tier.id);
                else openTiers.add(tier.id);
                renderTraits();
              }
            },
            el('span', { class: 'trait-tier-head-name', style: `color:${tier.color}` }, `${tier.name}（${tier.points}点）`),
            el('span', { class: 'field-hint' }, `${list.length} 条 ${open ? '▲ 收起' : '▼ 展开'}`)
          ),
          open ? body : null
        )
      );
    }
    return box;
  };

  const traitModeButtons = el('div', { class: 'trait-toolbar' });
  const renderTraits = () => {
    renderSelected();
    clear(traitModeButtons);
    for (const [mode, label] of [
      ['random', '随机抽取'],
      ['manual', '按品阶自选']
    ]) {
      traitModeButtons.append(
        el(
          'button',
          {
            type: 'button',
            class: `ghost small ${traitMode === mode ? 'selected' : ''}`,
            onclick: () => {
              traitMode = mode;
              renderTraits();
            }
          },
          label
        )
      );
    }
    traitModeButtons.append(
      el('button', { type: 'button', class: 'ghost small', onclick: () => openTraitEditor() }, '自定义命格')
    );
    if(traitIds.includes('element_body')){
      const element=el('select',{class:'input',id:'legend-element','aria-label':'免疫元素'},
        ...Object.entries(ELEMENT_CHOICES).map(([value,label])=>el('option',{value},label)));
      element.value=immuneElement;
      element.onchange=()=>{immuneElement=element.value;};
      traitModeButtons.append(el('label',{class:'field'},'元素圣体 · 免疫',element));
    }
    clear(traitModeBox);
    traitModeBox.append(traitMode === 'random' ? renderRandomPanel() : renderManualPanel());
  };

  const openTraitEditor = (trait = null) => {
    clear(traitEditorBox);
    traitEditorBox.append(
      createTraitEditor({
        trait,
        onSave: (saved) => {
          upsertCustomTrait(saved);
          customTraits = loadCustomTraits();
          if (!traitIds.includes(saved.id)) traitIds = [...traitIds, saved.id];
          clear(traitEditorBox);
          renderTraits();
          toast(`命格「${saved.name}」已保存，之后的新人生也能用。`, 'good');
        },
        onCancel: () => clear(traitEditorBox)
      })
    );
    traitEditorBox.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  renderTraits();

  const sceneWrap = el('div', { class: 'option-grid' });
  const renderSceneOptions = () => {
    clear(sceneWrap);
    const recommended = new Set(startSceneIdsFor(backgroundId));
    if (isMapScene()) {
      sceneWrap.append(
        el(
          'button',
          {
            type: 'button',
            class: 'option-card selected',
            dataset: { id: startSceneId }
          },
          el(
            'div',
            { class: 'option-title' },
            startSceneCustomName || sceneDisplayName(startSceneId),
            el('span', { class: 'mini-tag' }, '世界自选')
          ),
          el(
            'div',
            { class: 'option-desc' },
            [worldStart?.mainRegion, worldStart?.subRegion].filter(Boolean).join(' · ') ||
              '你从世界地图选定的出生点。'
          ),
          el('div', { class: 'option-meta' }, '点击其他推荐地点即可取消')
        )
      );
    }
    for (const scene of START_SCENES) {
      sceneWrap.append(
        el(
          'button',
          {
            type: 'button',
            class: `option-card ${scene.id === startSceneId ? 'selected' : ''}`,
            dataset: { id: scene.id },
            onclick: () => {
              startSceneId = scene.id;
              startSceneCustomName = '';
              worldStart = null;
              touched.start = true;
              renderStartHint();
              renderSceneOptions();
            }
          },
          el(
            'div',
            { class: 'option-title' },
            scene.name,
            recommended.has(scene.id) ? el('span', { class: 'mini-tag' }, '推荐') : null
          ),
          el('div', { class: 'option-desc' }, scene.desc || ''),
          el('div', { class: 'option-meta' }, scene.title || '')
        )
      );
    }
  };

  renderStartHint();
  renderSceneOptions();

  const legacyWrap = el('div', { class: 'option-grid legacy-grid' });
  const renderLegacy = () => {
    clear(legacyWrap);
    legacyWrap.append(
      el(
        'div',
        { class: 'field-hint legacy-hint' },
        `可用传承点 ${legacyPoints}。每世终结后，境界与成就会化作传承点。`
      )
    );
    for (const boon of LEGACY_BOONS) {
      const affordable = legacyPoints >= boon.cost;
      legacyWrap.append(
        el(
          'button',
          {
            type: 'button',
            class: `option-card ${legacyBoonId === boon.id ? 'selected' : ''}`,
            disabled: !affordable,
            dataset: { id: boon.id },
            onclick: () => {
              legacyBoonId = legacyBoonId === boon.id ? '' : boon.id;
              renderLegacy();
            }
          },
          el('div', { class: 'option-title' }, boon.name),
          el('div', { class: 'option-desc' }, boon.desc),
          el(
            'div',
            { class: 'option-meta' },
            affordable ? `传承点 ${boon.cost}` : `传承点不足（需 ${boon.cost}）`
          )
        )
      );
    }
  };
  renderLegacy();

  const lifeStrategySelect = el(
    'select',
    { class: 'input' },
    el('option', { value: 'manual' }, '手动沿用'),
    el('option', { value: 'fill' }, '仅补空'),
    el('option', { value: 'auto' }, '全自动')
  );
  lifeStrategySelect.value = lifeStrategy;
  lifeStrategySelect.addEventListener('change', () => {
    lifeStrategy = lifeStrategySelect.value;
    clearLifePath();
  });

  const lifeSummaryBox = el('div', {
    class: 'panel-note',
    style: 'display:none;margin-top:8px;line-height:1.7'
  });

  function clearLifePath() {
    if (!lifePath) return;
    lifePath = null;
    renderLifeSummary();
  }

  function renderLifeSummary() {
    if (!lifePath) {
      lifeSummaryBox.style.display = 'none';
      lifeSummaryBox.textContent = '';
      return;
    }
    const talent = lifePath.talent;
    const bonds = (lifePath.bonds || []).map((bond) => bond.name).filter(Boolean).join('、');
    lifeSummaryBox.style.display = '';
    lifeSummaryBox.textContent = `${lifePath.summary}${
      talent ? `天赋「${talent.name}」（${talent.rarityName || '凡品'}）。` : ''
    }${bonds ? `羁绊：${bonds}。` : ''}`;
  }

  function applyLifeResult(result) {
    const fields = result.fields || {};
    if (fields.name) {
      name = fields.name;
      nameInput.value = name;
    }
    if (fields.gender) genderSelect.value = fields.gender;
    if (fields.rootId) {
      rootId = fields.rootId;
      const root = ROOTS.find((item) => item.id === rootId) || ROOTS[2];
      rootElements = normalizeRootElements(root, fields.rootElements || []);
      for (const node of rootWrap.children) {
        node.classList.toggle('selected', node.dataset.id === rootId);
      }
      renderElements();
      renderRootRandom();
    }
    if (fields.backgroundId) {
      backgroundId = fields.backgroundId;
      for (const node of bgWrap.children) {
        node.classList.toggle('selected', node.dataset.id === backgroundId);
      }
    }
    if (fields.traitId) {
      traitIds = [fields.traitId];
      renderTraits();
    }
    if (!touched.start && result.startSceneId) {
      startSceneId = result.startSceneId;
      startSceneCustomName = '';
      worldStart = null;
    }
    renderStartHint();
    renderSceneOptions();
    renderLifeSummary();
  }

  const openLifeWizard = () => {
    openLifePathDialog({
      base: {
        name: nameInput.value.trim(),
        gender: genderSelect.value,
        rootId,
        rootElements: [...rootElements],
        backgroundId,
        traitId: traitIds[0] || ''
      },
      strategy: lifeStrategy,
      locked: touched,
      onDone: (result) => {
        lifePath = result;
        lifeStrategy = result.strategy || lifeStrategy;
        lifeStrategySelect.value = lifeStrategy;
        applyLifeResult(result);
      },
      onClose: openForm
    });
  };

  renderLifeSummary();

  const locks=new Set(preset?.locks||[]);
  let step=preset?.step||0;
  const rules=creationRules(preset?.creation);
  let prologue=Object.hasOwn(prologues,preset?.prologue)?preset.prologue:'origin';
  const worldSettings={societySeed:Date.now(),...preset?.worldSettings};
  const upbringing={source:'ai',years:preset?.lifeSettings?.years||'normal'};
  let draft=null,draftKey='',writing=false,skipLife=!generateLife;
  const lifeKey=({name,gender,rootId,rootElements,backgroundId,startSceneId,worldStart,
    traitIds,startRealmId,lifePath,worldSettings,lifeSettings,legacyBoonId,immuneElement})=>
    JSON.stringify([name,gender,rootId,rootElements,backgroundId,startSceneId,worldStart,
      traitIds,startRealmId,lifePath,worldSettings,lifeSettings.years,legacyBoonId,immuneElement]);
  let aiOpening=preset?.aiOpening??true;
  const eligibleBoon=LEGACY_BOONS.find(b=>b.id===legacyBoonId);
  if(!eligibleBoon || eligibleBoon.cost>legacyPoints) legacyBoonId='';
  const randomAll=()=>{
    const next=snapshot();
    next.worldSettings.societySeed=Date.now();
    if(!locks.has('identity')){
      next.gender=Math.random()<.5?'男':'女';
      next.name=randomName(next.gender);
    }
    if(!locks.has('root')){
      const r=pick(ROOTS);
      const pool=[...(r.allowedElements||ROOT_ELEMENT_KEYS)];
      const elements=[];
      while(elements.length<r.elementSlots && pool.length) elements.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
      Object.assign(next,{rootId:r.id,rootMode:'random',rootElements:normalizeRootElements(r,elements)});
    }
    if(!locks.has('background')) next.backgroundId=pick(BACKGROUNDS).id;
    if(!locks.has('place')) Object.assign(next,{worldStart:null,startSceneId:pick(startSceneIdsFor(next.backgroundId)),startSceneCustomName:''});
    if(!locks.has('traits')){
      let budget=rules.budget||Infinity;
      const pool=traitPool().slice();
      next.traitIds=[];
      while(pool.length && next.traitIds.length<2){
        const t=pool.splice(Math.floor(Math.random()*pool.length),1)[0];
        if(traitCost([t])<=budget && !legendConflict([...next.traitIds,t.id])){next.traitIds.push(t.id);budget-=traitCost([t]);}
      }
    }
    if(!locks.has('combat')) Object.assign(next,{startCombat:null,startPoints:10,allocSeed:Date.now()});
    if(['identity','root','background','place','traits'].some(key=>!locks.has(key))) next.lifePath=null;
    reopenWith(next);
  };

  const snapshot = () => ({
    immuneElement,prologue,worldSettings:{...worldSettings},lifeSettings:{...upbringing},step,creation:{...rules},aiOpening,locks:[...locks],
    name: nameInput.value.trim(),
    gender: genderSelect.value,
    rootId,
    rootElements: [...rootElements],
    rootMode,
    startCombat: { ...startCombat },
    startPoints,
    allocSeed,
    backgroundId,
    startSceneId,
    startSceneCustomName,
    worldStart: worldStart ? { ...worldStart } : null,
    traitIds: [...traitIds],
    customTraits,
    legacyBoonId, daoQuiet,
    startRealmId,
    lifePath,
    lifeStrategy,
    lifeTouched: { ...touched }
  });

  const reopenWith = (next) => {
    openNewGame({
      legacy, generateLife, quiet:daoQuiet,
      initial: next,
      onStart
    });
  };

  const openBirthPicker = () => {
    const snap = snapshot();
    openWorldMap({
      mode: 'birth',
      focusPoi: worldStart,
      onPick: (start) =>
        reopenWith({
          ...snap,
          worldStart: start,
          startSceneId: `world_${start.index}`,
          startSceneCustomName: start.name
        }),
      onCancel: () => reopenWith(snap)
    });
  };

  const body = el(
    'div',
    { class: 'form newgame-form' },
    el(
      'div',
      { class: 'form-grid origin-identity' },
      el('label', { class: 'field' }, el('span', {}, '道号'), nameInput),
      el('label', { class: 'field' }, el('span', {}, '性别'), genderSelect),
      el('div', { class: 'field align-end' }, randomNameBtn)
    ),
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '五轮人生（可选）'),
      el('span', { class: 'field-hint' }, '可跳过。主动选择的经历会作为 AI 写作依据。')
    ),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '字段策略'), lifeStrategySelect),
      el(
        'div',
        { class: 'field align-end' },
        el('button', { type: 'button', class: 'ghost small', onclick: openLifeWizard }, '推演五轮人生')
      )
    ),
    lifeSummaryBox,
    el('h4', { class: 'form-title' }, '灵根'),
    rootModeRow,
    rootRandomBox,
    manualRootPanel,
    el('h4', { class: 'form-title' }, '出身'),
    bgWrap,
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '初始境界'),
      startRealmHint
    ),
    startRealmSelect,
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '属性加点'),
      allocHint
    ),
    allocRows,
    el(
      'div',
      { class: 'alloc-actions' },
      el(
        'button',
        {
          type: 'button',
          class: 'ghost small',
          onclick: () => {
            rerollAllocation();
            renderAllocation();
          }
        },
        '重掷属性'
      )
    ),
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '开局地点'),
      startHint
    ),
    sceneWrap,
    el(
      'div',
      { class: 'birth-picker-row' },
      el(
        'button',
        { type: 'button', class: 'ghost small birth-picker-btn', onclick: openBirthPicker },
        '在世界地图上选择出生点'
      ),
      el('span', { class: 'field-hint' }, '逐层浏览世界地图，任意地点都可作为起点。')
    ),
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '命格'),
      traitHint
    ),
    traitModeButtons,
    traitWrap,
    traitModeBox,
    traitEditorBox,
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '轮回传承'),
      el('span', { class: 'field-hint' }, '可选，不取亦可。')
    ),
    legacyWrap
  );

  const controls=[...body.children];
  const button=(label,onclick,cls='ghost small')=>el('button',{type:'button',class:cls,onclick},label);
  const title=text=>el('h4',{class:'form-title'},text);
  const row=(...nodes)=>el('div',{class:'origin-row'},...nodes);
  const hint=text=>el('div',{class:'field-hint'},text);
  const radio=(text,checked,change)=>{
    const input=el('input',{type:'checkbox',onchange:e=>change(e.target.checked)});
    input.checked=checked;
    return el('label',{class:'origin-check'},input,text);
  };
  const names=['身世','资质','修行','命格','定卷'];
  // 用段落标题定位分界，避免增删单个字段时把控件分到错误步骤。
  const boundaries=['灵根','初始境界','命格'].map(label=>controls.findIndex(n=>
    (n.matches('.form-title')?n:n.querySelector('.form-title'))?.textContent===label));
  const [roots,realm,traits]=boundaries;
  const groups=[controls.slice(0,roots),controls.slice(roots,realm),controls.slice(realm,traits),controls.slice(traits),[]];
  const panels=groups.map(nodes=>el('section',{class:'origin-step'},...nodes));
  const chapters=el('nav',{class:'creation-nav origin-nav','aria-label':'建角步骤'},
    ...names.map((label,i)=>button([el('span',{},String(i+1)), label],()=>show(i))));
  const custom=el('div',{class:'origin-row'});
  const modeSelect=el('select',{class:'input',id:'origin-mode'},
    ...Object.entries(modes).map(([id,v])=>el('option',{value:id},v.name)));
  modeSelect.value=rules.mode;
  const modeHint=hint('');
  function refreshMode(){
    clear(custom);
    if(rules.mode==='custom'){
      for(const [key,label,min,max] of [['budget','命格预算（0 不限）',0,200],['stones','初始灵石 %',0,300],['exp','修炼收益 %',25,300]]){
        const input=el('input',{type:'number',class:'input',value:rules[key],min,max});
        input.oninput=()=>{rules[key]=Math.min(max,Math.max(min,Math.round(Number(input.value)||0)));};
        input.onchange=()=>{input.value=rules[key];};
        custom.append(el('label',{class:'field'},label,input));
      }
    }
  }
  modeSelect.onchange=()=>{Object.assign(rules,creationRules({mode:modeSelect.value}));refreshMode();};
  refreshMode();
  const locksRow=row(...Object.entries({identity:'道号与性别',root:'灵根',background:'出身',place:'地点',traits:'命格',combat:'属性'})
    .map(([key,label])=>radio(label,locks.has(key),yes=>yes?locks.add(key):locks.delete(key))));
  const randomTools=el('details',{class:'origin-tools'},el('summary',{},'随机锁定 · 勾选保留项'),locksRow,
    hint('随机开局保留境界、难度和传承。变更身世后需重新推演前半生。'));
  const build=(label,backgroundId,rootId,rootElements,trait)=>button(label,()=>reopenWith({
    ...snapshot(),backgroundId,rootId,rootElements,rootMode:'manual',traitIds:[trait],
    lifePath:null,worldStart:null,startSceneCustomName:'',startSceneId:startSceneIdsFor(backgroundId)[0],step:1
  }));
  const storageKey='wendao.creation.v1';
  const slots=el('select',{class:'input',id:'origin-slot'});
  function refreshSlots(){
    const selected=slots.value;
    clear(slots);
    for(let n=1;n<=3;n++){
      let item;
      try{item=JSON.parse(localStorage.getItem(storageKey+n));}catch{}
      slots.append(el('option',{value:n},'卷 '+n+' · '+(item?.name||'空白')));
    }
    slots.value=selected||'1';
  }
  refreshSlots();
  const templates=row(slots,button('保存模板',()=>{
    try{
      if(!nameInput.value.trim()) return toast('请先取道号','warn');
      const data=snapshot();
      delete data.customTraits;
      localStorage.setItem(storageKey+slots.value,JSON.stringify(data));
      refreshSlots();toast('模板已存于本机','success');
    }catch{toast('本机存储不可用','warn');}
  }),button('读取',()=>{
    try{
      const data=JSON.parse(localStorage.getItem(storageKey+slots.value));
      if(!data) return toast('此卷尚为空白','warn');
      if(data.traitIds.some(id=>!traitPool().some(t=>t.id===id))) toast('已删除的自定义命格将跳过','warn');
      reopenWith({...data,step:0});
    }catch{toast('模板读取失败','warn');}
  }));
  panels[0].prepend(row(title('开局规则'),modeSelect),custom,modeHint);
  const lifeHint=hint('');
  const familyBox=el('div',{class:'bio-fields'});
  for(const [id,[label,choices]] of Object.entries({years:lifeSettings.years})){
    const select=el('select',{class:'input',id:'life-'+id},...Object.entries(choices).map(([key,text])=>el('option',{value:key},text)));
    if(Object.hasOwn(choices,upbringing[id])) select.value=upbringing[id];
    select.onchange=()=>{upbringing[id]=select.value;};
    familyBox.append(el('label',{class:'field'},label,select));
  }
  panels[0].append(title('身世推演'),familyBox,lifeHint,
    hint('在最后一步由 AI 结合出生地、出身和命格撰写身世。修行年限影响实际年龄。'));
  panels[0].append(title('推荐流派'),row(build('金系剑修','sect','dual',['metal','fire'],'swordheart'),
    build('木系丹修','herbalist','dual',['wood','fire'],'herb'),build('山野体修','hunter','dual',['earth','metal'],'iron_body')),
    hint('套用流派会替换灵根、出身、地点和命格，清除旧履历。'),title('本机模板'),templates);
  const summary=el('div',{class:'origin-summary'});
  const sheet=el('div',{class:'origin-sheet'});
  const routes=el('div',{class:'opening-routes',role:'group','aria-label':'选择序章'});
  const routeHint=hint('');
  const leadHint=el('div',{class:'opening-lead'});
  routeHint.setAttribute('aria-live','polite');
  for(const [key,name] of Object.entries(prologues)){
    const card=button('',()=>{prologue=key;});
    card.dataset.prologue=key;
    card.append(el('strong',{},name),el('small'));
    routes.append(card);
  }
  const worldBox=el('div',{class:'bio-fields'});
  for(const [id,[label,choices]] of Object.entries(worldFields)){
    const select=el('select',{class:'input',id:'world-'+id},...Object.entries(choices).map(([key,text])=>el('option',{value:key},text)));
    if(Object.hasOwn(choices,worldSettings[id])) select.value=worldSettings[id];
    select.onchange=()=>{worldSettings[id]=select.value;};
    worldBox.append(el('label',{class:'field'},label,select));
  }
  const worldView=el('div',{class:'opening-lead','aria-live':'polite'});
  const reroll=button('重推未指定项',()=>{worldSettings.roll=(Number(worldSettings.roll)||0)+1;});
  const lifeStatus=el('div',{class:'field-hint','aria-live':'polite'});
  const lifeView=el('div');
  const write=button('推演身世',async()=>{
    if(!nameInput.value.trim()) return toast('请先取道号','warn');
    if(writing || !generateLife || !preview()) return;
    const config=snapshot(),key=lifeKey(config);
    const state=createGameState({...config,startScene:worldStart?startSceneFromWorldStart(worldStart):null});
    const f=openingFacts(state);
    const messages=biographyMessages({
      姓名:f.道号,性别:f.性别,年龄:f.年龄,出生点:f.所在,地貌:f.地貌,当地局势:worldFields.era[1][state.birthWorld.era],
      家境:worldFields.house[1][state.birthWorld.house],出身:f.出身,出身说明:BACKGROUNDS.find(b=>b.id===backgroundId)?.desc,
      命格:traitPool().filter(t=>traitIds.includes(t.id)).map(t=>[t.name,t.desc||traitSummary(t)]),
      灵根:f.灵根,境界:f.境界,前半生:f.前半生,天赋:f.天赋,相识:f.相识,功法:f.功法
    });
    writing=true;
    lifeStatus.textContent='正在撰写身世，请稍候…';
    preview();
    try{
      const result=parseBiography(await generateLife(messages),state);
      if(!body.isConnected) return;
      if(key!==lifeKey(snapshot())) lifeStatus.textContent='角色设定已变，请重新推演。';
      else if(result){
        draft=result;
        draftKey=key;
        skipLife=false;
        lifeStatus.textContent='已写入命卷，踏入仙途后保存。';
      }else lifeStatus.textContent=draft?'重写失败，已保留原稿。':'未收到完整身世，请重试或跳过。';
    }catch{
      lifeStatus.textContent='推演失败，请检查模型配置后重试或跳过。';
    }finally{
      writing=false;
      if(body.isConnected) preview();
    }
  });
  const skip=button('跳过身世',()=>{
    skipLife=true;
    draft=null;
    lifeStatus.textContent='已跳过，本局不预设身世。';
  });
  if(!generateLife) lifeStatus.textContent='未配置序章模型，本局不预设身世。可在设置中配置后重新开局。';
  panels[4].append(title('前尘身世'),lifeStatus,row(write,skip),lifeView);
  panels[4].append(title('此生命卷'),routes,leadHint,routeHint,title('降世风云'),worldBox,reroll,worldView,sheet,radio('优先使用 AI 撰写序章（需已配置密钥，调用一次模型）',aiOpening,x=>aiOpening=x),
    hint('无密钥、请求失败或先行动时保留本地序章。若有未分配的属性点，开局后不再保留。'));
  panels[4].append(radio('成就只记录，不领奖励',daoQuiet,x=>daoQuiet=x),
    hint('开启后，新成就和里程碑不发奖励，日后不补发。可在世界 · 道途更改。'));
  const back=button('上一步',()=>show(step-1));
  const next=button('下一步',()=>{
    if(step<4) return show(step+1);
    if(!nameInput.value.trim()) return toast('请先取道号','warn');
    if(!preview()) return;
    const config=snapshot();
    if(writing) return;
    if(!draft && !skipLife){write.click();return;}
    if(draft) config.lifeSettings.draft=draft;
    forceClose();
    onStart({...config,rootElement:rootElements[0]||''});
  },'primary');
  const footer=el('div',{class:'modal-actions origin-actions'},button('取消',forceClose),button('随机开局',randomAll),back,next);
  body.replaceChildren(el('div',{class:'creation-banner'},el('strong',{},'一念入道'),el('span',{},'择所行之道，定今生机缘。')),
    chapters,summary,randomTools,...panels);
  function preview(){
    const selected=traitPool().filter(t=>traitIds.includes(t.id));
    const cost=traitCost(selected);
    const over=rules.budget>0 && cost>rules.budget;
    const budget=cost+' / '+(rules.budget||'不限');
    const config=snapshot();
    if(draft && draftKey!==lifeKey(config)){
      draft=null;
      lifeStatus.textContent='角色设定已变，请重新推演。';
    }
    if(draft) config.lifeSettings.draft=draft;
    const state=createGameState({...config,creation:over?{...rules,mode:'custom',budget:0}:rules,
      startScene:worldStart?startSceneFromWorldStart(worldStart):null});
    const f=openingFacts(state),p=state.player;
    lifeHint.textContent=[f.所在,f.出身,f.命格].filter(Boolean).join(' · ');
    const combat=currentCombatOf(p,state);
    modeHint.textContent='命格 '+budget+' · 初始灵石 '+rules.stones+'% · 修炼收益 '+rules.exp+'%';
    const error=over?'命格超过预算，请在第四步移除命格或调整难度。':legendConflict(traitIds);
    summary.replaceChildren(el('strong',{},(config.name||'未命名')+' · '+p.age+' 岁 · '+f.境界+' · '+f.灵根),
      hint(f.出身+' · '+f.所在+' · '+rules.name),
      el('div',{class:'origin-numbers'},...[
        ['气血',p.hp], ['灵力',p.spirit], ['物攻',combat.atk],
        ['法攻',combat.mAtk], ['灵石',stoneText(p)], ['命格',budget]
      ].map(([label,value])=>el('span',{},label+' ',el('b',{},String(value))))));
    if(error) summary.append(el('div',{class:'origin-warning'},error));
    next.disabled=step===4 && (!!error || writing);
    write.disabled=!generateLife || writing || !!error;
    skip.disabled=writing || skipLife;
    write.textContent=draft?'重写身世':'推演身世';
    if(step===4){
      next.textContent=writing?'推演中…':draft||skipLife?'踏入仙途':'推演身世';
      lifeView.replaceChildren(...(draft?[lifeRecord(state,true)]:[]));
      const view=forecast(state);
      const order=state.birthWorld.order;
      reroll.disabled=Object.keys(worldFields).every(key=>worldSettings[key] && worldSettings[key]!=='auto');
      worldView.replaceChildren(el('strong',{},view.tale.title+' · '+view.r.sides.map((name,i)=>name+' '+view.scores[i]).join(' 对 ')),
        el('div',{},worldOriginText(state)),el('div',{},view.news),
        hint((order>0?'赶路危险降低一级。':order<0?'赶路危险提高一级。':'赶路危险不变。')+'开局后可在「天地风云」驰援、救助或静观。'));
      const offers=sagaOffers(state);
      const intro=localOpening(state);
      const starter=state.quests.find(q=>q.id===state.opening.firstQuestId);
      const fallback=prologue!==state.opening.prologue;
      prologue=state.opening.prologue;
      for(const card of routes.children){
        const key=card.dataset.prologue;
        const offer=key===prologue?starter.arc:prologueOffer(offers,key);
        card.disabled=key!=='origin'&&!offer;
        card.setAttribute('aria-pressed',String(key===prologue));
        card.lastChild.textContent=key==='origin'?state.quests[0].title:
          offer?offer.title+(offer.days?' · 限 '+offer.days+' 日':''):
          key==='news'?'本地暂无可接异闻':'暂无可接委托';
      }
      leadHint.replaceChildren(el('strong',{},f.序章+' · '+f.首要行动+(f.期限?'（限 '+f.期限+' 日）':'')),
        el('div',{},f.引子||f.起始任务));
      routeHint.textContent=(fallback?'原分支在此地不可用，已切回出身初途。':'')+
        (starter.arc?'开局自动接取并追踪，原出身任务仍可完成。':'沿出身指引起步，其他委托可在九州榜接取。');
      const line=(key,value)=>el('div',{class:'origin-line'},el('b',{},key),el('span',{},value||'无'));
      sheet.replaceChildren(line('根骨',f.性别+' · '+p.age+' 岁 · 寿元 '+p.lifespan+' 年 · 福缘 '+p.luck+' · 魅力 '+p.charm),
        line('灵根',f.灵根+' · 灵根与难度合计修炼倍率 '+Number((currentRoot().exp*rules.exp/100).toFixed(3))+' 倍'),
        line('出身',f.出身+' · '+backgroundRewards(BACKGROUNDS.find(b=>b.id===p.backgroundId))),
        ...selected.map(t=>line(t.name,traitSummary(t)||t.desc)),
        line('天赋',f.天赋),line('遗泽',f.传承),
        line('属性',Object.entries(COMBAT_LABELS).map(([k,n])=>n+' '+combat[k]).join(' · ')),
        line('功法',p.skills.join('、')),line('行囊',f.行囊.join('、')),line('羁绊',f.相识.map(x=>x[0]).join('、')),

        line('初始任务',f.任务名+' · '+f.起始任务),
        line('剩余点数',String(p.mortal?0:startPoints)),
        el('details',{class:'opening-preview'},el('summary',{},'预读本地序章 · '+f.序章),el('p',{},intro.text),
          el('ol',{},...intro.choices.map(c=>el('li',{},c)))));
    }
    return !error;
  }
  function show(i){
    step=Math.min(4,Math.max(0,i));
    panels.forEach((panel,index)=>{
      panel.hidden=index!==step;
      chapters.children[index].setAttribute('aria-pressed',String(index===step));
    });
    back.disabled=step===0;
    next.textContent=step===4?'踏入仙途':'下一步';
    preview();
    if(body.parentElement) body.parentElement.scrollTop=0;
  }
  for(const event of ['click','input','change']) body.addEventListener(event,e=>{
    if(body.isConnected && !chapters.contains(e.target) && !sheet.contains(e.target)) preview();
  });
  function openForm(){
    openModal({title:'初入仙途',body,footer,width:'880px'});
    show(step);
  }
  openForm();
}
