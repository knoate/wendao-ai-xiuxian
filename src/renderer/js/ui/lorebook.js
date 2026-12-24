import { el } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { buildLoreCopies, matchLore, sillyTavernToLore } from '../game/lorebook.js';
import { openModal, forceClose, toast, confirmDialog } from './modal.js';

const DEFAULT_BOOK_ID = 'default';

export async function openLorebook({ onChanged } = {}) {
  const api = getApi();
  let books = [];
  let activeId = DEFAULT_BOOK_ID;
  const selected = new Set();
  let currentEntries = [];

  const loadBooks = async () => {
    const info = await api.lore.books();
    books = info.books || [];
    activeId = info.activeId || DEFAULT_BOOK_ID;
  };

  const bookName = (id) => books.find((book) => book.id === id)?.name || '默认方案';

  const renderList = async () => {
    await loadBooks();
    const all = await api.lore.list();
    const entries = all.filter((entry) => (entry.bookId || DEFAULT_BOOK_ID) === activeId);
    currentEntries = entries;
    for (const id of [...selected]) {
      if (!entries.some((entry) => entry.id === id)) selected.delete(id);
    }
    const list = el('div', { class: 'list' });
    const boxes = new Map();

    if (!entries.length) list.append(el('div', { class: 'empty-hint' }, '当前方案还没有世界书条目。'));

    for (const entry of entries) {
      const box = el('input', { class: 'lore-check', type: 'checkbox', title: '选中后可批量复制到其他方案' });
      box.checked = selected.has(entry.id);
      box.addEventListener('change', () => {
        if (box.checked) selected.add(entry.id);
        else selected.delete(entry.id);
        syncBulkBar();
      });
      boxes.set(entry.id, box);
      list.append(
        el(
          'div',
          { class: 'list-item' },
          box,
          el(
            'div',
            { class: 'list-main' },
            el(
              'div',
              { class: 'list-title' },
              entry.title || '未命名条目',
              entry.constant ? el('span', { class: 'mini-tag' }, '常驻') : null,
              entry.enabled === false ? el('span', { class: 'mini-tag off' }, '已停用') : null
            ),
            el(
              'div',
              { class: 'list-sub' },
              `${(entry.keys || []).join('、') || '无关键词'} · 优先级 ${entry.priority ?? 0}`
            )
          ),
          el(
            'div',
            { class: 'list-actions' },
            el('button', { class: 'ghost small', onclick: () => renderEditor(entry) }, '编辑'),
            el(
              'button',
              {
                class: 'ghost small danger-text',
                onclick: async () => {
                  const ok = await confirmDialog({
                    title: '删除条目',
                    message: `确定删除「${entry.title || '未命名条目'}」吗？`,
                    okText: '删除',
                    danger: true
                  });
                  if (!ok) return;
                  await api.lore.remove(entry.id);
                  toast('已删除', 'success');
                  onChanged?.();
                  await renderList();
                }
              },
              '删除'
            )
          )
        )
      );
    }

    const countLabel = el('span', { class: 'muted' }, '未选中条目');
    const copyBtn = el('button', { class: 'primary small' }, '复制到方案…');
    copyBtn.disabled = true;
    copyBtn.addEventListener('click', () => renderCopyPicker());
    const bulkBar = el(
      'div',
      { class: 'inline-row lore-bulk' },
      countLabel,
      el(
        'button',
        {
          class: 'ghost small',
          onclick: () => {
            for (const entry of entries) {
              selected.add(entry.id);
              const box = boxes.get(entry.id);
              if (box) box.checked = true;
            }
            syncBulkBar();
          }
        },
        '全选'
      ),
      el(
        'button',
        {
          class: 'ghost small',
          onclick: () => {
            for (const box of boxes.values()) box.checked = false;
            selected.clear();
            syncBulkBar();
          }
        },
        '取消选择'
      ),
      copyBtn
    );
    const syncBulkBar = () => {
      countLabel.textContent = selected.size ? `已选 ${selected.size} 条` : '未选中条目';
      copyBtn.disabled = !selected.size;
    };
    syncBulkBar();

    const renderCopyPicker = () => {
      const picked = currentEntries.filter((entry) => selected.has(entry.id));
      const targets = books.filter((book) => book.id !== activeId);
      const pickBody = el(
        'div',
        { class: 'form' },
        el('p', { class: 'muted' }, `将选中的 ${picked.length} 条条目复制到：`),
        targets.length
          ? el(
              'div',
              { class: 'list' },
              ...targets.map((book) =>
                el(
                  'button',
                  {
                    class: 'ghost',
                    onclick: async () => {
                      const copies = buildLoreCopies(picked, book.id, uid('c'));
                      for (const copy of copies) await api.lore.save(copy);
                      selected.clear();
                      toast(`已复制 ${copies.length} 条到「${book.name}」`, 'success', 4000);
                      onChanged?.();
                      await renderList();
                    }
                  },
                  book.name
                )
              )
            )
          : el('div', { class: 'empty-hint' }, '当前没有其他方案，先新建一个方案再复制。')
      );
      openModal({
        title: '复制条目到方案',
        body: pickBody,
        footer: el(
          'div',
          { class: 'modal-actions' },
          el('button', { class: 'ghost', onclick: () => renderList() }, '取消')
        ),
        width: '520px'
      });
    };

    openModal({
      title: '世界书',
      body: el(
        'div',
        { class: 'form' },
        renderBookBar(),
        el(
          'p',
          { class: 'muted' },
          `当前方案「${bookName(activeId)}」共 ${entries.length} 条，只有当前方案的条目会注入提示词。勾选条目可批量复制到其他方案；支持导入 SillyTavern 世界书 / character_book JSON。`
        ),
        bulkBar,
        list
      ),
      footer: el(
        'div',
        { class: 'modal-actions' },
        el(
          'button',
          {
            class: 'ghost',
            id: 'lore-import-st',
            onclick: async () => {
              const result = await api.lore.importSillyTavern();
              if (!result.ok) {
                if (!result.canceled) toast(result.error || '导入失败', 'error', 5000);
                return;
              }
              try {
                const { entries: imported, meta } = sillyTavernToLore(result.data, result.fileName);
                const created = await api.lore.saveBook({
                  id: uid('lorebook'),
                  name: meta.title,
                  activate: true
                });
                if (created?.ok === false) {
                  toast(created.error || '创建方案失败', 'error', 5000);
                  return;
                }
                const bookId = created.book.id;
                for (const entry of imported) {
                  await api.lore.save({ ...entry, id: `${bookId}_${entry.id}`, bookId });
                }
                activeId = bookId;
                toast(
                  `已导入「${created.book.name}」${meta.entryCount} 条条目${
                    meta.skipped ? `，跳过 ${meta.skipped} 条` : ''
                  }，并切换到该方案`,
                  'success',
                  5000
                );
                onChanged?.();
                await renderList();
              } catch (error) {
                toast(error.message || '解析世界书失败', 'error', 5000);
              }
            }
          },
          '导入 SillyTavern 世界书'
        ),
        el('button', { class: 'primary', onclick: () => renderEditor(null) }, '新建条目'),
        el('button', { class: 'ghost', onclick: () => renderPreview(entries) }, '命中预览'),
        el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
      ),
      width: '820px'
    });
  };

  const renderBookBar = () => {
    const select = el('select', { class: 'input' });
    for (const book of books) {
      select.append(el('option', { value: book.id }, book.name));
    }
    select.value = activeId;
    select.addEventListener('change', async () => {
      const target = select.value;
      const result = await api.lore.setActiveBook(target);
      if (result?.ok === false) {
        toast(result.error || '切换方案失败', 'error');
        select.value = activeId;
        return;
      }
      activeId = result.activeId || target;
      selected.clear();
      toast(`已切换到「${bookName(activeId)}」`, 'success');
      onChanged?.();
      await renderList();
    });

    return el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '世界书方案'), select),
      el(
        'div',
        { class: 'field align-end' },
        el('span', {}, '管理方案'),
        el(
          'div',
          { class: 'inline-row' },
          el('button', { class: 'ghost small', onclick: () => renderBookEditor(null) }, '新建'),
          el(
            'button',
            {
              class: 'ghost small',
              onclick: () => renderBookEditor(books.find((book) => book.id === activeId))
            },
            '重命名'
          ),
          el(
            'button',
            {
              class: 'ghost small danger-text',
              disabled: activeId === DEFAULT_BOOK_ID,
              onclick: deleteCurrentBook
            },
            '删除'
          )
        )
      )
    );
  };

  const renderBookEditor = (book) => {
    const input = el('input', {
      class: 'input',
      type: 'text',
      value: book?.name || '',
      placeholder: '例如：凡人修仙传 / 自创世界'
    });
    const footer = el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => renderList() }, '取消'),
      el(
        'button',
        {
          class: 'primary',
          onclick: async () => {
            const name = input.value.trim();
            if (!name) {
              toast('方案名不能为空', 'warn');
              return;
            }
            const payload = book
              ? { id: book.id, name }
              : { id: uid('lorebook'), name, activate: true };
            const result = await api.lore.saveBook(payload);
            if (result?.ok === false) {
              toast(result.error || '保存方案失败', 'error');
              return;
            }
            activeId = result.activeId || activeId;
            toast(book ? '方案已重命名' : `已新建方案「${result.book?.name || name}」`, 'success');
            onChanged?.();
            await renderList();
          }
        },
        book ? '保存' : '新建'
      )
    );
    openModal({
      title: book ? '重命名世界书方案' : '新建世界书方案',
      body: el(
        'div',
        { class: 'form' },
        el('label', { class: 'field' }, el('span', {}, '方案名称'), input)
      ),
      footer,
      width: '520px'
    });
  };

  const deleteCurrentBook = async () => {
    if (activeId === DEFAULT_BOOK_ID) {
      toast('默认方案不可删除', 'warn');
      return;
    }
    const ok = await confirmDialog({
      title: '删除世界书方案',
      message: `确定删除「${bookName(activeId)}」及其全部条目吗？此操作不可恢复。`,
      okText: '删除',
      danger: true
    });
    if (!ok) return;
    const result = await api.lore.deleteBook(activeId);
    if (result?.ok === false) {
      toast(result.error || '删除方案失败', 'error');
      return;
    }
    activeId = result.activeId || DEFAULT_BOOK_ID;
    toast('方案已删除', 'success');
    onChanged?.();
    await renderList();
  };

  const renderEditor = (entry) => {
    const draft = entry
      ? { ...entry }
      : {
          id: uid('lore'),
          bookId: activeId,
          title: '新设定',
          keys: [],
          secondaryKeys: [],
          content: '',
          priority: 5,
          constant: false,
          enabled: true
        };

    const title = el('input', { class: 'input', type: 'text', value: draft.title || '' });
    const keys = el('input', {
      class: 'input',
      type: 'text',
      value: (draft.keys || []).join('，'),
      placeholder: '青云镇，破庙（逗号分隔）'
    });
    const secondary = el('input', {
      class: 'input',
      type: 'text',
      value: (draft.secondaryKeys || []).join('，'),
      placeholder: '可选，需同时命中'
    });
    const content = el('textarea', { class: 'input', rows: '6' });
    content.value = draft.content || '';
    const priority = el('input', {
      class: 'input',
      type: 'number',
      min: '0',
      max: '20',
      value: draft.priority ?? 5
    });
    const constant = el('input', { type: 'checkbox' });
    constant.checked = Boolean(draft.constant);
    const enabled = el('input', { type: 'checkbox' });
    enabled.checked = draft.enabled !== false;

    const body = el(
      'div',
      { class: 'form' },
      el('p', { class: 'muted' }, `所属方案：${bookName(activeId)}`),
      el('label', { class: 'field' }, el('span', {}, '标题'), title),
      el('label', { class: 'field' }, el('span', {}, '主关键词'), keys),
      el('label', { class: 'field' }, el('span', {}, '次级关键词'), secondary),
      el('label', { class: 'field' }, el('span', {}, '设定内容'), content),
      el(
        'div',
        { class: 'form-grid three' },
        el('label', { class: 'field' }, el('span', {}, '优先级'), priority),
        el('label', { class: 'checkbox-field' }, constant, '常驻注入'),
        el('label', { class: 'checkbox-field' }, enabled, '启用')
      )
    );

    const footer = el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => renderList() }, '返回'),
      el(
        'button',
        {
          class: 'primary',
          onclick: async () => {
            if (!title.value.trim()) {
              toast('标题不能为空', 'warn');
              return;
            }
            await api.lore.save({
              ...draft,
              bookId: draft.bookId || activeId,
              title: title.value.trim(),
              keys: splitKeys(keys.value),
              secondaryKeys: splitKeys(secondary.value),
              content: content.value.trim(),
              priority: Number(priority.value) || 0,
              constant: constant.checked,
              enabled: enabled.checked
            });
            toast('条目已保存', 'success');
            onChanged?.();
            await renderList();
          }
        },
        '保存'
      )
    );

    openModal({ title: entry ? '编辑条目' : '新建条目', body, footer, width: '760px' });
  };

  const renderPreview = (entries) => {
    const input = el('textarea', { class: 'input', rows: '3', placeholder: '输入一段玩家行动，例如：我走进青云镇的破庙避雨。' });
    const output = el('div', { class: 'preview-box' }, '尚未预览。');
    const run = () => {
      const text = input.value.trim();
      if (!text) {
        toast('请先输入测试文本', 'warn');
        return;
      }
      const matched = matchLore(entries, text, { budget: 1500 });
      if (!matched.length) {
        output.textContent = '没有命中任何条目（常驻条目也会在此列出）。';
        return;
      }
      output.textContent = matched
        .map(({ entry, reason }) => `【${entry.title}】${reason}\n${entry.content}`)
        .join('\n\n');
    };
    const footer = el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => renderList() }, '返回'),
      el('button', { class: 'primary', onclick: run }, '测试命中')
    );
    const body = el(
      'div',
      { class: 'form' },
      el('p', { class: 'muted' }, `只测试当前方案「${bookName(activeId)}」的条目。`),
      el('label', { class: 'field' }, el('span', {}, '测试文本'), input),
      el('button', { class: 'ghost small', onclick: run }, '测试命中'),
      output
    );
    openModal({ title: '世界书命中预览', body, footer, width: '760px' });
  };

  await renderList();
}

function splitKeys(value) {
  return String(value || '')
    .split(/[,，、\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
