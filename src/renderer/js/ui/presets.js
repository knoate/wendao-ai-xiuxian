import { el, clear } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { getActivePresetId, setActivePresetId } from '../core/persist.js';
import {
  PRESET_ROLES,
  adaptPresetEntries,
  normalizePreset,
  normalizeRole,
  presetEntries,
  sillyTavernToPreset
} from '../game/presets.js';
import { openModal, forceClose, toast, confirmDialog } from './modal.js';

export async function openPresets({ onChanged, getActiveId } = {}) {
  const api = getApi();

  const renderList = async () => {
    const presets = (await api.presets.list()).map(normalizePreset);
    const activeId = getActiveId?.() || getActivePresetId();
    const list = el('div', { class: 'list' });
    if (!presets.length) list.append(el('div', { class: 'empty-hint' }, '还没有提示词预设。'));

    for (const preset of presets) {
      const active = preset.id === activeId;
      list.append(
        el(
          'div',
          { class: 'list-item' },
          el(
            'div',
            { class: 'list-main' },
            el(
              'div',
              { class: 'list-title' },
              preset.name,
              active ? el('span', { class: 'mini-tag' }, '使用中') : null
            ),
            el(
              'div',
              { class: 'list-sub' },
              `${
                preset.prompts?.entries?.length || (preset.prompts?.sys ? 1 : 0)
              } 条条目 · 温度 ${preset.params?.temperature ?? 0.9} · Tokens ${preset.params?.maxTokens ?? 1200}`
            )
          ),
          el(
            'div',
            { class: 'list-actions' },
            active
              ? null
              : el(
                  'button',
                  {
                    class: 'ghost small',
                    onclick: async () => {
                      setActivePresetId(preset.id);
                      toast(`已启用「${preset.name}」`, 'success');
                      await onChanged?.(preset.id);
                      await renderList();
                    }
                  },
                  '启用'
                ),
            el('button', { class: 'ghost small', onclick: () => renderEditor(preset) }, '编辑'),
            el(
              'button',
              {
                class: 'ghost small danger-text',
                onclick: async () => {
                  const ok = await confirmDialog({
                    title: '删除预设',
                    message: `确定删除「${preset.name}」吗？`,
                    okText: '删除',
                    danger: true
                  });
                  if (!ok) return;
                  await api.presets.remove(preset.id);
                  if (getActivePresetId() === preset.id) setActivePresetId('');
                  toast('已删除', 'success');
                  await onChanged?.();
                  await renderList();
                }
              },
              '删除'
            )
          )
        )
      );
    }

    openModal({
      title: '提示词预设',
      body: el(
        'div',
        { class: 'form' },
        el(
          'p',
          { class: 'muted' },
          '系统提示与输出格式约束会随存档一同使用。支持导入 SillyTavern 的聊天补全 / 文本补全 JSON 预设。'
        ),
        list
      ),
      footer: el(
        'div',
        { class: 'modal-actions' },
        el(
          'button',
          {
            class: 'ghost',
            id: 'preset-import-st',
            onclick: async () => {
              const result = await api.presets.importSillyTavern();
              if (!result.ok) {
                if (!result.canceled) toast(result.error || '导入失败', 'error', 5000);
                return;
              }
              try {
                // 按原样导入：不做兼容清洗，条目内容与顺序保持源文件一致
                const { preset, meta } = sillyTavernToPreset(result.data, result.fileName, { clean: false });
                await api.presets.save(preset);
                setActivePresetId(preset.id);
                toast(
                  `已原样导入并启用「${preset.name}」：${meta.entryCount} 条提示，温度 ${preset.params.temperature}，Tokens ${preset.params.maxTokens}`,
                  'success',
                  5000
                );
                if (meta.disabled) {
                  toast(
                    `其中 ${meta.disabled} 条在源预设中处于关闭状态，已按关闭导入，可在编辑器里手动启用`,
                    'info',
                    6000
                  );
                }
                if (meta.skipped) {
                  toast(`跳过 ${meta.skipped} 条占位符 / 空条目`, 'info', 4500);
                }
                if (meta.ignoredParams?.length) {
                  toast(`已忽略不支持的参数：${meta.ignoredParams.join('、')}`, 'info', 4500);
                }
                await onChanged?.(preset.id);
                await renderList();
              } catch (error) {
                toast(error.message || '解析预设失败', 'error', 5000);
              }
            }
          },
          '导入 SillyTavern 预设'
        ),
        el('button', { class: 'primary', onclick: () => renderEditor(null) }, '新建预设'),
        el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
      ),
      width: '800px'
    });
  };

  const renderEditor = (preset) => {
    const draft = preset
      ? JSON.parse(JSON.stringify(preset))
      : {
          id: uid('preset'),
          name: '新预设',
          prompts: {
            entries: [
              {
                id: uid('entry'),
                name: '主提示',
                role: 'system',
                content: '你是《问道》的叙事者。以古典仙侠白话、第二人称「你」来描写玩家的经历。',
                enabled: true
              }
            ],
            formatGuide:
              '正文结束后输出 <state>{"exp":10}</state>，只写变化的字段，无变化输出 <state>{}</state>。'
          },
          params: { temperature: 0.95, topP: 1, maxTokens: 1200 }
        };

    const name = el('input', { class: 'input', type: 'text', value: draft.name });
    const formatGuide = el('textarea', { class: 'input', rows: '4' });
    formatGuide.value = draft.prompts?.formatGuide || '';
    const temperature = el('input', {
      class: 'input',
      type: 'number',
      step: '0.05',
      min: '0',
      max: '2',
      value: draft.params?.temperature ?? 0.95
    });
    const topP = el('input', {
      class: 'input',
      type: 'number',
      step: '0.05',
      min: '0',
      max: '1',
      value: draft.params?.topP ?? 1
    });
    const maxTokens = el('input', {
      class: 'input',
      type: 'number',
      step: '50',
      min: '128',
      max: '8000',
      value: draft.params?.maxTokens ?? 1200
    });

    let entries = presetEntries(draft).map((entry) => ({ ...entry }));
    if (!entries.length) {
      entries = [
        { id: uid('entry'), name: '系统提示', role: 'system', content: '', enabled: true, position: 'pre' }
      ];
    }

    const entryList = el('div', { class: 'entry-list' });

    const renderEntries = () => {
      clear(entryList);
      if (!entries.length) {
        entryList.append(el('div', { class: 'empty-hint' }, '还没有条目，点击「新增条目」。'));
        return;
      }

      entries.forEach((entry, index) => {
        const nameInput = el('input', { class: 'input', type: 'text', value: entry.name });
        nameInput.addEventListener('input', () => {
          entry.name = nameInput.value;
        });

        const roleSelect = el(
          'select',
          { class: 'input' },
          el('option', { value: 'system' }, 'system'),
          el('option', { value: 'user' }, 'user'),
          el('option', { value: 'assistant' }, 'assistant')
        );
        roleSelect.value = normalizeRole(entry.role);
        roleSelect.addEventListener('change', () => {
          entry.role = roleSelect.value;
        });

        const enabled = el('input', { type: 'checkbox' });
        enabled.checked = entry.enabled !== false;
        enabled.addEventListener('change', () => {
          entry.enabled = enabled.checked;
        });

        const positionSelect = el(
          'select',
          {
            class: 'input',
            title: '前置条目在历史之前注入；后置条目在你的输入之后注入，适合文风与收尾约束。'
          },
          el('option', { value: 'pre' }, '前置'),
          el('option', { value: 'post' }, '后置')
        );
        positionSelect.value = entry.position === 'post' ? 'post' : 'pre';
        positionSelect.addEventListener('change', () => {
          entry.position = positionSelect.value;
        });

        const content = el('textarea', { class: 'input', rows: '4' });
        content.value = entry.content || '';
        content.addEventListener('input', () => {
          entry.content = content.value;
        });

        const move = (delta) => {
          const target = index + delta;
          if (target < 0 || target >= entries.length) return;
          [entries[index], entries[target]] = [entries[target], entries[index]];
          renderEntries();
        };

        entryList.append(
          el(
            'div',
            { class: `entry-card ${entry.enabled === false ? 'disabled' : ''}` },
            el(
              'div',
              { class: 'entry-head' },
              el('label', { class: 'entry-toggle' }, enabled, '启用'),
              el('span', { class: 'entry-index' }, String(index + 1)),
              nameInput,
              roleSelect,
              positionSelect,
              el(
                'div',
                { class: 'entry-actions' },
                el('button', { class: 'ghost small', disabled: index === 0, onclick: () => move(-1) }, '上移'),
                el(
                  'button',
                  {
                    class: 'ghost small',
                    disabled: index === entries.length - 1,
                    onclick: () => move(1)
                  },
                  '下移'
                ),
                el(
                  'button',
                  {
                    class: 'ghost small danger-text',
                    onclick: () => {
                      entries.splice(index, 1);
                      renderEntries();
                    }
                  },
                  '删除'
                )
              )
            ),
            content
          )
        );
      });
    };
    renderEntries();

    const entrySection = el(
      'div',
      { class: 'field' },
      el(
        'div',
        { class: 'inline-row field-label-row' },
        el('span', {}, '提示词条目'),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => {
              entries.push({
                id: uid('entry'),
                name: `条目 ${entries.length + 1}`,
                role: 'system',
                content: '',
                enabled: true,
                position: 'pre'
              });
              renderEntries();
            }
          },
          '新增条目'
        ),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => {
              const result = adaptPresetEntries(entries);
              if (!result.entries.length) {
                toast('清理后没有可用的条目，请检查预设内容', 'warn');
                return;
              }
              entries = result.entries;
              renderEntries();
              toast(
                `已清理 ${result.removed} 条 XML 协议 / 变量 / 预填充条目，并展开预设变量`,
                'success',
                4500
              );
            }
          },
          '清理格式冲突'
        )
      ),
      el(
        'small',
        { class: 'field-hint' },
        '条目按顺序随请求发送，可选前置或后置：后置条目会在你的输入之后注入，适合文风、收尾与视角约束。支持 {{char}}、{{user}} 等宏。「清理格式冲突」可移除导入预设中的 XML 协议。'
      ),
      entryList
    );

    const body = el(
      'div',
      { class: 'form' },
      el('label', { class: 'field' }, el('span', {}, '名称'), name),
      entrySection,
      el(
        'label',
        { class: 'field' },
        el('span', {}, '输出格式约束'),
        formatGuide,
        el('small', { class: 'field-hint' }, '必须要求模型在正文末尾输出 <state>{...}</state>。')
      ),
      el(
        'div',
        { class: 'form-grid three' },
        el('label', { class: 'field' }, el('span', {}, '温度'), temperature),
        el('label', { class: 'field' }, el('span', {}, 'Top P'), topP),
        el('label', { class: 'field' }, el('span', {}, '最大 Tokens'), maxTokens)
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
            if (!name.value.trim()) {
              toast('预设名称不能为空', 'warn');
              return;
            }
            const savedEntries = entries
              .filter((entry) => String(entry.content || '').trim())
              .map((entry, index) => ({
                id: entry.id || uid('entry'),
                name: String(entry.name || '').trim() || `条目 ${index + 1}`,
                role: normalizeRole(entry.role),
                content: String(entry.content).trim(),
                enabled: entry.enabled !== false,
                position: entry.position === 'post' ? 'post' : 'pre'
              }));
            const sys = savedEntries
              .filter((entry) => entry.enabled)
              .map((entry) => entry.content)
              .join('\n\n');
            await api.presets.save({
              ...draft,
              name: name.value.trim(),
              prompts: {
                entries: savedEntries,
                sys,
                formatGuide: formatGuide.value.trim(),
                layoutVersion: 2
              },
              params: {
                temperature: Number(temperature.value) || 0.9,
                topP: Number(topP.value) || 1,
                maxTokens: Math.round(Number(maxTokens.value) || 1200)
              }
            });
            toast('预设已保存', 'success');
            await onChanged?.();
            await renderList();
          }
        },
        '保存'
      )
    );

    openModal({ title: preset ? '编辑预设' : '新建预设', body, footer, width: '860px' });
  };

  await renderList();
}
