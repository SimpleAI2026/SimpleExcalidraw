# Proposal

## Why

SimpleChat 上游已推进到 `d17a317`（包版本仍为 `0.2.0`，包含 `929140f` 的全局 AI 配置/设置拆键、external 模式、加载终态修复以及 `d17a317` 的消息时间戳），而 SimpleExcalidraw 已提交 vendor 仍停留在 `784c230`，当前工作区 vendor 更是无任何对应上游提交的中间构建（SHA-256 `e28929cd…`），与类型声明、宿主封装和旧 OpenSpec 提案全面错位。与此同时，“经典生成弹窗”与 Chat ⚙ 形成两套互不兼容的配置入口并带来大量专属死代码；动画弹窗的 Select 在 antd v6 下样式失效、展开态文字变淡、选中项对比度仅约 1.05:1，并存在键盘穿透删改画布、图片丢失、暗色预览反相错误、非绘制节点抢时间槽、时长失真和多代动画复活等已确认缺陷，需要一次升级、清理与系统修复。

## What Changes

- **可追溯引入最新 SimpleChat**

  - 从干净的 SimpleChat `d17a317defdbab192870b123c2e228200243843d` 通过 `build:min --no-copy`（禁止 `--with-env`）同步 `simplechat.min.js`、上游自包含 `simplechat.min.d.ts` 与 `simplechat.manifest.json`；新增本仓库同步/校验脚本 `yarn sync:simplechat`，记录 commit、dirty、SHA-256，补齐 `index.d.ts`、SimpleChat MIT 与 `marked` 完整许可（`LICENSES.txt`）并更新 vendor README。
  - 保留并扩充 JSX `simple-chat` 声明（`settings-storage-key`、`width-storage-key`、`provider` 等）；为 CRA Jest 配置受支持的 `transform` 包装器，仅在测试转换 vendor bundle 时将 `import.meta.env` 替换为 `{}`，使真实 bundle 可直接在契约测试中导入。

- **彻底移除经典生成弹窗并收敛为单一对话入口（BREAKING）**

  - 工具栏/移动端工具栏 AI 按钮保留但只负责打开 SimpleChat，去掉 Shift+点击、普通点击回退和 `simpleexcalidraw:open-ai-modal` 事件；删除面板外层重复标题栏及 `.ai-side-panel__classicBtn`，右侧边缘 Chat 入口保留。
  - 删除 `AiDialog.scss`、`AiButtonAction.tsx`（先把 Chat 工具仍在使用的 `safeParseJson` 迁到 `src/ai/`）、整个 `src/mermaid-to-excalidrawjson/`、`containerLifecycle.ts` 无人调用的 `newWithElements` 分支，以及全部经典专属 i18n 词条和 README 段落；删除仅服务经典弹窗的 `api/README.md` BFF 旧指引。保留多画布、导入导出、配额提示和全局 antd `ConfigProvider` 等共享能力。
  - 卸载 `mermaid` 与 `react-pdftotext` 并用 Yarn Classic 更新 `yarn.lock`/安装树、移除 `src/setupTests.ts` 对应 mock 和 `transformIgnorePatterns` 中的 `pdfjs-dist|react-pdf`。已用 `yarn why` 证实 `canvas@3.2.0` 与 `@types/d3-dispatch@3.0.7` 均只来自这两条依赖链，清理后顺带根治当前 Jest `canvas.node` 启动崩溃和 `tsc` 的 9 条 TS5 语法错误，无需预加载 hack 或错误白名单。
  - `REACT_APP_AI_API`、`REACT_APP_AI_MODEL` 经典环境变量默认值随经典弹窗退役（**BREAKING**）；`jsonrepair`（JSON 修复）与 `antd`（弹窗/表单）保留。

