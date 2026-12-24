import { SKILLS, realmTitle, rootOf } from '../game/stats.js';
import {
  effectForSkill,
  getSkillDef,
  skillGrowthText,
  skillRole,
  skillTarget,
  skillSignature,
  SKILL_ROLE_LABELS,
  SKILL_TARGET_LABELS,
  SKILL_SIGNATURE_LABELS
} from '../game/skills.js';
import { parseStateDelta } from '../game/protocol.js';
import { addSkill, diffSkillDefs, recordSkillHistory } from '../game/state.js';
import {
  SKILL_VISUALS,
  normalizeSkillVisual,
  skillVisualLabel
} from '../game/skill-visuals.js';
import { getApi } from '../core/api.js';
import { el } from '../util/dom.js';
import { uid } from '../util/id.js';
import { forceClose, openModal, toast } from './modal.js';
import { openBattle } from './battle.js';

const ELEMENT_LABELS = {
  metal: '金',
  fire: '火',
  water: '水',
  wood: '木',
  thunder: '雷',
  ice: '冰',
  wind: '风',
  earth: '土',
  dark: '暗',
  light: '光'
};

const PRESET_LABELS = {
  burst: '爆发',
  slash: '剑斩',
  bloom: '绽放',
  beam: '光束',
  storm: '雷暴',
  shield: '护体'
};

const ACTION_LABELS = {
  grant: 'AI 授予',
  learn: 'AI 传授',
  define: '补全定义',
  save: '保存技能',
  update: 'AI 调整'
};

const FIELD_LABELS = {
  element: '属性',
  cost: '耗灵',
  power: '威力',
  visual: '演出模组',
  preset: '演出',
  projectile: '弹道',
  color: '色彩',
  target: '目标',
  desc: '描述'
};

function skillList(state) {
  const names = new Set([
    ...Object.keys(SKILLS),
    ...Object.keys(state.customSkills || {}),
    ...(state.player.skills || [])
  ]);
  return [...names]
    .map((name) => {
      const def = getSkillDef(state, name);
      const effect = effectForSkill(state, name);
      const custom = state.customSkills?.[name];
      return {
        name,
        def,
        effect,
        learned: (state.player.skills || []).includes(name),
        source: SKILLS[name] ? '内置' : custom ? 'AI' : '未知',
        active: Boolean(def?.active),
        role: skillRole(def),
        growthText: skillGrowthText(state.player?.realm)
      };
    })
    .sort((a, b) => Number(b.learned) - Number(a.learned) || a.name.localeCompare(b.name));
}

