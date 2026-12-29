# Design

> **范围调整说明（2026-12-29，重要）**
>
> 本设计已按用户决策收缩为只覆盖 `multi-canvas-management` 与 `linear-element-editing` 两份能力增量，外加直接服务这两项能力的环境约定、CI workflow 与 `plan/` 进度追加记录。
>
> - 经典 AI 生成弹窗、Mermaid/PDF prompt 上传已决定下线；`containerLifecycle.ts` 中携带初始元素的新建分支随经典弹窗由 `upgrade-simplechat-and-fix-modals` 删除，本设计不再保留或实现该分支及其专属双写/调用方联动。
> - `canvas-ai-chat` 与 `animation-playback` 两份 capability、SimpleChat vendor 升级与同步脚本、React 封装（`SimpleChatSidebar`）、懒加载面板、画布工具、全局拆键设置与一次性迁移、Chat/动画键盘隔离（含 `App.tsx` 的 `onKeyDown`/`onKeyUp` 处理段）、动画弹窗修复与动画单代控制器改造，均由 `upgrade-simplechat-and-fix-modals` 独立交付。
> - jsdom 加载原生 `canvas` 崩溃与 `@types/d3-dispatch` 语法错误，根因由 `upgrade-simplechat-and-fix-modals` 卸载 `mermaid` 与 `react-pdftotext` 根治；本变更不引入 canvas 预加载拦截脚本，也不引入 typecheck 错误基线白名单脚本，`yarn test:app` 与 `yarn test:typecheck` 均走原生命令。
> - **实施顺序**：建议在 `upgrade-simplechat-and-fix-modals` 完成之后实施本变更，或基于其后的代码 rebase 后再执行；下文决策编号已重新连续编排为 D1–D5。

## Context

本设计支撑 `proposal.md` 与 `specs/` 下 2 份能力增量规格（`multi-canvas-management`、`linear-element-editing`）。动机见 `proposal.md` 的 Why，以下仅记录与本变更保留范围直接相关的现状与约束。

### 代码与跨变更现状

- 原审查基线为 `6acb879..90d246b` 加当时未提交工作区改动；`openspec/` 已初始化，`openspec/specs/` 当前为空（仅 `.gitkeep`），故保留的两份能力均使用 `## ADDED Requirements` 建立基线。
- 工作区存在未提交的功能改动与大量文件权限位变化（`100644 → 100755`），且 `upgrade-simplechat-and-fix-modals` 正在推进或即将推进对 `containerLifecycle.ts`、`localStorage.ts`、`AiButton.tsx`、`App.tsx` 键盘段、`src/locales/*` 的修改。本变更实施必须在其后的代码基线上增量修改。
- 与多画布/线性无关的 AI 对话、经典生成入口、动画回放与 vendor 同步问题，统一由 `upgrade-simplechat-and-fix-modals` 的规格与任务承接；本设计不再重复定义其接口、键迁移算法或视觉方案，只在名称保留键边界上与其对齐。

### 保留范围内已确认的真实缺陷

1. **唯一画布误重置**：`containerLifecycle.ts` 删除分支当 `listBefore.length <= 1` 且名单不含默认名时，会把名单重写为默认空画布、清空默认键元素并把当前唯一自定义画布挤出名单（丢列表项而非保护数据）。
2. **新建预写与重命名非原子**：`NewContainerDialog.tsx`（导出组件 `NewSceneDialog`）在调用 `requestContainerChange({ type: "new", ... })` 之前已自行 `localStorage.setItem` 写空元素并 `setContainerListToStorage` 写名单，随后生命周期层又执行一次写入，形成调用方与生命周期双写；若生命周期步骤失败，调用方已写入的数据缺乏统一回滚。`renameContainerNameToStorage` 无条件改 activeName 且写入中途抛错无回滚；业务失败若 throw 还会触发外层 `location.reload()`。
3. **命中阈值单位反向夹取**：`collision.ts` 的 `getHitTestThreshold` 对已经是场景单位的 `12/zoom` 做 `min(28, max(8, raw))` 夹取。换算回屏幕像素后，`zoom=4` 时半径变成 32px 大光晕，`zoom=0.25` 时变成 7px 小热区，方向与注释意图相反；包围盒容差还从上游 `10/zoom` 被并成了同一公式。
4. **中点缓存串线**：`editorMidPointsCache` 只有 `{version, points, zoom}`，没有 `elementId`。两条 `version` 相同（如都为 1）的折线在同缩放下切换单选，会命中上一条线的中点坐标并画到当前线/拖到错误位置。
5. **多选句柄残留风险**：`selectedLinearElement` 在部分多选分支保留 `prevState`，`componentDidUpdate` 只在元素不在 `selectedElementIds` 时清空，多选仍含该元素时可能对其中一条画单选折弯手柄。
6. **多画布 UI 与文档细节**：`InputPreview` 用不可聚焦 `span`，Enter 不提交、Esc 后 blur 仍保存、外部 `defaultValue` 更新不同步；`NewSceneDialog` 的 Enter 未判断输入法 composing 且无提交中防重入/失败结果等待；`SwitchSceneDialog` 唯一画布禁用按钮缺少原因提示与焦点/aria 细节；`DropdownMenuItemContent.tsx` 仅判断 `shortcut` 真值，纯空白字符串仍渲染空快捷键徽标；部分 inline 颜色写死，窄屏长名称挤压删除按钮；README 首行语言切换误用图片语法，`.nvmrc` 为 `14`、CI Node 为 `22.x` 与推荐 Node 20 不一致。

