import {holdings,purse} from '../game/npc-assets.js';
import { sceneLocation } from '../game/npc-scene.js';
import {lifeSummary} from '../game/autonomy.js';
import {foundationText} from '../game/foundation.js';
import { episodePrompt, waitDays, writeEpisode } from '../game/npc-episode.js';
import { living } from '../game/npc-destiny.js';
import { extractJsonText } from '../game/evolution.js';
import { getState } from '../core/state.js';
import {publicPath} from '../game/ensemble.js';
import { lifePlan, bondLabel, progressText, rapidRise, correctRise } from '../game/npc-destiny.js';
import { knownFacts } from '../game/memory.js';
import { el, clear } from '../util/dom.js';
import { getApi } from '../core/api.js';
import { uid } from '../util/id.js';
import { inventoryList, touch, addLog } from '../game/state.js';
import {
  NPC_SKILL_TYPE_LABELS,
  affinityLabel,
  npcAffinity,
  npcCombat,
  npcRelationKind,
  npcTraitNames
} from '../game/npcs.js';
import { getItemDef,findTrait, traitSummary, traitTierOf } from '../game/stats.js';
import {
  tradeNpc,npcPrice,canInteract, mediate,
  companionCount,
  giftToNpc,
  learnFromNpc,
  npcAtPlayerLocation,
  offendNpc,
  talkToNpc,
  toggleCompanion
} from '../game/npc-actions.js';
import { confirmDialog, forceClose, openModal, toast } from './modal.js';

export function openNpcDetail(state, npc, { onChanged, settings } = {}) {
  if (!state || !npc?.name) return;
  let tradeOpen=false;
  let giftOpen = false;
  let portraitBusy = false;
  const body = el('div', { class: 'npc-profile' });

  const refresh = () => {
    const latest = (state.npcs || []).find((item) => item.name === npc.name) || npc;
    renderNpcProfile(body, state, latest, {
      tradeOpen,
      toggleTrade:()=>{giftOpen=false;tradeOpen=!tradeOpen;refresh();},
      giftOpen,
      portraitBusy,
      settings,
      setGiftOpen: (next) => {
        tradeOpen=false;
        giftOpen = next;
        refresh();
      },
      setPortraitBusy: (next) => {
        portraitBusy = next;
        refresh();
      },
      refresh,
      onChanged
    });
  };

  refresh();
  openModal({
    title: `人物 · ${npc.name}`,
    body,
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    ),
    width: '600px'
  });
}

