/** 判断一个值是否是 ComfyUI 工作流里的节点连接：[节点id, 输出序号]。 */
export function isWorkflowConnection(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'string' &&
    Number.isInteger(Number(value[1]))
  );
}

function parseWorkflow(text) {
  const source = String(text || '').trim();
  if (!source) throw new Error('工作流为空，请先填入示例或粘贴 API 格式 JSON');
  let workflow;
  try {
    workflow = JSON.parse(source);
  } catch (error) {
    throw new Error(`工作流 JSON 格式不正确：${error.message}`);
  }
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) {
    throw new Error('工作流必须是 JSON 对象');
  }
  if (!Object.keys(workflow).length) throw new Error('工作流没有节点');
  return workflow;
}

/** 把常见输入自动替换成占位符，保留节点连接和其余字段。 */
export function autoFillWorkflowPlaceholders(text) {
  const workflow = parseWorkflow(text);
  const visit = (value, key) => {
    if (Array.isArray(value)) {
      if (isWorkflowConnection(value)) return value;
      return value.map((item) => visit(item, ''));
    }
    if (value && typeof value === 'object') {
      for (const childKey of Object.keys(value)) {
        value[childKey] = visit(value[childKey], childKey);
      }
      return value;
    }
    if (!key) return value;
    const name = key.toLowerCase();
    if (name === 'seed' || name.endsWith('_seed') || name === 'noise_seed') return '%seed%';
    if (name === 'steps') return '%steps%';
    if (name === 'cfg' || name === 'cfg_scale') return '%cfg_scale%';
    if (name === 'sampler' || name === 'sampler_name') return '%sampler_name%';
    if (name === 'scheduler') return '%scheduler%';
    if (name === 'width') return '%width%';
    if (name === 'height') return '%height%';
    if (name === 'ckpt_name') return '%MODEL_NAME%';
    if (name === 'vae' || name === 'vae_name') return '%vae%';
    if (name === 'clip' || name.startsWith('clip_name')) return '%clip%';
    if (name === 'prompt' || name === 'positive') return '%prompt%';
    if (name === 'negative' || name === 'negative_prompt') return '%negative_prompt%';
    if (name === 'text' && value === '正面') return '%prompt%';
    if (name === 'text' && value === '负面') return '%negative_prompt%';
    return value;
  };
  const result = visit(workflow, '');
  return JSON.stringify(result, null, 2);
}

/** 解析工作流的节点与连接，供可视化布局使用。 */
export function parseWorkflowGraph(text) {
  const workflow = parseWorkflow(text);
  const nodes = Object.entries(workflow).map(([id, data]) => ({
    id,
    classType: data?.class_type || data?.type || '未知节点',
    title: data?._meta?.title || '',
    inputs: data?.inputs && typeof data.inputs === 'object' ? data.inputs : {}
  }));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const connections = [];
  for (const node of nodes) {
    for (const [inputKey, value] of Object.entries(node.inputs)) {
      if (!isWorkflowConnection(value)) continue;
      if (!nodeIds.has(value[0])) continue;
      connections.push({
        from: value[0],
        fromOutput: Number(value[1]),
        to: node.id,
        toInput: inputKey
      });
    }
  }
  return { workflow, nodes, connections };
}

/** 按依赖层级从左到右布局节点；有环或孤立节点也能得到稳定位置。 */
export function layoutWorkflow(nodes, connections, options = {}) {
  const nodeWidth = Number(options.nodeWidth) || 180;
  const nodeHeight = Number(options.nodeHeight) || 64;
  const horizontalGap = Number(options.horizontalGap) || 90;
  const verticalGap = Number(options.verticalGap) || 32;
  const ids = new Set(nodes.map((node) => node.id));
  const inDegree = Object.fromEntries(nodes.map((node) => [node.id, 0]));
  for (const connection of connections) {
    if (ids.has(connection.to)) inDegree[connection.to] += 1;
  }

  const levelOf = {};
  let queue = nodes.filter((node) => inDegree[node.id] === 0).map((node) => node.id);
  let level = 0;
  const processed = new Set();
  while (queue.length) {
    const next = [];
    for (const id of queue) {
      if (processed.has(id)) continue;
      processed.add(id);
      levelOf[id] = level;
      for (const connection of connections) {
        if (connection.from !== id) continue;
        if (processed.has(connection.to)) continue;
        if (!next.includes(connection.to)) next.push(connection.to);
      }
    }
    queue = next;
    level += 1;
  }
  for (const node of nodes) {
    if (levelOf[node.id] === undefined) levelOf[node.id] = level;
  }

  const groups = {};
  for (const node of nodes) {
    const current = levelOf[node.id];
    if (!groups[current]) groups[current] = [];
    groups[current].push(node);
  }

  const positions = {};
  let maxX = 0;
  let maxY = 0;
  for (const key of Object.keys(groups).sort((a, b) => Number(a) - Number(b))) {
    const x = Number(key) * (nodeWidth + horizontalGap) + 50;
    groups[key].forEach((node, index) => {
      const y = index * (nodeHeight + verticalGap) + 50;
      positions[node.id] = { x, y };
      maxX = Math.max(maxX, x + nodeWidth);
      maxY = Math.max(maxY, y + nodeHeight);
    });
  }

  return {
    positions,
    levelOf,
    width: maxX + 100,
    height: maxY + 100,
    nodeWidth,
    nodeHeight
  };
}

/** 常见输入对应的占位符，供可视化编辑器一键填入。 */
export function placeholderForInput(inputName) {
  const name = String(inputName || '').toLowerCase();
  if (name === 'seed' || name.endsWith('_seed') || name === 'noise_seed') return '%seed%';
  if (name === 'steps') return '%steps%';
  if (name === 'cfg' || name === 'cfg_scale') return '%cfg_scale%';
  if (name === 'sampler' || name === 'sampler_name') return '%sampler_name%';
  if (name === 'scheduler') return '%scheduler%';
  if (name === 'width') return '%width%';
  if (name === 'height') return '%height%';
  if (name === 'ckpt_name') return '%MODEL_NAME%';
  if (name === 'vae' || name === 'vae_name') return '%vae%';
  if (name === 'clip' || name.startsWith('clip_name')) return '%clip%';
  if (name === 'prompt' || name === 'positive') return '%prompt%';
  if (name === 'negative' || name === 'negative_prompt') return '%negative_prompt%';
  return '';
}