### 工具链与测试环境边界

- 本机默认 Node `25.8.0`、Yarn Classic `1.22.22`；`package.json` 的 `test:app` 当前为 `react-scripts test --passWithNoTests`、`test:typecheck` 为 `tsc`。
- jsdom 启动崩溃源于 `react-pdftotext` 依赖链提升的 `pdfjs-dist` 可选原生依赖 `canvas` 缺二进制；`tsc` 的 9 条语法错误源于 `mermaid` 传递依赖引入的 `@types/d3-dispatch` 使用了 TS 5 语法而项目为 TS `4.9.4`。这两者的根治均由 `upgrade-simplechat-and-fix-modals` 通过卸载这两个直接依赖完成（本变更只消费其治理后的原生命令可用性，不另做预加载或白名单绕过）。
- `linearElementEditor.test.tsx` 在 Node 25 下曾观测到字体度量差异与连锁断言失败，需在 Node 20 基线下结合命中阈值与中点修复复核，不可盲目 `-u` 覆盖快照。

## Goals / Non-Goals

**Goals:**

- 让多画布 `new`/`switch`/`delete`/`rename` 在本地存储层具备原子事务与异常回滚，在生命周期层具备唯一画布保护、先 flush 后切换、视口与文件引用安全管理、结果可观测的完成事件，在 UI 层具备键盘可用、IME 安全、暗色一致与窄屏不溢出的交互。
- 修正元素命中阈值按屏幕像素换算的反向夹取、中点缓存串线与多选句柄残留，并用不依赖像素字宽/渲染次数的纯几何与状态测试锁定。
- 统一 Node 20.x 与 Yarn Classic `1.22.22` 开发/CI 约定，恢复在 `master`/`main` push 与 PR 可独立运行、无个人 secret 依赖的 CI 门禁，`test:typecheck` 直接运行原生 `tsc`。

**Non-Goals:**

- 不实现、不恢复经典 AI 生成弹窗、Mermaid/PDF 上传或携带初始元素新建画布能力；不保留 `AiButton` 相关入口/回退/同步逻辑（`AiButton` 纯对话入口由 `upgrade-simplechat-and-fix-modals` 交付）。
- 不修改 `SimpleChatSidebar` 封装、SimpleChat 懒加载面板、`simpleChatTools` 画布工具、Chat 设置迁移模块、SimpleChat vendor 文件或同步脚本，不修改 `src/animate/*` 与 `AnimateButton.tsx`。
- 不修改或回退 `App.tsx` 的 `onKeyDown`/`onKeyUp` 键盘处理段或 Chat 键盘隔离逻辑；`App.tsx` 内只允许改动本变更明确列出的线性元素选中态同步非键盘段。
- 不迁移画布重命名后的 IndexedDB 聊天历史库名（沿用 `upgrade-simplechat-and-fix-modals` 的历史键契约），不修改或提交 `SimpleChat`、`SimpleMind` 相邻仓库。
- 不执行 `git reset`/`git checkout --`/`git stash`/擅自 `git add` 或 `git commit`，不做全仓格式化、权限/换行归一化或批量快照更新；不读取 `.env*.local`；不升级 React/CRA/TS 主版本、不换 Yarn Berry。

## Decisions

### D1. 单仓增量实施、跨变更顺序与 dirty worktree 纪律

所有实现限定在当前仓库的 `polish-simplechat-and-recent-ux` change 内，并在 `upgrade-simplechat-and-fix-modals` 完成之后（或基于包含其改动的代码 rebase 后）实施。实施只编辑任务列出的文件；格式化只对本次触及的具体文件执行 `prettier --write <files>`，禁止 `yarn fix` / 全仓 `prettier --write`、全仓权限/换行归一化、`git reset`、`git checkout --`、`git stash` 或擅自 `git add`/`git commit`。每完成一个任务组运行该组新增/触及测试与定向 ESLint。