function renderNpcProfile(container, state, npc, ctx) {
  clear(container);
  const relation = npc.relationship || '陌生';
  const kind = npcRelationKind(relation);
  const affinity = npcAffinity(npc);
  const percent = Math.round((affinity + 100) / 2);
  const away = !npcAtPlayerLocation(state,npc);
  const used = {
    talk: !canInteract(state, npc, 'talk'),
    gift: !canInteract(state, npc, 'gift'),
    learn: !canInteract(state, npc, 'learn'),
    offend: !canInteract(state, npc, 'offend')
  };
  const available = Object.values(used).some((value) => !value);
  const sub = [npc.gender || '—', npc.realm || '境界不详', npc.identity || '来历不明']
    .filter(Boolean)
    .join(' · ');

  const meta = (label, value) =>
    el('div', { class: 'meta-item' }, el('span', {}, label), el('b', {}, value));
  const section = (title, text) =>
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, title),
      el('p', { class: 'npc-profile-text' }, text)
    );

  const finish = (result) => {
    if (!result) return;
    toast(result.message, result.ok ? 'success' : 'warn');
    if (!result.ok) return;
    ctx.refresh();
    ctx.onChanged?.();
  };

  const image = ctx.settings?.image || {};
  const canDrawPortrait =
    Boolean(ctx.settings) &&
    (image.provider === 'comfyui' || image.hasKey || ctx.settings.hasKey);

  const drawPortrait = async () => {
    if (ctx.portraitBusy) return;
    if (!canDrawPortrait) {
      toast('请先在设置中配置生图接口', 'warn', 3600);
      return;
    }
    ctx.setPortraitBusy(true);
    const prompt = [
      image.style || '',
      `人物立绘，单人，半身像：${npc.name}`,
      npc.gender ? `性别：${npc.gender}` : '',
      Number.isFinite(npc.age) ? `年龄：${npc.age} 岁` : '',
      npc.identity ? `身份：${npc.identity}` : '',
      npc.faction ? `势力：${npc.faction}` : '',
      npc.appearance ? `外貌：${npc.appearance}` : '',
      npc.personality ? `气质：${npc.personality}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const result = await getApi().images.generate(uid('img'), {
        prompt,
        negative: image.negative || '',
        size: image.provider === 'comfyui' ? undefined : '1024x1536',
        width: Math.round(Number(image.width) || 768),
        height: Math.round(Number(image.height) || 1024)
      });
      if (result.ok) {
        npc.portrait = result.dataUrl;
        npc.portraitAt = new Date().toISOString();
        toast(`${npc.name}的立绘已生成`, 'success');
        ctx.onChanged?.();
      } else {
        toast(result.error || '立绘生成失败', 'error', 5000);
      }
    } catch (error) {
      toast(error.message || '立绘生成失败', 'error', 5000);
    } finally {
      ctx.setPortraitBusy(false);
    }
  };

  container.append(
    el(
      'div',
      { class: `npc-portrait-block ${npc.portrait ? 'has-portrait' : ''}` },
      el(
        'div',
        { class: 'npc-portrait-frame' },
        npc.portrait
          ? el('img', { src: npc.portrait, alt: `${npc.name}立绘` })
          : el(
              'span',
              { class: 'npc-portrait-empty' },
              ctx.portraitBusy ? '正在绘制立绘……' : '尚无立绘'
            )
      ),
      el(
        'button',
        {
          class: 'ghost small npc-portrait-btn',
          disabled: !canDrawPortrait || ctx.portraitBusy,
          title: canDrawPortrait ? '依据人物档案生成立绘' : '请先在设置中配置生图接口',
          onclick: drawPortrait
        },
        ctx.portraitBusy ? '绘制中……' : npc.portrait ? '重绘立绘' : '绘制立绘'
      )
    ),
    el(
      'div',
      { class: 'char-head' },
      el(
        'div',
        { class: `char-avatar npc-avatar-lg rel-${kind}` },
        el('span', { class: 'char-avatar-main' }, npc.name.slice(0, 1)),
        el('i', {}, '人')
      ),
      el(
        'div',
        { class: 'char-id' },
        el('div', { class: 'char-name' }, npc.name),
        npc.alias?el('small',{},'称呼 · '+npc.alias):null,
        el('div', { class: 'char-sub' }, sub)
      )
    ),
    el(
      'div',
      { class: 'tag-list' },
      el('span', { class: `tag mini rel-${kind}` }, relation),
      npc.companion ? el('span', { class: 'tag mini npc-tag-companion' }, '同行') : null,
      npc.faction ? el('span', { class: 'tag mini' }, npc.faction) : null,
      el('span', { class: 'tag mini' }, sceneLocation(state,npc))
    ),
    el(
      'div',
      { class: `affinity-block ${kind}` },
      el(
        'div',
        { class: 'affinity-head' },
        el('span', { class: 'affinity-label' }, '好感'),
        el('b', { class: `affinity-value ${kind}` }, `${affinity > 0 ? '+' : ''}${affinity}`),
        el('small', { class: 'affinity-note' }, affinityLabel(affinity))
      ),
      el(
        'div',
        { class: 'affinity-track' },
        el('span', { class: `affinity-fill ${kind}`, style: `width:${percent}%` })
      )
    )
  );

  const actionButton = (label, onclick, { danger = false, disabled = false, title = '' } = {}) =>
    el(
      'button',
      {
        class: `ghost small ${danger ? 'danger-text' : ''}`.trim(),
        disabled,
        title,
        onclick
      },
      label
    );

  const canRecruit =
    npc.companion ||
    (npcRelationKind(npc.relationship) !== 'bad' &&
      affinity >= 10 &&
      npcAtPlayerLocation(state, npc) &&
      companionCount(state) < 2);

  const actions = el(
    'div',
    { class: 'npc-actions' },
    actionButton('交谈', () => finish(talkToNpc(state, npc)), {
      disabled: used.talk,
      title: away ? '此人不在场' : used.talk ? '本回合已交谈' : '闲聊片刻，提升好感'
    }),
    actionButton('赠礼', () => ctx.setGiftOpen(!ctx.giftOpen), {
      disabled: used.gift,
      title: away ? '此人不在场' : used.gift ? '本回合已赠礼' : '赠予物品，大幅提升好感'
    }),
    actionButton(ctx.tradeOpen?'收起交易':'交易',ctx.toggleTrade,{
      disabled:away||kind==='bad'||affinity< -20||!!state.battle?.active,
      title:away?'此人不在场':'以双方现有灵石与物资交易'
    }),
    actionButton('请教', () => finish(learnFromNpc(state, npc)), {
      disabled: used.learn,
      title: away ? '此人不在场' : used.learn ? '本回合已请教' : '请教修行疑难，获得少量修为'
    }),
    actionButton(
      '结仇',
      async () => {
        const ok = await confirmDialog({
          title: '与其结仇',
          message: `与${npc.name}反目成仇？好感将大幅下降，同行关系也会解除。`,
          okText: '结仇',
          danger: true
        });
        if (!ok) return;
        finish(offendNpc(state, npc));
      },
      {
        danger: true,
        disabled: used.offend,
        title: away ? '此人不在场' : used.offend ? '本回合已与其冲突' : '恶语相向，关系恶化'
      }
    ),
    actionButton(
      npc.companion ? '请其离去' : '邀请同行',
      () => finish(toggleCompanion(state, npc)),
      {
        disabled: away && !npc.companion,
        title: canRecruit ? '可邀请其一同赶路与助战' : '好感、位置或同行人数不满足'
      }
    )
  );

  const interact = el(
    'div',
    { class: 'panel-section npc-interact' },
    el(
      'div',
      { class: 'panel-section-head' },
      el('h4', {}, '往来'),
      el(
        'span',
        { class: 'npc-cooldown' },
        away ? '离场中，需先会面' : available ? '本回合可往来' : '本回合已充分往来'
      )
    ),
    actions,
    el(
      'div',
      { class: 'npc-companion-hint' },
      `同行 ${companionCount(state)}/2${npc.companion ? ' · 正在同行' : ''}`
    )
  );

  if (ctx.giftOpen) {
    const items = inventoryList(state).filter((item) => item.qty > 0);
    const giftList = items.length
      ? el(
          'div',
          { class: 'gift-list' },
          ...items.map((item) =>
            el(
              'button',
              {
                class: 'gift-item',
                onclick: () => {
                  const result = giftToNpc(state, npc, item.id);
                  if (result.ok) ctx.setGiftOpen(false);
                  finish(result);
                }
              },
              el('span', {}, item.name),
              el('small', {}, `×${item.qty}`)
            )
          )
        )
      : el('p', { class: 'muted' }, '储物袋中没有可赠之物。');
    interact.append(
      el(
        'div',
        { class: 'gift-panel' },
        el('div', { class: 'gift-title' }, '选择赠礼'),
        giftList,
        el('button', { class: 'text-btn', onclick: () => ctx.setGiftOpen(false) }, '收起')
      )
    );
  }

  const assets=holdings(state,npc);
  const pack=el('details',{class:'npc-destiny',open:ctx.tradeOpen},
    el('summary',{},'随身行囊 · '+assets.背包.length+' 种物品 · '+assets.灵石+' 灵石'),
    el('p',{},assets.背包.join('、')||'暂无随身物品'),
    el('p',{},'穿戴 · '+(assets.装备.join('、')||'无')),
    el('p',{},'功法 · '+(assets.功法.join('、')||'无')),
    ...[...npc.assets.log].reverse().map(text=>el('p',{class:'muted'},text)));
  if(ctx.tradeOpen){
    const deal=el('section',{class:'gift-panel'},
      el('strong',{},'你有 '+state.player.stones+' 灵石 · 对方有 '+purse(npc)+' 灵石'),
      el('p',{class:'muted'},'点选交易一件，标价单位为灵石。'));
    for(const buy of [true,false]){
      const rows=(buy?npc.assets.bag:state.inventory).filter(r=>r.qty>0&&npcPrice(state,r.id,buy));
      deal.append(el('div',{class:'gift-title'},buy?'购入':'售出'));
      const list=el('div',{class:'gift-list'});
      for(const {id,qty} of rows){
        const price=npcPrice(state,id,buy);
        const short=price>(buy?state.player.stones:purse(npc));
        list.append(el('button',{class:'gift-item',disabled:short,dataset:{deal:buy?'buy':'sell'},
          onclick:()=>finish(tradeNpc(state,npc,id,buy))},
          el('span',{},getItemDef(state,id).name+' ×'+qty),
          el('small',{},(buy?'−':'+')+price+(short?(buy?' · 余额不足':' · 对方余额不足'):''))));
      }
      if(!rows.length) list.append(el('small',{class:'muted'},'暂无可交易物品'));
      deal.append(list);
    }
    interact.append(deal);
  }
  const combat = npcCombat(npc);
  const life = npc.life || {};
  const facts = knownFacts(state,npc.name).slice(0,6);
  const traitDetails = Array.isArray(npc.traits)
    ? npc.traits
        .map((id) => findTrait(id))
        .filter(Boolean)
        .map((trait) => {
          const tier = traitTierOf(trait);
          const effect = traitSummary(trait);
          return `${trait.name}（${tier.name}）${effect ? `：${effect}` : ''}`;
        })
    : [];
  const traitText = traitDetails.length
    ? traitDetails.join('；')
    : npcTraitNames(npc).length
      ? npcTraitNames(npc).join('、')
      : '与常人无异，并无特殊命格。';

  const d = npc.destiny;
  const plan=rapidRise(npc);
  const repair=plan && el('details',{class:'destiny-entries'},
    el('summary',{},'检测到连续冲境 · 查看校正建议'),
    el('p',{},'连续 '+plan.rows.length+' 天冲境，晋升 '+plan.steps+' 阶。按现存纪事推算，可从'+plan.to+'恢复到'+plan.from+'。'),
    el('p',{},'确认后会移除这段冲境纪事，修行积累归零。若与原剧情不符，请保留现状。'),
    actionButton('确认恢复至'+plan.from,()=>{
      const result=correctRise(npc,plan);
      if (result.ok) touch(state);
      finish(result);
    }));
  const episode=d?.episode;
  const cooldown=waitDays(state,npc);
  const status=el('p',{},cooldown?'距下次手动推演还有 '+cooldown+' 日，自动推演不受此限制。':'手动推演会单独请求模型，十日一次。');
  const predict=actionButton('推演近况',async()=>{
    const turn=state.turn;
    const input=episodePrompt(state,npc);
    predict.disabled=true;
    status.textContent='正在推演'+npc.name+'的近况…';
    try {
      const result=await getApi().llm.chat(uid('npc-life'),[
        {role:'system',content:'你是修仙世界的人物志执笔人。仅输出一个 JSON 对象，唯一字段为 npcEpisode。'},
        {role:'user',content:input}
      ],{route:'npc',temperature:0.75,maxTokens:500});
      if (!predict.isConnected || state!==getState() || state.turn!==turn || input!==episodePrompt(state,npc)) {
        status.textContent='人物状态已变化，请重新打开人物页。';
        return;
      }
      if (!result.ok) throw Error();
      const obj=JSON.parse(extractJsonText(result.text));
      if (!writeEpisode(state,npc,obj?.npcEpisode)) {
        status.textContent='近况重复或不符合人物规则，未写入，可重试。';
        return;
      }
      addLog(state,'world',npc.destiny.episode.text);
      touch(state);
      finish({ok:true,message:'已记入'+npc.name+'的生平。'});
    } catch {
      status.textContent='未收到有效近况，保留原记录。请检查模型设置或重试。';
    } finally {predict.disabled=false;}
  });
  const story=living(npc) && el('div',{class:'npc-episode'},
    el('h4',{},episode?'人物近况 · '+episode.date:'人物近况'),
    episode && el('div',{},episode.text),
    episode && (episode.task || !cooldown) && el('p',{},'下一步 · '+episode.next),
    !cooldown && !state.flags?.dead && !state.flags?.ascended && predict,status);
  const progress=progressText(npc);
  const entries = (title, rows) => rows?.length ? el('details', {class:'destiny-entries'},
    el('summary',{},title + ' · ' + rows.length),
    ...[...rows].reverse().map(row=>el('div',{},el('small',{},row.date),row.text))
  ) : null;
  container.append(
    interact,
    pack,
    el('section',{class:'npc-destiny'},
      el('h4',{},'众生有命'),
      npc.way && el('p',{},publicPath(npc,state)),
      el('strong',{},lifePlan(npc,state.time)),
      progress && el('p',{},progress),
      el('p',{},'按世界时间推演，未更新时延续原近况。'),
      npc.course && el('div',{class:'life-status'},
        el('strong',{},'行囊 · 灵石 '+npc.foundation.stones+' · 灵草 '+npc.course.herbs+' · 养气丹 '+npc.course.pills),
        lifeSummary(npc) && el('p',{},lifeSummary(npc)),
        npc.course.insight>0 && el('small',{},'待消化心得 '+npc.course.insight+' 点，每日转为修行积累。'),
        entries('道途经历',npc.course.records)),
      repair,
      story,
      d?.bonds?.length ? el('div',{class:'destiny-bonds'},...d.bonds.map(b=>
        el('span',{class:b.score<0?'hostile':''},b.name+' · '+bondLabel(b.score)))) : null,
      ...(d?.bonds || []).filter(b=>b.score<0).map(b=>
        actionButton('调解与'+b.name+'的嫌隙',()=>finish(mediate(state,npc,state.npcs.find(n=>n.name===b.name))))),
      d?.bonds.some(b=>b.score<0) ? el('p',{},'调解需三人同地、双方好感至少 10，消耗双方本回合交谈机会。') : null,
      entries('生平纪事',d?.history),
      entries('与你的往来',d?.memories)
    ),
    el(
      'div',
      { class: 'meta-grid' },
      meta('年龄', Number.isFinite(npc.age) ? `${npc.age} 岁` : '不详'),
      meta('境界', npc.realm || '不详'),
      meta('势力', npc.faction || '无所属势力'),
      meta('关系', relation),
      meta('初识', Number.isFinite(npc.firstMetTurn) ? `第 ${npc.firstMetTurn + 1} 回合` : '不详'),
      meta('近况', Number.isFinite(npc.updatedTurn) ? `第 ${npc.updatedTurn + 1} 回合` : '不详')
    ),
    section(
      '战力',
      combat.hp > 0
        ? `气血 ${combat.hp} · 物攻 ${combat.atk} · 物防 ${combat.def} · 脚力 ${combat.spd} · 法攻 ${combat.mAtk} · 法防 ${combat.mDef}`
        : '凡人，未修行。'
    ),
    section('修行根基', foundationText(npc)||(combat.hp?'尚未探明':'未引气入体')),
    section('命格', traitText),
    section('出身来历', life.origin || '尚无记载。'),
    section('过往经历', life.past || '尚无记载。'),
    section('所求所图', life.goal || '尚不详。'),
    section('外貌', npc.appearance || '尚无记载。'),
    section('性格', npc.personality || '尚不熟悉。'),
    npc.voice ? section('言谈',npc.voice) : '',
    npc.habit ? section('习惯',npc.habit) : '',
    npc.mood ? section('上次情绪',npc.mood) : '',
    facts.length ? section('知情旧事',facts.map(m=>'第'+m.turn+'回合 · '+m.text).join('；')) : '',
    section(
      '功法 / 技能',
      npc.skills?.length
        ? npc.skills
            .map((skill) => `${skill.name}（${NPC_SKILL_TYPE_LABELS[skill.type] || '手段'}）`)
            .join('、')
        : npc.tradeSkill?'日常所长 · '+npc.tradeSkill:'尚未显露手段。'
    ),
    section('近况', npc.note || [sceneLocation(state,npc),npc.life?.goal].filter(Boolean).join(' · ') || '暂无更多往来。'),
    npc.lastInteraction ? section('最近往来', npc.lastInteraction) : ''
  );
}
