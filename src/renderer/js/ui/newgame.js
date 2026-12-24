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
  legacy = null,
  initial = null,
  onStart
}) {
  const preset = initial && typeof initial === 'object' ? initial : null;
  const initialGender = preset?.gender === '女' ? '女' : '男';
  let name =
    (preset?.name && String(preset.name).trim()) || randomName(initialGender);
  const legacyPoints = Math.max(0, Math.round(Number(legacy?.points) || 0));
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
    startCombat = rollStartCombat(allocRealm().realm, allocRealm().stage, allocSeed);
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
    clear(traitModeBox);
    traitModeBox.append(traitMode === 'random' ? renderRandomPanel() : renderManualPanel());
  };

  const drawRandomTraits = (count = 3) => {
    const pool = traitPool();
    const picked = new Set();
    const target = Math.min(count, pool.length);
    while (picked.size < target) {
      picked.add(pool[Math.floor(Math.random() * pool.length)].id);
    }
    traitIds = [...picked];
    touched.trait = true;
    renderTraits();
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

  const randomAll = () => {
    touched = { name: true, gender: true, root: true, background: true, trait: true, start: true };
    clearLifePath();
    const gender = Math.random() < 0.5 ? '男' : '女';
    genderSelect.value = gender;
    name = randomName(gender);
    nameInput.value = name;
    const root = pick(ROOTS);
    rootId = root.id;
    rootElements = normalizeRootElements(root, []);
    for (const node of rootWrap.children) {
      node.classList.toggle('selected', node.dataset.id === rootId);
    }
    renderElements();
    setRootMode('random');
    backgroundId = pick(BACKGROUNDS).id;
    for (const node of bgWrap.children) {
      node.classList.toggle('selected', node.dataset.id === backgroundId);
    }
    startSceneId = startSceneIdsFor(backgroundId)[0] || startSceneId;
    startSceneCustomName = '';
    worldStart = null;
    renderSceneOptions();
    renderStartHint();
    drawRandomTraits(2);
  };

  const snapshot = () => ({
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
    legacyBoonId,
    startRealmId,
    lifePath,
    lifeStrategy,
    lifeTouched: { ...touched }
  });

  const reopenWith = (next) => {
    openNewGame({
      legacy,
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
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '道号'), nameInput),
      el('label', { class: 'field' }, el('span', {}, '性别'), genderSelect),
      el('div', { class: 'field align-end' }, randomNameBtn)
    ),
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '五轮人生'),
      el('span', { class: 'field-hint' }, '从六岁推演到十六岁，生成履历、天赋与羁绊。')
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

  const chapters = el('nav', { class: 'creation-nav', 'aria-label': '创建角色分段导航' });
  const identity = body.firstElementChild;
  const titles = [...body.querySelectorAll(':scope > .form-title, :scope > .form-title-row > .form-title')];
  for (const target of [identity, ...titles]) {
    const label = target === identity ? '道号' : target.textContent;
    chapters.append(el('button', {
      type: 'button',
      onclick: () => target.scrollIntoView({ block: 'start' })
    }, label));
  }
  body.prepend(
    el('div', { class: 'creation-banner' },
      el('strong', {}, '一念入道'),
      el('span', {}, '取道号，择灵根，定此生机缘。')
    ),
    chapters
  );

  const footer = el(
    'div',
    { class: 'modal-actions' },
    el('button', { class: 'ghost', onclick: () => forceClose() }, '取消'),
    el('button', { class: 'ghost', onclick: randomAll }, '随机开局'),
    el(
      'button',
      {
        class: 'primary',
        onclick: () => {
          const finalName = nameInput.value.trim();
          if (!finalName) {
            toast('请先取一个道号', 'warn');
            return;
          }
          forceClose();
          onStart({
            name: finalName,
            gender: genderSelect.value,
            rootId,
            rootElement: rootElements[0] || '',
            rootElements: [...rootElements],
            backgroundId,
            startSceneId,
            worldStart,
            traitIds: [...traitIds],
            customTraits,
            legacyBoonId,
            startRealmId,
            startCombat: { ...startCombat },
            startPoints,
            allocSeed,
            lifePath,
            lifeStrategy,
            lifeTouched: { ...touched }
          });
        }
      },
      '踏入仙途'
    )
  );

  function openForm() {
    openModal({ title: '初入仙途', body, footer, width: '880px' });
  }

  openForm();
}