文件级边界约定：

- `containerLifecycle.ts` 与 `localStorage.ts` 只处理 `new`/`switch`/`delete`/`rename` 四种分支；实施前先确认 `upgrade-simplechat-and-fix-modals` 已删除携带初始元素的分支与相关 antd `message`/`t` 冗余 import，若尚未删除则停止实施并先完成前置变更，不在本变更里代为扩展该分支。
- `App.tsx` 只触碰 `componentDidUpdate` 与多选状态同步中非键盘处理的 `selectedLinearElement` 维护代码，严禁修改或回退 `onKeyDown`/`onKeyUp` 键盘处理段（键盘隔离归 `upgrade-simplechat-and-fix-modals`）。
- `localStorage.test.ts` 与 `upgrade-simplechat-and-fix-modals` 规划的 `chatStorageKeyReservation.test.ts` 文件名互不冲突；两边对保留前缀的断言保持一致且幂等兼容。

**理由/备选**：工作区含大量未提交成果且两份变更触及部分相同文件；先完成前置变更再在其上增量实施，比双向并行修改同一文件或全仓清理更安全。

### D2. 多画布原子事务、删除保护与完成事件协议

文件：`src/excalidraw-app/data/localStorage.ts`、`src/excalidraw-app/data/containerLifecycle.ts`、`src/excalidraw-app/data/LocalData.ts`、`src/excalidraw-app/app_constants.ts`。

- **共享失败原因与配额判断**：
  - 失败 reason union 定义为 `"empty" | "reserved" | "duplicate" | "missing" | "lastCanvas" | "quota" | "storage"`（若上游/现有类型中已有相同联合则复用合并，不重复声明冲突类型）。
  - 导出 `isQuotaExceededError(error)`（`name==="QuotaExceededError"` 或 `code===22`/`1014`），供 `LocalData`、`containerLifecycle` 与 UI 提示共用。底层 localStorage 纯函数只返回结果不弹 antd toast；UI 边界按 reason 统一映射本地化 message（`quota/storage` 用 `storageQuotaExceeded` 或保存失败文案，`lastCanvas` 用“至少保留一个画布”提示）。
- **保留名称集合与前缀扩充**：
  - `validateContainerName` 保留前缀集合为 `excalidraw_`、`excalidraw-`、`simpleexcalidraw_`、`simpleexcalidraw-`、`simplechat:`（即在原有前缀基础上新增 `simpleexcalidraw-` 和 `simplechat:`，与 `upgrade-simplechat-and-fix-modals` 完全一致，重复断言幂等兼容）。
  - 保留 `RESERVED_LOCALSTORAGE_KEYS` 中原有条目（含 `simpleexcalidraw_ai_settings`、`simpleexcalidraw_ai_secret_session` 等旧键，用于迁移前与回滚期防碰撞）及 `RESVERED_` 兼容别名。对话迁移标记 `simpleexcalidraw_chat_settings_migration_v3` 与主题模式键 `simpleexcalidraw_chat_theme_mode` 均以 `simpleexcalidraw_` 开头，已由保留前缀覆盖。
  - 键契约对齐（本变更只防碰撞、不写共享设置）：Chat 历史命名空间为 `simpleexcalidraw-chat-<画布名>`（IndexedDB 库名 `simplechat:simpleexcalidraw-chat-<画布名>`），AI 共享键为 `simpleexcalidraw-chat:ai-settings`，外观共享键为 `simpleexcalidraw-chat:settings`，面板宽度键为 `simplechat:sidebar-width`。这些键均由 `upgrade-simplechat-and-fix-modals` 拥有；前缀 `simpleexcalidraw-` 与 `simplechat:` 直接拦截画布元素键与上述任一 localStorage 键同名，普通名称中间含冒号（如 `团队架构:A`）不拦截。多画布事务绝不读写或覆盖这些共享设置键。
- **新建空画布存储原子事务**（在 `localStorage.ts` 实现并由 `containerLifecycle` 调用，纯数据操作不碰 activeName）：
  - 先 `validateContainerName`，再快照原名单数组；在 `try` 中先 `localStorage.setItem(trimmed, JSON.stringify([]))` 再 `setContainerListToStorage([...list, trimmed])`；任一步抛错在 `catch` 中尽力删除本次新建键并恢复写回原名单数组，返回 `{ok:false, reason: quota|storage}`。
  - **彻底删除调用方预写**：`NewContainerDialog.tsx`（`NewSceneDialog`）不再自行写元素键或名单，只做本地名称预校验并调用 `requestContainerChange({ type: "new", name })`。`applyContainerChange` 的 `new` 分支统一调用上述新建空画布事务，全链路只写一次空元素数组。