function skillCard(skill, onTrial, onEditVisual = null) {
  const PASSIVE_LABELS = { atk: '攻击', def: '防御', hp: '气血', spirit: '灵力', agi: '身法' };
  const signature = SKILL_SIGNATURE_LABELS[skillSignature(skill.name, skill.effect)] || '';
  const passiveSummary = Object.entries(skill.def?.passive || {})
    .map(([key, value]) => `${PASSIVE_LABELS[key] || key} +${value}`)
    .join('，');
  const meta = [
    el(
      'span',
      { class: `tag mini role-${skill.role}` },
      SKILL_ROLE_LABELS[skill.role] || '未明'
    ),
    el('span', { class: 'tag mini' }, `${ELEMENT_LABELS[skill.effect.element] || '光'}属性`),
    skill.active && skillRole(skill.def) === 'attack'
      ? el(
          'span',
          { class: `tag mini ${skillTarget(skill.def) === 'all' ? 'ai' : ''}` },
          SKILL_TARGET_LABELS[skillTarget(skill.def)] || '单体'
        )
      : null,
    skill.active ? el('span', { class: 'tag mini' }, `耗灵 ${skill.def.active.cost}`) : null,
    skill.active
      ? el(
          'span',
          { class: 'tag mini' },
          `威力 ${skill.def.active.power}${skill.growthText ? ` · ${skill.growthText}` : ''}`
        )
      : null,
    el(
      'span',
      { class: `tag mini ${skill.source === 'AI' ? 'ai' : ''}` },
      skill.source === 'AI' ? 'AI 新增' : skill.source
    ),
    el('span', { class: `tag mini ${skill.learned ? 'on' : ''}` }, skill.learned ? '已习得' : '未习得')
  ].filter(Boolean);

  return el(
    'div',
    {
      class: `skill-card ${skill.learned ? 'learned' : ''} ${skill.source === 'AI' ? 'ai' : ''}`
    },
    el(
      'div',
      { class: 'skill-card-head' },
      el('span', { class: 'skill-card-name' }, skill.name),
      skill.active && skill.effect?.color
        ? el('span', {
            class: 'skill-swatch',
            style: `background:${skill.effect.color};box-shadow:0 0 10px ${skill.effect.color}66`
          })
        : null
    ),
    el(
      'p',
      { class: 'skill-card-desc' },
      skill.def?.desc || '尚无详细记载，仅留功法之名。'
    ),
    el('div', { class: 'skill-card-meta' }, ...meta),
    skill.active && skill.effect
      ? el(
          'div',
          { class: 'skill-card-effect' },
          `演出：${PRESET_LABELS[skill.effect.preset] || skill.effect.preset} · ${skill.effect.color}${
            signature ? ` · 意象：${signature}` : ''
          }${passiveSummary ? ` · 附带 ${passiveSummary}` : ''}`
        )
      : passiveSummary
        ? el('div', { class: 'skill-card-effect' }, `被动：${passiveSummary}`)
        : null,
    el(
      'div',
      { class: 'skill-card-actions' },
      el(
        'button',
        {
          class: 'ghost small',
          disabled: !skill.active,
          title: skill.active
            ? '进入演武场试用该术法'
            : '功法与被动技能只提供常驻属性，无法主动施展',
          onclick: () => {
            if (skill.active) onTrial(skill.name);
          }
        },
        skill.active ? (skill.learned ? '演武试用' : '演武试演') : '被动常驻'
      ),
      skill.source === 'AI' && skill.active && onEditVisual
        ? el(
            'button',
            {
              class: 'ghost small',
              title: '更换这门术法的像素演出与主色',
              onclick: () => onEditVisual(skill.name)
            },
            '调整演出'
          )
        : null
    )
  );
}

function historyEntry(entry) {
  const changes = (entry.changes || []).map((change) => {
    if (change.field === 'visual') {
      const from = change.from ? skillVisualLabel(change.from) || change.from : '自动';
      const to = change.to ? skillVisualLabel(change.to) || change.to : '自动';
      return `演出模组：${from} → ${to}`;
    }
    return `${FIELD_LABELS[change.field] || change.field}：${change.from ?? '无'} → ${change.to ?? '无'}`;
  });
  const summary =
    changes.length > 0
      ? changes.join(' · ')
      : entry.def?.active
        ? `${ELEMENT_LABELS[entry.def.element] || '光'}属性 · 耗灵 ${entry.def.active.cost} · 威力 ${entry.def.active.power}`
        : '功法或技能信息有所变化';

  return el(
    'div',
    { class: 'skill-history-item' },
    el('span', { class: `history-dot ${entry.action || 'learn'}` }),
    el(
      'div',
      { class: 'skill-history-body' },
      el(
        'div',
        { class: 'skill-history-head' },
        el('b', {}, entry.name),
        el('span', { class: `tag mini ${entry.action === 'update' ? 'warn' : ''}` }, ACTION_LABELS[entry.action] || '变更'),
        el(
          'span',
          { class: 'history-time' },
          `仙历 ${entry.at?.year || 1}年${entry.at?.month || 1}月${entry.at?.day || 1}日 · 第 ${Number(entry.turn || 0) + 1} 回`
        )
      ),
      el('div', { class: 'skill-history-detail' }, summary)
    )
  );
}

const SKILL_GEN_SYSTEM = [
  '你是《问道》的术法设计器，为玩家推演一门全新的主动技能。',
  '只输出一个 JSON 对象，不要解释，不要输出 Markdown 代码块。',
  '格式：{"skillDefs":[{"name":"不超过12字","element":"fire|water|wood|thunder|wind|earth|dark|light","cost":5-30,"power":8-40,"target":"single|all","desc":"一句不超过40字的描述","effect":{"preset":"burst|slash|bloom|beam|storm|shield","projectile":"orb|blade|bolt|none","color":"#RRGGBB"}}]}',
  '要求：名字不得与已有功法或技能重复；数值与玩家境界相称；属性、演出、弹道与色彩彼此协调，能看出招式的画面感。',
  '设计方向含群攻、横扫、范围、多个目标时，target 必须写 all，power 取单体技能的六至七成；普通术法 target 写 single。'
].join('\n');

