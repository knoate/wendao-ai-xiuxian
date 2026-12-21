const STACK_LIMIT = 12;
const stacks = new Map();

/**
 * 深拷贝状态，并剔除快照自身，避免存档无限嵌套。
 */
function cloneState(state) {
  return JSON.parse(
    JSON.stringify(state, (key, value) => (key === 'lastTurn' ? undefined : value))
  );
}

function expectedTurn(state) {
  return Math.max(0, Number(state?.turn) || 0) - 1;
}

/**
 * 在回合开始前记录一份完整状态，供重生成与撤回使用。
 */
export function captureTurn(state, { userText, extraInstruction = '' } = {}) {
  if (!state?.id || typeof userText !== 'string' || !userText.trim()) return null;
  const record = {
    turn: Math.max(0, Number(state.turn) || 0),
    userText,
    extraInstruction: extraInstruction || '',
    at: new Date().toISOString(),
    state: cloneState(state)
  };
  const list = stacks.get(state.id) || [];
  list.push(record);
  if (list.length > STACK_LIMIT) list.shift();
  stacks.set(state.id, list);
  state.lastTurn = record;
  return record;
}

/**
 * 取当前可回退的回合快照；优先内存，其次存档里持久化的 lastTurn。
 */
export function peekTurn(state) {
  if (!state?.id) return null;
  const expected = expectedTurn(state);
  const list = stacks.get(state.id) || [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i]?.turn === expected) return list[i];
  }
  const backup = state.lastTurn;
  if (
    backup &&
    typeof backup === 'object' &&
    backup.state &&
    typeof backup.state === 'object' &&
    typeof backup.userText === 'string' &&
    Number(backup.turn) === expected
  ) {
    return backup;
  }
  return null;
}

/**
 * 移除最近一份快照，用于回退或生成失败后的清理。
 */
export function popTurn(state, turn = expectedTurn(state)) {
  if (!state?.id) return null;
  let record = null;
  const list = stacks.get(state.id);
  if (Array.isArray(list) && list.length) {
    while (list.length) {
      const candidate = list.pop();
      if (candidate?.turn === turn) {
        record = candidate;
        break;
      }
    }
  }
  if (
    state.lastTurn &&
    (!record || state.lastTurn === record || Number(state.lastTurn.turn) === turn)
  ) {
    if (!record) record = state.lastTurn;
    delete state.lastTurn;
  }
  return record;
}

/**
 * 根据快照还原一份新的状态对象，保留当前存档标识与元信息。
 */
export function restoreTurn(state, record) {
  if (!state || !record?.state || typeof record.state !== 'object') return null;
  const restored = cloneState(record.state);
  delete restored.lastTurn;
  restored.id = state.id;
  if (state.name) restored.name = state.name;
  if (state.presetId !== undefined) restored.presetId = state.presetId;
  return restored;
}

export function clearTurnStack(id) {
  if (id) stacks.delete(id);
}