- **重命名事务 `renameContainerNameToStorage`**：
  - 校验失败直接返回 `{ok:false, reason}`；`trimmed === oldName` 直接返回 `{ok:true, name:trimmed}`，不做多余搬迁。
  - 快照 `rawOldElements = localStorage.getItem(oldName)`、`originalList` 拷贝、`originalActiveName`。在 `try` 中按顺序：写新键（内容为 `rawOldElements` 原字符串，不读当前活动画布内存场景替代）-> 更新名单替换项 -> **仅当 `originalActiveName === oldName` 时**写 activeName -> 最后 `removeItem(oldName)`，返回 `{ok:true, name:trimmed}`。
  - `catch` 中尽力恢复原名单、原 activeName、原 `oldName` 原始字符串并删除新键，返回 `{ok:false, reason: quota|storage}`。非当前活动画布重命名不改变当前 activeName 与当前场景。
- **生命周期结果与完成事件协议**：
  - `ContainerChangeDetail` 各分支增加可选 `requestId?: string`；`requestContainerChange(detail)` 用模块级自增序号 + 时间戳生成 `requestId`（不依赖被全局 mock 成固定值的 `nanoid`），写进 event detail 并同步返回该 `requestId`。
  - `applyContainerChange` 返回 `Promise<{ activeName: string; ok: boolean; reason?: ... }>`，同时统一通过 `finish(result)` 广播 `CONTAINER_CHANGE_APPLIED_EVENT`，detail 含 `{ type, activeName, ok, reason?, requestId }`。
  - 前置顺序不变但明确：若 `currentName` 非空先保存视口，随后在**尚未改 activeName** 时执行 `LocalData.flushSave()`。
  - 分支行为（仅 `new`/`switch`/`delete`/`rename`，所有业务失败返回 `ok:false` 而不 throw，因此不会触发 `index.tsx` 的 reload 兜底）：
    - `switch`：同名只关弹窗并返回 `ok:true`（不清 history）；异名设 activeName、读目标元素、`history.clear()`、`updateScene({elements, appState: sceneAppStateForContainer(...), commitToHistory:false})`、加载缺失文件与 stale 状态更新后返回 `ok:true`。
    - `new`：先跑新建空画布存储事务；失败直接 `finish({type:"new", activeName: currentName, ok:false, reason, requestId})`（不改 activeName、不清 history、不动场景和 `openDialog`）；成功才设 activeName、清 history、`updateScene`（含 `openDialog:null` 自动关弹窗）、`loadFilesForScene` 并返回 `ok:true`。
    - `rename`：调用修复后的存储重命名；失败 `finish` 返回失败与当前真实 activeName（不 `updateScene` 改名）；成功迁移视口 map（旧删新增）写回，`updateScene({appState:{name: result.name, openDialog:null}})` 并返回 `activeName: result.name, ok:true`（非当前活动名重命名仅改存储并保持 activeName 与当前场景不变）。
    - `delete`：`listBefore.length === 1` 时**直接返回 `ok:false, reason:"lastCanvas"`，不碰名单、元素、视口和 activeName**（前面已 flush 当前画布反而保全了数据）；`listBefore.length === 0` 的损坏名单才兜底创建默认空画布恢复；`>1` 时按现有正确分支执行（移除目标键/名单/视口 -> 异步 best-effort 回收无共享引用文件并 `.catch` 兜底 -> 删当前选 `listAfter[0]` 清 history 切场景关弹窗，删非当前保留当前场景与 history）。文件回收只删 `isInitializedImageElement` 且不被剩余画布引用的去重 `fileId`。
  - `index.tsx` 事件监听处：`const result = await applyContainerChange(...); setContainerName(result.activeName);`；catch 仅在未预期异常触发时先尽力 `LocalData.flushSave()` 再 `location.reload()`。
- **对话框等待完成结果、不乐观关闭**：
  - `NewContainerDialog`（`NewSceneDialog`）：`isSubmitting` state + `pendingRequestIdRef`；派发后存 `requestId`（若 `requestContainerChange` 返回 `requestId`，或从派发 detail/事件 detail 读取同一标识）；effect 监听 `CONTAINER_CHANGE_APPLIED_EVENT` 匹配自身 `requestId` 与 `type==="new"`：`ok:true` 时复位 submitting（弹窗已被场景更新关闭），`ok:false` 时 `isSubmitting=false`、按 reason 弹本地化错误、焦点还给输入框。`isSubmitting` 期间确认按钮禁用防重复提交；输入框 Enter 提交并检查 `!e.nativeEvent.isComposing`（中文/日文输入法选字 Enter 不误提交）。
  - `SwitchContainerDialog`（`SwitchSceneDialog`）：删除完成后依据完成事件结果/`listAfter` 同步刷新本地列表 state，`lastCanvas` 拒绝给出提示；UI 删除按钮唯一画布时已禁用，底层双重保护兜底。

