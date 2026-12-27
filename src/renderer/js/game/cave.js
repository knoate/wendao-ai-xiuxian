import { uid } from '../util/id.js';
import { clampInt } from '../util/clamp.js';

export const CAVE_ROOM_MAX = 5;
export const CAVE_FIELD_DAYS = 7;
export const CAVE_RAID_INTERVAL = 12;

export const CAVE_VEINS = [
  { level: 1, name: '下品灵脉', factor: 1 },
  { level: 2, name: '中品灵脉', factor: 1.35 },
  { level: 3, name: '上品灵脉', factor: 1.7 },
  { level: 4, name: '极品灵脉', factor: 2.1 }
];

export const CAVE_ROOMS = [
  {
    id: 'cultivation',
    name: '修炼室',
    desc: '洞府深处的静室，灵气最盛，专供闭关打坐。',
    cost: { stones: 60, spirit_herb: 3, beast_core: 0 },
    effect: (level) => `闭关修为 +${level * 12}%`
  },
  {
    id: 'array',
    name: '聚灵阵',
    desc: '牵引地脉灵气汇集洞府，兼作护府大阵的阵眼。',
    cost: { stones: 80, spirit_herb: 2, beast_core: 1 },
    effect: (level) => `闭关 +${level * 6}%，突破 +${Math.round(level * 1.5)}%`
  },
  {
    id: 'field',
    name: '灵田',
    desc: '引灵泉灌溉的药田，可栽种凝露草，按时收获。',
    cost: { stones: 40, spirit_herb: 2, beast_core: 0 },
    effect: (level) => `灵田产量 +${level * 2} 株`
  },
  {
    id: 'alchemy',
    name: '丹房',
    desc: '地火与丹炉俱全的静室，炼丹时火候更稳。',
    cost: { stones: 70, spirit_herb: 2, beast_core: 1 },
    effect: (level) => `额外成丹几率 +${(level * 1.5).toFixed(1)}%`
  },
  {
    id: 'forge',
    name: '器坊',
    desc: '淬火台与灵锤齐备，炼器时更易出高品。',
    cost: { stones: 80, spirit_herb: 1, beast_core: 2 },
    effect: (level) => `高品质几率 +${(level * 0.6).toFixed(1)}%`
  },
  {
    id: 'beastPen',
    name: '兽栏',
    desc: '供灵兽与傀儡栖息、轮值守夜的围栏。',
    cost: { stones: 60, spirit_herb: 1, beast_core: 1 },
    effect: (level) => `防御 +${level * 2}，可驻守 ${level} 只灵兽`
  },
  {
    id: 'trap',
    name: '禁制陷阱',
    desc: '沿洞府入口布下的隐匿禁制，可绊住来犯之敌。',
    cost: { stones: 50, spirit_herb: 1, beast_core: 1 },
    effect: (level) => `防御 +${level * 3}`
  }
];

const ROOM_IDS = CAVE_ROOMS.map((room) => room.id);

function dayNumber(time) {
  const year = Math.max(1, Math.round(Number(time?.year) || 1));
  const month = Math.max(1, Math.min(12, Math.round(Number(time?.month) || 1)));
  const day = Math.max(1, Math.min(30, Math.round(Number(time?.day) || 1)));
  return (year - 1) * 360 + (month - 1) * 30 + day;
}

export function caveDayNumber(time) {
  return dayNumber(time);
}

export function caveRoomById(roomId) {
  return CAVE_ROOMS.find((room) => room.id === roomId) || null;
}

export function defaultCave() {
  return {
    owned: false,
    id: '',
    name: '',
    nodeId: '',
    vein: 1,
    rooms: Object.fromEntries(ROOM_IDS.map((id) => [id, 0])),
    field: { plantedDay: null, crop: 'spirit_herb' },
    lastRaidDay: 0,
    lastRaidResult: '',
    history: [],
    claimedAtTurn: 0,
    updatedTurn: 0
  };
}

/** 规整洞府存档；旧存档没有洞府时补一份未开辟的空洞府。 */
export function normalizeCave(raw) {
  const base = defaultCave();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const rooms = raw.rooms && typeof raw.rooms === 'object' ? raw.rooms : {};
  const field = raw.field && typeof raw.field === 'object' ? raw.field : {};
  const history = Array.isArray(raw.history) ? raw.history : [];
  return {
    owned: Boolean(raw.owned),
    id: typeof raw.id === 'string' && raw.id ? raw.id : raw.owned ? uid('cave') : '',
    name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 20) : '',
    nodeId: typeof raw.nodeId === 'string' ? raw.nodeId.trim().slice(0, 40) : '',
    vein: clampInt(raw.vein, 1, CAVE_VEINS.length),
    rooms: Object.fromEntries(
      ROOM_IDS.map((id) => [id, clampInt(rooms[id], 0, CAVE_ROOM_MAX)])
    ),
    field: {
      plantedDay:
        field.plantedDay === null ||
        field.plantedDay === undefined ||
        !Number.isFinite(Number(field.plantedDay))
          ? null
          : Math.max(0, Math.round(Number(field.plantedDay))),
      ...(Number.isInteger(field.plantedHour)?{plantedHour:field.plantedHour}:{}),
      crop: typeof field.crop === 'string' && field.crop ? field.crop.slice(0, 20) : 'spirit_herb'
    },
    lastRaidDay: Math.max(0, Math.round(Number(raw.lastRaidDay) || 0)),
    lastRaidResult: typeof raw.lastRaidResult === 'string' ? raw.lastRaidResult.slice(0, 40) : '',
    history: history
      .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim())
      .slice(-40)
      .map((entry) => ({
        day: Math.max(0, Math.round(Number(entry.day) || 0)),
        turn: Math.max(0, Math.round(Number(entry.turn) || 0)),
        text: entry.text.slice(0, 160)
      })),
    claimedAtTurn: Math.max(0, Math.round(Number(raw.claimedAtTurn) || 0)),
    updatedTurn: Math.max(0, Math.round(Number(raw.updatedTurn) || 0))
  };
}

