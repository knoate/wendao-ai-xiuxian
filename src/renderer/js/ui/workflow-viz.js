import { el } from '../util/dom.js';
import {
  layoutWorkflow,
  parseWorkflowGraph,
  placeholderForInput
} from '../game/comfy-workflow.js';
import { toast } from './modal.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PALETTE = [
  '#4a90e2',
  '#50c878',
  '#f5a623',
  '#d0021b',
  '#9b59b6',
  '#3498db',
  '#e74c3c',
  '#2ecc71',
  '#f39c12',
  '#1abc9c'
];

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function classColor(classType, colors) {
  if (!colors[classType]) colors[classType] = PALETTE[Object.keys(colors).length % PALETTE.length];
  return colors[classType];
}

function optionsForInput(inputName, options = {}) {
  const name = String(inputName || '').toLowerCase();
  if (name === 'ckpt_name') return options.checkpoints || [];
  if (name === 'sampler_name') return options.samplers || [];
  if (name === 'scheduler') return options.schedulers || [];
  if (name === 'vae_name') return options.vaes || [];
  if (name.startsWith('clip_name')) return options.clips || [];
  return [];
}

function isPlaceholderText(value) {
  if (typeof value !== 'string') return false;
  return /^(?:\{\{[A-Za-z0-9_]+\}\}|%[A-Za-z0-9_]+%)$/.test(value);
}

/**
 * 打开工作流可视化编辑器。修改会写回调用方传入的 onSave。
 */