### D3. 多画布 UI、多语言与文档边界收敛

- **`InputPreview` 键盘与取消语义**（`src/components/InputPreview/index.tsx`）：非编辑态用 `<button type="button">` 代替不可聚焦 `span`（去默认按钮样式、保留主题色、省略号和可见 `:focus-visible`），`title`/`aria-label` 使用新增本地化词条说明可点击或按 Enter 重命名。点击/键盘进入编辑后通过 ref effect `focus()` + `select()`。维护 `cancelledRef` 与 `startValueRef`：Enter（非 composing）触发 blur 提交；Escape 设 `cancelledRef.current=true`、恢复 `defaultValue` 并 blur（输入框自身的 React `onKeyDown` 中调用 `e.stopPropagation()` 防止组件内按键冒泡，不改 `App.tsx` 全局键盘处理），`onBlur` 若见取消标记则只复位状态不调 `onSave`；`onSave` 返回 `false` 时回滚显示值；非编辑态 `defaultValue` 变化同步显示。重命名入口接入外层保存回调时复用 D2 的重命名事务结果（失败返回 `false`）。
- **切换列表与删除按钮可访问性/主题**（`SwitchContainerDialog.tsx`）：唯一画布时用外层 `<span title={t("other.keepOneCanvasHint")}>` 包裹原生 `disabled` 删除 `<button>`（disabled 按钮本身不弹 Popconfirm，外层 span 提供 hover 原因提示），按钮尺寸 `minWidth/minHeight:32px`、焦点环清晰、非禁用时 `aria-label` 本地化；确认与取消文案 i18n；列表项长名称 `min-width:0; text-overflow:ellipsis; overflow:hidden` 并加 `title={scene}`。颜色统一 `var(--icon-fill-color)`、`var(--button-hover-bg)`、`var(--dialog-border-color)`、`var(--text-primary-color)` 等主题变量，不写死浅色文本。
- **多画布 antd 浮层与主题 CSS 变量作用域**：多画布 Modal/Popconfirm 的 `getContainer`/`getPopupContainer` 统一挂到 `.excalidraw` 容器内（沿用现有 `getExcalidrawContainer()` 或等效容器获取函数），避免 portal 到 `body` 后 `var(--island-bg-color)` 等只在 `.excalidraw` 下定义的变量解析不到而退回浅色 fallback。
- **菜单空快捷键**：在底层菜单项渲染组件 `src/components/dropdownMenu/DropdownMenuItemContent.tsx` 中统一计算 `const shortcutText = typeof shortcut === "string" ? shortcut.trim() : "";`，仅当 `shortcutText && !device.isMobile` 时渲染快捷键徽标元素并输出 `shortcutText`（`DefaultItems` 继续传值，无需把空串转成假键位），不改 `shortcuts.ts` 空映射、不新增强冲突全局快捷键。测试断言菜单项 label 正常且无空 shortcut DOM。
- **多语言**：
  - 本变更新增 UI key（重命名 `title`/`aria-label` 提示、`other.keepOneCanvasHint`、`lastCanvas`/校验失败补充提示等）只写入 `src/locales/en.json` 和 `src/locales/zh-CN.json`；其它语言不填假翻译，运行时 `t()` 回退 `en.json`（测试断言缺小语种键时返回英文、插值参数被替换）。已存在的 `canvasError.canvasNameEmpty`、`canvasError.canvasRepeat`、`canvasError.canvasNameInvalid`、`other.storageQuotaExceeded` 等键直接复用，不重复造同义键。
  - **严禁重新引入已删除的经典语言键**：`upgrade-simplechat-and-fix-modals` 会从 7 个语言 JSON 删除经典弹窗相关键（包括 `toolBar` 下经典 `ai*` 键、`other` 下经典生成/上传键以及 `chatOpenClassicModal`、`chatOpenClassicModalTitle`）。本变更新增或整理词条、运行语言脚本后，MUST 断言这些已删键（特别是 `chatOpenClassicModal` 与 `chatOpenClassicModalTitle`）未被重新加回，也不得在 UI 或文案中引用它们。
  - 按仓库现有脚本（先读 `scripts/locales-template.js` 与 `scripts/build-locales-coverage.js` 确认读写范围）生成 `scripts/locales-template.json` 与 `src/locales/percentages.json`，仅保留预期 diff，不手填小语种译文。
