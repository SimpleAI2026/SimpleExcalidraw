# Proposal

> **范围调整说明（2026-12-29，重要）**
>
> 本提案已按用户决策大幅收缩范围，剥离与 `upgrade-simplechat-and-fix-modals` 重叠或已被取消的内容：
>
> - 经典 AI 生成弹窗、Mermaid/PDF prompt 上传已决定下线；画布名 `newWithElements` 变更分支随经典弹窗一并删除。
> - `canvas-ai-chat` 与 `animation-playback` 两份能力、SimpleChat vendor 升级与同步脚本、React 封装（`SimpleChatSidebar`）与懒加载面板（`SimpleChatPanel`）、画布工具（`simpleChatTools`）、全局拆键设置与迁移、Chat/动画键盘隔离、动画弹窗修复，以及 `AiButton` 改为纯对话入口，均由 `upgrade-simplechat-and-fix-modals` 独立交付。
> - 本机 jsdom 加载 `canvas`（`canvas.node` 崩溃）与 `@types/d3-dispatch` 导致的 typecheck 语法错误，根因均由 `upgrade-simplechat-and-fix-modals` 卸载 `mermaid` 与 `react-pdftotext` 根治；本变更不再引入任何 Jest canvas 预加载拦截或 typecheck 错误白名单脚本。
> - 本变更只保留两项独立工作：**多画布原子事务与生命周期/对话框安全**（仅 `new`/`switch`/`delete`/`rename`）与**线性元素中点/命中容差纯逻辑修复**，以及与之直接相关的 Node/Yarn 环境约定、CI workflow 更新、`plan/` 进度追加记录。
> - **实施顺序建议**：本变更当前 0 实施，建议在 `upgrade-simplechat-and-fix-modals` 完成之后实施，或基于其后的代码 rebase 后再执行，避免覆盖其对 `containerLifecycle.ts`、`localStorage.ts`、`App.tsx` 键盘段与 locales 的改动。

## Why

自 `6acb879` 到 `90d246b`（以及后续工作区演进）上线了多画布切换、折线中点折弯等功能，但其中独立的数据安全与几何交互缺陷仍需专门修复（AI 面板、经典生成与动画部分已由 `upgrade-simplechat-and-fix-modals` 承接）：

- **多画布数据安全缺陷**：唯一自定义名称画布在程序调用删除时会被错误重置为默认空画布而丢失名单项；新建画布在调用方与生命周期层重复写存储、缺乏原子回滚，配额不足时留下半提交残留；重命名无条件改写活动画布名且中途失败无回滚；新建/切换对话框存在乐观关闭、重名/保留名提示不清、键盘与输入法（IME）交互不佳、重命名入口不可键盘聚焦、暗色主题与窄屏样式不一致、菜单渲染空快捷键徽标等问题。
- **线性元素中点与命中容差缺陷**：`collision.ts` 对已换算为场景单位的 `12/zoom` 阈值又做 `min(28, max(8, ...))` 固定数值夹取，导致高缩放命中光晕变大、低缩放热区缩小的反向效果；`editorMidPointsCache` 缺少 `elementId` 维度，同 `version` 的两条折线切换单选会串用中点坐标；多选时 `selectedLinearElement` 可能残留导致非单选状态绘制中点手柄。
- **工程与 CI 门禁缺口**：`.nvmrc`（`14`）与 CI Node `22.x` 不一致，README/`plan/toolchain.md` 环境说明过时；CI 未在 `master` push 时运行测试，缺少最小 `permissions`、并发取消与 Yarn 缓存，且需确保 `test:typecheck` 直接运行原生 `tsc`（依赖 `upgrade-simplechat-and-fix-modals` 卸载问题包后根因已消除）。本地 jsdom 崩溃与 `tsc` 语法报错的根因治理属于 `upgrade-simplechat-and-fix-modals` 的边界背景，不在本变更重复建设临时绕过脚本。

## What Changes

