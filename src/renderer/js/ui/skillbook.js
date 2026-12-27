import {studyBan} from '../game/legend.js';
import { studySummary } from '../game/story-study.js';
import { practicedSkill, practiceOf, practiceText, inheritSkill, lineageText } from '../game/skill-practice.js';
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
import { generatedSkill } from '../game/skill-generator.js';
import { GENERATION_PROMPT, mechanismText } from '../game/skill-design.js';
import { addSkill, diffSkillDefs, recordSkillHistory } from '../game/state.js';
import { skillVisualLabel } from '../game/skill-visuals.js';
import { withAppearance } from '../game/skill-workshop.js';
import { skillStudio, designControls, gradeBadge, elements as ELEMENT_LABELS } from './skill-studio.js';
import { getApi } from '../core/api.js';
import { el } from '../util/dom.js';
import { uid } from '../util/id.js';
import { forceClose, openModal, toast } from './modal.js';
import { openBattle } from './battle.js';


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
  circle:'法阵', path:'轨迹', residue:'余韵', accent:'辅色',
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
      const def = practicedSkill(state.player,name,getSkillDef(state, name));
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
        practice: practiceText(state.player, name),
        growthText: skillGrowthText(state.player?.realm)
      };
    })
    .sort((a, b) => Number(b.learned) - Number(a.learned) || a.name.localeCompare(b.name));
}