- **README 与 `plan/` 边界**：
  - `README.md` / `README.en.md` 首行语言切换改为合法文字链接（`[中文文档](./README.md) | [English Document](./README.en.md)`，各自对应语言强调）。
  - Node/Yarn 段改为推荐 Node `20`（LTS）+ Yarn Classic `1.22.22`（corepack 或 `npm i -g yarn@1.22.22`），说明测试统一运行 `yarn test:app`、类型检查直接运行 `yarn test:typecheck`（原生 `tsc`）。本变更只改 README 的语言链接行与环境/测试段落；AI/Chat 功能说明章节由 `upgrade-simplechat-and-fix-modals` 重写，本变更不写入“单击开 Chat / Shift 或面板按钮开经典”之类已废弃的入口描述，也不重复承诺 vendor 同步命令细节。
  - `plan/bugs.md`、`plan/ux-and-style.md`、`plan/roadmap.md`、`plan/toolchain.md`、`plan/README.md` 回写真实落地状态：进度类文件（`bugs.md`、`ux-and-style.md`、`roadmap.md`）**只追加进度记录行，不改写历史日志**；`toolchain.md` 更新 Node/Yarn 约定；如实记录本变更修复的唯一非默认名画布删除误重置、新建调用方预写/双写与重命名非原子、命中阈值反向夹取、中点缓存缺 `elementId` 串线等缺陷；B-02 的 `.env*.local` 运维残留保持 open 不冒称清理，上游/Chat 专属遗留项归属 `upgrade-simplechat-and-fix-modals`。

### D4. 命中阈值单位修正、中点缓存与选中态隔离

文件：`src/element/collision.ts`、`src/element/linearElementEditor.ts`、`src/components/App.tsx`（仅限非键盘选中态段）。

- **命中阈值按屏幕像素除以安全缩放（去掉场景单位固定上下限夹取）**：
  - 导出纯函数 `getHitTestThreshold(zoomValue: number, baseScreenPx?: number): number`：内部读取 `coarse`（`window.matchMedia?.("(pointer: coarse)").matches`，不可用时 false）；`safeZoom = Number.isFinite(zoomValue) && zoomValue > 0 ? zoomValue : 1`；`baseScreenPx` 未传时用 `coarse ? 16 : 12`；返回 `baseScreenPx / safeZoom`（测试可直接传 `baseScreenPx` 或 mock matchMedia 验证 coarse）。
  - `hitTest` 与 `isHittingElementNotConsideringBoundingBox` 使用默认轮廓基准（fine 12 / coarse 16），`isHittingElementBoundingBoxWithoutHittingElement` 传包围盒基准（fine 10 / coarse 16，保留上游 10px 包围盒精度、触控补偿）。正常 zoom=1 桌面下回到上游原始 `12/zoom` 与 `10/zoom`，任意缩放下屏幕半径恒定。
- **中点缓存加 `elementId` 维度**：`linearElementEditor.ts` 的 `editorMidPointsCache` 增加 `elementId: string | null`（初始 null）；`getEditorMidPoints` 缓存命中条件改为 `editorMidPointsCache.elementId === element.id && editorMidPointsCache.version === element.version && editorMidPointsCache.zoom === appState.zoom.value`；`updateEditorMidPointsCache` 写入 `editorMidPointsCache.elementId = element.id`。彻底修复同 `version` 折线切选中串用旧坐标的问题。
- **单选判定与多选清理**：
  - `getEditorMidPoints` 和 `getSegmentMidpointHitCoords` 中 `isSelectedLinear` 同时要求 `appState.selectedLinearElement?.elementId === element.id` 且 `appState.selectedElementIds?.[element.id]` 为 true，且 `Object.values(appState.selectedElementIds || {}).filter(Boolean).length === 1`（纯判定自洽，测试直传部分 state 也不会误判）。
  - 修正 `App.tsx` 非键盘选中态同步（多选 Shift 分支附近若新选集合非单一线性元素则 `selectedLinearElement: null`；`componentDidUpdate` 同步条件改为非单选该线性元素时清空），落实“只在唯一选中时保留线性句柄”的约定。**严格禁止改动 `App.tsx` 的 `onKeyDown`/`onKeyUp` 键盘处理段**（不移动、不重排、不回退其中任何快捷键或 Chat 隔离分支，该段由 `upgrade-simplechat-and-fix-modals` 交付）。
  - `getSegmentMidpointHitCoords` 的优先级（顶点优先返回 null、已悬停中点距离稳定优先、阈值内命中非空中点）与拖拽一次净增一个折点的现有机制不改算法语义，用不依赖像素字宽和渲染次数的纯几何/状态测试锁定；绑定文本布局与线编辑器既有顶点编辑行为保持兼容。

### D5. Node/Yarn 环境约定、原生测试/typecheck 门禁与开源 CI