export function caveVeinOf(state) {
  const cave = normalizeCave(state?.cave);
  return CAVE_VEINS[clampInt(cave.vein, 1, CAVE_VEINS.length) - 1];
}

/** 建造下一阶所需材料；level 为当前等级。 */
export function caveRoomCost(roomId, level) {
  const room = caveRoomById(roomId);
  if (!room) return null;
  const next = Math.max(1, clampInt(level, 0, CAVE_ROOM_MAX - 1) + 1);
  return {
    stones: room.cost.stones * next,
    spirit_herb: Math.max(0, room.cost.spirit_herb + Math.floor((next - 1) / 2)),
    beast_core: Math.max(0, room.cost.beast_core + Math.floor((next - 1) / 3))
  };
}

export function caveCultivationMultiplier(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return 1;
  return 1 + cave.vein * 0.1 + cave.rooms.cultivation * 0.12 + cave.rooms.array * 0.06;
}

export function caveBreakthroughBonus(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return 0;
  return cave.vein + Math.round(cave.rooms.array * 1.5);
}

export function caveAlchemyBonus(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return 0;
  return cave.rooms.alchemy * 0.015;
}

export function caveForgeBonus(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return 0;
  return cave.rooms.forge * 0.006;
}

/** 洞府防御构成：阵法、陷阱、兽栏、驻守灵兽傀儡与修为。 */
export function caveDefenseBreakdown(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return null;
  const bonded = (state?.beasts || []).filter((beast) => beast?.status === 'bonded');
  const spirit = bonded.filter((beast) => beast.kind === 'spirit').length;
  const puppet = bonded.filter((beast) => beast.kind === 'puppet').length;
  const parts = [
    { label: '聚灵阵', value: cave.rooms.array * 3 },
    { label: '禁制陷阱', value: cave.rooms.trap * 3 },
    { label: '兽栏', value: cave.rooms.beastPen * 2 },
    { label: '驻守灵兽', value: spirit * 4 },
    { label: '驻守傀儡', value: puppet * 4 },
    { label: '修为', value: (Number(state?.player?.realm) || 0) * 3 }
  ].filter((part) => part.value > 0);
  return {
    parts,
    total: parts.reduce((sum, part) => sum + part.value, 0)
  };
}

export function caveDefenseScore(state) {
  return caveDefenseBreakdown(state)?.total || 0;
}

export function caveDefenseLabel(score) {
  if (score >= 40) return '固若金汤';
  if (score >= 26) return '守卫森严';
  if (score >= 14) return '略有防备';
  if (score >= 5) return '门户初立';
  return '形同虚设';
}

export function fieldSpeed(state){
  return state.player?.traits?.includes('sky_vial') && state.inventory?.some(i=>i.id==='heaven_vial' && i.qty>0)?500:1;
}
export function fieldWait(status){
  return status.remainingHours ? status.remainingHours+' 小时' : status.remaining+' 日';
}

/** 灵田当前状态：空地、生长中或可收获。 */
export function caveFieldStatus(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return { state: 'none', remaining: 0, elapsed: 0, yield: 0 };
  if (cave.field.plantedDay === null) {
    return {
      state: 'empty',
      remaining: 0,
      elapsed: 0,
      yield: caveFieldYield(state)
    };
  }
  const days = Math.max(0, dayNumber(state.time) - cave.field.plantedDay);
  const speed=fieldSpeed(state);
  const hours=Math.max(0,days*24+(state.time.hour??0)-(cave.field.plantedHour??0));
  const elapsed=speed===1?days:Math.floor(hours*speed/24);
  const remaining=Math.max(0,Math.ceil((CAVE_FIELD_DAYS-elapsed)/speed));
  return {
    state: remaining > 0 ? 'growing' : 'mature',
    ...(speed>1?{remainingHours:Math.max(0,Math.ceil(CAVE_FIELD_DAYS*24/speed)-hours)}:{}),
    remaining,
    elapsed,
    yield: caveFieldYield(state)
  };
}

/** 灵田一次成熟的基础产量（不含种植熟练度加成）。 */
export function caveFieldYield(state) {
  const cave = normalizeCave(state?.cave);
  return Math.max(1, 2 + cave.rooms.field * 2 + cave.vein + (state.player?.traits?.includes('natural_dao')?2:0));
}

export function caveSummary(state) {
  const cave = normalizeCave(state?.cave);
  if (!cave.owned) return '';
  const vein = CAVE_VEINS[cave.vein - 1];
  return `${cave.name}（${vein.name}·修炼室${cave.rooms.cultivation}阶·聚灵阵${cave.rooms.array}阶·防御${caveDefenseScore(state)}）`;
}
