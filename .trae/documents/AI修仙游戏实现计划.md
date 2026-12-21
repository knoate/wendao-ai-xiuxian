# AI 修仙游戏（仿 SillyTavern）实现计划

## Context

工作区为空，从零构建一个 Windows 桌面端「AI 修仙文字游戏」。目标是将 SillyTavern 的 AI 角色扮演体验，与修仙题材的数值养成结合：AI 生成剧情与事件描写，客户端维护修为/境界/灵石/寿元/功法/背包/属性等数值，玩家选择影响数值，战斗与突破带掷骰判定。

已确认方向：Electron 桌面客户端；叙事+数值结合；用户自填 OpenAI 兼容 API；首版功能较完整（角色卡、世界书、提示词预设、多存档、数值面板、战斗、突破、背包、日志、设置、导入导出）。

## 技术选型

- Electron + 原生 ES Modules + HTML/CSS，**零构建步骤**，`npm start` 直接运行。
- 主进程负责窗口、文件 IO、LLM 网络请求；渲染层负责全部业务规则与 UI。
- preload 使用 `.cjs`，开启 `contextIsolation:true / nodeIntegration:false / sandbox:true`，仅暴露白名单 IPC。
- 数据持久化：`app.getPath('userData')` 下 JSON 文件，原子写（tmp → rename），带 version 字段便于迁移。
- API Key 使用 `safeStorage` 加密后存盘（不可用时降级为本地文件存储并在 UI 提示）。
- 视觉：中式水墨/仙侠深色主题，三栏布局（左：角色与数值；中：叙事流与输入；右：世界/日志/事件）。
- 可选打包：`electron-builder` 配置 portable 包（首版以 `npm start` 验收为主）。

## 目录结构

```
package.json                 # type:module，main=src/main/main.js，scripts: start / dist
src/main/main.js             # BrowserWindow、CSP、生命周期
src/main/ipc.js              # 统一注册 IPC handler
src/main/llm.js              # OpenAI 兼容请求、SSE 流解析、AbortController、重试
src/main/store.js            # userData 下 JSON 原子读写、目录初始化、版本迁移
src/main/dialogs.js          # 导入导出文件选择
src/preload/preload.cjs      # contextBridge 白名单 API
src/renderer/index.html
src/renderer/css/{theme,layout,components}.css
src/renderer/js/app.js       # 启动装配
src/renderer/js/core/{state,events,api,persist}.js
src/renderer/js/game/{stats,battle,breakthrough,lorebook,presets,prompt,protocol,history}.js   # 纯函数
src/renderer/js/ui/{narrative,panel,characters,lorebook,presets,saves,log,bag,battle,settings}.js
src/renderer/js/util/{dom,id,clamp}.js
```

## 数据模型

- `GameState{version,id,name,turn,createdAt,updatedAt,player{realm,stage,exp,hp/maxHp,spirit/maxSpirit,age/lifespan,attrs{str,agi,con,spr,wit,luck},stones,roots,reputation,karma[],skills[],flags{}},npcs[],location,time{year,month,day},inventory[{id,qty}],history[{role,content}],summary,log[],battle?}`
- `CharacterCard{id,name,persona,scenario,greeting,examples,systemOverride}`
- `LoreEntry{id,keys[],secondaryKeys[],content,priority,constant,position,enabled}`
- `Preset{id,name,params{temperature,topP,maxTokens},prompts{sys,formatGuide}}`
- `Settings{api{baseURL,model,keyCipher},gen{temperature,maxTokens},ui{}}`

境界链：炼气→筑基→金丹→元婴→化神→炼虚→合体→大乘→渡劫，每境界 9 层，由 exp 推导；`realm/stage/lifespan` 不允许模型直写。

## LLM 交互协议