- **测试与 typecheck 走原生命令（无预加载、无白名单）**：
  - 保持 `package.json` 的 `"test:app": "react-scripts test --passWithNoTests"`（`"test"` 指向 `test:app` 自动继承）与 `"test:typecheck": "tsc"` 不变，不新增 `scripts/` 下的 Jest 启动包装器或 canvas 模块拦截预加载脚本，也不新增 typecheck 错误过滤/白名单脚本或修改 `test:typecheck` 指向包装脚本。
  - `canvas.node` 崩溃与 `@types/d3-dispatch` TS 5 语法错误的前置治理依赖 `upgrade-simplechat-and-fix-modals` 卸载 `mermaid` 与 `react-pdftotext`（本变更 D1 顺序保证在其后实施）。若实施本变更时 `yarn test:typecheck` 或 `yarn test:app` 仍报上述依赖根因错误，说明前置变更未完成，应暂停并先完成前置变更，不得在本变更中重新引入临时绕过脚本。
  - 不向 `package.json.jest` 添加 CRA 白名单外的配置键。
- **Node/Yarn 约定对齐**：
  - `.nvmrc` 改为 `20`，`package.json` `engines.node` 改为 `">=18.18.0"`（`engines.yarn` 保持 `"1.x"`、`packageManager` 保持 `"yarn@1.22.22"`）。CI 统一使用 Node `20.x` + Yarn `1.22.22`。
  - `plan/toolchain.md` 与两份 README 的环境/测试段落同步说明上述版本与原生 `yarn test:app` / `yarn test:typecheck` 命令。
- **GitHub Actions**：
  - `.github/workflows/test.yml`：触发器支持 `pull_request:`、`push:`（`branches: [master, main]`，保留 `tags: ["beta*.*.*"]`）和 `workflow_dispatch:`；加 `permissions: { contents: read }`、`concurrency`（按 workflow+ref 取消旧运行）与 `timeout-minutes: 20`；使用 `actions/checkout@v4`、`actions/setup-node@v4`（Node `20.x`、`cache: "yarn"`）、`npm i -g yarn@1.22.22`、`yarn install --frozen-lockfile`，全量执行 `yarn test:app --watchAll=false`（GitHub 环境自带 `CI=true`）。测试门禁全量强制，不用 `continue-on-error`。
  - `.github/workflows/lint.yml`：保留 `pull_request` 与 `release` 相关触发，把 push branches 覆盖/对齐 `[master, main, release]` 并加 `workflow_dispatch`、最小 `permissions: contents: read` 与 concurrency、`timeout-minutes`；Node 改 `20.x`、checkout/setup-node 升级 v4、Yarn 固定 `1.22.22`；保留全量 `yarn test:code` 和 `yarn test:other`，typecheck 步骤直接调用原生 `yarn test:typecheck`。
  - core 测试与 lint job 不使用任何个人 PAT 或私有 secret；不改 Crowdin `locales-coverage.yml` 的 bot token 流程。

## Risks / Trade-offs

- [与 `upgrade-simplechat-and-fix-modals` 修改同一批文件（`containerLifecycle.ts`、`localStorage.ts`、`App.tsx`、`en.json`/`zh-CN.json`）产生冲突或误回退] → 严格按 D1 在其完成后实施或基于其后代码 rebase；`App.tsx` 限定非键盘选中态段并 diff 核对 `onKeyDown`/`onKeyUp` 零改动；locales 只增本变更新键并校验已删经典键未被加回。
- [localStorage 无真正事务，极端异常（如回滚本身也抛 quota）下尽力回滚仍可能失败] → 快照原始字符串/名单/activeName，回滚步骤逐个 try/catch 尽力恢复并返回明确 `reason`；测试在第 1 次和第 2 次 `setItem` 分别注入异常验证常规配额失败零残留。
- [保留前缀收紧后，用户不能新建以 `simpleexcalidraw-` 或 `simplechat:` 开头的画布名] → 这是防止画布元素键覆盖全局聊天设置/宽度键的必要约束，UI 对 `reserved` 原因给出明确本地化提示；普通名称中间含冒号不受影响。
- [画布重命名只迁移元素键与视口键，旧画布名对应的 IndexedDB 聊天历史库（`simplechat:simpleexcalidraw-chat-<旧名>`）不会自动改名] → 与 `upgrade-simplechat-and-fix-modals` 已声明的历史键边界一致：本变更不做聊天库迁移以免越界删改对话数据；在交付说明与 `plan/` 追加记录中写明旧名称历史库保留在本地、不丢失但不随新名展示，后续如需迁移另立变更处理。
- [删除多张画布时异步文件回收与正在加载的图片状态存在时序差] → 先完成画布名单/元素/视口移除并切换场景，再异步扣除剩余全部画布引用后去重删除文件，单文件失败 `.catch` 记录不中断其余回收、不回滚已完成的删除。
- [命中阈值修正后既有 `linearElementEditor.test.tsx` 在 Node 25 下存在字体度量与 `renderScene` 次数脆弱断言] → 统一在 Node 20 基线复核，逐条区分环境差异与真实回归；新测试断言几何坐标与阈值距离，严禁整文件 `jest -u` 覆盖快照或无理由 `it.skip`。
- [本机默认 Node 25 与约定 Node 20 不一致，离线环境可能无法临时获取 Node 20] → `.nvmrc` 与 CI 固定 Node 20.x；本地优先用已有 Node 20 或临时 Node 20 运行器验证，若确实无法取得 Node 20，相关任务保持未勾选并如实写明待 CI/Node 20 验证的具体命令，绝不假报完成。