- **AI 对话采用应用内全局 SimpleChat 配置，历史按画布隔离**

  - 使用固定 `settingsStorageKey="simpleexcalidraw-chat"`：AI 设置写 `simpleexcalidraw-chat:ai-settings`，外观（`themeId`/`toolStyle`）写 `simpleexcalidraw-chat:settings`，宽度写全局 `simplechat:sidebar-width`；不与同源其他默认全局 SimpleChat 实例共享配置。`storage-key` 仍为 `simpleexcalidraw-chat-<画布名>`，对应 IndexedDB 历史库按画布隔离。
  - **密钥与提示词契约（BREAKING）**：未勾选“记住 Key”的密钥由上游按 AI 键存页面级内存 Map（同页跨画布/实例共享，刷新即清，不落 localStorage），勾选后才写 localStorage；宿主不再常驻注入 `apiKey`/`apiBaseUrl`/`model`/`systemPrompt`/`theme-id` 覆盖，也不再使用 `sessionStorage` 经典密钥桥接。systemPrompt 首次迁移播种静态画布助手规则后归用户在 ⚙ 编辑并全局共享，实时选区/场景上下文改由模型调用现有读取工具按需获取。用户在 ⚙ 保存的 Key、模型、Base URL、systemPrompt、provider、主题与工具样式立即生效，并享上游同页/跨同源标签同步。
  - 首次挂载前执行一次带版本标记的安全迁移：**仅当**目标全局 AI 键 `simpleexcalidraw-chat:ai-settings` 不存在时，按优先级从旧固定/当前画布 `:settings` 与经典 `simpleexcalidraw_ai_settings` 合成一次非空非密钥字段（Base URL 去 `/chat/completions` 或 `/completions` 后缀）并写入；目标键一旦已存在就绝不改写其中字段（避免把上游清空后省略的键误当待补缺项）。只有上游原生 `rememberKey:true` 记录中的已授权持久化 Key 可保留；清除经典 localStorage 遗留 `secret` 和废弃的 sessionStorage 密钥键，绝不把会话 Key 新写入 localStorage。**已知一次性影响**：仅存在旧 sessionStorage 或经典 localStorage `secret` 中的 Key 不自动转为新会话密钥，升级后需在 Chat ⚙ 重新输入一次。
  - 重构 `SimpleChatSidebar` 直接使用上游 `SimpleChatElement` 类型与公开 API（稀疏三态 `setConfig`、去掉重复属性赋值、`setTools` 对账、清主题覆盖、`sc-settings`/`sc-resize.phase`/`sc-close`、原生 `slot="settings"` 本地化说明、公开 labels 含 `stopping`、features 保留用户配置项并开启新 `messageTime`）。
  - 面板首次打开懒加载（入口 `index.tsx` 不静态 import vendor bundle），首次挂载后常驻保活，关闭仅 `hidden`/`inert` 隐藏；去掉 `key={chatStorageKey}`，切画布原地 `storage-key` 切换历史库。主题采用 auto/user 模式（默认 `bw`/`terminal` 跟随明暗且不持久化，用户选其他主题后清宿主覆盖并跨画布共享）。宽度常量/函数只在懒加载面板内从 vendor 读取，拖拽 `move` 阶段只更新 CSS 变量与 rAF resize，`end` 再落状态；窄屏媒体查询对齐 `SC_NARROW_BREAKPOINT=640px` 并适配 `100dvh`；完善 Esc 分层关闭与焦点归还。
  - 画布工具沿用并加固：补 `insert_elements` 的 `type:"array"` JSON Schema、修正 `withNewIds` 闭包外引用重映射与批内唯一性、保留只追加与防重叠平移；为 Canvas 名称校验补 `simpleexcalidraw-` 与 `simplechat:` 保留前缀，防止画布键覆盖共享 Chat 设置或宽度键。