export function openWorkflowEditor({ workflowText, onSave, options = {} } = {}) {
  let graph;
  try {
    graph = parseWorkflowGraph(workflowText);
  } catch (error) {
    toast(error.message, 'warn', 5200);
    return false;
  }
  const { workflow, nodes, connections } = graph;
  const layout = layoutWorkflow(nodes, connections);

  const overlay = el('div', { class: 'wf-viz-overlay' });
  const dialog = el('div', { class: 'wf-viz-dialog' });

  const statsEl = el(
    'span',
    { class: 'wf-viz-stats' },
    `节点 ${nodes.length} · 连接 ${connections.length}`
  );
  const closeButton = el('button', { class: 'wf-viz-close', type: 'button' }, '×');
  const header = el(
    'div',
    { class: 'wf-viz-header' },
    el('div', { class: 'wf-viz-title' }, el('b', {}, '工作流可视化'), statsEl),
    closeButton
  );

  const zoomOut = el('button', { class: 'ghost small', type: 'button' }, '缩小');
  const zoomReset = el('button', { class: 'ghost small', type: 'button' }, '重置');
  const zoomIn = el('button', { class: 'ghost small', type: 'button' }, '放大');
  const saveButton = el('button', { class: 'primary small', type: 'button' }, '保存修改');
  const toolbar = el(
    'div',
    { class: 'wf-viz-toolbar' },
    zoomOut,
    zoomReset,
    zoomIn,
    el('span', { class: 'wf-viz-tip' }, '拖动空白处平移，滚轮或按钮缩放；点击节点修改属性。'),
    saveButton
  );

  const svg = svgEl('svg', { class: 'wf-viz-svg' });
  const svgWrap = el('div', { class: 'wf-viz-svg-wrap' }, svg);
  const canvas = el('div', { class: 'wf-viz-canvas' }, svgWrap);
  const properties = el(
    'div',
    { class: 'wf-viz-properties' },
    el(
      'div',
      { class: 'wf-viz-properties-empty' },
      el('b', {}, '节点属性'),
      el('p', {}, '点击左侧节点查看并修改输入。')
    )
  );
  const body = el('div', { class: 'wf-viz-body' }, canvas, properties);
  dialog.append(header, toolbar, body);
  overlay.append(dialog);
  document.body.append(overlay);

  let scale = 1;
  const applyScale = () => {
    svg.style.transform = `scale(${scale})`;
    svgWrap.style.width = `${layout.width * scale}px`;
    svgWrap.style.height = `${layout.height * scale}px`;
  };
  applyScale();

  svg.setAttribute('width', layout.width);
  svg.setAttribute('height', layout.height);
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);

  const defs = svgEl('defs');
  const marker = svgEl('marker', {
    id: 'wf-viz-arrow',
    markerWidth: '10',
    markerHeight: '7',
    refX: '10',
    refY: '3.5',
    orient: 'auto'
  });
  marker.append(svgEl('polygon', { points: '0 0, 10 3.5, 0 7', fill: '#888' }));
  defs.append(marker);
  svg.append(defs);

  for (const connection of connections) {
    const from = layout.positions[connection.from];
    const to = layout.positions[connection.to];
    if (!from || !to) continue;
    const startX = from.x + layout.nodeWidth;
    const startY = from.y + layout.nodeHeight / 2;
    const endX = to.x;
    const endY = to.y + layout.nodeHeight / 2;
    const offset = Math.max(30, Math.abs(endX - startX) / 2);
    const path = svgEl('path', {
      d: `M ${startX} ${startY} C ${startX + offset} ${startY}, ${endX - offset} ${endY}, ${endX} ${endY}`,
      stroke: '#666',
      'stroke-width': '2',
      fill: 'none',
      'marker-end': 'url(#wf-viz-arrow)'
    });
    path.classList.add('wf-viz-connection');
    svg.append(path);
  }

  const selectNode = (node, group) => {
    svg.querySelectorAll('.wf-viz-node.selected').forEach((item) => item.classList.remove('selected'));
    group.classList.add('selected');
    renderNodeProperties(node);
  };

  const colors = {};
  for (const node of nodes) {
    const position = layout.positions[node.id];
    if (!position) continue;
    const color = classColor(node.classType, colors);
    const group = svgEl('g', {
      class: 'wf-viz-node',
      transform: `translate(${position.x}, ${position.y})`,
      'data-node-id': node.id
    });
    group.append(
      svgEl('rect', {
        width: layout.nodeWidth,
        height: layout.nodeHeight,
        rx: '8',
        fill: '#2a2a3e',
        stroke: color,
        'stroke-width': '2'
      })
    );
    group.append(svgEl('text', { x: '10', y: '18', fill: '#aaa', 'font-size': '11' }, `#${node.id}`));
    const displayName = node.title || node.classType;
    group.append(
      svgEl(
        'text',
        { x: '10', y: '40', fill: color, 'font-size': '13', 'font-weight': 'bold' },
        displayName.length > 20 ? `${displayName.slice(0, 18)}…` : displayName
      )
    );
    group.append(
      svgEl(
        'text',
        { x: '10', y: '57', fill: '#777', 'font-size': '10' },
        `输入 ${Object.keys(node.inputs).length}`
      )
    );
    const title = svgEl('title');
    const details = Object.entries(node.inputs)
      .map(([key, value]) => `  ${key}: ${Array.isArray(value) ? `[${value[0]}:${value[1]}]` : JSON.stringify(value)}`)
      .join('\n');
    title.textContent = `节点 #${node.id}\n类型: ${node.classType}\n${details ? `\n输入:\n${details}` : ''}`;
    group.append(title);
    group.addEventListener('click', (event) => {
      event.stopPropagation();
      selectNode(node, group);
    });
    svg.append(group);
  }

  let dirty = false;
  const markDirty = () => {
    if (dirty) return;
    dirty = true;
    saveButton.textContent = '保存修改 *';
  };

  const commit = (node, inputName, value) => {
    workflow[node.id].inputs[inputName] = value;
    node.inputs[inputName] = value;
    markDirty();
  };

  const buildInputControl = (node, inputName, value) => {
    const suggestions = optionsForInput(inputName, options);
    const wrapper = el('div', { class: 'wf-viz-control-row' });
    let control;
    if (typeof value === 'boolean') {
      control = el('input', { type: 'checkbox', class: 'wf-viz-checkbox' });
      control.checked = value;
      control.addEventListener('change', () => commit(node, inputName, control.checked));
    } else if (typeof value === 'number') {
      control = el('input', {
        type: 'number',
        class: 'input wf-viz-input',
        step: Number.isInteger(value) ? '1' : '0.01'
      });
      control.value = String(value);
      control.addEventListener('input', () => {
        const next = Number(control.value);
        if (Number.isFinite(next)) commit(node, inputName, next);
      });
    } else if (value && typeof value === 'object') {
      control = el('textarea', { class: 'input wf-viz-textarea', rows: '4' });
      control.value = JSON.stringify(value, null, 2);
      control.addEventListener('input', () => {
        try {
          commit(node, inputName, JSON.parse(control.value));
          control.classList.remove('invalid');
        } catch {
          control.classList.add('invalid');
        }
      });
    } else {
      const text = String(value ?? '');
      const listId = `wf-viz-list-${String(node.id).replace(/\W/g, '')}-${String(inputName).replace(/\W/g, '')}`;
      if (suggestions.length) {
        const datalist = el('datalist', { id: listId });
        for (const item of suggestions) datalist.append(el('option', { value: item }));
        wrapper.append(datalist);
      }
      if (text.length > 60 || text.includes('\n')) {
        control = el('textarea', { class: 'input wf-viz-textarea', rows: '4' });
        control.value = text;
      } else {
        control = el('input', {
          type: 'text',
          class: 'input wf-viz-input',
          list: suggestions.length ? listId : undefined
        });
        control.value = text;
      }
      control.addEventListener('input', () => commit(node, inputName, control.value));
    }
    wrapper.append(control);

    const placeholder = placeholderForInput(inputName);
    if (placeholder && !(typeof value === 'object' && value !== null)) {
      wrapper.append(
        el(
          'button',
          {
            type: 'button',
            class: 'ghost small wf-viz-placeholder',
            title: `使用占位符 ${placeholder}`,
            onclick: () => {
              commit(node, inputName, placeholder);
              if (control.tagName === 'TEXTAREA' || control.tagName === 'INPUT') control.value = placeholder;
              renderNodeProperties(node);
            }
          },
          isPlaceholderText(value) ? '已是占位符' : `占位 ${placeholder}`
        )
      );
    }

    if (typeof value === 'string' && /prompt|text|positive|negative/i.test(inputName)) {
      for (const [label, token] of [
        ['正面占位', '%prompt%'],
        ['负面占位', '%negative_prompt%']
      ]) {
        wrapper.append(
          el(
            'button',
            {
              type: 'button',
              class: 'ghost small',
              onclick: () => {
                commit(node, inputName, token);
                control.value = token;
                renderNodeProperties(node);
              }
            },
            label
          )
        );
      }
    }
    return wrapper;
  };

  function renderNodeProperties(node) {
    properties.replaceChildren();
    properties.append(
      el(
        'div',
        { class: 'wf-viz-properties-head' },
        el('b', {}, node.title || node.classType),
        el('span', {}, `#${node.id} · ${node.classType}`)
      ),
      el('p', { class: 'wf-viz-properties-tip' }, '修改会写回工作流文本；点「保存修改」后再保存设置。')
    );
    const entries = Object.entries(node.inputs);
    if (!entries.length) {
      properties.append(el('p', { class: 'muted' }, '该节点没有输入。'));
      return;
    }
    for (const [inputName, value] of entries) {
      const group = el('div', { class: 'wf-viz-property' });
      const label = el('div', { class: 'wf-viz-property-label' }, el('span', {}, inputName));
      if (
        Array.isArray(value) &&
        value.length === 2 &&
        typeof value[0] === 'string' &&
        Number.isInteger(Number(value[1]))
      ) {
        label.append(el('span', { class: 'tag mini' }, '连接'));
        group.append(label, el('div', { class: 'wf-viz-connection-value' }, `← 节点 #${value[0]} 输出 ${value[1]}`));
      } else {
        group.append(label, buildInputControl(node, inputName, value));
      }
      properties.append(group);
    }
  }

  zoomOut.addEventListener('click', () => {
    scale = Math.max(0.3, Number((scale - 0.2).toFixed(2)));
    applyScale();
  });
  zoomIn.addEventListener('click', () => {
    scale = Math.min(2.4, Number((scale + 0.2).toFixed(2)));
    applyScale();
  });
  zoomReset.addEventListener('click', () => {
    scale = 1;
    applyScale();
    canvas.scrollTop = 0;
    canvas.scrollLeft = 0;
  });

  saveButton.addEventListener('click', () => {
    onSave?.(JSON.stringify(workflow, null, 2));
    close();
    toast('工作流修改已写回设置，保存设置后生效', 'success');
  });

  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('.wf-viz-node')) return;
    drag = {
      x: event.clientX,
      y: event.clientY,
      left: canvas.scrollLeft,
      top: canvas.scrollTop
    };
    canvas.classList.add('dragging');
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    canvas.scrollLeft = drag.left - (event.clientX - drag.x);
    canvas.scrollTop = drag.top - (event.clientY - drag.y);
  });
  const endDrag = () => {
    drag = null;
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  }
  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', onKey);
  return true;
}