function extractJson(text) {
  const raw = String(text || '').trim();
  const state = raw.match(/<state>([\s\S]*?)<\/state>/i);
  if (state) return state[1].trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start !== -1 && end > start) return raw.slice(start, end + 1);
  return raw;
}

export function openSkillBook({ state, onChanged, initialFilter = 'all' } = {}) {
  let filter = initialFilter || 'all';

  const trial = (name) => {
    forceClose();
    openBattle({
      state,
      sandbox: true,
      testSkillName: name,
      onChanged
    });
  };

  const persistDef = (def) => {
    state.customSkills = state.customSkills || {};
    const isNew = !state.customSkills[def.name];
    if (isNew && Object.keys(state.customSkills).length >= 20) return null;
    state.customSkills[def.name] = def;
    return isNew;
  };

  const saveGenerated = (def, { silent = false } = {}) => {
    const isNew = persistDef(def);
    if (isNew === null) {
      if (!silent) toast('技能库已满，最多保存 20 门自定义技能', 'warn');
      return false;
    }
    if (isNew) {
      recordSkillHistory(state, 'save', def.name, def);
      onChanged?.();
      if (!silent) toast(`已保存「${def.name}」到技能库`, 'success');
    } else if (!silent) {
      toast(`「${def.name}」已在技能库中`, 'info');
    }
    return true;
  };

  const trialGenerated = (def) => {
    // 演武前先保存为未习得功法，避免喜欢的招式试完就丢失
    saveGenerated(def, { silent: true });
    forceClose();
    openBattle({
      state,
      sandbox: true,
      testSkillName: def.name,
      testSkillDef: def,
      onChanged
    });
  };

  const learnGenerated = (def) => {
    const isNew = persistDef(def);
    if (isNew === null) {
      toast('技能库已满，最多保存 20 门自定义技能', 'warn');
      return;
    }
    addSkill(state, def.name);
    recordSkillHistory(state, 'learn', def.name, def);
    onChanged?.();
    toast(`已习得「${def.name}」`, 'success');
    forceClose();
  };

  /** 调整 AI 技能的像素演出与主色：先预览，满意再写回技能库。 */
  const openVisualEditor = (name) => {
    const custom = state.customSkills?.[name];
    const def = getSkillDef(state, name);
    if (!custom || !def?.active) return;

    let picked = normalizeSkillVisual(def.visual || def.effect?.visual);
    let color = effectForSkill(state, name).color;
    const groups = {};
    for (const [id, meta] of Object.entries(SKILL_VISUALS)) {
      (groups[meta.element] ||= []).push(id);
    }

    const chips = el('div', { class: 'visual-picker' });
    const paintChips = () => {
      chips.replaceChildren(
        el(
          'button',
          {
            class: `tag visual-chip ${picked ? '' : 'active'}`,
            title: '按属性与意象自动挑选演出',
            onclick: () => {
              picked = '';
              paintChips();
            }
          },
          '自动匹配'
        )
      );
      for (const [element, ids] of Object.entries(groups)) {
        chips.append(
          el(
            'div',
            { class: 'visual-group' },
            el('b', {}, `${ELEMENT_LABELS[element] || element}属性`),
            el(
              'div',
              { class: 'visual-chips' },
              ...ids.map((id) =>
                el(
                  'button',
                  {
                    class: `tag visual-chip ${picked === id ? 'active' : ''}`,
                    title: id,
                    onclick: () => {
                      picked = id;
                      paintChips();
                    }
                  },
                  SKILL_VISUALS[id].label
                )
              )
            )
          )
        );
      }
    };
    paintChips();

    const colorInput = el('input', { type: 'color', value: color });
    const colorText = el('span', { class: 'muted' }, color);
    colorInput.addEventListener('input', () => {
      color = colorInput.value;
      colorText.textContent = color;
    });

    const nextDef = () => {
      const next = { ...custom, effect: { ...(custom.effect || {}), color } };
      if (picked) next.visual = picked;
      else delete next.visual;
      return next;
    };

    const preview = () => {
      forceClose();
      openBattle({
        state,
        sandbox: true,
        testSkillName: name,
        testSkillDef: nextDef(),
        onChanged
      });
    };

    const save = () => {
      const before = { ...custom };
      const next = nextDef();
      const changes = diffSkillDefs(before, next);
      state.customSkills[name] = next;
      recordSkillHistory(state, 'update', name, next, changes);
      onChanged?.();
      toast(
        changes.length ? `「${name}」演出已更新` : `「${name}」演出未改动`,
        changes.length ? 'success' : 'info'
      );
      render();
    };

    openModal({
      title: `调整演出 · ${name}`,
      body: el(
        'div',
        { class: 'form' },
        el(
          'p',
          { class: 'muted' },
          '演出只影响画面，不改动威力、耗灵与冷却。选择「自动匹配」会按属性与意象重新挑选。'
        ),
        chips,
        el(
          'label',
          { class: 'field visual-color' },
          el('span', {}, '主色'),
          colorInput,
          colorText
        )
      ),
      footer: el(
        'div',
        { class: 'modal-actions' },
        el('button', { class: 'ghost', onclick: () => render() }, '返回'),
        el('button', { class: 'ghost', onclick: preview }, '演武预览'),
        el('button', { class: 'primary', onclick: save }, '保存演出')
      ),
      width: '780px',
      onClose: () => onChanged?.()
    });
  };

  const openGenerator = () => {
    const idea = el('input', {
      class: 'input',
      type: 'text',
      placeholder: '可留空；例如：雷系群攻、木系护体、刀意斩击'
    });
    const status = el(
      'p',
      { class: 'muted skillgen-status' },
      '调用当前配置的 AI 接口推演一门主动术法；喜欢可保存到技能库，或直接进入演武场查看技能特效。'
    );
    const preview = el('div', { class: 'skillgen-preview' });
    const generateBtn = el('button', { class: 'primary' }, '开始生成');
    let busy = false;

    const generate = async () => {
      if (busy) return;
      busy = true;
      generateBtn.disabled = true;
      preview.replaceChildren();
      status.textContent = '正在推演技能……（思考型模型可能需要数十秒）';

      const player = state.player;
      const messages = [
        { role: 'system', content: SKILL_GEN_SYSTEM },
        {
          role: 'user',
          content: [
            `当前境界：${realmTitle(player)}`,
            `灵根：${rootOf(player).name}`,
            `已习功法与技能：${(player.skills || []).join('、') || '无'}`,
            idea.value.trim()
              ? `设计方向：${idea.value.trim()}`
              : '请自行发挥，设计一门有画面感的术法。'
          ].join('\n')
        }
      ];

      let result;
      try {
        result = await getApi().llm.chat(uid('skillgen'), messages, {
          temperature: 0.9,
          maxTokens: 1200
        });
      } catch (error) {
        result = { ok: false, error: error.message };
      }

      busy = false;
      generateBtn.disabled = false;
      if (!result?.ok) {
        status.textContent = `生成失败：${result?.error || '未知错误'}`;
        return;
      }

      const parsed = parseStateDelta(extractJson(result.text));
      const def = parsed.delta.skillDefs?.[0];
      if (!def) {
        console.warn(
          '[skillgen] 未解析出技能定义',
          String(result.text || '').slice(0, 800),
          JSON.stringify(parsed.errors)
        );
        status.textContent = 'AI 未能给出合法的技能定义，请再试一次。';
        return;
      }
      if (getSkillDef(state, def.name)) {
        status.textContent = `「${def.name}」与现有功法或技能重名，请再生成一门。`;
        return;
      }

      status.textContent = `已生成「${def.name}」：${ELEMENT_LABELS[def.element] || '光'}属性 · ${
        SKILL_TARGET_LABELS[skillTarget(def)] || '单体'
      } · 耗灵 ${def.active.cost} · 威力 ${def.active.power}${
        skillGrowthText(state.player?.realm) ? ` · ${skillGrowthText(state.player?.realm)}` : ''
      }`;
      const saveBtn = el('button', { class: 'primary small' }, '保存到技能库');
      saveBtn.addEventListener('click', () => {
        if (!saveGenerated(def)) return;
        saveBtn.disabled = true;
        saveBtn.textContent = '已保存';
        status.textContent = `「${def.name}」已保存到技能库，可在技能管理中查看或演武试演。`;
      });
      preview.append(
        skillCard(
          {
            name: def.name,
            def,
            effect: effectForSkill(state, def.name, def),
            learned: false,
            source: 'AI',
            active: true
          },
          () => trialGenerated(def)
        ),
        el(
          'div',
          { class: 'skillgen-actions' },
          saveBtn,
          el('button', { class: 'ghost small', onclick: () => learnGenerated(def) }, '习得此技能'),
          el('button', { class: 'ghost small', onclick: generate }, '再生成一门')
        )
      );
    };

    generateBtn.addEventListener('click', generate);

    openModal({
      title: 'AI 悟法测试',
      body: el(
        'div',
        { class: 'form skillgen' },
        el(
          'p',
          { class: 'muted' },
          `由 AI 为「${state.name}」推演一门与${realmTitle(state.player)}相称的主动术法，可直接进入演武场查看技能特效。`
        ),
        el('label', { class: 'field' }, el('span', {}, '设计方向（可选）'), idea),
        status,
        preview
      ),
      footer: el(
        'div',
        { class: 'modal-actions' },
        el('button', { class: 'ghost', onclick: () => render() }, '返回功法与技能'),
        generateBtn
      ),
      width: '720px',
      onClose: () => onChanged?.()
    });
  };

  const render = () => {
    const skills = skillList(state);
    const isActive = (skill) => skill.role === 'attack' || skill.role === 'support';
    const visible = skills.filter((skill) => {
      if (filter === 'active') return isActive(skill);
      if (filter === 'attack') return skill.role === 'attack';
      if (filter === 'support') return skill.role === 'support';
      if (filter === 'passive') return skill.role === 'passive';
      if (filter === 'art') return skill.role === 'art';
      return true;
    });
    const aiCount = skills.filter((skill) => skill.source === 'AI').length;
    const learnedCount = skills.filter((skill) => skill.learned).length;
    const activeCount = skills.filter(isActive).length;
    const attackCount = skills.filter((skill) => skill.role === 'attack').length;
    const supportCount = skills.filter((skill) => skill.role === 'support').length;
    const passiveCount = skills.filter((skill) => skill.role === 'passive').length;
    const artCount = skills.filter((skill) => skill.role === 'art').length;
    const history = [...(state.skillHistory || [])].reverse();

    const filters = [
      ['all', `全部 ${skills.length}`],
      ['active', `主动 ${activeCount}`],
      ['attack', `攻击 ${attackCount}`],
      ['support', `辅助 ${supportCount}`],
      ['passive', `被动 ${passiveCount}`],
      ['art', `功法 ${artCount}`]
    ].map(([id, label]) =>
      el(
        'button',
        {
          class: `tag ${filter === id ? 'active' : ''}`,
          onclick: () => {
            filter = id;
            render();
          }
        },
        label
      )
    );

    openModal({
      title: '功法与技能',
      body: el(
        'div',
        { class: 'skillbook' },
        el(
          'div',
          { class: 'skillbook-summary' },
          el('span', {}, `当前 ${skills.length} 门`),
          el('span', {}, `主动 ${activeCount}`),
          el('span', {}, `被动 ${passiveCount}`),
          el('span', {}, `功法 ${artCount}`),
          el('span', {}, `已习得 ${learnedCount}`)
        ),
        el('div', { class: 'skillbook-filters' }, ...filters),
        el(
          'p',
          { class: 'skillbook-hint' },
          '功法为修行心法；技能分主动与被动，主动技能又分攻击与辅助。主动技能可进入演武场试用，功法与被动技能只提供常驻属性，未习得者只可在演武中使用主动技能。'
        ),
        visible.length
          ? el(
              'div',
              { class: 'skillbook-grid' },
              ...visible.map((skill) => skillCard(skill, trial, openVisualEditor))
            )
          : el('p', { class: 'empty-note' }, '没有符合条件的功法或技能。'),
        el(
          'div',
          { class: 'skill-history' },
          el(
            'div',
            { class: 'skill-history-title' },
            'AI 功法/技能变更记录',
            el('span', { class: 'muted' }, '记录 AI 授予、保存与调整的功法与技能')
          ),
          history.length
            ? el('div', { class: 'skill-history-list' }, ...history.map(historyEntry))
            : el('p', { class: 'empty-note' }, '尚未有 AI 授予或调整功法与技能的记录。')
        )
      ),
      footer: el(
        'div',
        { class: 'modal-actions' },
        el('button', { class: 'primary', onclick: openGenerator }, 'AI 悟法测试'),
        el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
      ),
      width: '900px',
      onClose: () => onChanged?.()
    });
  };

  render();
}