- **多画布原子事务、生命周期与对话框安全（`multi-canvas-management`）**
  - 名称校验统一：保留原有保留键与前缀，保留前缀新增 `simpleexcalidraw-` 与 `simplechat:`，保留 `RESERVED_LOCALSTORAGE_KEYS`（含旧键防碰撞别名），避免画布 localStorage 元素键与聊天历史/共享设置键（`simpleexcalidraw-chat-<画布名>` 历史命名空间、`simpleexcalidraw-chat:ai-settings`、`simpleexcalidraw-chat:settings`）或宽度键（`simplechat:sidebar-width`）冲突；统一 `empty`/`reserved`/`duplicate`/`missing`/`lastCanvas`/`quota`/`storage` 失败原因与 `isQuotaExceededError` 判断。
  - 新建与重命名原子事务：`new` 只针对空画布由统一生命周期事务先写空元素键再写名单、失败尽力回滚且不预写、不改 `activeName`；`rename` 读取旧画布自身持久化元素、仅当原 `activeName` 等于旧名时改 `activeName`、最后删旧键、异常全量尽力回滚并迁移视口键。
  - 生命周期安全：先存视口并在 `activeName` 仍为旧名时 `LocalData.flushSave()`；`new`/`switch`/`delete`/`rename` 业务失败返回 `ok:false` 与原因而不 throw（不触发 `location.reload()` 兜底）；删除唯一画布（无论是否默认名）拒绝且完全不改数据，仅名单已损坏为空时恢复默认；删当前落剩余第一项、删非当前保留当前场景与历史；文件按剩余画布引用去重回收并容错；变更完成事件携带 `type`、`activeName`、`ok`、`reason?`、`requestId` 供 UI 准确收尾。
  - 对话框与菜单体验：`NewContainerDialog` 去掉组件内预写存储、等待匹配 `requestId` 的完成结果再收尾、支持 Enter（非输入法 composing）与防重复提交；`SwitchContainerDialog` 唯一画布禁用删除且有原因提示、确认/取消与重命名 aria 文案 i18n；`InputPreview` 改为可聚焦按钮、支持 Enter 提交 / Esc 取消不触发 blur 保存 / `onSave` 返回 `false` 回滚；菜单空 `shortcut` 不渲染徽标；多画布 UI 使用主题 CSS 变量并适配 375px 窄屏。
- **线性元素中点与命中容差纯逻辑（`linear-element-editing`）**
  - `collision.ts` 导出 `getHitTestThreshold(zoomValue, baseScreenPx?)`，按屏幕像素除以有限正数安全缩放计算（轮廓 fine 12 / coarse 16，包围盒 fine 10 / coarse 16），删除场景单位固定上下限反向夹取。
  - `linearElementEditor.ts` 的 `editorMidPointsCache` 增加 `elementId` 并在命中与更新时同步比较/写入；`isSelectedLinear` 同时校验 `selectedElementIds[element.id]` 且有效选中总数为 1；`App.tsx` 仅在非键盘处理段修正多选与 `componentDidUpdate` 的 `selectedLinearElement` 清理（不改动 `App.tsx` 的 `onKeyDown`/`onKeyUp` 键盘处理段，键盘隔离归 `upgrade-simplechat-and-fix-modals`）。
  - 补齐 `collision.test.ts`、`linearMidpoints.test.ts` 纯几何/状态测试，覆盖缩放下屏幕半径恒定、coarse/bbox 基准、非法缩放兜底、缓存不串线、单选/多选/未选中/两点线边界与命中优先级。
- **工程约定、CI 与进度记录**
  - Node/Yarn 约定对齐：`.nvmrc` 改为 `20`、`package.json` `engines.node` 改为 `">=18.18.0"`（保持 `yarn@1.22.22`），更新 `plan/toolchain.md` 与两份 README 的环境/测试段落（测试统一 `yarn test:app`，typecheck 直接运行原生 `yarn test:typecheck`）。
  - CI workflow：`test.yml` 与 `lint.yml` 支持 PR、`master`/`main` push 与手动触发，配置最小权限、并发取消、Node 20.x + Yarn 1.22.22 缓存，运行原生 `yarn test:app`、`yarn test:typecheck` 等门禁，不依赖个人 PAT/secret。
  - 多语言与文档边界：仅为多画布/线性相关新增 UI 词条维护 `en.json` 与 `zh-CN.json` 并更新语言模板/覆盖率脚本产物，补充英文回退测试；README 语言切换链接修正，且明确不得重新引入已删除的经典语言键（如 `chatOpenClassicModal` 等），不写“单击开 Chat / Shift 或面板按钮开经典”等已废弃入口文案；`plan/` 进度只追加记录不改写历史。

