import { el, fmtDate } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { getActiveSaveId, setActiveSaveId } from '../core/persist.js';
import { realmTitle } from '../game/stats.js';
import { openModal, forceClose, toast, confirmDialog, promptDialog } from './modal.js';

export async function openSaves({ currentState, onLoad, onChanged } = {}) {
  const api = getApi();

  const render = async () => {
    const list = await api.saves.list();
    const activeId = getActiveSaveId();

    const rows = el('div', { class: 'save-list' });
    if (!list.length) {
      rows.append(el('div', { class: 'empty-hint' }, '还没有任何存档。'));
    }
    for (const save of list) {
      rows.append(
        el(
          'div',
          { class: `save-item ${save.id === activeId ? 'active' : ''}` },
          el(
            'div',
            { class: 'save-main' },
            el('div', { class: 'save-name' }, save.name),
            el(
              'div',
              { class: 'save-meta' },
              `第 ${save.turn} 回合 · ${save.realm === undefined ? '未知' : realmTitle(save)} · ${fmtDate(save.updatedAt)}`
            ),
            save.summary ? el('div', { class: 'save-summary' }, save.summary) : null
          ),
          el(
            'div',
            { class: 'save-actions' },
            el(
              'button',
              {
                class: 'primary small',
                onclick: async () => {
                  const full = await api.saves.get(save.id);
                  if (!full) {
                    toast('存档读取失败', 'error');
                    return;
                  }
                  setActiveSaveId(save.id);
                  forceClose();
                  onLoad?.(full);
                }
              },
              '读取'
            ),
            el(
              'button',
              {
                class: 'ghost small',
                onclick: async () => {
                  const result = await api.saves.exportSave(save.id);
                  if (result.ok) toast(`已导出到 ${result.filePath}`, 'success');
                  else if (!result.canceled) toast(result.error || '导出失败', 'error');
                }
              },
              '导出'
            ),
            el(
              'button',
              {
                class: 'ghost small danger-text',
                onclick: async () => {
                  const ok = await confirmDialog({
                    title: '删除存档',
                    message: `确定删除「${save.name}」吗？此操作不可撤销。`,
                    okText: '删除',
                    danger: true
                  });
                  if (!ok) return;
                  await api.saves.remove(save.id);
                  if (getActiveSaveId() === save.id) {
                    if (currentState && currentState.id === save.id) {
                      currentState.id = uid('save');
                      currentState.updatedAt = new Date().toISOString();
                    }
                    setActiveSaveId('');
                  }
                  toast('存档已删除', 'success');
                  await render();
                  onChanged?.();
                }
              },
              '删除'
            )
          )
        )
      );
    }

    const toolbar = el(
      'div',
      { class: 'saves-toolbar' },
      el(
        'button',
        {
          class: 'primary small',
          onclick: async () => {
            if (!currentState) {
              toast('当前没有进行中的存档', 'warn');
              return;
            }
            await api.saves.put(currentState);
            toast('已保存当前进度', 'success');
            await render();
            onChanged?.();
          }
        },
        '保存当前'
      ),
      el(
        'button',
        {
          class: 'ghost small',
          onclick: async () => {
            if (!currentState) {
              toast('当前没有进行中的存档', 'warn');
              return;
            }
            const name = await promptDialog({
              title: '另存为',
              label: '新存档名称',
              value: `${currentState.name} · ${new Date().toLocaleDateString('zh-CN')}`
            });
            if (!name) return;
            const clone = JSON.parse(JSON.stringify(currentState));
            clone.id = uid('save');
            clone.name = name;
            clone.updatedAt = new Date().toISOString();
            await api.saves.put(clone);
            setActiveSaveId(clone.id);
            currentState.id = clone.id;
            currentState.name = name;
            toast('已另存为新的进度', 'success');
            await render();
            onChanged?.();
          }
        },
        '另存为'
      ),
      el(
        'button',
        {
          class: 'ghost small',
          onclick: async () => {
            const result = await api.saves.importSave();
            if (!result.ok) {
              if (!result.canceled) toast(result.error || '导入失败', 'error');
              return;
            }
            toast('存档已导入', 'success');
            if (result.save) {
              setActiveSaveId(result.save.id);
              forceClose();
              onLoad?.(result.save);
            }
          }
        },
        '导入存档'
      )
    );

    openModal({
      title: '存档',
      body: el('div', { class: 'form' }, toolbar, rows),
      footer: el('div', { class: 'modal-actions' }, el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')),
      width: '780px'
    });
  };

  await render();
}