function skillCard(skill, onTrial, onEditVisual = null, onLearn = null) {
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
      gradeBadge(skill.def),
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
    skill.active && skill.learned ? el('div',{class:'skill-card-effect'},skill.practice) : null,
    skill.def?.lineage ? el('div',{class:'dao-summary'},lineageText(skill.def)) : null,
    skill.def?.mechanic ? el('div', { class: 'skill-card-effect' }, mechanismText(skill.def)) : null,
    skill.active && skill.effect
      ? el(
          'div',
          { class: 'skill-card-effect' },
          (skill.effect.visual ? skillVisualLabel(skill.effect.visual) + ' · ' : '') +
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
      skill.source === 'AI' && skill.active && !skill.learned && onLearn
        ? el('button', {class:'ghost small', onclick:()=>onLearn(skill.def)}, '习得')
        : null,
      skill.source === 'AI' && skill.active && onEditVisual
        ? el(
            'button',
            {
              class: 'ghost small',
              title: '更换这门术法的像素演出与主色',
              onclick: () => onEditVisual(skill.name)
            },
            '编辑术法'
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

// 悟法阁未保存的草稿：关闭弹窗或切换界面后仍保留，直到保存、习得或手动丢弃
const daoDrafts = new WeakMap();

export function openSkillBook({ state, onChanged, initialFilter = 'all' } = {}) {
  let wufaDraft = daoDrafts.get(state) || null;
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
    if (isNew && Object.keys(state.customSkills).length >= 120) return null;
    state.customSkills[def.name] = def;
    return isNew;
  };

  const saveGenerated = (def, { silent = false } = {}) => {
    const isNew = persistDef(def);
    if (isNew === null) {
      if (!silent) toast('技能库已满，最多保存 120 门自定义技能', 'warn');
      return false;
    }
    if (isNew) {
      recordSkillHistory(state, 'save', def.name, def);
      onChanged?.();
      if (!silent) toast(`已保存「${def.name}」到技能库`, 'success');
    } else if (!silent) {
      toast(`「${def.name}」已在技能库中`, 'info');
    }
    wufaDraft = null; daoDrafts.delete(state);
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
    const ban=studyBan(state.player,def.name,def);
    if(ban) return toast(ban,'warn');
    const isNew = persistDef(def);
    if (isNew === null) {
      toast('技能库已满，最多保存 120 门自定义技能', 'warn');
      return;
    }
    addSkill(state, def.name);
    recordSkillHistory(state, 'learn', def.name, def);
    wufaDraft = null; daoDrafts.delete(state);
    onChanged?.();
    toast(`已习得「${def.name}」`, 'success');
    forceClose();
  };

  const openVisualEditor = (name) => {
    const before = state.customSkills?.[name];
    if (!before?.active) return;
    const studio = skillStudio(state, before);
    function save() {
      const next = studio.read();
      const changes = diffSkillDefs(before, next);
      if (changes.length) {
        state.customSkills[name] = next;
        recordSkillHistory(state, 'update', name, next, changes);
        onChanged?.();
      }
      toast(changes.length ? '术法已更新' : '术法未改动', changes.length ? 'success' : 'info');
      render();
    }
    openModal({
      title: '术法精研 · ' + name,
      body: el('div', {class:'form'}, studio.node,
        el('p', {class:'muted'}, '已入册的术法保留原名与战斗数值。编辑后点击保存才会写入技能库。')),
      footer: el('div', {class:'modal-actions dao-actions'},
        el('button', {class:'ghost', onclick:render}, '返回'),
        el('button', {class:'ghost', onclick() {
          forceClose();
          openBattle({state, sandbox:true, testSkillName:name, testSkillDef:studio.read(), onChanged});
        }}, '演武预览'),
        el('button', {class:'primary', onclick:save}, '保存修改')),
      width:'780px', onClose: () => onChanged?.()
    });
  };

  const openGenerator = () => {
    const controls = designControls();
    const learned = (state.player.skills || []).filter(n => getSkillDef(state,n)?.active);
    const choice = label => el('select', {class:'input','aria-label':label},
      el('option',{value:''},label), ...learned.map(name=>el('option',{value:name},name)));
    const main = choice('选择主法');
    const other = choice('选择辅法');
    const memory = el('div',{class:'dao-summary'});
    const fusion = el('button',{class:'ghost small', onclick:()=>generate('fusion')},'融合推演');
    const mutate = el('button',{class:'ghost small', onclick:()=>generate('mutate')},'顿悟变异');
    const explain = () => {
      const p = practiceOf(state.player,main.value);
      fusion.disabled = !main.value || !other.value || main.value === other.value;
      mutate.disabled = !main.value || p.stage < 2;
      memory.textContent = (main.value ? p.memory || '主法累计修习 6 次可顿悟，当前 ' + p.uses + ' 次。' : '') +
        '选两门不同的已习主动术法融合，或选已顿悟的主法变异。保留原术，新招附带两回合领域。每次推演调用 AI。';
    };
    main.onchange = other.onchange = explain;
    explain();
    const inheritance = el('details',{class:'dao-controls dao-inheritance'},
      el('summary',{},'神通推演 · 融合与顿悟'),
      el('div',{class:'dao-grid'},main,other,fusion,mutate),memory);
    const idea = el('input', {
      class: 'input',
      type: 'text',
      placeholder: '例如：冰系群攻，三段剑雨，有概率冰冻敌人'
    });
    const status = el(
      'p',
      { class: 'muted skillgen-status' },
      '推演一门主动术法，试招时若技能库有空位会自动保存为未习得。若返回格式有误，将自动重试一次，可能额外消耗一次接口额度。'
    );
    const preview = el('div', { class: 'skillgen-preview' });
    const generateBtn = el('button', { class: 'primary' }, '开始生成');
    let request = null;
    const cancelBtn = el('button', { class: 'ghost' }, '取消推演');
    cancelBtn.hidden = true;
    function cancel() {
      if (!request) return;
      const id = request;
      request = null;
      cancelBtn.hidden = true;
      generateBtn.disabled = false;
      preview.inert = false;
      status.textContent = '已取消推演。';
      Promise.resolve(getApi().llm.abort?.(id)).catch(() => {});
    }
    cancelBtn.addEventListener('click', cancel);

    // 把一份术法草稿渲染成可编辑的预览区，供生成成功后与恢复草稿时共用
    const renderPreview = (def) => {
      status.textContent = '推演已成。可修改名称、意境与演出，试招时有空位会自动入册。';
      const studio = skillStudio(state, def, { rename: true });
      const use = (run) => () => {
        if (!request && studio.valid()) run(studio.read());
      };
      const action = (label, run, primary = false) =>
        el('button', { class: (primary ? 'primary' : 'ghost') + ' small', onclick: use(run) }, label);
      const actions = [
        action('只换演出', (d) => generate('look', d)),
        action('只换机制', (d) => generate('rules', d)),
        action('演武试招', trialGenerated),
        action('直接习得', learnGenerated),
        action('保存到技能库', (d) => {
          if (saveGenerated(d)) render();
        }, true)
      ];
      if (wufaDraft === def) {
        actions.push(
          el('button', {
            class: 'ghost small',
            onclick() {
              wufaDraft = null; daoDrafts.delete(state);
              preview.replaceChildren();
              generateBtn.textContent = '开始生成';
              status.textContent = '已丢弃草稿。';
            }
          }, '丢弃草稿')
        );
      }
      preview.replaceChildren(studio.node, el('div', { class: 'skillgen-actions' }, ...actions));
      generateBtn.textContent = '重新推演';
      preview.scrollIntoView({ block: 'nearest' });
    };

    const generate = async (mode = 'new', previous = null) => {
      if (request) return;
      const parents = mode === 'fusion' ? [main.value, other.value] :
        mode === 'mutate' ? [main.value] : previous?.lineage?.parents;
      const origin = parents?.map(name => ({name, def:getSkillDef(state,name),
        memory:practiceOf(state.player,name).memory}));
      cancelBtn.hidden = false;
      generateBtn.disabled = true;
      preview.inert = true;
      status.textContent = '正在推演技能……（思考型模型可能需要数十秒）';

      const player = state.player;
      const messages = [
        { role: 'system', content: GENERATION_PROMPT },
        {
          role: 'user',
          content: [
            `当前境界：${realmTitle(player)}`,
            `灵根：${rootOf(player).name}`,
            `已习功法与技能：${(player.skills || []).join('、') || '无'}`,
            controls.prompt(),
            origin ? (parents.length === 2 ? '融合两门术法的意象和机制' : '按真实战斗记忆写出顿悟变异的招式和来历') +
              '，主法属性不变，另创新名。来源：' + JSON.stringify(origin) : '',
            previous ? '参考术法：' + JSON.stringify(previous) + '。保留' +
              (skillRole(previous) === 'support' ? '自身辅助' : '攻击') + '定位，' +
              (mode === 'look' ? '仅重新设计演出。' : '保留演出，重新设计战斗机制。') : '',
            idea.value.trim()
              ? `设计方向：${idea.value.trim()}`
              : '请自行发挥，设计一门有画面感的术法。'
          ].join('\n')
        }
      ];

      let def;
      for (let attempt = 0; attempt < 2; attempt++) {
        const id = uid('skillgen');
        request = id;
        let result;
        try {
          result = await getApi().llm.chat(id, messages, {
            route:'skill', temperature: attempt ? 0.35 : 0.9, maxTokens: 1200
          });
        } catch (error) {
          result = { ok: false, error: error.message };
        }
        if (request !== id) return;
        if (!result?.ok) {
          status.textContent = '生成失败：' + (result?.error || '未知错误');
          break;
        }
        def = generatedSkill(result.text, state);
        if (def && parents && mode !== 'look') def = inheritSkill(state,def,parents);
        if (def && previous) {
          def = mode === 'look' ? withAppearance(previous, def) : withAppearance(def, previous);
        }
        if (def) break;
        status.textContent = attempt ? '未能解析主动术法，请调整方向再试。' : '格式有误，正在重新推演（仅重试一次）…';
        messages[1].content += '\n请严格按示例仅返回完整的主动术法 JSON。';
      }
      request = null;
      cancelBtn.hidden = true;
      generateBtn.disabled = false;
      preview.inert = false;
      if (!def) return;

      wufaDraft = def;
      daoDrafts.set(state, def);
      renderPreview(def);
    };

    generateBtn.addEventListener('click', () => generate());
    if (wufaDraft) {
      renderPreview(wufaDraft);
      status.textContent = '已恢复上次未保存的悟法草稿，可继续修改、试招或重新推演。';
    }

    openModal({
      title: '天道悟法阁',
      body: el(
        'div',
        { class: 'form skillgen' },
        el('div', {class:'dao-banner'},
          el('b', {}, '悟'), el('div', {}, el('strong', {}, state.name + ' · ' + realmTitle(state.player)),
            el('div', {}, rootOf(state.player).name + ' · AI 推演主动术法'))),
        inheritance, controls.node,
        el('label', { class: 'field' }, el('span', {}, '悟法意念（可选）'), idea),
        status,
        preview
      ),
      footer: el(
        'div',
        { class: 'modal-actions dao-actions' },
        el('button', { class: 'ghost', onclick: () => { cancel(); render(); } }, '返回技能库'),
        cancelBtn, generateBtn
      ),
      width: '720px',
      onClose: () => { cancel(); onChanged?.(); }
    });
  };

  const render = () => {
    const skills = skillList(state);
    const studies = studySummary(state);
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
        studies.length ? el('section',{class:'skill-history'},
          el('div',{class:'skill-history-title'},'参悟中的功法 · '+studies.length),
          ...studies.map(row=>el('div',{class:'study-row'},
            el('strong',{},row.name),
            el('span',{}, row.progress+'%'),
            el('progress',{value:row.progress,max:100,'aria-label':row.name+'参悟进度'}),
            el('span',{class:'muted'},(row.parents.length?'源自 '+row.parents.join(' × ')+' · ':'')+
              (row.block || '在正文中继续研习此法'))))) : null,
        el('div', { class: 'skillbook-filters' }, ...filters),
        el(
          'p',
          { class: 'skillbook-hint' },
          '正文练习已习主动术法每回合增加 1 至 2 点熟练度。实战胜利后每门已习主动术法最多累计 5 次修习，6 次顿悟，30 次圆满。演武不计入修习。连续两回合以不同属性术法命中同一目标可触发连携。'
        ),
        visible.length
          ? el(
              'div',
              { class: 'skillbook-grid' },
              ...visible.map((skill) => skillCard(skill, trial, openVisualEditor, def => {
                const ban=studyBan(state.player,def.name,def);
                if(ban) return toast(ban,'warn');
                if (addSkill(state,def.name)) {
                  recordSkillHistory(state,'learn',def.name,def);
                  onChanged?.();
                  render();
                }
              }))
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
        el('button', { class: 'primary', onclick: openGenerator }, '天道悟法阁'),
        el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
      ),
      width: '900px',
      onClose: () => onChanged?.()
    });
  };

  render();
}