- 模型输出：叙事正文 + 末尾 `<state>{...}</state>`。流式渲染时正文即时显示，遇到 `<state>` 转入缓冲，本次结束解析。
- 状态增量白名单：`hp,spirit,exp,stones,age,reputation,karma,attrs,addItems,removeItems,skills,flags,npcs,timeAdvance,summary`，一律为相对增量。
- 校验流程：JSON 解析 → 类型检查 → clamp → 丢弃未知键 → 超大变动降级为待确认提示。
- 解析失败：重试 1 次（temperature-0.2，追加"只输出合法 JSON"）；仍失败则保留正文、放弃数值、日志红标，剧情不中断。
- 不启用 JSON mode（会破坏叙事）；tool calling 不做强依赖。

## 提示词组装

顺序：`[系统规则+输出格式]` → `[角色卡]` → `[世界书：常驻项 + 关键词命中项，priority 排序，预算 ≤1500 字]` → `[状态快照]` → `[历史摘要]` → `[最近 6~10 轮]` → `[玩家输入 + 格式重申]`。
世界书先匹配主关键词再匹配次级词；单条每轮只注入一次；超预算先裁剪最老轮次，再压缩摘要。

## 战斗与突破

- 战力 = 主属性 + 功法加成 + 境界系数；命中率 `p=clamp(50+5*(攻-防)+修正,10,95)`，d100 判定；伤害 `max(1,(基础+功法)*rand(0.85,1.15)-护体)`，气运 5% 暴击 ×1.5；每回合耗灵力，不足只能普攻；30 回合按气血比例判胜负，可逃跑。
- 突破成功率 `p=境界基础-伤势-心魔+丹药+灵根+悟性/10`，d100；成功进境并涨属性；失败扣寿元、叠心魔；`<5` 重伤，`>95` 大成功额外悟性。
- 掷骰种子与结果写入日志，可复现。

## IPC 清单

- invoke：`settings:get|set|clearKey`、`save:list|create|load|save|delete|export|import`、`card:*`、`lore:*`、`preset:*`、`llm:chat(reqId,messages,opts)`、`llm:abort(reqId)`、`app:info`
- 事件：`llm:delta{reqId,text}`、`llm:done`、`llm:error`、`llm:parsed{reqId,delta,errors}`
- 渲染层不直接访问 fs。

## 实现阶段与验收

1. **P0 应用壳**：`npm start` 开出窗口，三栏布局，CSP 与隔离生效。
2. **P1 数值与存档**：新游戏/读档/存档/删档，重启后数据保留，左栏数值随状态联动。
3. **P2 LLM 流式与协议**：主进程 SSE 解析、中止、重试、降级路径；用项目外临时 mock 服务验证正常/坏 JSON/401/断流。
4. **P3 角色卡/世界书/预设**：增删改、关键词命中可观测、提示词注入结果可预览。
5. **P4 战斗/突破/背包**：掷骰日志可复现，胜负与突破结果正确落状态。
6. **P5 导入导出/日志/水墨主题打磨**：导出再导入数值一致。
7. **P6 打包（可选）**：electron-builder 生成 portable exe。

## 验证方式

- `npm install && npm start` 启动应用。
- 项目外临时 Node mock（`POST /v1/chat/completions` 返回 SSE）联调，覆盖正常、坏 JSON、401、中途断流；产品内不包含 mock 代码。
- 手动走通：新游戏 → 选择出身/灵根 → 输入行动 → 流式叙事 → 数值变化 → 存档 → 重启读档 → 战斗 → 突破 → 导出导入。
- 关键纯函数（protocol 解析、battle、breakthrough、lorebook 命中）用 `node --test` 补充轻量单测。

## 风险与对策

- 流式与解析竞态：每次请求带 reqId，AbortController 取消。
- 模型不守格式：重试 + 降级，不中断剧情。
- 存档损坏：原子写 + version 迁移 + 导入校验。
- 上下文超限：预算裁剪。
- 密钥泄露：safeStorage + CSP，Key 不进日志/不渲染明文。
