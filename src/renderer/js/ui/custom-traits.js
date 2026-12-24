const KEY = 'wendao.customTraits.v1';

/** 自定义命格保存在本机，新建角色时与内置命格一起出现。 */
export function loadCustomTraits() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    const list = JSON.parse(raw || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((trait) => trait && typeof trait.id === 'string' && trait.name);
  } catch {
    return [];
  }
}

export function saveCustomTraits(list) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list));
  } catch {
    /* 存储不可用时仅本次会话有效 */
  }
}

export function upsertCustomTrait(trait) {
  const list = loadCustomTraits();
  const index = list.findIndex((item) => item.id === trait.id);
  if (index >= 0) list[index] = trait;
  else list.push(trait);
  saveCustomTraits(list);
  return trait;
}

export function deleteCustomTrait(id) {
  saveCustomTraits(loadCustomTraits().filter((trait) => trait.id !== id));
}