## Capabilities

### New Capabilities

- `multi-canvas-management`: 多画布 `new`/`switch`/`delete`/`rename` 的应用内生命周期、原子存储事务与回滚、名称保留前缀与共享设置键防碰撞、配额与单画布保护、视口与文件引用管理、对话框键盘/无障碍/主题/窄屏体验及菜单快捷键展示约束。
- `linear-element-editing`: 多段线单选态与编辑态中点计算/缓存隔离/命中优先级/连续折弯，以及随缩放与粗细指针按屏幕像素稳定换算的元素命中容差契约。

### Modified Capabilities

无。当前 `openspec/specs/` 为空（仅有 `.gitkeep`），上述两项均按新增能力（`## ADDED Requirements`）建立规格基线；Node/Yarn 环境约定与 CI 门禁属于工程约束，在 `design.md` 和 `tasks.md` 中定义。

## Impact

- **代码与配置**：多画布相关 `src/excalidraw-app/app_constants.ts`、`data/localStorage.ts`、`data/containerLifecycle.ts`、`data/LocalData.ts`、`src/components/NewContainerDialog.tsx`、`SwitchContainerDialog.tsx`、`InputPreview/index.tsx`、菜单项底层渲染组件与 `src/components/MultiCanvasDialogs.test.tsx`；线性相关 `src/element/collision.ts`、`src/element/linearElementEditor.ts`、`src/components/App.tsx`（仅限选中态非键盘段）及新增测试 `src/element/collision.test.ts`、`src/element/linearMidpoints.test.ts`。
- **环境、CI 与文档**：`.nvmrc`、`package.json`（`engines.node`，不改 `test:app`/`test:typecheck` 命令本体）、`plan/toolchain.md`、`README.md`、`README.en.md`、`.github/workflows/test.yml`、`.github/workflows/lint.yml`、`src/locales/en.json`、`src/locales/zh-CN.json` 及 `scripts/locales-template.json`、`src/locales/percentages.json` 脚本产物、`plan/` 进度文档（只追加）。
- **依赖与工具链**：不新增运行时 npm 依赖，不修改 `node_modules`；复用现有 `jest-canvas-mock`、`fake-indexeddb`、`@testing-library/react`、`idb-keyval`；`test:app` 保持直接运行 CRA Jest（`canvas` 根因由 `upgrade-simplechat-and-fix-modals` 卸载 `mermaid`/`react-pdftotext` 后消除），`test:typecheck` 保持原生 `tsc`。Node 约定收敛为 20.x（`engines.node >=18.18.0`）、Yarn `1.22.22`，不做 React/CRA/TS 主版本升级。
- **跨变更边界**：不触碰 `SimpleChatSidebar.tsx`、`SimpleChatPanel`、`simpleChatTools.ts`、`chatSettingsBridge.ts`、`AiButton.tsx`、`containerLifecycle.ts` 的 `newWithElements` 删除（由 `upgrade-simplechat-and-fix-modals` 完成，本变更在其结果之上工作）、`src/animate/*`、`AnimateButton.tsx`、`App.tsx` 的 `onKeyDown`/`onKeyUp` 键盘处理段、SimpleChat vendor 文件与上游 `/Volumes/my/github/SimpleChat` 仓库。
- **现有工作区保护**：仓库存在未提交功能改动及权限位变化；实施 MUST 在其上与 `upgrade-simplechat-and-fix-modals` 之后代码的基础上增量修改，不得执行 `git reset`、`git checkout --`、`git stash`、全局权限/换行归一化或批量快照覆盖。
- **安全与隐私**：不读取或提交 `.env*.local`；不引入或打印真实密钥；测试仅使用假数据。