- **动画 Modal 全面修复（视觉、键盘、渲染、时间轴与生命周期）**

  - 修复时长 Select：去掉永不命中的 antd v5 `.ant-select-selector` 规则，按 antd 6 DOM（`.ant-select`、`.ant-select-content-value`、`.ant-select-open` 等）与 `classNames.popup.root` 专属下拉类编写样式；全局 `ConfigProvider` 的 `colorPrimary`/`colorLink` 改为具体主题色值（亮 `#6965db` / 暗 `#a8a5ff`），`colorPrimaryHover` 用品牌 hover 色，`colorTextPlaceholder` 显式给出高可读值，修复 CSS `var()` 被色板算法当黑色导致的 `#404040` 选中背景；展开态选中文字保持正文色，下拉选中/hover/焦点环在亮暗主题对比清晰；下拉仍挂当前 Excalidraw 容器。
  - 封堵动画弹窗键盘穿透：在 `App.onKeyDown` 与 `App.onKeyUp` 最前拦截来自动画 Modal 及 Select 下拉 portal（含焦点在 `type="search"` 输入、按钮、哨兵 div 上）的事件，防止 Delete/Backspace 删画布元素、方向键移动/改绑定、Space 破坏按钮或清选区、字母数字切工具、Enter 进入文本编辑、Undo/Redo/Alt+R/Help 等穿透，同时不破坏下拉与 Modal 自身的 Escape 分层关闭。
  - 修预览正确性：`exportToSvg` 传入真实 `files`（经现有 `actionManager.app.files`）并传 `exportWithDarkMode: appState.theme === THEME.DARK`；过滤背景 `<rect>`、`mask`、`symbol`、`defs`、`style`、`metadata` 及 `mask/defs/symbol` 内部 path；虚线/点线不覆盖 `stroke-dasharray`（改走淡入），纯填充路径不做无效描边动画，并保留元素/路径原始 `fill-opacity`、`stroke-opacity`/`opacity` 透明度。
  - 重排时间轴与扁平控制器：动画时长预算精确等于所选 `duration`（去掉逐项 `min 100ms` 膨胀和 10% overlap 末尾缩水），循环周期等于所选 `duration`（去掉硬编码 `+1000ms` 尾巴）；删除递归 `childController` 代链，控制器只持有当前一代 `activeAnimations` 与单 timer，`pause`/`play` 幂等且绝不复活已取消动画，支持 `setLoop`（关循环不重导 SVG、当前代播完停住）与正确的 `seek`/`initialPaused`；`cancel` 幂等清理并恢复原始内联样式。
  - 修组件状态与降级体验：让受控 `Modal` 真正经历 `open=true → false` 再走 `destroyOnHidden` 卸载内部 Viewer（恢复关闭过渡、`afterClose`、焦点归还与 `open` 状态复位），`AnimateApp` 在同次挂载内记住 `duration`/`loop` 但每次打开从 0 自动播放且 `paused=false`；外部把画布清空时显式关闭并复位 `open`（后续新增元素不自动重弹），工具栏空态按钮具备真实 `aria-disabled` 透传与禁用视觉。`duration` 变化在已缓存 SVG 上重建时间轴并从头播放，`loop` 切换调用 `setLoop` 不打断当前进度；SVG 设 `width/height:100%` 与画布背景色消除小图不放大和宽图异色横带。无 WAAPI 时展示完整静态 SVG，导出/运行异常显示本地化错误与重试入口而非静默空白。
  - 容器与响应式/文案：使用 `useExcalidrawContainer().container` 替代全局 `document.querySelector`；去掉 `centered` 下冲突的内联 `top` 与 inline/SCSS `!important` 重复规则，按画布/容器紧凑宽度处理 375–640px 换行与 `dvh` 高度；暗色主按钮使用深色文字（对比度 ≥4.5）；弹窗恢复按钮用短文案新增词条 `animateResume`（`Play`/`播放`），补齐 `en`/`zh-CN` 并修正繁中已有动画文案，其他语言走 `en` 回退；清理死 SCSS、未用 `svgRef` 和 `containerLifecycle` 多余 `message`/`t` 依赖。

- **先消解旧 OpenSpec 提案冲突，保护未提交工作区**
  - 实施第一步修订尚未实施（0/52）的 `polish-simplechat-and-recent-ux`：删除/移出其 `ai-diagram-generation`、`canvas-ai-chat`、`animation-playback` 三份 delta 以及 vendor/Chat 封装/面板/经典弹窗/Mermaid/动画重叠任务与设计，去掉多画布任务中的 `newWithElements` 和已被依赖清理根治的 canvas/typecheck 预加载白名单任务；保留其多画布原子事务/弹窗交互与线性元素中点/命中容差等独立工作（以及仍适用的 CI 项），确保两份提案 strict 校验均通过且旧任务不会把已删功能加回来。

## Capabilities

### New Capabilities

