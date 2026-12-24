import { el, clear } from '../util/dom.js';
import { getApi } from '../core/api.js';
import { getActiveSaveId } from '../core/persist.js';
import { collectIllustrationHistory } from '../game/illustration.js';
import { openModal, forceClose, toast } from './modal.js';

const EMPTY_HINT =
  '这个存档还没有生成过绘卷。开启自动配图，或在剧情回合下方点「AI 配图」后，图片与提示词会归档到这里。';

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

function promptText(item) {
  const used = String(item.usedPrompt || '').trim();
  return [
    used ? `实际提交：${used}` : '',
    item.prompt ? `${used ? '原始请求：' : ''}${item.prompt}` : '',
    item.usedNegative || item.negative
      ? `\n负面提示词：${item.usedNegative || item.negative}`
      : '',
    item.size ? `\n尺寸：${item.size}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 图库：按存档浏览生成过的绘卷，并查看当次使用的提示词。
 */
export async function openGallery({ state = null, onClose = null } = {}) {
  const api = getApi();
  const loadedStates = new Map();
  const grid = el('div', { class: 'gallery-grid' });
  const statusText = el('span', { class: 'field-hint' }, '正在读取……');
  const zoom = el('div', { class: 'gallery-zoom hidden' });
  const selector = el('select', { class: 'gallery-save-select' });

  const activeId = getActiveSaveId();
  let saves = [];
  let currentId = activeId || (state?.id ?? null);

  const zoomTo = (images, index = 0) => {
    clear(zoom);
    const current = { index: Math.max(0, Math.min(index, images.length - 1)) };
    const image = el('img', { src: images[current.index], alt: '绘卷预览' });
    const counter =
      images.length > 1
        ? el('span', { class: 'gallery-zoom-count' }, `${current.index + 1} / ${images.length}`)
        : null;
    const go = (delta) => {
      current.index = (current.index + delta + images.length) % images.length;
      image.src = images[current.index];
      if (counter) counter.textContent = `${current.index + 1} / ${images.length}`;
    };
    const inner = el(
      'div',
      { class: 'gallery-zoom-inner' },
      image,
      counter,
      el(
        'div',
        { class: 'gallery-zoom-actions' },
        images.length > 1
          ? el('button', { class: 'ghost small', onclick: () => go(-1) }, '上一张')
          : null,
        images.length > 1
          ? el('button', { class: 'ghost small', onclick: () => go(1) }, '下一张')
          : null,
        el(
          'button',
          { class: 'ghost small', onclick: () => zoom.classList.add('hidden') },
          '关闭'
        )
      )
    );
    inner.addEventListener('click', (event) => event.stopPropagation());
    zoom.append(inner);
    zoom.classList.remove('hidden');
  };
  zoom.addEventListener('click', () => zoom.classList.add('hidden'));

  const renderCard = async (item, images) => {
    const prompt = promptText(item);
    const promptBox = el('pre', { class: 'gallery-prompt hidden' }, prompt);
    let expanded = false;
    const toggle = el(
      'button',
      {
        class: 'ghost small',
        onclick: () => {
          expanded = !expanded;
          promptBox.classList.toggle('hidden', !expanded);
          toggle.textContent = expanded ? '收起提示词' : '查看提示词';
        }
      },
      '查看提示词'
    );
    const thumb = el(
      'div',
      {
        class: 'gallery-thumb',
        title: images.length ? '点击放大' : '图片文件缺失',
        onclick: () => {
          if (images.length) zoomTo(images, 0);
        }
      },
      images.length
        ? el('img', { src: images[0], alt: item.title || '场景绘卷' })
        : el('div', { class: 'gallery-missing' }, '图片文件缺失'),
      images.length > 1 ? el('span', { class: 'gallery-count' }, `${images.length} 张`) : null
    );
    return el(
      'div',
      { class: 'gallery-card' },
      thumb,
      el(
        'div',
        { class: 'gallery-meta' },
        el('div', { class: 'gallery-title' }, item.title || '（未命名绘卷）'),
        item.tags ? el('div', { class: 'gallery-tags' }, item.tags) : null,
        item.anchor ? el('div', { class: 'gallery-anchor' }, `画面锚点：${item.anchor}`) : null
      ),
      el(
        'div',
        { class: 'gallery-actions' },
        toggle,
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => {
              const ok = copyText(prompt);
              toast(ok ? '已复制提示词' : '复制失败', ok ? 'success' : 'warn');
            }
          },
          '复制提示词'
        ),
        images.length
          ? el(
              'button',
              {
                class: 'ghost small',
                onclick: async () => {
                  const saved = await api.images.save({
                    dataUrl: images[0],
                    suggestedName: `wendao-${item.key || Date.now()}.png`
                  });
                  if (saved.ok) toast(`已保存到 ${saved.filePath}`, 'success');
                  else if (!saved.canceled) toast(saved.error || '保存失败', 'error');
                }
              },
              '存为图片'
            )
          : null
      ),
      promptBox
    );
  };

  const renderItems = async (items) => {
    clear(grid);
    if (!items.length) {
      grid.append(el('div', { class: 'empty-hint' }, EMPTY_HINT));
      statusText.textContent = '暂无绘卷。';
      return;
    }
    statusText.textContent = `共 ${items.length} 处绘卷（最新的排在最前）。`;
    for (const item of items) {
      const card = el('div', { class: 'gallery-card' }, el('div', { class: 'gallery-loading' }, '读取绘卷中……'));
      grid.append(card);
      try {
        const loaded = await api.illustrations.load(item.keys);
        const images = item.keys.map((key) => loaded?.images?.[key]).filter(Boolean);
        card.replaceWith(await renderCard(item, images));
      } catch {
        card.replaceWith(await renderCard(item, []));
      }
    }
  };

  const stateOf = async (id) => {
    if (state && (!id || id === activeId || id === state.id)) return state;
    if (!id) return state;
    if (loadedStates.has(id)) return loadedStates.get(id);
    const loaded = await api.saves.get(id);
    if (loaded) loadedStates.set(id, loaded);
    return loaded;
  };

  const load = async () => {
    statusText.textContent = '正在读取……';
    const target = await stateOf(currentId);
    const items = collectIllustrationHistory(target).reverse();
    selector.value = currentId || '';
    await renderItems(items);
  };

  selector.addEventListener('change', async () => {
    currentId = selector.value;
    await load();
  });

  try {
    saves = await api.saves.list();
  } catch {
    saves = [];
  }
  const activeName = saves.find((save) => save.id === activeId)?.name || state?.name || '当前存档';
  if (!state && !saves.length) {
    statusText.textContent = '还没有可浏览的存档。';
  }
  // 当前存档单独占一项（值为空表示直接用内存中的存档），其余存档按列表顺序
  const currentSaveId = activeId || '';
  if (!currentId) currentId = currentSaveId || null;
  selector.append(el('option', { value: currentSaveId }, `当前存档 · ${activeName}`));
  for (const save of saves) {
    if (save.id === currentSaveId || save.id === activeId || save.id === state?.id) continue;
    selector.append(
      el('option', { value: save.id }, `${save.name}（第 ${save.turn} 回合）`)
    );
  }

  openModal({
    title: '绘卷图库',
    body: el(
      'div',
      { class: 'form gallery' },
      el(
        'p',
        { class: 'field-hint' },
        `浏览每个存档自动生成的绘卷，并查看当次实际使用的提示词。图片保存在本机数据目录的 illustrations 文件夹。`
      ),
      el('div', { class: 'gallery-toolbar' }, selector, statusText),
      grid,
      zoom
    ),
    footer: el(
      'div',
      { class: 'modal-actions' },
      el(
        'button',
        {
          class: 'ghost',
          onclick: () => {
            zoom.classList.add('hidden');
            forceClose();
          }
        },
        '关闭'
      )
    ),
    width: '1040px',
    onClose
  });

  await load();
}