## Migration Plan

无服务端迁移，全部为浏览器 localStorage 键校验与事务逻辑增强，既有画布元素/名单/视口存储格式不变：

1. **前置检查与基线确认**：确认 `upgrade-simplechat-and-fix-modals` 已完成（或当前代码已包含其改动）：携带初始元素的新建分支已从 `containerLifecycle` 移除、`AiButton` 已是纯对话入口、已删经典语言键已清理、`mermaid`/`react-pdftotext` 已卸载且原生 `yarn test:app` 与 `yarn test:typecheck` 可运行。记录实施前 `git status --porcelain=v2` 与 diff 文件清单快照（不读 `.env*.local`），确认后续只改任务列出的路径。
2. **纯逻辑与原子事务层先行**：实现并单测碰撞阈值 `getHitTestThreshold`、中点缓存 `elementId` 与单选判定（`App.tsx` 仅改非键盘选中态段）；实现多画布名称保留前缀（`simpleexcalidraw-`、`simplechat:`）与保留键校验、新建空画布与重命名原子事务、`isQuotaExceededError` 与 `localStorage.test.ts`。
3. **生命周期与多画布 UI 接入**：在 `containerLifecycle.ts` 的 `new`/`switch`/`delete`/`rename` 分支接入原子事务、唯一画布删除保护、先 flush 后切换、文件安全回收与带 `requestId` 的完成事件，补齐 `containerLifecycle.test.ts`；改造 `NewContainerDialog.tsx`（去预写、等完成结果、Enter/IME/防重入）、`SwitchContainerDialog.tsx`（唯一禁用提示、i18n、主题/窄屏）、`InputPreview/index.tsx` 与 `DropdownMenuItemContent.tsx`（空 shortcut 不渲染）；按需补充 `en.json`/`zh-CN.json` 本变更词条并运行语言模板/覆盖率脚本，跑英文回退与已删经典键未回流断言。跑多画布全部新测试。
4. **环境、CI 与进度文档**：更新 `.nvmrc`、`package.json` `engines.node`、两份 README 的语言链接与 Node/测试/typecheck 段落、`plan/toolchain.md`；更新 `test.yml` 与 `lint.yml` 触发器、权限、并发与 Node 20/Yarn 1.22.22 门禁（`test:typecheck` 直接跑原生命令）；向 `plan/bugs.md`、`plan/ux-and-style.md`、`plan/roadmap.md` 只追加进度记录并更新 `plan/README.md` 状态。
5. **端到端验证门禁**：在 Node 20 环境运行全量 `yarn test:app --watchAll=false`（本机若无 Node 20 则如实记录待 CI 验证），专项复核 `linearElementEditor.test.tsx`；运行全量 `yarn test:code`、`yarn test:other`、原生 `yarn test:typecheck` 与两份变更的 `openspec validate --strict`。用 `BUILD_PATH` 指向临时目录做生产构建冒烟并在完成后删除自建临时目录（不触碰既有 `build/`）。浏览器走查仅覆盖多画布（新建 Enter/IME、重名/保留名/配额失败保留弹窗与焦点、重命名键盘/Esc/失败回滚、唯一画布禁删与程序拒绝、删除当前/非当前、暗色与 375px 长名称）与线性编辑（单选中点显示、多选/取消选中消失、不同缩放下中点与轮廓命中手感）场景。
6. **回滚方式**：代码按文件/change 粒度回退即可。名称保留前缀只让新建/重命名校验更严格，不影响既有画布加载；新建与重命名事务不引入新 localStorage 键格式，画布元素、名单与视口键结构完全不变，因此回滚不会造成画布数据丢失。回滚时同样不得触碰 `upgrade-simplechat-and-fix-modals` 已交付的 Chat/动画/键盘隔离改动。