- `canvas-ai-chat`: SimpleExcalidraw 内嵌 SimpleChat 的宿主契约，覆盖纯对话入口与经典弹窗退场、最新 vendored 产物可追溯、应用内全局 AI/外观配置与按画布历史隔离、密钥持久化与一次性迁移、公开 API 封装与不被宿主覆盖锁死、懒加载保活与生命周期、画布读取/安全追加工具、主题/标签/设置说明、宽度与窄屏、键盘隔离。
- `animation-playback`: 画布动画预览与回放契约，覆盖空画布守卫、受控弹窗开关/焦点/参数状态、时长 Select 与明暗主题视觉、键盘与画布隔离、图片/暗色 SVG 导出保真、非绘制节点与虚线/透明度保持、精确时长与循环调度、扁平单代播放控制与资源清理、错误/无 WAAPI 降级、响应式布局与本地化文案。

### Modified Capabilities

无。`openspec/specs/` 当前为空（`openspec list --specs` 返回 `No specs found`），以上能力以新增基线声明；旧提案目录中的同名 delta 尚未合入基线，按本变更任务 1.1 先行剥离冲突。

## Impact

- **代码**：`src/components/{AiButton.tsx,SimpleChatSidebar.tsx,ToolButton.tsx,LayerUI.tsx,MobileMenu.tsx,App.tsx}`、新增 `src/components/SimpleChatPanel.tsx`、删除 `src/components/{AiButtonAction.tsx,AiDialog.scss}`；`src/excalidraw-app/{index.tsx,index.scss,app_constants.ts}` 与 `data/{containerLifecycle.ts,localStorage.ts}`；`src/ai/{simpleChatTools.ts}`、新增 `src/ai/{safeParseJson.ts,chatSettingsBridge.ts,chatPanelModel.ts}`（名称可在实施时按既有风格微调）；`src/simple-chat.d.ts`、`src/utils.ts`（如需复用纯判断）；`src/animate/{AnimateApp.tsx,AnimateConfig.tsx,AnimateDialog.scss,Viewer.tsx,animate.ts}`、`src/components/AnimateButton.tsx`；`src/setupTests.ts`、`src/locales/*.json`、`scripts/locales-template.json`、README、`src/vendor/simplechat/*`、`package.json`/`yarn.lock`、`scripts/` 下新增 vendor 同步与 Jest transformer 脚本；删除 `src/mermaid-to-excalidrawjson/` 与 `api/README.md`；修订旧变更 `openspec/changes/polish-simplechat-and-recent-ux/` 规划文件。
- **依赖与工具链**：移除 `mermaid@11.12.2` 与 `react-pdftotext@1.3.4` 及其专属传递依赖（含 `canvas`、`pdfjs-dist`、`react-pdf`、`@types/d3-dispatch` 等），不新增运行时依赖；宿主继续 Yarn Classic `1.22.22`，上游构建在 `/Volumes/my/github/SimpleChat`（Yarn Berry `4.18.0`、Node 满足其 `engines`）通过直接 `node scripts/build-min.mjs --no-copy` 执行，不依赖全局 Yarn 版本，不触碰 `SimpleMind` vendor 或上游 git 提交状态。
- **浏览器存储兼容性**：IndexedDB 历史库名格式 `simplechat:simpleexcalidraw-chat-<画布名>` 不变；新增全局 AI/外观落点分别为 `simpleexcalidraw-chat:ai-settings` 与 `simpleexcalidraw-chat:settings`；旧按画布 `:settings` 记录不删除（供回滚读取，其中旧迁移残留的非主动记忆明文 Key 不复制进新键）；localStorage 全局作用域限于同源同浏览器 profile。
- **测试与验证**：新增 vendor 契约（真实 bundle）、`SimpleChatSidebar`/`SimpleChatPanel`、设置迁移纯函数、`simpleChatTools`、`AiButton` 纯入口、动画时间轴/控制器/Viewer/键盘隔离/Select DOM 与主题 token 测试；运行 `yarn test:typecheck`、定向与全量 `yarn test:app --watchAll=false`、ESLint、定向 Prettier、生产构建冒烟、真实浏览器亮暗 × 桌面/375px/640px/641px 走查，以及两份 OpenSpec change 的 `openspec validate --strict`。
- **工作区与跨仓保护**：当前工作区有大量既有修改和约数百个文件权限位变化，实施只做增量编辑，禁止 `git reset`/`git checkout --`/`git stash`/全仓格式化/权限位归一化/未授权 commit；不修改或提交 `SimpleChat` 与 `SimpleMind` 仓库，不读取或提交 `.env*.local`。
