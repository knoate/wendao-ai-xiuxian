import { el, clear } from '../util/dom.js';
import {
  ROOTS,
  ROOT_ELEMENTS,
  BACKGROUNDS,
  TRAITS,
  FORTUNES,
  ITEMS,
  RARITY_LABELS,
  normalizeRootElements
} from '../game/stats.js';
import { LEGACY_BOONS } from '../game/achievements.js';
import { START_SCENES, startSceneIdsFor } from '../game/map.js';
import { openWorldMap } from './worldmap.js';
import { openLifePathDialog } from './life-path.js';
import { openModal, forceClose, toast } from './modal.js';

const BG_ATTR_LABELS = {
  str: '根骨',
  agi: '身法',
  con: '体魄',
  spr: '神识',
  wit: '悟性',
  luck: '气运'
};

function backgroundRewards(background) {
  const parts = [];
  if (background.attrs) {
    const attrs = Object.entries(background.attrs)
      .map(([key, value]) => `${BG_ATTR_LABELS[key] || key}+${value}`)
      .join(' ');
    if (attrs) parts.push(attrs);
  }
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

function sampleFortunes(count = 3) {
  const pool = [...FORTUNES];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = pool.slice(0, count);
  if (picked.length && !picked.some((fortune) => fortune.rarity !== 'common')) {
    const rare = pick(FORTUNES.filter((fortune) => fortune.rarity !== 'common'));
    if (rare && !picked.includes(rare)) picked[0] = rare;
  }
  return picked;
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
  let traitId = TRAITS.some((trait) => trait.id === preset?.traitId) ? preset.traitId : 'keen';
  let fortuneChoices = sampleFortunes();
  const initialFortune = FORTUNES.find((fortune) => fortune.id === preset?.fortuneId) || null;
  if (initialFortune && !fortuneChoices.some((fortune) => fortune.id === initialFortune.id)) {
    fortuneChoices = [initialFortune, ...fortuneChoices.slice(0, 2)];
  }
  let fortuneId = initialFortune?.id || fortuneChoices[0]?.id || '';
  let lifePath = preset?.lifePath || null;
  let lifeStrategy = preset?.lifeStrategy || 'fill';
  let touched = preset?.lifeTouched
    ? { ...preset.lifeTouched }
    : { name: Boolean(preset), gender: Boolean(preset), root: Boolean(preset), background: Boolean(preset), trait: Boolean(preset), fortune: Boolean(preset), start: Boolean(preset) };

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

  const traitWrap = el('div', { class: 'option-grid' });
  for (const trait of TRAITS) {
    traitWrap.append(
      el(
        'button',
        {
          type: 'button',
          class: `option-card ${trait.id === traitId ? 'selected' : ''}`,
          onclick: () => {
            traitId = trait.id;
            touched.trait = true;
            clearLifePath();
            for (const node of traitWrap.children) {
              node.classList.toggle('selected', node.dataset.id === traitId);
            }
          },
          dataset: { id: trait.id }
        },
        el('div', { class: 'option-title' }, trait.name),
        el('div', { class: 'option-desc' }, trait.desc),
        el('div', { class: 'option-meta' }, trait.summary || '')
      )
    );
  }

  const fortuneWrap = el('div', { class: 'option-grid fortune-grid' });
  const renderFortunes = () => {
    clear(fortuneWrap);
    for (const fortune of fortuneChoices) {
      fortuneWrap.append(
        el(
          'button',
          {
            type: 'button',
            class: `option-card ${fortune.id === fortuneId ? 'selected' : ''}`,
            onclick: () => {
              fortuneId = fortune.id;
              touched.fortune = true;
              clearLifePath();
              for (const node of fortuneWrap.children) {
                node.classList.toggle('selected', node.dataset.id === fortuneId);
              }
            },
            dataset: { id: fortune.id }
          },
          el('div', { class: 'option-title' }, fortune.name),
          el(
            'span',
            { class: `tag mini rarity-${fortune.rarity || 'common'}` },
            RARITY_LABELS[fortune.rarity] || RARITY_LABELS.common
          ),
          el('div', { class: 'option-desc' }, fortune.desc),
          el('div', { class: 'option-meta' }, fortune.summary || '')
        )
      );
    }
  };
  renderFortunes();

  const rerollFortunes = () => {
    fortuneChoices = sampleFortunes();
    fortuneId = fortuneChoices[0]?.id || '';
    renderFortunes();
  };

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
    }
    if (fields.backgroundId) {
      backgroundId = fields.backgroundId;
      for (const node of bgWrap.children) {
        node.classList.toggle('selected', node.dataset.id === backgroundId);
      }
    }
    if (fields.traitId) {
      traitId = fields.traitId;
      for (const node of traitWrap.children) {
        node.classList.toggle('selected', node.dataset.id === traitId);
      }
    }
    if (fields.fortuneId) {
      fortuneId = fields.fortuneId;
      const fortune = FORTUNES.find((item) => item.id === fortuneId);
      if (fortune && !fortuneChoices.some((item) => item.id === fortune.id)) {
        fortuneChoices = [fortune, ...fortuneChoices.slice(0, 2)];
      }
      renderFortunes();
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
        traitId,
        fortuneId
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
    touched = { name: true, gender: true, root: true, background: true, trait: true, fortune: true, start: true };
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
    backgroundId = pick(BACKGROUNDS).id;
    for (const node of bgWrap.children) {
      node.classList.toggle('selected', node.dataset.id === backgroundId);
    }
    startSceneId = startSceneIdsFor(backgroundId)[0] || startSceneId;
    startSceneCustomName = '';
    worldStart = null;
    renderSceneOptions();
    renderStartHint();
    traitId = pick(TRAITS).id;
    for (const node of traitWrap.children) {
      node.classList.toggle('selected', node.dataset.id === traitId);
    }
    rerollFortunes();
  };

  const snapshot = () => ({
    name: nameInput.value.trim(),
    gender: genderSelect.value,
    rootId,
    rootElements: [...rootElements],
    backgroundId,
    startSceneId,
    startSceneCustomName,
    worldStart: worldStart ? { ...worldStart } : null,
    traitId,
    fortuneId,
    legacyBoonId,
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
    el('h4', { class: 'form-title' }, '灵根品阶'),
    rootWrap,
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '灵根属性'),
      elementHint
    ),
    elementWrap,
    elementSummary,
    el('h4', { class: 'form-title' }, '出身'),
    bgWrap,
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
      el('span', { class: 'field-hint' }, '命格塑造天赋与开局资源。')
    ),
    traitWrap,
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '开局机缘'),
      el('button', { class: 'ghost small', onclick: rerollFortunes }, '换一批机缘')
    ),
    el('p', { class: 'field-hint' }, '从三份机缘中择一，决定你踏上仙途时的第一份底气。'),
    fortuneWrap,
    el(
      'div',
      { class: 'form-title-row' },
      el('h4', { class: 'form-title' }, '轮回传承'),
      el('span', { class: 'field-hint' }, '可选，不取亦可。')
    ),
    legacyWrap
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
            traitId,
            fortuneId,
            legacyBoonId,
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
