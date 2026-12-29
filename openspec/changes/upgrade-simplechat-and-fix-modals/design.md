# Design

## Context

本设计对应 `proposal.md` 的动机与范围，以及 `specs/canvas-ai-chat/spec.md`（22 条需求）和 `specs/animation-playback/spec.md`（18 条需求）。动机不在此复述，以下仅列出已实测核实、直接决定技术选型的现状与约束。所有路径未特别说明时均相对 `/Volumes/my/github/SimpleExcalidraw`。

### 工作区与旧提案现状

- 当前工作区已有大量用户未提交修改与文件权限位变化（`100644 → 100755`）。实施只允许增量编辑目标文件，禁止 `git reset`/`git checkout --`/`git stash`/全仓权限或换行归一化/全仓格式化/未授权 `git add`、`git commit`。
- `openspec/specs/` 为空（`openspec list --specs` 为 `No specs found`）。唯一在途旧变更 `polish-simplechat-and-recent-ux` 任务勾选为 `0/52`，规划时基于上游 `70b13e2` + 未提交 `decouple-chat-settings-key` 的中间产物（SHA-256 `e28929cd…f1`）。它要求保留并打磨经典弹窗、经典与 Chat 双向同步配置，并把固定命名空间的全部设置写到 `${ns}:settings`——这三点均与用户本次决定和最新上游代码冲突；它还包含多画布原子事务、线性元素中点/命中容差等独立工作。
- 用户已通过结构化问题明确三项决策：① 全局配置采用**应用内全局 AI+外观**（固定 `settings-storage-key`），历史按画布隔离；② 工具栏 AI 按钮**保留为纯对话入口**；③ 旧变更**剥离冲突范围、保留独立项**。

### SimpleChat 版本、构建与公开契约（已核实）

- 相邻仓库 `/Volumes/my/github/SimpleChat` 当前 `main` HEAD 为干净提交 **`d17a317defdbab192870b123c2e228200243843d`**（`feat: 增加时间`，2026-12-28 20:17 +0800），包版本仍为 `0.2.0`（版本号无法区分新旧，必须靠 commit + SHA-256）。其 `dist/` 由该干净提交构建：
  - `simplechat.min.js`：252,599 B，SHA-256 `3548667c132df650638c6c1bd9cde09e0f08dd3ccdbd457b150851a3c2114da6`；
  - `simplechat.min.d.ts`：20,306 B（651 行自包含声明），SHA-256 `d399d035a8da4c7968942443840060f19eeb2687f6f6c8660fe215f5f287dbc9`；
  - `simplechat.manifest.json`：`sourceCommit` 与上述 commit 一致，`sha256` 和 `files` 哈希与实测字节一致；manifest **不含 `dirty` 字段**。
- 本仓库 vendor 两套旧状态都不等于 `d17a317`：git `HEAD`（`90d246b`）内 bundle 对应上游 `784c230`（146,050 B）；未提交工作区 bundle 是 `70b13e2` + 后来并入 `929140f` 的临时改动（210,255 B，`e28929cd…`），缺真正的默认全局 AI 键、`messageTime`、自包含 d.ts 等。相对 HEAD 上游共前进 5 个提交（`59929e4`、`70b13e2`、`27e7310` 纯权限位、`929140f`、`d17a317`）。
- `build:min` 现由 `SimpleChat/scripts/build-min.mjs` 直接生成 `simplechat.min.js`、自包含 `simplechat.min.d.ts` 和 `simplechat.manifest.json` 三件套。默认（不加 `--with-env`）强制 `__SIMPLECHAT_ENV_DEFAULTS__ = {}`、不读 `.env`/shell OpenAI 配置。裸 `yarn build:min` 会自动覆盖 `../SimpleMind/src/vendor/simplechat` 和本仓库 vendor 并覆盖 README；`--no-copy` 只写上游 `dist/`；`--copy-to` 会写固定模板 README。上游 `packageManager` 为 `yarn@4.18.0`，而本仓库 shell 默认 `yarn` 是 Classic `1.22.22`；`build-min.mjs` 只用 Node 与包内 JS API/一次 `git rev-parse`，因此宿主同步脚本直接以 `process.execPath` 执行 `node scripts/build-min.mjs --no-copy` 最稳妥，不依赖全局 Yarn 版本，也不触发任何双仓复制。
- 最新元素契约（`packages/element/src/SimpleChatElement.ts`、`publicTypes.ts`、`core/src/settings.ts`）：
  - 12 个 `observedAttributes`（已对照上游 `SimpleChatElement.ts:197` 与运行时核实，原规划误把运行时导出数 13 写在属性上）：`api-base-url, model, provider, storage-key, settings-storage-key, position, layout, open, system-prompt, theme-id, theme-css, width-storage-key`。`backend` 不在其中（仅首次连接读一次，宿主不使用 external 模式）。
  - `setConfig` 支持键：`apiBaseUrl, apiKey, model, systemPrompt, provider, temperature, maxTokens, headers, maxMessages, maxToolRounds`。`undefined` 不动；`null` 删除 `hostOverrides[key]`；`""` 对 `apiKey`/`systemPrompt` 强制空、对 `apiBaseUrl`/`model` 清除覆盖回退。每次 `setConfig` 末尾都执行 `engine.updateConfig(resolveConfig())`，且 `resolveConfig()` 实时读 localStorage；再写 `el.apiKey`/`el.systemPrompt` setter 会重复更新覆盖。非空 `api-base-url`/`model`/`system-prompt` 属性也是宿主覆盖源。
  - 优先级：`hostOverrides`/`attribute` 覆盖 > 页面内存会话 Key（仅 `apiKey`）> 持久化 AI 设置（Key 要求 `rememberKey:true`）> env 默认（vendor 产物中为空 `{}`）> 内置默认（Model `zai-org/GLM-5.3-Flash`）。
  - 持久化拆键（BREAKING）：未传 `settings-storage-key` 时 AI 落 `simplechat:global-ai-settings`、外观落 `${storage-key}:settings`；显式非空 `settings-storage-key="ns"` 时 **AI 落 `${ns}:ai-settings`、外观落 `${ns}:settings`**，且绝不回读全局 `simplechat:global-ai-settings`。宽度在未传 `width-storage-key` 时始终用 `simplechat:sidebar-width`（`widthStorageKeyValue()` 只读自身属性，不受 `settings-storage-key` 影响）。`storage-key` 只决定 IndexedDB 库 `simplechat:${storageKey}`。
  - 未勾记住 Key（`rememberKey:false`）写入模块级 `sessionAiKeys` Map，按完整 AI 存储键索引：同页同命名空间跨实例、`storage-key` 切换、组件卸载重挂均共享，刷新即清空，不落任何 storage。勾选记住则写 localStorage 并清会话 Map。原生 `saveSettings()` 只在 `keyDirty || rememberDirty` 时改会话 Key，因此用户在密码框未动时保存 Model/主题不会弄丢已有会话 Key。
  - 同步：实例在 ⚙ 原生保存后调用内部 `notifyLocalAiSaved(aiKey)` 通知同页订阅同一 AI 键的其他实例更新引擎；模块级引用计数挂一个 `window` `storage` 监听处理跨同源标签更新（清本地临时会话 Key 后重读；表单 dirty 时不重填表单）。宿主自己直接 `localStorage.setItem` **不会**触发同页其它实例更新；调本实例 `setConfig` 会让本实例重读。本应用单面板保活场景由组件原生保存覆盖所有实例同步需求。
  - 上游 `loadPersistedAiSettings` 只在目标键 `getItem(...) === null` 时迁移一次，且保存函数只把非空 trim 字符串写进 JSON（用户清空 `apiBaseUrl`/`systemPrompt` 后字段被省略但目标键已存在）。因此**目标键非 null 时绝不能用“字段缺失就回填”策略**，否则会把用户主动清空的字段填回来。
  - 原生设置保存落点与事件：`settingsEl` 对 `input` 和 `change` 调 `markSettingsDirtyFromEvent`；保存按钮为 `[data-act="settings-save"]`；头部齿轮为 `[data-act="settings"]`；保存时写 AI 键与外观 `themeId`/`toolStyle` 并派发 `sc-settings`（`bubbles:true, composed:true`，detail 为 `{ apiBaseUrl, model, systemPrompt, rememberKey, themeId, toolStyle, provider }`，**不含 `apiKey`**）。全部 9 个 `sc-*` 事件 detail 均不含 `apiKey` 且错误信息脱敏。
  - `setTools(tools)` 托管工具对账：更新同名工具 handler/description/parameters、注销本次移除的托管工具，`storage-key` 切换后自动恢复；`HostTool` 要求 `description: string` 与 `parameters: object` 必填。
  - `setLabels(partial, { replace: true })` 清空覆盖后按 `DEFAULT_LABELS` 13 键写入（含新增 `stopping`），不重建引擎、不清草稿；`setFeatures(partial, { replace: true })` 同理。`DEFAULT_FEATURES` 含 `messageTime: true`、`systemPromptField: true`、`toolStyleEditor: true` 等。`setTheme("", { persist: false })` 会清空 `_themeId` 并在 `suppressAttrSync` 保护下移除 `theme-id` 属性、回退到持久化主题。`applyThemeCss(css)` 的非空 `_apiThemeCss` 优先级高于 `theme-css` attribute；传 `""` 清掉 API 层覆盖。
  - `switchStorageKey(next)` 在 `storage-key` 变化时停止旧 engine 当前回合、abort UI 状态并用新历史库重建 engine，但保留同一 `settings-storage-key` 下的设置与会话 Key、恢复工具注册。因此**关闭再开面板（实例保活）能保留流式回复；切画布会按上游语义停止旧画布当前回合**，规格已明确区分两者。
  - 上游原生插槽为 `<slot name="header-actions">`、`<slot name="settings">` 等 5 个；`setHostSettingsSlot` 会把节点物理 move 到 shadow 容器，React 管理的 JSX 必须走原生 `<slot>` 留在 light DOM。上游对 `.sc-root` 容器的 `keydown`/`keyup`/`keypress` 做 `stopPropagation`（不 `preventDefault`），带 `data-sc-allow-keys` 的祖先除外（宿主默认不加该标记）。Escape 在 shadow root **捕获阶段**处理：灯箱/设置抽屉/非固定会话抽屉打开时 `preventDefault + stopPropagation` 并只关内部层；都没有打开时放行冒泡。
  - `fillSettingsForm` 的密码框初值只取会话 Map / `rememberKey:true` 的 stored Key / env，**故意不回填宿主 `setConfig` 的 Key**；而 `apiBaseUrl`/`model`/`systemPrompt` 初值取生效 `cfg.*`（含宿主覆盖）。这解释了旧桥接的歧义：长期用宿主 `apiKey` 覆盖播种一个不在会话 Map 里的 Key，用户保存无关字段时释放覆盖会丢 Key。因此本设计彻底取消长期宿主 Key 桥接。
  - 导出面：上游 `.d.ts` 导出 `SimpleChatElement`、`SimpleChatLabels`、`SimpleChatFeatures`、`SimpleChatElementProps`、`SendMessageOptions`、`SendMessageResult` 及 `External*` 类型等；运行时导出恰为 13 个具名符号（`DEFAULT_MODEL`、`SC_NARROW_BREAKPOINT`、`SC_WIDTH_DEFAULT/MAX/MIN/STORAGE_KEY`、`SimpleChatElement`、`clampSidebarWidth`、`getTheme`、`getThemeCss`、`listThemes`、`loadSidebarWidth`、`saveSidebarWidth`）。`SetConfigInput`、`ScSettingsDetail`、`GLOBAL_AI_SETTINGS_KEY` 等**未从入口导出**，宿主用 `Parameters<SimpleChatElement["setConfig"]>[0]` 推导或本地声明，绝不手工追加到生成的 `.d.ts`（否则破坏其 SHA-256 与 manifest 一致性）。已用项目 TypeScript 4.9.4 解析上游 d.ts，0 语法诊断，且 `tsconfig.json` 有 `skipLibCheck: true`。
  - 已实测 CRA Jest 陷阱：bundle 内保留 `import.meta.env?.VITE_*`，经 CRA `babel-preset-react-app` 转成 CJS 后仍含 `import.meta.env`，直接 import 会抛 `Cannot use 'import.meta' outside a module`；webpack 5 生产构建则由 `ImportMetaPlugin` 安全替换并由上游 `try/catch` 兜底。另读 `node_modules/react-scripts/scripts/utils/createJestConfig.js` 确认 `supportedKeys` **包含 `transform`**，且对象类型 override 用 `Object.assign` 与默认 `transform` 合并且 CSS/file 转换默认项保留——可用干净的自定义 transformer 包装器解决，无需 mock 掉真实 bundle。

### 经典弹窗、依赖与测试底座现状（已核实）

- 经典弹窗本体在 `src/components/AiButton.tsx`（849 行）：一个组件同时渲染工具栏按钮（`:785-797`）、主 `Modal.AiModal`（`:798-814`）和应用确认 `Modal.AiApplyModal`（`:815-844`），内部含 `open`、`api/secret/model` 设置、Mermaid 复杂生成、扩写、`.md/.txt/.csv/.pdf` 上传、`replace/insert/newCanvas` 三模式与 `window` 的 `simpleexcalidraw:open-ai-modal` 监听（`:202-224`）。它不进 `appState.openDialog`、无 action/快捷键。普通点击发 `simpleexcalidraw:open-chat`（未设 `cancelable`），外层 `try/catch` 回退是伪回退；Shift+点击 `setOpen(true)`。
- 挂载点：桌面 `src/components/LayerUI.tsx:379`（在 `!viewModeEnabled` 内）与移动 `src/components/MobileMenu.tsx:117` 互斥渲染 `<AIButton>`；`LayerUI` 和 `MobileMenu` 本就紧邻渲染 `<AnimateButton />`。面板外层 `.ai-side-panel__bar`（`src/excalidraw-app/index.tsx:1023-1041`）含经典按钮 `.ai-side-panel__classicBtn`，派发 `open-ai-modal`；桌面 viewMode 下 `AIButton` 不挂载，此时点该经典按钮静默无反应。
- `AiButtonAction.tsx` 真实外部消费方只有两个：`simpleChatTools.ts:8-10` 依赖 `AI_SECRET_SESSION_KEY` 和 `safeParseJson`；其余 `loadAISettings`/`saveAISettings`/`requestCompletions`/`requestTextCompletions`/三个 prompt builder 只被 `AiButton.tsx` 使用。`src/mermaid-to-excalidrawjson/` 整目录仅被 `AiButton.tsx` import；`containerLifecycle.ts` 的 `newWithElements`（`:40-44,327-355`）仅被经典“新建画布”调用，且该分支是死掉的二次裸写 localStorage，文件顶部 `message`/`t` import 也只服务这一分支。
- **测试/类型检查根因已精确锁定**：
  - `yarn why canvas`：`canvas@3.2.0` 唯一来源为 `react-pdftotext#react-pdf#pdfjs-dist`（`pdfjs-dist@4.8.69` optionalDependencies `canvas`）。jsdom `utils.js:150-158` 只在 `require.resolve("canvas")` 成功后才 `require("canvas")`——包存在但缺 `canvas.node` 时抛出未捕获异常；包彻底卸载后 `require.resolve` 走 catch，`Canvas=null`，jsdom 回落浏览器 canvas 并由 `jest-canvas-mock` 接管。当前本机 Node `v25.8.0` 实测 `src/math.test.ts` 0 用例执行即崩。
  - `yarn why @types/d3-dispatch`：`@types/d3-dispatch@3.0.7` 唯一来源为 `mermaid#@types#d3`。当前 `tsc --noEmit --pretty false` 退出码 2，全部 9 条错误都是该文件 91–94 行的 TS5 `const` 泛型语法解析错误（TS1139/TS1005/TS1109/TS1011/TS1128），无业务 TS 错误。
  - 因此卸载 `react-pdftotext` 和 `mermaid` 并正常 `yarn install` 后，`canvas` 与 `@types/d3-dispatch` 都会从安装树消失，不需要旧提案的 `jest-canvas-preload.js` 或 `typecheck-baseline.js` 白名单。
- 语言文件实测：`en.json` 与 `zh-CN.json` 键集合一致，`toolBar` 有 10 个 `ai*` 键（`aiAssistant` 保留，其余 9 个经典专属），`other` 有 27 个经典 `ai*` 键；其余 5 个语言文件各含 10 个 `toolBar.ai*` 和 18 个 `other.ai*`（缺 `aiPromptTruncated`/`aiFileTooLarge` 及后加的一批键）。`other` 中混有不能删的 `animateDuration/animateLoop/animateReplay/animatePlay/animateTitle/animatePause/animateEmptyDisabled` 和 `deleteCanvasConfirm/storageQuotaExceeded`，以及保留的 `chatToggleLabel/chatPanelTitle`。`scripts/locales-template.json` 含 9 个经典 `other.ai*` 键。`scripts/locales-template.js` 使用相对 cwd 的错误路径且给缺键填 `"{defaultValue}"`，不能运行；`scripts/build-locales-coverage.js` 已核实只重写 `src/locales/percentages.json`。i18n 回退规则（`src/i18n.ts:88-97`）在键不存在时回退 `en`，但对字面量 `"{defaultValue}"` 非空字符串不回退、会原样显示。

### 动画弹窗根因与实测数值（已核实）

- 栈：`package.json` 使用 `antd@6.0.0`。Select 真实 DOM 根为 `.ant-select`，选中值在 `.ant-select-content-value`，输入框 `.ant-select-input` 的 `type="search"`，箭头 `.ant-select-suffix`；**不存在** `.ant-select-selector` 或 `.ant-select-selection-item`。`AnimateDialog.scss:67-78` 两条规则因此永不命中；下拉通过 `getPopupContainer` portal 到 `.excalidraw` 下，是 `.AnimateModalRoot` 的兄弟节点而非后代。antd v6 非废弃下拉作用域 API 为 `classNames={{ popup: { root: "..." } }}`（`node_modules/antd/es/select/index.d.ts:38-49`，`popupClassName` 已标 deprecated）。选项选中类为 `.ant-select-item-option-selected`，普通项基于 `.ant-select-item`。
- 颜色根因（用 `getDesignToken` 实跑验证）：
  1. `src/excalidraw-app/index.tsx:892-893` 把 `colorPrimary`/`colorLink` 设为 `"var(--color-primary, #6965db)"` 字符串，`@ant-design/fast-color` 无法解析 `var()` 而按 `#000` 生成色板：浅色 `colorPrimaryBg = #404040`（深色 `#0e0e0e`），选中项文字为正文色，浅色下“10s”文字/背景对比度仅 **1.048:1**；hover 边框 `colorPrimaryHover` 变 `#0d0d0d`/`#0e0e0e`，focus `controlOutline` 近乎透明。
  2. antd v6 内置 `.ant-select-open .ant-select-content-value { color: colorTextPlaceholder }`，而 `colorTextPlaceholder` 默认是 25% alpha（浅 `rgba(0,0,0,0.25)` / 暗 `rgba(255,255,255,0.25)`），在 `#fff`/`#121212` 上对比度仅 **1.84:1 / 2.22:1**。
  3. 内层 `input[type="search"]` 被全局 `.excalidraw input:focus-visible` 加上 box-shadow，形成内外双焦点框。
  - 用修正后的具体色值实跑得到安全数值（已纳入 D11）：选中背景/文字 `#f3f0ff`+`#3d3d3d`（**9.68:1**）和 `#40405b`+`#b8b8b8`（**5.04:1**）；悬停背景 `#eceafd`+`#3d3d3d`（**9.18:1**）和 `#33324d`+`#b8b8b8`（**6.21:1**）；备选 `--color-primary-light` 暗色 `#4f4d6f` 对比度只有 4.04:1，**已否决用作选中背景**。主按钮：亮白字在 `#6965db`/`#5b57d1` 上 **4.68/5.63:1**，暗 `#121212` 深字在 `#a8a5ff`/`#b2aeff` 上 **8.47/9.27:1**；现状暗色主按钮未设 `color`，白字在 `#a8a5ff` 上只有 **2.21:1**。
- 其他已确认动画缺陷（均在源码核实链路）：
  - **键盘穿透删改画布**：`handleKeyboardGlobally={true}` 使 `App.onKeyDown`/`onKeyUp` 挂在 `document`；提前 return 只豁免 `<simple-chat>`（非 Esc）与 `isWritableElement`（只认 `type=text|number` 的 input/textarea/br/wysiwyg）。Select 输入是 `type=search`、按钮/Switch/焦点哨兵 div 均非 writable。后果：`Delete/Backspace` 触发 `actionDeleteSelected`；方向键 keydown 移动元素、`onKeyUp`（`:2252-2260` 无输入框判断）改箭头绑定；`Space` `preventDefault` 破坏按钮空格点击并设抓手光标、松手清选中；数字/字母切工具；`Enter` 进入文本编辑；`Ctrl/Cmd+Z/D/A/S`、`?`（Help 在 z-index 10 被压在动画 Modal z-index 1000 下）、`Alt+R`（切 viewMode 卸载工具栏导致弹窗消失）。Escape 本身由 OptionList / rc-dialog 正确 `stopPropagation`，不会误伤画布。
  - **导出缺图与暗色错误**：`Viewer.tsx:66-73` 给 `exportToSvg` 第 3 参传 `null`，`renderElement.ts:1201-1257` 无 `files[fileId]` 直接跳过图片；未传 `exportWithDarkMode`，而画布暗色是 CSS `filter` 反色（`styles.scss:71-78`），`viewBackgroundColor` 默认仍为 `#ffffff`（暗色 `exportWithDarkMode:true` 时 `export.ts:121-123` 给 SVG 加 `THEME_FILTER` 并处理图片反色，`export.test.ts:53-65` 有现成契约）。
  - **非绘制节点混入队列与透明度破坏**：`exportToSvg` 在顶层插入背景 `<rect>`（`export.ts:155-163`）；每个 `line/arrow` 在 `:1169` 无条件 append `<mask>`（无绑定文字时也是空 `<mask>`）。`animate.ts:5-8` 只排除 `defs/style/metadata`，导致背景 rect 先隐再淡入并吃掉首段时间、每个空 mask 白占一个槽位净推进 0.9×d、箭头 `<g>` 的 mask 延迟一拍淡入压暗箭头。图片 `<symbol>` 被 `root.prepend`（`renderElement.ts:1218`），补 `files` 后若不跳过 `<symbol>` 也会成为独立淡入槽。`animate.ts:67` 强行写 `strokeDasharray = length` 覆盖 rough 虚线 `stroke-dasharray`（虚线变长实线滑动且 cancel 不恢复）；对所有 path 做 dash 动画包括 `stroke="none"` 的纯填充 path；`fillOpacity` 动画终点写死 `1` 覆盖 `fill-opacity` 属性使半透明元素变不透明。
  - **时长失真**：逐项 `Math.max(duration,100)`、10% overlap（净推进 `0.9*d`）加固定 `totalDuration = currentDelay + 1000`：10 个等权元素选 5s 在 4.5s 画完却 5.5s 才循环；200 个小指标元素选 5s 被 min-100ms 撑成 18s 绘制、19s 周期。
  - **多代复活与闭包累积**：`childController` 递归链（`:121-201`）让根控制器永远持有第 0 代已 cancel 数组并指向全部后代。循环 ≥1 轮后 `pause()` 对已 idle 的旧 `Animation` 调 `.pause()` 会按 WAAPI 规范把它们从 idle 唤醒，随后 `play()` 把全历史代一起播放，旧代 `fill:"forwards"` 与新代抢写相同属性；`seek` 在已有 `childController` 后完全失效。关闭卸载的 `cancel()` 目前能递归清理定时器，这点保留语义不回归。
  - **挂载条件破坏 Modal 生命周期与状态**：`AnimateButton.tsx:44` `{open && !isEmpty && <AnimateApp open={open} .../>}` 使 `Modal` 从生到死 `open` 恒为 true，`destroyOnHidden` 形同虚设、无关闭过渡/`afterClose`/焦点归还，`duration/loop` 每次重开清零；画布删空时组件直接卸载但 `open` state 仍为 true，撤销恢复后弹窗自动重开。修改 `duration`/`loop` 都走同一主 effect（`Viewer.tsx:109`）重跑 `exportToSvg` 并清零进度；暂停中改参数停在 `t=0`（全部 `opacity:0`/`dashoffset=length`）显示纯空板。
  - **预览视口与降级**：`exportToSvg` 给 svg 固定像素 `width/height` 属性，Viewer 只设 `maxWidth:100%; height:100%; objectFit:contain`（`object-fit` 对内联 SVG 视口映射无效且未设 CSS `width`），小图不放大、宽图上下露出 `island-bg-color` 横带；`svgRef` 未使用。`browserslist` 允许 `safari >= 12`，不支持 WAAPI 时 `animateSvg` 在 `el.animate` 处抛错且此前已把子节点 `opacity` 设为 0，`Viewer` 的 `catch` 在生产静默吞掉 → 永久空白。导出异常同样静默。
  - **容器/响应式/样式冲突/无障碍**：`AnimateApp.tsx:18-23` 与 `AnimateConfig.tsx:15-20` 用全局 `document.querySelector(".excalidraw") || document.body`（页面存在多个 `.excalidraw` 如原生 Modal 容器时可能挂错；fallback body 丢失全部 `.excalidraw` 变量）。Modal `centered` 叠加内联 `top:20/8` 向下偏移；`animateModalStyles` inline 与 SCSS `!important` 重复互搏；SCSS `.ant-modal-footer` 因 `footer={null}` 是死代码；窗口 `<500` 断点与 Excalidraw 容器移动断点及侧栏挤压场景不一致；`ToolButton` props 无 `aria-disabled` 且 icon `onClick` 类型写 `() => void`（运行时在 `ToolButton.tsx:65` 传了 event），`AnimateButton` 传的 `"disabled"` class 在 SCSS 无任何规则。i18n：弹窗恢复按钮复用工具栏长文案 `animatePlay`（`Play Animation`/`播放动画`）；`zh-TW`/`zh-HK` 的 `animateTitle`/`animatePause`/`animateEmptyDisabled` 是英文未译值。

### 现有可复用上下文与工具链事实

- `useExcalidrawContainer()`（`App.tsx:329`）返回 `{ container: HTMLDivElement | null, id: string | null }`；`useExcalidrawActionManager()` 返回 `ActionManager`，其 `app` 类型为 `AppClassProperties`（含 `files: BinaryFiles`，`src/types.ts:429`）。因此 `AnimateApp`/`Viewer` 无需新增 context 或从 `index.tsx` 层层穿 prop 即可拿到当前容器与最新 `app.files`（`App` 更新文件时创建新对象并触发渲染）。
- 项目无 `@testing-library/user-event`、无 Playwright/Cypress 配置；可用 `@testing-library/react` 的 `fireEvent` 与 `src/tests/test-utils.ts`。jsdom 16 不实现 `Element.prototype.animate` 和 `path.getTotalLength()`，相关测试必须显式 mock 并断言调用/状态，避免“异常被吞、组件还在”式假绿。
- `src/random.ts` 的 `randomId()` 在测试环境返回自增 `id0/id1...`，生产用 `nanoid()`；但单测若直接 mock `randomId` 为常量仍需有界重试 + 确定性后缀分配器保证不死循环。

## Goals / Non-Goals

**Goals:**

- 将 vendored SimpleChat 升级到干净上游 `d17a317`（或实施时经用户确认的更新干净 commit），做到 JS、d.ts、manifest、`dirty`、SHA-256、许可与类型声明同源可校验，并通过可重复的同步脚本安全更新。
- 彻底移除经典生成弹窗及其专属 UI、事件、请求、Mermaid/PDF 能力、样式、词条、`newWithElements` 分支与两个专属 npm 依赖；工具栏 AI 成为纯 Chat 入口，同时根治 `canvas.node` 和 `@types/d3-dispatch` 两个环境级故障。
- 让 SimpleChat 配置在应用内全局共享（固定命名空间下 AI 与外观均跨画布共享），历史按画布隔离；Chat ⚙ 成为唯一且真实生效的配置界面，Key 的“页面内存 vs 勾选落盘”语义清晰并支持同页/跨标签同步，systemPrompt 全局可编辑。
- 保证 React 封装、懒加载保活面板、宽度与窄屏、auto/user 主题、公开 labels/features、原生设置插槽、键盘/Esc 分层和画布工具安全与新 bundle 契约一致。
- 系统修复动画 Modal 的 Select/主题可读性、键盘穿透、图片/暗色/虚线/透明度/非绘制节点渲染、精确时长与循环调度、多代控制器状态、受控开关与焦点、竞态清理、静态/错误降级、响应式和本地化。
- 在任何业务代码修改前先消解旧 OpenSpec 提案冲突，保持其多画布与线性编辑等独立工作可继续单独实施；本变更自身具备可运行的单测、契约测试、typecheck、lint、构建与浏览器验收路径。

**Non-Goals:**

- 不启用 SimpleChat `backend="external"` 模式（该模式下 `setTools`/`stop` 为 no-op、不建 engine、设置抽屉隐藏，与现有本地画布工具模型不兼容）；也不修改上游 SimpleChat 源码、README、`AGENTS.md` 或 git 提交/归档状态。
- 不采用上游 `simplechat:global-ai-settings` 同源跨应用共享方案；不做跨 origin、跨浏览器 profile 或跨普通网页/扩展协议的配置同步。
- 不让 Chrome 内置 Nano（`chrome-ai`）支持画布工具——上游明确不支持工具调用；保留 provider 选择并在设置说明与 README 写清“画布生成/改图工具需 OpenAI 兼容云端 provider”。
- 不实现 BFF 服务端、`proxyUrl`（上游未实现）或改写通用代理文档；直接删除只面向旧经典弹窗的 `api/README.md`（`api/` 下仅此一个文件，删文件后清理空目录）。SimpleChat 用户如需代理可在 Base URL 填不含 `/chat/completions` 的代理基础地址并填非空 Key。
- 不做画布重命名时 IndexedDB 聊天库改名迁移（沿用现有 `storage-key = simpleexcalidraw-chat-<画布名>` 保证未重命名画布历史零迁移；重命名导致旧名称历史库成为只读孤儿库的问题列入 Risks，留给多画布生命周期统一管理）；不清理用户旧历史 IndexedDB 库。
- 不重写旧提案的多画布原子存储事务、删除保护、中点缓存与命中容差算法（只在本变更删除 `newWithElements` 和加共享键保留前缀，并同步修订旧提案避免冲突）；不调整 CI workflow、`.nvmrc` 或升级 React/CRA/TS/Yarn 主版本（旧提案保留这些独立范围时自行适配本变更后的依赖树）。
- 不在宿主用私有 Shadow DOM 选择器改写上游设置抽屉内部硬编码中文标签或主题包中文名（公开 `labels` 覆盖的 13 项、宿主插槽说明、README 均本地化，剩余上游内部文案如实列为上游后续项）；不在动画弹窗新增进度条 UI（控制器 `seek` 仍正确实现并测试）。
- 不读取/修改/提交 `.env*.local`，不清理工作区既有权限位，不覆盖仓库已有 `build/` 产物，不为追求快照绿执行全量 `jest -u`。

## Decisions

### D1. 实施顺序与旧 OpenSpec 提案裁剪边界

**顺序铁律**：先完成旧提案规划文件裁剪并通过两份 `openspec validate --strict`，再开始任何业务代码修改。原因是旧提案 `tasks.md` 包含“实现经典弹窗同步”“保留 `AiButtonAction`”“写 `${ns}:settings` AI 字段”等任务，任何人在两份冲突提案并存时先跑旧任务都会返工或把删掉的逻辑加回来。

旧变更目录 `openspec/changes/polish-simplechat-and-recent-ux/` 的具体裁剪（由实施任务按此表落地，不在本次 propose 阶段改动旧目录）：

| 旧提案内容 | 处理 | 新归属 / 理由 |
| --- | --- | --- |
| `specs/ai-diagram-generation/spec.md` | **删除整个文件与目录** | 经典生成器整体下线，不应产生 `ai-diagram-generation` 主规格基线；本变更也不建该能力 delta（避免主规格为空时 REMOVED 校验失败）。 |
| `specs/canvas-ai-chat/spec.md` | **从旧变更删除** | 由本变更同名新基线 `specs/canvas-ai-chat/spec.md` 完整拥有（含纯对话入口、最新 vendor、全局拆键、迁移、工具安全、保活、宽度/窄屏/Esc）。 |
| `specs/animation-playback/spec.md` | **从旧变更删除** | 由本变更同名新基线 `specs/animation-playback/spec.md` 拥有并覆盖旧提案中循环/暂停/视觉目标。 |
| `specs/multi-canvas-management/spec.md` 与 `specs/linear-element-editing/spec.md` | **保留在旧变更** | 属于用户确认保留的独立能力。仅修改多画布 spec 中引用 `newWithElements` 或 Chat `:settings` 旧共享键的语句/场景，使其只覆盖 `new`/`switch`/`delete`/`rename` 及新的键前缀保留规则。 |
| 旧 `tasks.md` 第 2 组（vendor 同步）、第 4 组（`AiButtonAction`/旧 bridge）、第 5 组（工具/上下文快照）、第 6 组（`SimpleChatSidebar` 封装）、第 7 组（`SimpleChatPanel`）、第 10 组（经典弹窗）、第 11 组（Mermaid）、第 12 组（动画） | **从旧任务删除或标记移出并删净可执行条目**（推荐直接删除这些 checkbox 行，重排/保留连续编号） | 全部由本变更 tasks 统一拥有或随经典功能取消；避免两份 tasks 同时改同一文件互相覆盖。旧第 5 组仍适用于 Chat 的 `withNewIds`/schema/工具测试项已并入本变更 tasks。 |
| 旧 `tasks.md` 第 8、9 组（多画布存储/生命周期/对话框） | **保留，但删除所有 `newWithElements` 分支/双写/回执与 `AiButton` 相关子句**，同步删测试中的 `newWithElements` 断言 | `newWithElements` 随本变更从 `containerLifecycle` 删除；旧多画布事务只针对 `new`/`rename`/`delete`/`switch`。第 8.1 的前缀保留与本变更一致（幂等兼容，重复断言可合并到各自测试文件不冲突）。 |
| 旧 `tasks.md` 1.2（canvas 预加载）与 1.3（typecheck 白名单脚本） | **删除这两个任务** | 本变更卸载 `react-pdftotext` 和 `mermaid` 后根因消失，`yarn test:app` 与纯 `tsc` 直接运行。 |
| 旧 `tasks.md` 1.1（工作区保护）、1.4（Node/Yarn 文档）、第 3 组（碰撞/中点纯逻辑，含 `App.tsx` 选中态非键盘段）、第 13.1（CI workflow）、13.4（`plan/` 进度追加） | **保留并更新文字依赖** | CI 任务中的 `test:typecheck` 直接指原生 `tsc`（不再引用白名单脚本）；`plan/` 只追加记录不改历史。`App.tsx` 编辑边界写清：旧任务不动键盘处理段（键盘段由本变更改），若后跑需基于本变更后的 `App.tsx` rebase 上下文。 |
| 旧 `tasks.md` 13.2 / 13.3 / 14.x 与 `Workflow follow-up` | **保留可独立执行部分并清理交叉引用** | 删除 README 中“单击开 Chat/Shift 或面板按钮开经典”等旧文案要求与“经典生成器在窄屏之上”验收项；13.2 增加“不得重新引入已删除经典语言键”；14.5 验收矩阵删掉经典弹窗与旧 Chat 条款、保留多画布/线性/CI 项；所有 `openspec validate` 目标名称正确。 |
| 旧 `proposal.md`、`design.md` | **同步重写 Why/What Changes/Capabilities/Impact 与删除对应 Decisions/风险/迁移步骤**，文件顶部加范围调整说明 | `Capabilities.New Capabilities` 只列 `multi-canvas-management` 与 `linear-element-editing`；`design.md` 删除 D2–D9、D11 中经典/Mermaid 段、D12，保留并修正 D1/D10（去 `newWithElements`）/D11（多画布 UI 部分）/D13/D14，去掉对已删决策和文件的悬空引用；任务交叉编号引用同步更新。 |
| 旧文件格式化与严格校验 | 仅对触及的旧 OpenSpec markdown/目录运行定向 Prettier，再运行 `openspec validate polish-simplechat-and-recent-ux --strict` 和 `openspec validate upgrade-simplechat-and-fix-modals --strict` | 两份都退出码 0 才允许进入代码任务；这样无论先实施/先归档哪一份，都不会产生同名冲突 spec 或重复交付任务。 |

**备选否决**：直接删除整个旧变更（会丢失用户选择保留的多画布原子事务与线性编辑规划）；两份原样并存只在文档里写“以新为准”（`openspec archive` 旧 change 时仍会把冲突 delta 合入主 specs）。

### D2. Vendor 同步、来源清单、类型与许可方案

新增 `scripts/sync-simplechat-vendor.mjs`（ESM；package.json 无 `"type":"module"`，`.mjs` 明确 ESM）和 `package.json` script `"sync:simplechat": "node scripts/sync-simplechat-vendor.mjs"`。脚本采用“纯函数导出 + CLI 入口守卫”结构（`import.meta.url === pathToFileURL(path.resolve(process.argv[1] || "")).href` 时才执行 CLI），便于 Jest 测试其纯合并/哈希/README 替换逻辑而不触发真实同步。

**CLI 模式与参数**：

- 默认无参数等价于 `--source <repoRoot>/../SimpleChat`（默认路径相对脚本所在仓库根 `path.resolve(__dirname, "..", "..", "SimpleChat")` 推导，不依赖调用者 cwd）。
- `--source <dir>`：
  1. 校验 `<dir>/scripts/build-min.mjs` 与 `<dir>/package.json` 存在；读取上游 `package.json.engines.node` 并用当前 Node 版本做 semver 范围判断（本仓库无 semver 直接依赖时可用简单规则解析 `^20.19.0 || >=22.12.0`，或复用 `node_modules/semver` 若已在依赖树可 `require.resolve`——实施时优先使用已安装的 `semver`，失败再内置最小检查），不满足则报错退出且不写 vendor。
  2. 用 `git -C <dir> rev-parse HEAD` 取完整 commit；用 `git -C <dir> status --porcelain -- packages scripts package.json yarn.lock tsconfig.json` 判断上游构建相关文件是否 dirty（`dist/` 和 `packages/element/src/styles.ts` 单独处理：`build-min` 会生成 `styles.ts`，所以 dirty 检查在构建前做，且把 `packages/element/src/styles.ts` 排除在预检查路径外；构建后用 `git diff --exit-code -- packages/element/src/styles.ts` 验证生成文件未产生非预期源码漂移，有 diff 则在 manifest `dirty` 中如实标记或提示——默认干净上游已验证无 diff）。
  3. 若预检查 `dirty === true` 且未传 `--allow-dirty`：打印脏文件列表并**中止**，不执行构建、不改 vendor（绝不自动 git commit/stash）。
  4. 执行 `execFileSync(process.execPath, ["scripts/build-min.mjs", "--no-copy"], { cwd: sourceDir, stdio: "inherit", env: { ...process.env } })`；参数中**绝不出现** `--with-env`。直接调用 node 规避全局 Yarn 1 与上游 Yarn 4 差异，也不会触碰 SimpleMind 或上游 README。
  5. 从 `<dir>/dist/` 读取三件套并进入统一校验写入流程；`dirty` 字段用预检查 `dirty || 构建后生成源文件 diff` 计算。
- `--dist <上游 dist 目录>`：不重新构建，直接读取该目录的 `simplechat.min.js`、`simplechat.min.d.ts`、`simplechat.manifest.json`。校验上游 manifest 的 `sha256`（对应 js）与 `files`（两个文件名各自哈希）和真实字节一致、`sourceCommit` 为 40 位 hex。`dirty` 通过 `git -C <distDir> rev-parse --show-toplevel` 找到所在仓库后用同上 `git status --porcelain` 计算；若 `<distDir>` 不在 git 仓库内，必须显式传 `--allow-dirty` 且记录 `dirty: true`（拒绝把不明来源伪标干净）。同样可用 `--allow-dirty` 放行有 dirty 的仓库。
- `--help`：打印用法与两种模式说明并退出码 0，不写任何文件。互斥传 `--source` 与 `--dist` 时直接报错退出码非 0。
- 通用可选参数：
  - `--target <vendorDir>`：覆盖写入目标目录（默认 `<repoRoot>/src/vendor/simplechat`）。专供自动化测试指向 `node_modules/.cache/` 下的临时 fixture 目录而不碰真实 vendor（CRA Jest `roots` 固定为 `<rootDir>/src`，因此测试文件放 `src/vendor/simplechat/syncSimplechatVendor.test.ts`，用 `child_process.execFileSync(process.execPath, [scriptPath, ...])` 以子进程跑脚本 CLI）。
  - `--license-source <dir>`：指定读取 `LICENSE` 和 `node_modules/marked/LICENSE.md` 的上游仓库根目录。`--source` 模式默认用 `--source` 目录；`--dist` 模式默认用 `git -C <distDir> rev-parse --show-toplevel` 推导的根目录，推导不到时回退 `<repoRoot>/../SimpleChat`（测试 fixture 显式传真实上游根）；任一许可文件缺失则报错中止、绝不写残缺许可。
- dirty 检查具体实现：`git status --porcelain` 列出文件后在 JS 里过滤掉 `packages/element/src/styles.ts`（该文件是构建时由 CSS 生成的产物，构建前 dirty 忽略它；`dist/` 本来 gitignored 不出现），避免 shell 特殊排除语法跨平台差异。

**统一校验与原子写入顺序**：

1. 先全部在内存/临时缓冲完成校验，再写目标文件，避免半套 vendor：
   - 校验上游 manifest 中 `sha256` 与 `files["simplechat.min.js"]` 等于实际 JS 字节 SHA-256，`files["simplechat.min.d.ts"]` 等于实际 d.ts 字节 SHA-256。
   - 校验构建路径参数固定为 `--no-copy` 且无 `--with-env`；并在契约测试中通过运行时行为确认 vendor bundle 默认未内联构建机本地 `.env` Key（无 localStorage/env 时不凭空获得测试环境假 Key）。
   - 校验 d.ts 为自包含：不含 `@simplechat/`、不含相对 `packages/` import（上游构建脚本已保证，脚本做二次防线）。
2. 写入 `<target>`（默认 `src/vendor/simplechat/`）：
   - `simplechat.min.js`：字节原样复制（绝不 prettier/手改）。
   - `simplechat.min.d.ts`：字节原样复制上游生成文件（**绝不手工追加类型**，保证 manifest `files` 哈希持续有效）。
   - `simplechat.manifest.json`：在上游 manifest 对象基础上扩展两个字段后写 2 空格 JSON：`dirty: boolean`（由上述 git 检查得出）、`sourceRepo: "SimpleAI2026/SimpleChat"`；保留上游原有 `name, version, sourceCommit, sha256, files` 不动，文件名与上游一致（不再另造 `manifest.json` 双清单）。
   - `index.d.ts`：固定内容 `export * from "./simplechat.min.js";\n`（bundle 无 default export，不写 `export default`）。若 `<target>` 存在 `index.js`，用静态文本解析提取其 re-export 名单与 min.js 导出的 13 个符号做集合一致断言（不通过 Node 直接 `import()` 仓库内 `.js`——package type 为 commonjs 会把 ESM 当 CJS 解析失败；真实运行时导出命名空间由 Jest 契约测试验证）；fixture target 无 `index.js` 时不强制要求创建它（只保证写 `index.d.ts`）。
   - `LICENSES.txt`：从 `--license-source` 解析出的上游仓库根读取 `LICENSE` 全文与 `node_modules/marked/LICENSE.md` 全文拼接（加来源分隔标题，正文逐字保留，含 SimpleChat `Copyright (c) 2026 SimpleAI2026`、marked MIT 版权及后半部分 John Gruber 许可条款）。
   - `README.md`（幂等 provenance 区块规则）：若 `<target>/README.md` **两个标记都不存在**，在现有手写内容末尾追加 `\n\n<!-- BEGIN SC-PROVENANCE -->\n<生成内容>\n<!-- END SC-PROVENANCE -->\n`（首次运行自动初始化，不丢手写段）；若**两标记都按正确顺序各出现一次**，只替换两标记之间的内容；若**只出现一个、顺序颠倒或重复出现**，在写任何 vendor 文件之前直接报错退出（先完成 README 规则预校验再统一落盘）。生成内容含 commit、version、dirty、JS/d.ts SHA-256 和本仓库 `yarn sync:simplechat` 命令。
3. 临时文件策略：写入同目录 `.tmp-<name>-<pid>` 后逐个 `renameSync` 覆盖，全部预先校验通过再开始替换。

**类型对齐（不改生成的 d.ts）**：

- `src/components/SimpleChatSidebar.tsx` 顶部：
  ```ts
  import type {
    SimpleChatElement,
    SimpleChatLabels,
    SimpleChatFeatures,
  } from "../vendor/simplechat/simplechat.min.js";
  type SetConfigInput = Parameters<SimpleChatElement["setConfig"]>[0];
  type HostToolInput = Parameters<SimpleChatElement["setTools"]>[0];
  export type SimpleChatTool = HostToolInput[number];
  export type SimpleChatConfig = Partial<SetConfigInput>;
  ```
  `SimpleChatTool` 自动要求 `description`/`parameters` 必填；`SimpleChatConfig` 自动继承上游可空三态类型与全部 10 个允许键。`ScSettingsDetail` 本地声明为 `{ apiBaseUrl: string; model: string; systemPrompt: string; rememberKey: boolean; themeId: string; toolStyle: Record<string, string>; provider: string }`（与上游 `SimpleChatElement.ts:3227` 一致）。
- `src/simple-chat.d.ts` 保留全局 `declare global { namespace JSX { interface IntrinsicElements { "simple-chat": React.DetailedHTMLProps<...> } } }`（上游只声明了 `HTMLElementTagNameMap`，不含 React 18 `jsx:react-jsx` 所需的 JSX IntrinsicElements）。在现有属性上增加 `"settings-storage-key"?: string`、`"width-storage-key"?: string`、`provider?: string`、`backend?: string`（注释说明 `backend` 仅首次连接读取，宿主不用），保留 `open/layout/position/storage-key/api-base-url/model/theme-id/theme-css/system-prompt/style`。

**备选否决**：使用上游默认 `yarn build:min`（污染 SimpleMind 和 README）；用上游 `--with-env`（把本机 Key 打进公开 vendor，安全红线）；手写维护 177 行 d.ts（已漏字段并继续漂移）；手改 `.d.ts` 导出内部类型（哈希不一致）；在 Jest 里 mock 掉 vendor bundle 充当契约测试（测不到真实拆键与 API）。

### D3. Jest 支持真实 vendor bundle 的最小 transform 配置

采用 CRA 官方允许的 `package.json.jest.transform` 对象合并机制：

1. 新增 `scripts/jest-babel-transform.js`（CommonJS，符合项目 lint/Node 约定）：
   - `const baseTransformer = require("react-scripts/config/jest/babelTransform.js");`（直接复用 CRA 当前 `babel-preset-react-app` 与 JSX runtime 配置，不自己复制 babel 配置）。
   - 辅助函数 `normalizeSource(src, filename)`：把路径分隔符统一为 `/`；仅当 `filename` 以 `/src/vendor/simplechat/simplechat.min.js` 结尾时，执行 `src.replace(/\bimport\.meta\.env\b/g, "({})")`（上游共 6 处 `import.meta.env?.VITE_*`，替换后变为 `({})?.VITE_*`，合法且结果 undefined，落回 env 默认 `{}`）。其他文件源码一字不动。
   - 导出对象包含 `process(sourceText, sourcePath, ...rest)`（转换 `sourceText` 后委托 `baseTransformer.process`）与存在的 `processAsync`（同理委托）、`getCacheKey(sourceText, sourcePath, ...rest)`（对 vendor 文件先把替换后源码传给底层 `getCacheKey`，再拼固定盐 `":simplechat-import-meta-v1"`）及 `canInstrument`（如底层有则透传绑定）。
2. `package.json` 的 `jest` 字段只增加：
   ```json
   "transform": {
     "^.+\\.(js|jsx|mjs|cjs|ts|tsx)$": "<rootDir>/scripts/jest-babel-transform.js"
   }
   ```
   CRA `createJestConfig.js` 会把该键 merge 到默认 transform 表，默认 `^.+\\.css$` 和 file transform 继续生效。不使用 `moduleNameMapper` 把 bundle 映射成假模块。
3. 同次依赖清理把 `jest.transformIgnorePatterns` 中的 `pdfjs-dist|react-pdf` 删掉（保留 `roughjs|points-on-curve|path-data-parser|points-on-path|browser-fs-access` 原正则），并从 `src/setupTests.ts` 删除 `jest.mock("react-pdftotext", ...)` 与 `jest.mock("mermaid", ...)` 两块（保留 `fake-indexeddb/auto`、`jest-canvas-mock`、`nanoid` 等其余初始化）。

**验证点**：`simplechat.contract.test.ts` 直接 `import * as sc from "./simplechat.min.js"` 成功，且普通 `.tsx` 测试仍按 JSX runtime 编译；`simplechat.min.js` 在磁盘上的 SHA-256 与 manifest 完全一致。

### D4. 经典弹窗退场与共享代码去耦边界

**保留并瘦身 `src/components/AiButton.tsx`（不另改文件名）**：保留文件名与命名导出 `AIButton`，使 `LayerUI.tsx`、`MobileMenu.tsx` 现有 `<AIButton title={t("toolBar.aiAssistant")} />` 继续工作，减少调用链改动。瘦身后仅约 40 行：

- 导出 `AIButtonProps`（只保留 `title?: string; className?: string` 或兼容保留现有可选 props 中被外部传入的 `title`；`LayerUI`/`MobileMenu` 只传 `title`）。
- 渲染 `<ToolButton type="icon" data-testid="toolbar-ai" title={title ?? t("toolBar.aiAssistant")} aria-label={...} icon={AIIcon} onClick={handleClick} />`（`AIIcon` 保留在 `src/components/icons.tsx` 继续使用）。
- `handleClick` 只做：
  ```ts
  window.dispatchEvent(
    new CustomEvent("simpleexcalidraw:open-chat", {
      cancelable: true,
      detail: { focus: true },
    }),
  );
  ```
  不看 `shiftKey`、不持有 `open` state、不 import antd/Modal/上传/Mermaid/`AiButtonAction`、不写 localStorage/sessionStorage、不监听 `open-ai-modal`、不伪造无监听器时的经典回退。应用内宿主 `ExcalidrawWrapper` 始终挂载并在 effect 中监听 `open-chat`。
- 宿主 `src/excalidraw-app/index.tsx` 的 `onOpenChat(event)`：若 `event.defaultPrevented` 直接 return；否则 `event.preventDefault()` 并调用统一 `openChatPanel()`（`setHasOpenedChat(true)` + `setChatOpen(true)`，宽度初始化由懒面板负责）。边缘 Chat 按钮也直接调用同一个 `openChatPanel()`，行为一致。事件监听 effect 用 ref 保存 `openChatPanel` 避免每次宽度变化反复解绑重绑。

**删除与迁移清单**（严格按依赖顺序：先把仍被使用的符号迁走并切换所有消费方，最后删除文件与依赖）：

| 对象 | 处理 | 备注与验证 |
| --- | --- | --- |
| `safeParseJson`（`AiButtonAction.tsx:134-166`） | **原样迁入新文件 `src/ai/safeParseJson.ts` 并命名导出** | 保留 `jsonrepair` 全串 → 围栏 →`{...}`→`[...]` 的容错顺序与 `null` 失败返回、纯解析不执行代码；`src/ai/simpleChatTools.ts` 改为从 `./safeParseJson` 导入。`jsonrepair` 依赖保留。 |
| `src/components/AiButtonAction.tsx` | **删除整个文件** | `loadAISettings`、`saveAISettings`、`AISettings`、`AI_SECRET_SESSION_KEY`、请求/URL/prompt builder 全无人再用（迁移模块直接定义旧 storage 字符串常量用于一次性清理，不 import 已删文件）。 |
| `src/components/AiDialog.scss` | **删除整个文件** | 唯一 importer 是 `AiButton.tsx:14`，瘦身后移除；`.excalidraw` 下其他弹窗不引用这些类。 |
| `src/mermaid-to-excalidrawjson/` | **删除整个目录** | 已 grep 核实无其他运行时或包入口引用；不从 `src/packages/excalidraw` 导出。 |
| `containerLifecycle.ts` 的 `newWithElements` | **删除 union 分支（`:40-44`）与处理块（`:327-355`），并删除因此不再使用的 `import { message } from "antd"` 和 `import { t } from "../../i18n"`** | 保留 `new`/`switch`/`delete`/`rename`、视口保存、文件 GC、`requestContainerChange` 现有签名（本变更不强行叠加旧提案未实施的 `requestId` 协议）；`ExcalidrawElement` 类型在文件其他函数仍用故保留。同步更新旧提案多画布任务（见 D1）。 |
| `package.json` 依赖 `mermaid@11.12.2`、`react-pdftotext@1.3.4` | **用 Yarn Classic `1.22.22` 执行 `yarn remove mermaid react-pdftotext`**（离线环境追加 `--offline` 走本地缓存），随后运行 `yarn install --frozen-lockfile` 验证 lockfile 自洽 | 保持 lockfile v1；验证 `node -e` 读 `yarn.lock` 首行仍为 `# yarn lockfile v1`，`yarn why canvas` 与 `yarn why @types/d3-dispatch` 均找不到包；`mermaid` 的 `@types/d3*` 及 `react-pdftotext` 链上的 `react-pdf`/`pdfjs-dist`/`canvas` 若没有其他根依赖引用一并消失（以 `yarn why` 实测为准，不盲写删除列表）。 |
| `REACT_APP_AI_API`、`REACT_APP_AI_MODEL` | 随 `AiButtonAction.tsx` 删除代码引用并从 README 环境变量段移除 | **不读取、不编辑任何 `.env*.local` 文件**；在 README 明确这两变量不再使用。 |
| `api/README.md` 与 `api/` 空目录 | **删除文件并移除空目录** | 该文件整篇是经典弹窗 `REACT_APP_AI_SECRET`/`/api/ai-proxy` 指引，且对应唯一文案 `other.aiProxyHint` 本就是未渲染死文案；同步删除 `README.md`/`README.en.md` 指向 `./api/README.md` 的链接。 |
| `src/excalidraw-app/data/localStorage.ts` 名称保留前缀 | `validateContainerName` 的保留前缀条件新增 `name.startsWith("simpleexcalidraw-")` 和 `name.startsWith("simplechat:")` | 阻止画布名（直接作为 localStorage 元素键）撞 `simpleexcalidraw-chat:ai-settings`、`simpleexcalidraw-chat:settings` 或 `simplechat:sidebar-width`、`simplechat:global-ai-settings`；普通名称中间含冒号（如 `a:simplechat`）不拦。`RESERVED_LOCALSTORAGE_KEYS` 中旧 `simpleexcalidraw_ai_settings`/`simpleexcalidraw_ai_secret_session` 两项**保留作迁移前与回滚期的碰撞保护**（避免迁移尚未运行时新画布覆盖遗留设置），不算弹窗逻辑残留。 |

**i18n 清理精确名单**：

- `toolBar`：只删 `aiExpand, aiAPI, aiAPIKey, aiModel, aiPrompt, aiSubmit, aiSimpleFlow, aiComplexFlow, aiPromptPlaceholder` 9 键；保留 `aiAssistant` 并把 `en` 改为 `"AI Assistant"`、`zh-CN` 改为 `"AI 助手"`。其余语言若 `aiAssistant` 值为 `"{defaultValue}"` 或非中文占位，zh-TW/zh-HK 设 `"AI 助手"`，其他语言缺正常翻译时设 `"AI Assistant"`，确保任何语言都不显示 `"{defaultValue}"`。
- `other`：删除以下 27 个经典键（在每种语言 JSON 中按“存在才删”处理，所以 18 键的小语种只删其存在的子集）：`aiUploadHint, aiPromptTruncated, aiFileTooLarge, aiUpdateSceneFailed, aiRequestFailed, aiInvalidParams, aiParseSuccess, aiPdfParseSuccess, aiPdfParseFailed, aiFileSupportError, aiParseError, aiModelPlaceholder, aiEmptyResult, aiCancelled, aiReplaceConfirm, aiApplyModeTitle, aiModeReplace, aiModeInsert, aiModeNewCanvas, aiMermaidInvalid, aiSecretSessionWarning, aiProxyHint, aiModalTitle, aiExpandSuccess, aiSettingsToggle, aiSettingsRequired, aiCancelRequest`；再删 `chatOpenClassicModal` 和 `chatOpenClassicModalTitle`。严格保留夹在其中的 7 个 `animate*` 键、`deleteCanvasConfirm`、`storageQuotaExceeded` 以及 `chatToggleLabel`、`chatPanelTitle`。
- `scripts/locales-template.json`：删除其 `other` 下存在的 9 个经典键（`aiModelPlaceholder, aiEmptyResult, aiCancelled, aiReplaceConfirm, aiApplyModeTitle, aiModeReplace, aiModeInsert, aiModeNewCanvas, aiMermaidInvalid`）；不运行 `locales-template.js`。JSON 修改用一次性 Node 脚本或精确编辑保持 2 空格缩进与末尾换行，改完运行 `node scripts/build-locales-coverage.js` 只更新 `percentages.json`（核对其 diff 仅为覆盖率数字）。

### D5. 全局命名空间、作用域矩阵与存储冲突防护

用户选定“应用内全局 AI+外观”。采用固定显式 `settings-storage-key` 而不是上游默认同源键：

| 用途 | React / attribute 配置 | 实际物理键 / 库名 | 作用域与生命周期 |
| --- | --- | --- | --- | --- | --- |
| 聊天历史库命名空间 | `storageKey = \`simpleexcalidraw-chat-${containerName |  | "default"}\``→`storage-key` | IndexedDB 数据库 `simplechat:simpleexcalidraw-chat-<画布名>`（内部 store `threads`/`messages` 不变） | 按画布名隔离；沿用现有键格式，已有画布 IndexedDB 历史**零迁移保留**。切换画布只改 `storage-key` attribute，组件不 remount。 |
| 设置命名空间 | `settingsStorageKey = "simpleexcalidraw-chat"`（常量 `CHAT_SETTINGS_KEY`）→ `settings-storage-key` | 见下面两行拆键 | 固定非空、所有画布一致、永不随 `containerName` 或主题模式变化。显式非空命名空间使上游**完全不读** `simplechat:global-ai-settings`，不与其他嵌入 SimpleChat 的应用串配置。 |
| AI 持久化设置 | 上游内部按规则计算 | localStorage **`simpleexcalidraw-chat:ai-settings`**（JSON：`provider, apiBaseUrl, model, systemPrompt, rememberKey`，仅 `rememberKey:true` 时含 `apiKey`） | 同源同浏览器 profile 内跨本应用所有画布共享；同页实例由 `notifyLocalAiSaved` 同步，跨同源标签持久化由 `storage` 事件同步。 |
| 外观持久化设置 | 同上（固定 `settings-storage-key` 使外观命名空间也等于 `simpleexcalidraw-chat`） | localStorage **`simpleexcalidraw-chat:settings`**（`themeId`、`toolStyle`，上游 `saveAppearanceSettingsPatch` 保留该对象其他已有字段） | 跨本应用所有画布共享的主题包与工具卡片样式；与 AI 键物理分离，改外观不会碰 AI Key/模型。 |
| 未记住的 API Key | 用户在 ⚙ 不勾 `rememberKey` 保存 | 上游模块级内存 Map `sessionAiKeys`，键名为 `"simpleexcalidraw-chat:ai-settings"` | **仅在当前页面 JS 生命周期**跨画布/跨实例共享；刷新页面、关闭标签或浏览器后消失；绝不写 localStorage、`sessionStorage` 或 HTML attribute。 |
| 面板宽度 | 不传 `widthStorageKey`（无 `width-storage-key` 属性） | localStorage **`simplechat:sidebar-width`**（整数 px 字符串） | 跨画布全局共享；组件 `applyPanelWidth` 默认键与宿主调 `loadSidebarWidth()` 默认键完全一致。 |
| 主题 auto/user 模式标记 | 宿主自管非敏感键 | localStorage `simpleexcalidraw_chat_theme_mode`（`"auto"` 或 `"user"`，缺省 `auto`） | 全局跨画布；值以 `simpleexcalidraw_` 开头已被现有保留前缀拦截。 |
| 迁移版本标记 | 宿主自管非敏感键 | localStorage `simpleexcalidraw_chat_settings_migration_v3 = "1"` | 全局只迁移一次；使用 `v3` 避免与旧分支实验性 `v1/v2` 标记冲突。 |

**备选否决**：

- 不传 `settings-storage-key`（上游默认路线 A）：AI 会写 `simplechat:global-ai-settings`，与同源 SimpleMind/其他 SimpleChat demo 串模型和 Key；且外观 `:settings` 会按 `${storage-key}` 随画布拆散，违背用户选定的“应用内全局 AI+外观”。
- 固定 `settings-storage-key` 却仍把 `storage-key` 换成固定值：会让所有画布共用 IndexedDB 聊天历史，违背历史按画布隔离，明确不做。

### D6. 让 Chat ⚙ 成为唯一权威配置：静态种子 systemPrompt + 工具按需上下文

**核心决策**：宿主稳态不再通过 `setConfig` 或 HTML 属性覆盖 `apiBaseUrl`、`apiKey`、`model`、`provider`、`systemPrompt`。传给 `<SimpleChatSidebar config={...}>` 的稳态 `config` 是模块级常量 `{ temperature: 0.6 }`（`temperature` 不在设置抽屉字段中，不会制造“可编辑但被覆盖”的假控件）。封装在渲染 `<simple-chat>` 时**不写** `api-base-url`、`model`、`system-prompt` 属性（删掉现有 `SimpleChatSidebar.tsx:269-270` 的 `?? ""` attribute），也不写 `theme-id` 属性（主题统一走 `setTheme` effect）。

**为什么移除动态 `autoChatSystemPrompt` 而不是继续覆盖 systemPrompt**：

- 只要宿主传非空 `systemPrompt` 进 `setConfig`，它就是最高优先级 `hostOverrides.systemPrompt`：用户在 ⚙ 里保存的 `systemPrompt` 存进 `:ai-settings` 却永远不生效；更糟的是 `fillSettingsForm` 会把宿主合成的长上下文预填进 systemPrompt 文本框，用户改个模型保存就会把旧选区摘要一起持久化进全局 prompt。这与“SimpleChat 配置是全局的、由用户配置生效”直接矛盾。
- 原动态 `autoChatSystemPrompt`（`index.tsx:788-825`）依赖数组只有 `[excalidrawAPI, containerName, langCode]`，用户在画布上改选区/增删元素时提示词不刷新，本来就是过期快照。继续修补它需要 pointer/keyup/focus 多个监听和定时器，复杂且仍会覆盖用户 systemPrompt。

**替代机制**：

1. **全局静态 systemPrompt 种子**：`src/ai/chatPrompt.ts` 导出 `DEFAULT_CHAT_SYSTEM_PROMPT`（中文静态规则即可，但语言指令写语言无关规则：“默认使用用户提问所用的语言回复，除非用户指定其他语言”）：
   - 角色：SimpleExcalidraw 画布 AI 助手；
   - 上下文：画布当前名称、语言、选区与场景状态**按需调用工具获取**——回答选区问题或改图前先调 `get_selection`（选区）或 `get_scene_summary`（全画布概况、画布名与首选输出语言），不要臆测未读取的画布状态；
   - 修改约束：只用 `insert_elements` 追加自包含元素，绝不声称或尝试整页替换/清空画布；
   - 输出格式：传给 `insert_elements` 的 `elements` 是合法 Excalidraw 元素对象数组（含 `type, x, y` 等），回复简洁；
   - provider 边界：若当前模型环境不支持工具调用（如浏览器内置端侧模型），如实告知用户画布工具需切换 OpenAI 兼容云端模型。
   - 它**不包含任何具体画布名、语言码或选区 ID**，因此作为全局 systemPrompt 在所有画布共享完全合理。用户在 ⚙ 修改或清空后由上游存入全局 `:ai-settings`，宿主永不改写（迁移种子只在目标键为 null 且候选也无 `systemPrompt` 时写入一次）。
2. **删除 `buildAutoChatSystemPrompt`**（`simpleChatTools.ts:288-320`）与 `index.tsx` 的 `autoChatSystemPrompt` memo：全仓无其他消费方，删掉减少死代码与误导注释。`DEFAULT_CHAT_SYSTEM_PROMPT` 移到 `chatPrompt.ts` 后，`simpleChatTools.ts` 不再重复导出两份来源（如测试或外部无需旧路径则不保留 re-export；grep 确认只有 `index.tsx` 与 `simpleChatTools.ts` 引用后一并清理）。
3. **工具自带画布与语言上下文**：
   - `ChatToolsDeps` 增加可选 `getLanguage?: () => string`（保留现有 `getExcalidrawAPI`，删除声明了却从未使用的 `getContainerName` 字段或改由 panel 传 `getLanguage`）。
   - `get_scene_summary` handler 返回中增加 `language: getLanguage?.() || "zh-CN"`，`name` 取 `api.getAppState()?.name || document.title || "canvas"`；工具 `description` 补充“返回当前画布名、首选输出语言、元素类型统计与有效选中数，回答画布问题或改图前按需调用”。
   - `SimpleChatPanel` 接收 `langCode` prop，用 `useMemo` 依赖 `[excalidrawAPI, langCode]`（或稳定 `excalidrawAPIRef` + `langCode`）创建 `chatTools` 并传 `getLanguage: () => langCode`；语言切换时 `tools` 数组引用更新，封装 `setTools` 原地更新 handler 闭包，不重建 Chat 元素也不改用户 systemPrompt。
4. **移除旧密钥会话桥接**：从 `simpleChatTools.ts` 删除 `loadHostChatSessionApiKey`、`saveSessionApiKeyIfEmpty`、`migrateHostChatSettingsOnce`，从 `index.tsx` 删除 `chatSessionApiKey` state、`loadHostChatSessionApiKey` import 与 `simpleChatConfig.apiKey` 注入。用户的非记忆 Key 完全交给上游页面内存 `sessionAiKeys` Map（按 `"simpleexcalidraw-chat:ai-settings"` 共享），勾选记住交给上游 localStorage 原生逻辑。旧会话里仅存在经典 sessionStorage 的 Key 在一次性迁移时清理，由设置插槽提示与 README 告知用户重新输入一次，换取零宿主覆盖、设置框真实回填、跨标签同步正确和切换画布永不丢会话 Key。

**备选否决**：保留 `systemPromptField:false` + 宿主动态 prompt（违背用户全局 SimpleChat 配置目标，且设置项藏掉后用户无法自定义 systemPrompt）；把 legacy Key 长期 `setConfig({apiKey})` 注入再监听 `sc-settings` 释放（密码框不回填宿主 Key，用户只改模型保存时会静默丢 Key，且覆盖期间有 override 提示）；用私有 DOM 操作往 shadow 密码框填值再点保存（脆弱且绕公开 API）。

### D7. 一次性迁移算法：目标 null 门控 + 两阶段幂等 + 明文擦除

新建纯函数与薄 storage 适配分离的 `src/ai/chatSettingsBridge.ts`。为了让单测不依赖全局 `window.localStorage` 抛错 monkey-patch，定义最小接口 `KeyValueStorage { getItem(k:string):string|null; setItem(k:string,v:string):void; removeItem(k:string):void }`，核心函数接收 `{ local: KeyValueStorage; session: KeyValueStorage; currentLegacyStorageKey: string; now?... }`（不需要时间戳），并提供默认读取 `window.localStorage`/`window.sessionStorage` 的薄包装 `runHostChatSettingsMigration()`，所有 window 访问都在 try/catch 内（SSR/隐私模式安全）。导出常量：`CHAT_SETTINGS_KEY`、`CHAT_AI_SETTINGS_STORAGE_KEY`、`CHAT_APPEARANCE_STORAGE_KEY`、`CHAT_SETTINGS_MIGRATION_KEY` 等供测试引用，禁止散落硬编码。

**算法步骤**（严格顺序）：

```text
输入：local, session, currentLegacyStorageKey (= 当前 chatStorageKey)
常量：
  TARGET = "simpleexcalidraw-chat:ai-settings"
  SHARED_LEGACY = "simpleexcalidraw-chat:settings"          // 固定命名空间旧外观/混存记录
  CLASSIC_LEGACY = "simpleexcalidraw_ai_settings"
  LEGACY_SESSION_SECRET = "simpleexcalidraw_ai_secret_session"
  MARKER = "simpleexcalidraw_chat_settings_migration_v3"

1. try { if (local.getItem(MARKER) === "1") return { skipped: true }; } catch { /* 继续尝试只读安全迁移 */ }

2. 安全读取并 JSON.parse 成 plain object（非 null、typeof object、!Array.isArray；坏 JSON 视为 null，不抛出）：
   - targetRaw = local.getItem(TARGET)（单独 try；若读异常记录 storageReadable=false）
   - targetObj = safeRecord(targetRaw)
   - sharedLegacyObj = safeRecord(local.getItem(SHARED_LEGACY))
   - canvasLegacyObj = safeRecord(local.getItem(`${currentLegacyStorageKey || "simplechat"}:settings`))
   - classicObj = safeRecord(local.getItem(CLASSIC_LEGACY))
   候选数组 candidates = [sharedLegacyObj, canvasLegacyObj, classicObj]（非 null 项）

3. 阶段 A（仅当 targetRaw === null 时）——合成初始目标：
   - firstString(field, transform?)：按 candidates 顺序找第一个字符串 trim 后非空（并过 transform 后仍非空、provider 须为 openai|chrome-ai）的值。
   - apiBaseUrl = firstString(rec => rec.apiBaseUrl 或（仅 classic 来源取 rec.api），normalizeChatBaseUrl)
     * 实现时构造候选时把 classicObj 归一映射成 { apiBaseUrl: classicObj.api, model, ... } 再统一取值，避免普通函数不知来源。
   - model = firstString(c.apiBaseUrl 无关，取 c.model trim)
   - provider = 首个合法 c.provider
   - systemPrompt = 首个非空 c.systemPrompt.trim()；若仍为空则取 DEFAULT_CHAT_SYSTEM_PROMPT（仅在 targetRaw===null 分支内）
   - apiKey/rememberKey：只在 sharedLegacyObj / canvasLegacyObj（绝不从 classicObj）中按顺序找第一个满足
       hasOwn(c, "themeId") && c.rememberKey === true && 非空 string c.apiKey.trim()
     的原生记录：找到则 rememberKey=true, apiKey=该 trim 值；否则 rememberKey=false 且不写 apiKey 字段。
   - payload = { rememberKey, ...(非空 apiBaseUrl), ...(非空 model), ...(合法 provider), ...(非空 systemPrompt), ...(rememberKey&&apiKey 时 apiKey) }
   - 在 try 中 local.setItem(TARGET, JSON.stringify(payload))。
     * 若写 TARGET 抛错：不进入写 MARKER（记录 targetPersisted=false），函数返回不抛出；后续清理可在能执行时继续，但 MARKER 不写以便下次重试。
     * 注意：targetRaw 非 null（哪怕 `{}` 或坏 JSON 字符串导致 targetObj=null）一律跳过阶段 A，不覆盖目标字节内容（上游自身读到坏 JSON 会按空设置处理且不回读旧键，语义一致）。

4. 阶段 B（无论 targetRaw 是否为 null 都执行的安全清理）：
   - secretScrubOk = true
   - 若 classicObj 非 null 且 hasOwn(classicObj, "secret")：
       构造 rest = { ...classicObj } 删除 secret；try { local.setItem(CLASSIC_LEGACY, JSON.stringify(rest)); } catch { secretScrubOk = false; }
     （若 localStorage 中该键存在但 JSON 损坏无法 parse：直接把该键 removeItem 或重写为 `"{}"` 以消除可能的明文字符串残留；默认重写为 `"{}"` 并视结果更新 secretScrubOk。）
   - sessionCleanOk：try { session.removeItem(LEGACY_SESSION_SECRET); } catch { sessionCleanOk = false; }
   - 不删除按画布旧 `${storage-key}:settings` 记录（回滚兼容），不把其中的非主动记忆 apiKey 搬到新键。

5. 只有 targetPersisted === true && secretScrubOk && sessionCleanOk 时：
     try { local.setItem(MARKER, "1"); } catch { /* 标记写失败不抛 */ }
   返回迁移摘要（供调试/测试断言，不写 console 打印 Key）。
```

**为什么这是严格幂等且可自愈中断**：若阶段 A 写目标成功、但阶段 B 或 MARKER 写入抛异常，下次重跑时 `targetRaw` 已非 null → 阶段 A 跳过（不会覆盖用户可能已保存的修改），阶段 B 继续幂等擦 `secret`/旧 session 键，全部成功后补写 MARKER。版本标记存在后即使上游旧 localStorage 又有残留也不再重复清理，尊重用户在新版本中的选择。

**执行时机（先于 `<simple-chat>` 首次连接）**：`SimpleChatPanel` 在首次渲染的 `useState` 惰性初始化器中同步调用一次默认迁移包装（模块级 `migrationAttemptedForMount` 标志保证 React StrictMode 双调用也只跑一次；测试中导出 `resetChatMigrationForTests` 或依赖注入函数便于复位）。因为父组件函数体/`useState` initializer 先于子元素 `<simple-chat>` 的 `connectedCallback` 执行，上游首次 `loadPersistedAiSettings` 读到的已是我们的目标键：目标存在时上游不会走它自己的旧 `:settings` 候选迁移，避免把第一个打开画布的旧记录意外扩散成全局配置。

**外观不迁移旧主题默认值**：当前旧宿主强制 `bw`/`terminal` 且上游每次保存设置都会把当时生效 `themeId` 写进外观 JSON，无法可靠区分用户选择还是宿主默认。因此不迁移旧 `themeId`，初始保持 `auto`（`bw`/`terminal`）最干净；用户新选的主题从第一次保存起跨画布共享。

### D8. `SimpleChatSidebar` 封装重构：派生类型、稀疏三态、独立 effects

文件：`src/components/SimpleChatSidebar.tsx`。

- **删除本地手写 `SimpleChatEl` 与 `toolsKey` 名字拼接缓存**；`elRef` 类型为 `SimpleChatElement | null`（`ref` 传给 `React.createElement` 时用回调或断言为兼容 `Ref<HTMLElement>` 的形式：`ref: (node) => { elRef.current = node as SimpleChatElement | null; }`，避免 React `LegacyRef` 类型不兼容——实施时以 `tsc` 通过为准）。
- **Props 契约**（所有数组/对象默认值使用模块级常量，禁止参数默认值每次 render 新建 `{}`/`[]` 导致 effect 空转）：
  - `open?: boolean`（默认 `true`）、`config?: SimpleChatConfig`（默认 `undefined`）、`tools?: SimpleChatTool[]`（默认模块常量 `EMPTY_TOOLS`）。
  - `storageKey?: string`（默认 `"simplechat"`）、`settingsStorageKey?: string`、`widthStorageKey?: string`、`layout?: string`（默认 `"sidebar"`）、`position?: string`（默认 `"right"`）、`className?: string`、`themeStyle?: React.CSSProperties`。
  - `themeId?: string`（或兼容保留 `theme?: string` 别名并合并 `themeId || theme`；宿主只用 `themeId`）、`themeCss?: string`（默认 `undefined`——不传时不调用 `applyThemeCss`）。
  - `labels?: SimpleChatLabels`、`features?: SimpleChatFeatures`、`toolStyle?: Parameters<SimpleChatElement["setToolStyle"]>[0]`、`children?: React.ReactNode`。
  - `onClose?: () => void`、`onOpenChange?: (open: boolean) => void`、`onResize?: (payload: { width: number; phase?: "move" | "end" }) => void`、`onSettings?: (detail: SimpleChatSettingsDetail, el: SimpleChatElement) => void`。
- **Handle 契约**：
  - 保留 `getElement()`（返回类型改 `SimpleChatElement | null`）、`focusComposer()`（优先 `el.focusComposer()`，不再私有 shadow 选择器兜底——最新 bundle 保证有该方法）、`getWidth()`、`setWidth(width, opts?)`。
  - `setTheme(id: string)` 调 `el.setTheme(id, { persist: false })`（宿主命令式设默认主题也不落盘）。
  - 新增 `setConfigPatch(patch: SimpleChatConfig)`：调用 `el.setConfig(filterConfig(patch))`；新增 `getApiKey(): string`：返回 `el.apiKey`（仅供测试/宿主只读检查，不用于长期桥接）。
  - **删除** `setHostSettingsSlot`（全仓无外部消费方，且会搬移 React DOM 节点）。同步更新文件顶部注释和 `README`/文档中对它的描述（若有）。
- **配置过滤函数 `pickDefinedConfig(config)`**：遍历固定键数组 `CONFIG_KEYS = ["apiBaseUrl","apiKey","model","systemPrompt","provider","temperature","maxTokens","headers","maxMessages","maxToolRounds"]`，仅当 `config` 有自有属性且值 `!== undefined` 时复制进结果（保留 `null`、`""`、合法数字/对象）。这样 `null` 清覆盖、`""` 强制空/清回退语义完整透传，而未列字段绝不触碰已有 `hostOverrides`。
- **Effects 严格分离**（mount 时各 effect 按声明顺序各执行一次完成初值同步，不需要 mount 监听 effect 里再 `applyAll(true)` 造成双次更新）：
  1. `callbacksRef` 每次 render 赋最新 `{ onClose, onOpenChange, onResize, onSettings }`。
  2. mount-only 监听 effect（`[]`）：绑定 `sc-close`（调 `onOpenChange(false)` 和 `onClose`）、`sc-resize`（`Number(detail?.width)` 有限时透传 `{ width, phase: detail.phase === "move" || detail.phase === "end" ? detail.phase : undefined }`）、`sc-settings`（`onSettings(detail as SimpleChatSettingsDetail, el)`）以及 **Escape-only** 键盘监听（见 D11）：在 `el.shadowRoot` **捕获阶段**注册（挂载 effect 晚于 `connectedCallback`，排在上游 `bindShadowEscape` 之后），仅当 `e.key === "Escape" && !e.defaultPrevented` 时 `preventDefault()`、`stopPropagation()`、置 `el.open = false` 并调用最新 `onOpenChange(false)`/`onClose`；另在 host `<simple-chat>` 冒泡阶段挂同一 Escape 兜底（同样检查 `!e.defaultPrevented`，覆盖直接派发到 host 的事件）。原因（实施时对照上游源码核实）：`bindShadowEscape` 对打开的内部抽屉/灯箱会 `preventDefault + stopPropagation`（同节点同阶段后注册的监听器仍会因 `stopPropagation` 不阻止同 target 而执行，故用 `defaultPrevented` 精确放行）；而无内部层时 `isolateKeyboard` 会在 `textarea`/`settingsEl`/`drawerEl`/slot 冒泡阶段 `stopPropagation` 掉所有按键（含 Esc），仅挂 host 冒泡会导致输入框聚焦时 Esc 关不了面板，`shadowRoot` 捕获 + `defaultPrevented` 可两者兼顾且不用任何私有选择器。卸载 `removeEventListener` 成对解绑。不在此 effect 内手动同步 config/tools。
  3. `[config]` effect：`el` 与 `config` 非空时算 `patch = pickDefinedConfig(config)`，若 `Object.keys(patch).length > 0` 调一次 `el.setConfig(patch)`。绝不写 `el.apiKey = ...`、`el.systemPrompt = ...`。
  4. `[resolvedThemeId]` effect（`resolvedThemeId = (themeId || theme || "").trim()`）：用 `lastHostThemeIdRef = useRef("")` 记录上次应用的宿主主题：非空且变化时 `el.setTheme(tid, { persist: false })`；为空且 `lastHostThemeIdRef.current !== ""` 时调 `el.setTheme("", { persist: false })` 清覆盖；更新 ref。
  5. `[themeCss]` effect：`lastThemeCssRef = useRef<string | undefined>(undefined)`；若 `themeCss !== lastThemeCssRef.current` 且（`themeCss !== undefined` 或 `lastThemeCssRef.current !== undefined`），调 `el.applyThemeCss(themeCss ?? "")` 并更新 ref（处理非空 →`undefined` 时也清掉 `_apiThemeCss` 层）。
  6. `[labels]` effect：`labels` 非 undefined 时 `el.setLabels(labels, { replace: true })`（宿主总是传完整 13 键对象）。
  7. `[features]` effect：`features` 非 undefined 时 `el.setFeatures(features, { replace: true })`（宿主传完整开关对象）。
  8. `[toolStyle]` effect：`toolStyle !== undefined` 时 `el.setToolStyle(toolStyle, { replace: true, persist: false })`（宿主默认不传，避免覆盖用户持久化 toolStyle）。
  9. `[tools]` effect：`el.setTools(tools)`（`tools` 已是默认 `EMPTY_TOOLS` 稳定引用，切 `storage-key` 由上游内部保留并恢复工具）。
  10. `[open]` effect：`el.open = open`。
- **`React.createElement` 参数**：
  ```ts
  const attrs: Record<string, unknown> = {
    ref: setElRef,
    className,
    style: themeStyle,
    layout,
    position,
    "storage-key": storageKey,
    open: open || undefined,
  };
  if (settingsStorageKey?.trim())
    attrs["settings-storage-key"] = settingsStorageKey;
  if (widthStorageKey?.trim()) attrs["width-storage-key"] = widthStorageKey;
  return React.createElement("simple-chat", attrs, children);
  ```
  不设 `api-base-url`、`model`、`system-prompt`、`provider` 属性（除非未来显式设计一次性静态宿主部署默认，当前宿主明确不传）；`themeId` 也不同时写 JSX `theme-id` 属性，避免 React 属性同步与 `setTheme` 的 `suppressAttrSync` 操作竞争。`open` 同时由 effect 写 `el.open` property，关闭时属性移除、`open` property 为 false，语义一致。

### D9. 懒加载面板 `SimpleChatPanel` 与宿主接线（保活、宽度、插槽、焦点）

新增 `src/components/SimpleChatPanel.tsx`（默认导出 `SimpleChatPanel` 并命名导出 props 类型）。`src/excalidraw-app/index.tsx` **只**通过 `React.lazy(() => import("../components/SimpleChatPanel"))`（按 `index.tsx` 所在目录实际相对路径为 `./components/SimpleChatPanel`——注意 `src/excalidraw-app/index.tsx` 到 `src/components` 是 `../components/SimpleChatPanel`）懒加载，并用 `import type` 引类型。

**防首屏打包含 vendor 硬约束**：`index.tsx` 不得静态 import `SimpleChatPanel`、`SimpleChatSidebar` 或任何 `src/vendor/simplechat/*` 运行时符号（删除 `index.tsx:114-134` 本地重复的宽度常量与 `loadSidebarWidth`/`clampSidebarWidth` 函数副本，也**不要**按旧提案 D8 在 `index.tsx` 从 vendor import `clampSidebarWidth`——那会通过 `index.js` 静态拉入 `simplechat.min.js` 使懒加载失效！）。所有 vendor 宽度函数/常量只由懒加载 chunk 内的 `SimpleChatPanel.tsx` import。验证方式：生产构建后用 webpack stats/构建产物 grep 或首屏网络测试确认未打开 Chat 时不加载包含 `simple-chat` 自定义元素注册代码的异步 chunk；单测中也可 spy `React.lazy` 模块 import 或用模块静态依赖检查脚本断言 `index.tsx` 无相关静态 import。

**状态与 props 分工**：

- `index.tsx` 保留：`chatOpen`（`boolean`）、`hasOpenedChat`（`boolean`）、`chatStorageKey = useMemo(() => \`simpleexcalidraw-chat-${containerName || "default"}\`, [containerName])`（沿用现有字符串）。统一 `openChatPanel = useCallback(() => { setHasOpenedChat(true); setChatOpen(true); }, [])`。三个打开入口（`open-chat` 事件、右侧边缘按钮、键盘/外部事件）都走它。
- `index.tsx` 删除：`aiPanelWidth` React state、`chatSessionApiKey`、`autoChatSystemPrompt`、`simpleChatThemeStyle`/`simpleChatThemeCss` 颜色覆盖 memo、外层 `{chatOpen && <aside>...}` 条件块与 `.ai-side-panel__bar` 整块 JSX、`key={chatStorageKey}`。
- `.excalidraw-app` 根 div：
  - 挂 `ref={appShellRef}`（新增 `useRef<HTMLDivElement | null>(null)` 传给面板，供面板写 CSS 变量；`index.tsx` 自己不再在 inline style 写 `--ai-panel-width`，改由面板写 DOM style，避免 React 重渲染时用旧 state 覆盖 CSS 变量）。
  - `className` 的 `"with-ai-panel"` 仍绑定 `chatOpen`（窄屏下 SCSS 媒体查询覆盖画布 `max-width`）。
  - `{hasOpenedChat && (<Suspense fallback={null}><SimpleChatPanel open={chatOpen} storageKey={chatStorageKey} langCode={langCode} isDarkTheme={isDarkTheme} excalidrawAPI={excalidrawAPI} appShellRef={appShellRef} onCloseRequest={() => setChatOpen(false)} /></Suspense>)}`（`excalidrawAPI` 类型沿用现有 state 类型）。
  - 边缘按钮保留 `{!chatOpen && <button ref={edgeToggleRef} ... onClick={openChatPanel}>...}`（`aria-controls` 可指向 aside id，提升可访问性）。`index.tsx` 用 `prevChatOpenRef` effect 在 `chatOpen` 由 `true` 变 `false` 后的下一帧把焦点给 `edgeToggleRef.current`（清理 rAF）。
- **迁移先于子元素挂载**：`SimpleChatPanel` 组件体首行 `useState(() => { runHostChatSettingsMigration({ currentLegacyStorageKey: storageKey }); return true; })`（模块级布尔 guard 防 StrictMode 双跑；注意闭包捕获首次挂载的 `storageKey` 正是所需的“首次打开画布”旧记录键）。

**面板 JSX 与可访问性隐藏**：

- `<aside id="simplechat-ai-panel" ref={asideRef} className="ai-side-panel ai-side-panel--chat" hidden={!open} aria-hidden={!open || undefined} aria-label={t("other.chatPanelTitle")}>`，**无 `key`、无 `.ai-side-panel__bar`、不额外包多余 `.ai-side-panel-chat` 嵌套层**（或保留单层样式 wrapper 均可——设计选定直接子元素 `<SimpleChatSidebar>` 减少 DOM，SCSS 对应写 `.ai-side-panel > simple-chat { flex: 1 1 auto; min-height: 0; width: 100%; display: block; }`）。
- `useEffect(() => { const el = asideRef.current; if (!el) return; if ("inert" in el) (el as any).inert = !open; if (!open) el.setAttribute("inert", ""); else el.removeAttribute("inert"); }, [open])`。
- `src/excalidraw-app/index.scss`：
  - 新增 `.ai-side-panel[hidden] { display: none !important; }`（必须带 `!important` 压过本文件 `.ai-side-panel { display: flex; }` 以及组件外部规则，保证关闭后真正从布局移除、画布恢复宽度；这是唯一保留的隐藏规则 `!important`）。
  - 删除 `.ai-side-panel__bar`、`.ai-side-panel__barTitle`、`.ai-side-panel__classicBtn` 和不再使用的 `.ai-side-panel-chat` 块。
  - 新增 `.ai-chat-settings-note` 样式：字体 12–13px、行高 1.5、`color: var(--sc-muted, var(--sc-host-muted))`，链接 `color: var(--sc-primary, var(--sc-host-primary))`，按钮 `button.ai-chat-theme-reset` 使用 `color: var(--sc-foreground, var(--sc-host-fg))`、`background: transparent`、`border: 1px solid var(--sc-border, var(--sc-host-border))`、圆角与 `:focus-visible` 焦点环，不写死白底黑字（在暗色 `terminal` 或其他主题包下自适应）。
  - 媒体查询从 `@media (max-width: 720px)` 改为 **`@media (max-width: 640px)`**，与 vendor `SC_NARROW_BREAKPOINT = 640` 一致；规则为：
    ```scss
    @media (max-width: 640px) {
      .excalidraw-app.with-ai-panel .excalidraw-app__canvas {
        max-width: 100%;
      }
      .ai-side-panel {
        position: fixed;
        inset: 0;
        width: 100%;
        max-width: 100vw;
        height: 100vh;
        height: 100dvh;
      }
    }
    ```
    窄屏隐藏调宽手柄由组件内部 `data-narrow`（断点同为 640）与上游样式负责；宿主不需要私有选择器改 shadow 手柄。测试加 SCSS 静态断言存在 `@media (max-width: 640px)` 与 `100dvh` 且不存在旧 `720px` 面板媒体查询，并用 vendor `SC_NARROW_BREAKPOINT` 常量数值核对 640。

**宽度状态机（在 `SimpleChatPanel` 内）**：

- 纯函数放 `src/ai/chatPanelModel.ts`：`resolveEffectivePanelWidth(width: number, viewportWidth: number): number`：
  - `clamped = clampSidebarWidth(width)`（320–720 整数；非有限回退默认 400）。
  - `viewportWidth <= 640`：直接返回 `clamped`（CSS 覆盖层忽略具体 px，但仍保持合法数值供 ref）。
  - 桌面：`maxAllowed = Math.max(320, Math.min(720, Math.floor(viewportWidth * 0.6), viewportWidth - 320))`，返回 `Math.min(clamped, maxAllowed)`。这样 900px 视口最大 `min(540, 580)=540`（给画布留 ≥360px），700px 视口最大 `Math.max(320, min(420, 380))=380`（仍 ≥320），边界合理。
- 面板持有 `aiPanelWidthRef`（初值 `loadSidebarWidth()`）与 `committedWidth` React state（仅 end/窗口 resize 后提交）；初始化 effect 挂载时计算 `effective = resolveEffectivePanelWidth(loadSidebarWidth(), window.innerWidth)` 并写入 `appShellRef.current?.style.setProperty("--ai-panel-width", `${effective}px`)`。
- `onChatResize({ width, phase })`：
  - 每次先更新 `aiPanelWidthRef.current = resolveEffectivePanelWidth(width, window.innerWidth)` 并立即写根 CSS 变量（视觉零延迟）。
  - `phase === "move"`：若 `rafIdRef.current == null`，请求一个 `requestAnimationFrame` 回调里清 rafId 并 `window.dispatchEvent(new Event("resize"))`；**绝不调用 `setState`**。
  - `phase === "end"` 或 `undefined`：取消 pending rAF（置 null）、立即 `window.dispatchEvent(new Event("resize"))`、必要时 `setCommittedWidth(effective)` 触发一次提交渲染（若值未变 React 自动 bail out）；若 `Math.round(width) !== effective`（宿主做了视口二次夹取）调 `chatHandleRef.current?.setWidth(effective, { persist: true, emit: false })` 把持久化与组件内部宽度对齐到有效值；否则上游原生 end 已持久化同一宽度，不重复写。组件挂载/卸载 cleanup 取消 pending rAF。监听窗口 `resize`（非自身合成事件循环——上游手柄 drag 才会发 `sc-resize`，window resize 监听里重新按当前宽度夹取有效值并写 CSS var，`end` 才持久化）保证窗口缩小时面板不挤没画布。

**`labels` 与 `features`（均在面板 `useMemo`，`labels` 依赖 `langCode`）**：

- `labels`（完整 13 键，`replace:true` 安全）：
  - `title: t("other.chatPanelTitle")`
  - `newChat: t("other.chatLabelNew")`、`threads: t("other.chatLabelThreads")`、`settings: t("other.chatLabelSettings")`、`close: t("other.chatLabelClose")`、`deleteCurrent: t("other.chatLabelDeleteCurrent")`
  - `placeholder: t("other.chatLabelPlaceholder")`、`composerHint: t("other.chatLabelComposerHint")`、`send: t("other.chatLabelSend")`、`stop: t("other.chatLabelStop")`、`stopping: t("other.chatLabelStopping")`、`emptyTitle: t("other.chatLabelEmptyTitle")`、`emptySubtitle: t("other.chatLabelEmptySubtitle")`
- `features`（模块级常量完整对象，`replace:true` 安全）：
  ```ts
  {
    threadBar: false,          // 去掉只重复“新会话”的次条，头部更干净（线程切换仍在会话抽屉）
    messageTime: true,         // 开启新版时间戳与日期分隔线
    newButton: true,
    threadsButton: true,
    settingsButton: true,
    closeButton: true,
    attachments: true,
    composerHint: true,
    providerPicker: true,
    themePicker: true,
    toolStyleEditor: true,     // 外观全局配置的一部分，交给用户
    cloudSettings: true,
    systemPromptField: true,   // systemPrompt 由用户全局配置，不再隐藏
    resizeHandle: true,        // 窄屏由上游 data-narrow 自动隐藏
    githubLink: false,         // 开源链接移到本地化 slot="settings" 说明，避免第 6 个头部图标拥挤
  }
  ```
  （`githubUrl` 不传，默认上游 URL 合法但 `githubLink:false` 隐藏。）

**原生 `slot="settings"` 说明区**（作为 `<SimpleChatSidebar>` 的 `children` 单节点，不带 `header-actions` 插槽——已无额外头部按钮需求）：

- `<div slot="settings" className="ai-chat-settings-note">` 内渲染简洁段落/列表与链接：
  1. `t("other.chatScopeNote")`：AI 与外观配置跨本应用所有画布共享，聊天历史按当前画布隔离；画布上下文由助手按需通过工具读取。
  2. `t("other.chatBaseUrlNote")`：Base URL 填基础地址、不要带 `/chat/completions`（示例 `https://api.openai.com/v1`）；默认模型 `zai-org/GLM-5.3-Flash` 可在 Model 修改。
  3. `t("other.chatProviderNote")`：OpenAI 兼容云端支持画布工具；Chrome 内置 AI（Gemini Nano）为端侧实验能力且不支持画布工具/附件。
  4. `t("other.chatKeySecurityNote")`：默认未勾记住的 Key 只保存在本页内存、刷新即失且不写 localStorage；勾选“记住 API Key”会写入本浏览器 localStorage，存在同源脚本（XSS）读取风险，公用电脑勿勾选。
  5. `t("other.chatLegacyKeyHint")`：从旧版升级后，原先仅在旧弹窗会话中使用的 Key 需在上方密码框重新输入一次（旧 Base URL 和模型已自动迁移）。
  6. 两个链接 `<a href="https://github.com/linkxzhou/SimpleExcalidraw" target="_blank" rel="noopener noreferrer">` 与 `<a href="https://github.com/SimpleAI2026/SimpleChat" ...>`（文案 `t("other.chatSourceLink")` / `t("other.chatUpstreamLink")`）。
  7. `chatThemeMode === "user"` 时渲染 `<button type="button" className="ai-chat-theme-reset" onClick={handleResetThemeAuto}>{t("other.chatFollowThemeButton")}</button>`。
- 这些 light DOM 节点留在 `<simple-chat>` 子树中，由 shadow 内 `<slot name="settings">` 投影；不在上面放 `data-sc-allow-keys`，保持上游键盘隔离，同时本变更在 `App` 层补兜底（见 D11）。

**焦点管理分工（避免多处抢焦点）**：

- 面板内 `useEffect` 监听 `[open]`：当 `open` 从 false→true（或首次挂载即 `open=true`）时，设置 `cancelled=false` 并执行双 rAF + 50ms `setTimeout` 兜底调一次 `chatHandleRef.current?.focusComposer()`（`focusComposer` 会关掉残留设置抽屉并聚焦 composer）；cleanup 同时取消 rAF 与 timeout。后续 `labels`/`tools` 引用变化不触发该 effect（依赖数组严格只有 `[open]`）。
- `index.tsx` 在 `chatOpen` true→false 后把焦点给 `edgeToggleRef.current`（仅在 `edgeToggleRef.current` 已渲染可见时调用 `.focus()`）。关闭按钮 `sc-close` 和 host Esc 都会走 `setChatOpen(false)` 统一汇入此路径。

### D10. 主题 auto/user 状态机与样式层解绑

文件：`src/ai/chatPanelModel.ts`（纯函数）+ `SimpleChatPanel.tsx`（状态）。

- 常量：`LIGHT_DEFAULT_THEME_ID = "bw"`、`DARK_DEFAULT_THEME_ID = "terminal"`、`CHAT_THEME_MODE_STORAGE_KEY = "simpleexcalidraw_chat_theme_mode"`。模式类型 `type ChatThemeMode = "auto" | "user"`。
- 纯函数：`readChatThemeMode(storage?: Pick<Storage,"getItem"> | null): ChatThemeMode`（try/catch，非 `"user"` 一律返回 `"auto"`，缺省安全）；`writeChatThemeMode(mode, storage?): void`（try/catch）；`shouldSwitchToUserTheme(detailThemeId: unknown, autoDefaultThemeId: string): boolean`（返回 `typeof detailThemeId === "string" && detailThemeId.trim() !== "" && detailThemeId !== autoDefaultThemeId`，并可用 vendor `listThemes()` 校验为合法主题 ID 集合——在 panel 用 `useMemo(() => new Set(listThemes().map(t => t.id)), [])` 传入纯函数或纯函数接收 `validIds?: ReadonlySet<string>` 参数便于测试）。
- 状态：`const [themeMode, setThemeMode] = useState<ChatThemeMode>(() => readChatThemeMode())`；`autoDefaultThemeId = isDarkTheme ? DARK_DEFAULT_THEME_ID : LIGHT_DEFAULT_THEME_ID`；`themeIdProp = themeMode === "auto" ? autoDefaultThemeId : ""`；**不传** `themeStyle`（无 10 个 `--sc-*` 颜色覆盖）、不传 `themeCss`（默认 undefined，不调 `applyThemeCss`），`SimpleChatSidebar` 主题 effect 用 `setTheme(..., { persist: false })`。
- 保存回调 `handleChatSettings(detail, el)`（通过 `onSettings` 接收，**顺序清晰、无重入副作用**）：
  1. 若 `themeModeRef.current === "auto"`（用 ref 读最新 mode 防 mount 监听闭包旧值；`themeModeRef.current = themeMode` 在 render 或 layout effect 同步）且 `shouldSwitchToUserTheme(detail.themeId, autoDefaultThemeId)`：调 `writeChatThemeMode("user")`、更新 `themeModeRef.current = "user"` 并 `setThemeMode("user")` → 下一次渲染 `themeIdProp=""` → wrapper 调 `setTheme("", { persist: false })` 清除宿主 `_themeId`/`theme-id` 覆盖，上游刚写入全局 `simpleexcalidraw-chat:settings` 的 `detail.themeId` 立即接管并跨画布共享。上游 `saveSettings` 在派发 `sc-settings` **之前**已经完成 `rebuildThemeLayers()`，所以切换 state 是同步视觉连续的。
  2. 若 `detail.themeId === autoDefaultThemeId`（或 `detail.themeId` 为空）：保持当前模式不动（不 setState、不清覆盖），仅改 Key/模型的保存不会误退出 auto。
  3. `themeMode` 已为 `"user"` 时用户再换任何主题包：不改 state（`themeIdProp` 仍为 `""`），上游原生保存已把新 `themeId` 持久化并 `rebuildThemeLayers()`。
  - 不需要旧提案 D6 的 `setConfigPatch({apiKey:null})` 和 sessionStorage 镜像，因为宿主根本没有种 `hostOverrides.apiKey`。
- 恢复 auto 按钮 `handleResetThemeAuto`：`writeChatThemeMode("auto")`、`themeModeRef.current="auto"`、`setThemeMode("auto")` → `themeIdProp` 变回当前 `autoDefaultThemeId` → wrapper `setTheme(autoDefaultThemeId,{persist:false})` 立即跟随当前应用明暗（不写用户外观存储）。`themeMode === "user"` 时按钮可见；`auto` 时可不渲染（规格允许 user 模式显示）。

**已知边界（写入 Risks，不阻塞）**：上游原生 `sc-settings` detail 不带“theme 字段是否 dirty”标志，且每次保存都带 `themeId`。用户在亮色 auto（默认 `bw`）下打开 ⚙ 原样选择 `bw` 并保存，detail.themeId 仍等于 auto 默认值，状态机无法与“只改 Key”区分，因此按约定保持 auto；用户选择非当前 auto 默认主题包即可进入持久 user 模式，或用“跟随应用明暗主题”按钮随时恢复 auto。不引入脆弱 MutationObserver 去猜 radio 点击。

### D11. 键盘隔离：Chat 补齐 keyup，动画弹窗全键阻断画布全局处理

#### A. 公共 composedPath 提取与 Chat / `<simple-chat>` 隔离补齐

`App.onKeyDown` 参数类型是 `React.KeyboardEvent | KeyboardEvent` 联合（`@types/react@18` 的 `SyntheticEvent` 类型上未声明 `composedPath()`），直接写 `event.composedPath?.()` 会 TS 报错。统一在 `src/utils.ts` 提供纯辅助函数 `getKeyboardEventPath(event: Event | { nativeEvent?: unknown; target?: EventTarget | null }): EventTarget[]`：若 `"nativeEvent" in event` 且 `event.nativeEvent` 上有函数 `composedPath` 则调用它；否则若 `event` 自身有函数 `composedPath` 则调用它；再否则返回 `event.target ? [event.target] : []`（全程 try/catch 返回安全数组）。`onKeyDown` 与 `onKeyUp` 都通过它取路径，类型零断言隐患。

现状 `App.tsx:2001-2018` 对 `<simple-chat>` 内目标/activeElement 非 Escape 已 early return，但位置在 `IS_PLAIN_PASTE` 全局标志修改之后、`onKeyUp` 又完全没有 SimpleChat 判断（插槽/边界冒泡时 Space 松手清选中、方向键松手改绑定）。

方案：

1. 在 `src/utils.ts` 导出纯函数 `isEventInsideSimpleChat(eventTarget: EventTarget | null, activeElement: Element | null, composedPath?: readonly EventTarget[]): boolean`：检查 `activeElement` 的 `localName === "simple-chat"` 或其 `closest("simple-chat")`、`eventTarget` 为 `<simple-chat>` 或 `closest("simple-chat")`、`composedPath` 中任一 Element 的 `localName === "simple-chat"` 或 `closest("simple-chat")`（任一命中即 true；`Element` 检测用 `node != null && typeof (node as Element).closest === "function"` 而非跨 realm 易失配的 `instanceof`）。不使用私有 `shadowRoot.querySelector`。
2. 删除 `App.tsx:2001-2018` 旧内联 SimpleChat 块，改为在 `onKeyDown` **最开头**（CapsLock Proxy 与 `IS_PLAIN_PASTE` 修改之前）执行：
   ```ts
   const keyPath = getKeyboardEventPath(event);
   if (
     isEventInsideSimpleChat(event.target, document.activeElement, keyPath) &&
     event.key !== KEYS.ESCAPE
   ) {
     return;
   }
   ```
   Escape 不在这里拦（允许到达 wrapper host 冒泡监听；上游内部抽屉在 shadow capture 已拦截，无内部层时由 wrapper 拦截并 `stopPropagation`，不会到 document 清选区）。这段早退不 `preventDefault`，因此文本输入、IME、Enter 发送、Shift+Enter 换行原生行为不变。
3. `App.onKeyUp` 第一行加 `if (isEventInsideSimpleChat(event.target, document.activeElement, getKeyboardEventPath(event))) return;`（keyup 全部键早退，画布 Esc 只在 keydown 生效，因此不影响 Esc 关面板），保证 Chat 内 Space/方向键松手绝不改画布绑定或选中。

#### B. 动画 Modal 与下拉 portal 的全键隔离

1. 新建零依赖常量模块 `src/animate/constants.ts`，导出 `ANIMATE_MODAL_ROOT_CLASS = "AnimateModalRoot"` 和 `ANIMATE_SELECT_DROPDOWN_CLASS = "animate-select-dropdown"`；`AnimateApp` 的 `rootClassName` 与 `AnimateConfig` 的 `classNames.popup.root` 都引用这两个常量。在 `src/utils.ts` 从 `./animate/constants` 导入并导出 `ANIMATE_MODAL_EVENT_SELECTOR`（由两常量拼成 `.${ANIMATE_MODAL_ROOT_CLASS}, .${ANIMATE_SELECT_DROPDOWN_CLASS}`）与纯函数 `isEventInsideAnimateModal(eventTarget: EventTarget | null, activeElement: Element | null, composedPath?: readonly EventTarget[], modalOpen?: boolean): boolean`。
   - `modalOpen` 未显式传入且 `typeof document !== "undefined"` 时默认通过 `document.querySelector(\`.${ANIMATE_MODAL_ROOT_CLASS} .ant-modal-wrap\`)`是否存在且`style.display !== "none"`判断（纯函数单测显式传第 4 参`true/false` 避免依赖真实弹窗 DOM）。
   - 判定规则（任一命中即 true）：`eventTarget` 自身或 `closest` 命中选择器；`composedPath` 任一 Element `closest` 命中；`activeElement` 非空且 `closest` 命中；或前四项之外 `modalOpen === true` 且 `eventTarget` 为 `document` 或 `document.body`（弹窗打开但焦点掉到 body/document 时仍拦截）。
2. 在 `App.onKeyDown` **最开头**（先声明 `keyPath` 后紧接两条早退，顺序为动画弹窗 guard → SimpleChat 非 Esc guard，然后再走 CapsLock Proxy 和其余逻辑）执行：
   ```ts
   if (
     isEventInsideAnimateModal(event.target, document.activeElement, keyPath)
   ) {
     return;
   }
   ```
   - **不区分按键、包括 Escape、不调用 `event.preventDefault()`**：画布 handler 完全退出，而事件在到达 `document` 之前的冒泡阶段已由 Modal/Select 处理（下拉展开时 OptionList 处理 Escape 关下拉并 stopPropagation；下拉关闭时 rc-dialog wrapper 处理 Escape 关 Modal 并 stopPropagation）。假如某条路径 Escape 真冒泡到 document，guard 也阻止画布清选区/弹 Help。
3. `App.onKeyUp` 在 SimpleChat keyup guard 同级最前（两 guard 相邻置于第一行区域）执行同一动画 guard，消除“keydown 被 `isInputLike` 拦、keyup 却改箭头绑定”的半防护。
4. 为什么不用 Modal `wrapProps.onKeyDown` 单独解决：Select 下拉浮层 portal 在 Modal wrap 外（`.excalidraw` 下兄弟节点），下拉打开时的方向键/字符键不会穿过 Modal wrap；`App` 文档总入口 guard 同时覆盖 Modal 与下拉 portal、焦点哨兵以及 target=document 场景，且不影响 SimpleChat（两类选择器不相交）。

### D12. `simpleChatTools` 工具 Schema、ID 闭包与安全追加

文件：`src/ai/simpleChatTools.ts`（消费 `safeParseJson.ts`、`chatPrompt.ts`；不再 import `AiButtonAction.tsx`）。

1. `createExcalidrawChatTools({ getExcalidrawAPI, getLanguage })`：
   - `ChatToolsDeps` 确定为 `{ getExcalidrawAPI: () => ExcalidrawImperativeAPI | null | undefined; getLanguage?: () => string }`：保留 `getExcalidrawAPI`，删除从未在函数体内使用的 `getContainerName` 字段，新增可选 `getLanguage`。
   - `get_selection`：schema 保持 `{ type:"object", properties:{}, additionalProperties:false }`；`handler` 先检查 `api`，`elements = api.getSceneElements().filter(el => selectedIds[el.id] && !el.isDeleted)`，返回 `{ ok:true, count: selected.length, elements: selected.slice(0,80).map(summarizeElement) }`。`summarizeElement` 文本截 120 字保持不变。
   - `get_scene_summary`：`selectedCount = Object.values(appState?.selectedElementIds || {}).filter(Boolean).length`（修掉 `Object.keys` 把 false 值也算进去的问题），返回 `{ ok:true, name, language: getLanguage?.() || "zh-CN", total: elements.length, selectedCount, byType, sample: elements.slice(0,40).map(summarizeElement) }`。
   - `insert_elements.parameters`：
     ```ts
     {
       type: "object",
       properties: {
         elements: {
           type: "array",
           items: { type: "object" },
           description: "Excalidraw 元素对象数组（追加插入，自动补全默认字段、重映射内部 ID 并避让现有内容）",
         },
       },
       required: ["elements"],
       additionalProperties: false,
     }
     ```
     handler 入参解析仍宽容支持 `args.elements ?? args` 为数组、字符串 JSON（经 `safeParseJson`）、或对象含 `elements` 数组（兼容历史模型偶发包裹输出），但以 schema 数组契约引导模型。
2. **有界唯一 ID 分配器**（内部纯函数 `createIdAllocator()`）：
   - 维护 `used = new Set<string>()` 和 `serial = 0`；`allocate(seedHint = "el")`：
     - 最多尝试 10 次 `candidate = randomId()`，若 `candidate` 为非空字符串且 `!used.has(candidate)` 则加入 `used` 并返回；
     - 若连续碰撞（如测试 mock `randomId` 恒为 `"fixed"`），进入确定性后缀循环：`let candidate = `${seedHint || "id"}-${++serial}`; while (used.has(candidate)) candidate = `${seedHint || "id"}-${++serial}`;`（同时避免与已分配的纯 seed 冲突，可把序列种子前缀定为 `id` 检查 `used`）→ 加入 `used` 返回。无论 `randomId` 是否常量都保证**有限步终止且结果互不相同**。
3. **`withNewIds(elements)` 精确映射规则**：
   - 先为**每个数组下标 `i`** 分配独立新 ID `newIds[i] = allocator.allocate()`；同时建 `idMap` 只记录每个旧 ID 的**首个**出现映射：`if (!idMap.has(el.id)) idMap.set(el.id, newIds[i])`（引用解析指向首个副本，输出元素自身 `id = newIds[i]`，因此**输入含重复旧 ID 时输出元素 ID 仍各不相同**）。
   - `groupIdMap`：对输入所有 string 类型 `gid` 用 `groupIdMap.get(gid) ?? allocateGroup()` 统一映射（同旧组 ID 映射到同一个新组 ID，保持同组关系且全部为新值；分配器共享 `used` 集合避免与元素 ID 碰撞）。
   - 输出映射对每个元素：
     - `next = { ...el, id: newIds[i] }`
     - `groupIds`：若为数组 → `next.groupIds = el.groupIds.filter(g => typeof g === "string" && groupIdMap.has(g)).map(g => groupIdMap.get(g)!)`（绝不回退旧 `gid`）。
     - `containerId`、`frameId`：若为非空字符串且 `idMap.has(...)` → `idMap.get(...)!`，否则**一律写 `null`**（外部引用与原本无引用统一为 `null`，不单边挂旧容器/frame；内部 `next` 用宽松中间类型组装后返回 `ExcalidrawElement`，通过 `tsc` 验证）。
     - `boundElements`：若为数组 → 过滤 `b && typeof b.id === "string" && idMap.has(b.id)` 并映射 `{ ...b, id: idMap.get(b.id)! }`（保留 `b.type` 等字段），外部条目剔除；非数组（`undefined`/`null`）保持原值不改。
     - `startBinding` / `endBinding`：仅当 `binding && typeof binding.elementId === "string" && idMap.has(binding.elementId)` 时返回 `{ ...binding, elementId: idMap.get(binding.elementId)! }`，否则**一律返回 `null`**（类型为 `PointBinding | null`/`Binding | null` 可空）。
4. **handler 执行顺序**：
   - 解析 `raw`（字符串 → `safeParseJson`，失败返回 `{ok:false,error:"elements 不是合法 JSON"}`）→ `normalizeElementsArray`（数组或 `.elements` 数组，否则失败）→ `asElements`（`el && typeof el === "object" && typeof el.type === "string"`，空则失败）→ `restored = restoreElements(asElements, null, true)`（包 try/catch，失败或 `!restored.length` 返回 `{ok:false,error}`）→ `withNewIds(restored)`。
   - **然后**紧邻落盘读取 `const current = api.getSceneElements();` → `placed = shiftElementsWithoutOverlap(remapped, current)`（保留 48px `INSERT_GAP_PX`、非有限 bounds 原样返回逻辑）→ `api.updateScene({ elements: [...current, ...placed] })`（`updateScene` 包 try/catch，异常返回 `{ok:false,error}` 而不伪造成功）。
   - 返回 `{ ok: true, inserted: placed.length, ids: placed.map(el => el.id) }`。

### D13. 全局 antd 主题 token 与动画 Select v6 样式

#### A. 抽出可单测的 `createAntdThemeConfig`

新建 `src/excalidraw-app/antdTheme.ts` 导出 `createAntdThemeConfig(isDark: boolean)`，`src/excalidraw-app/index.tsx` 将 `antdThemeConfig` 的 `useMemo` 改为 `useMemo(() => createAntdThemeConfig(theme === THEME.DARK), [theme])` 并 import 该函数。抽取原因：让单测直接 import 纯配置函数并用 `getDesignToken` 计算色板与对比度，无需 import 千行且带副作用的 `index.tsx`。

**`token` 修改项**（其余现有键 `colorBgContainer/colorBgElevated/colorBgLayout/colorText/colorTextHeading/colorTextSecondary/colorBorder/colorBorderSecondary/colorFillSecondary/borderRadius/fontFamily` 原样保留——这些 CSS 变量字符串只作为最终颜色值消费，不参与 `generateColorPalettes` 色板种子解析）：

- `colorPrimary`: `isDark ? "#a8a5ff" : "#6965db"`（具体 hex，来自 `theme.scss:81,161`，替换原 `var(...)`）。
- `colorLink`: `isDark ? "#a8a5ff" : "#6965db"`（具体 hex，替换原 `var(...)`）。
- `colorPrimaryHover`: `isDark ? "#b2aeff" : "#5b57d1"`（来自 `--color-primary-darker`，品牌 hover 边框/链接 hover，不再是 FastColor 把 `#000` 推出来的近黑色）。
- `colorTextPlaceholder`: `isDark ? "rgba(184, 184, 184, 0.72)" : "rgba(61, 61, 61, 0.72)"`（显式 token，实跑合成在 `#121212`/`#ffffff` 上对比度分别为 **5.43 / 4.74**，兼顾占位提示可读与层级）。

**`components` 新增/合并 `Select` token**（显式 hex/rgba，不依赖 CSS 变量运行时才能测）：

```ts
Select: {
  optionSelectedBg: isDark ? "#40405b" : "#f3f0ff",
  optionSelectedColor: isDark ? "#b8b8b8" : "#3d3d3d",
  optionActiveBg: isDark ? "#33324d" : "#eceafd",
  hoverBorderColor: isDark ? "#b2aeff" : "#5b57d1",
  activeBorderColor: isDark ? "#a8a5ff" : "#6965db",
  activeOutlineColor: isDark ? "rgba(168, 165, 255, 0.25)" : "rgba(105, 101, 219, 0.18)",
},
```

保留 `Modal` 组件 token 原样（其他弹窗继续使用）。`algorithm` 仍 `isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm`。

**为什么同时做全局 token 与局部 SCSS**：

- 全局 `colorPrimary` 改 hex 让 Switch、Modal 按钮、Select 默认派生色板不再吃灰度色（修根因），也让其他 antd Select 间接受益；
- `components.Select` 显式 token 让时长下拉选中/hover/边框/焦点环有确定对比度且可用纯 token 测试守护（不依赖 jsdom 不算 cssinjs+SCSS 级联的特性）；
- SCSS 负责 antd `components.Select` token 管不到的**展开态框内选中值文字色**（内置规则强制改为 placeholder 色）、内层 input 双层焦点框、后缀箭头色与 SCSS 外观统一。

#### B. `AnimateConfig.tsx` 修改

- `durationOptions` 提到模块常量 `DURATION_OPTIONS`（6 项数值不变，可 `Object.freeze` 防误改）。
- 从 `../components/App` import `useExcalidrawContainer`：`const { container } = useExcalidrawContainer();`，定义 `getPopupContainer: (trigger?: HTMLElement) => HTMLElement = () => container || document.body`（只在 context 尚未提供 container 的极端测试/挂载初期兜底，正常恒为当前实例容器）。
- `<Select>`：
  ```tsx
  <Select<number>
    className="AnimateConfig__select"
    value={duration}
    onChange={(next) => setDuration(next)}
    options={DURATION_OPTIONS}
    getPopupContainer={getPopupContainer}
    classNames={{ popup: { root: "animate-select-dropdown" } }}
    aria-label={t("other.animateDuration")}
  />
  ```
  （`onChange` 显式参数标注或泛型 `<number>` 确保回调收 number；不传 `popupClassName`/`dropdownClassName` 废弃 API。）
- `<Switch checked={loop} onChange={setLoop} aria-label={t("other.animateLoop")} />`（补无障碍名称）。
- 按钮：恢复/暂停按钮 `{paused ? t("other.animateResume") : t("other.animatePause")}`；重播按钮继续 `type="primary"` + `t("other.animateReplay")`。给两个按钮或分组加可测试语义（class 已有 `AnimateConfig__actions`）。

#### C. `AnimateDialog.scss` 重写要点（SCSS 单一来源）

- 保持 `@import "../css/variables.module";` 与最外层 `.excalidraw { ... }` 包装（Modal rootClassName 和下拉都挂该容器内）。
- `.AnimateModalRoot` 下：
  - `.ant-modal-mask`：背景 `rgba(18,18,18,0.2)`（不 `!important`）。
  - `.ant-modal-container`：`background: var(--island-bg-color); color: var(--text-primary-color); border: 1px solid var(--dialog-border-color); box-shadow: var(--modal-shadow); border-radius: 6px; padding: 0; overflow: hidden;`（去 `!important`，删除 Modal 组件上的 `styles` prop 后特异性 `.excalidraw .AnimateModalRoot .ant-modal-container` 足够胜过 antd 默认 cssinjs）。
  - `.ant-modal-header`：背景 `var(--island-bg-color)`、`border-bottom: 1px solid var(--dialog-border-color)`、`margin-bottom: 0`、`padding: 1.25rem 1.5rem 0.875rem`、圆角 0；`.ant-modal-title` 保持正文色/字号/weight 与 `padding-right:2rem`；`.ant-modal-close` 保持现有主题色与 hover（补 `background` hover 具体规则）。删除 `.ant-modal-footer` 死块。
  - `.ant-modal-body`：`background: var(--island-bg-color); color: var(--text-primary-color); padding: 1.25rem 1.5rem; height: min(80vh, 720px); display: flex; flex-direction: column; min-height: 0;`（把高度从 `AnimateApp.tsx` 的 `styles.body.height` 挪到此处，单一来源）。
  - **Select 框体（匹配 antd v6 DOM）**：
    - `.AnimateConfig__select`（Select 根已带 `ant-select`，其 width 由下方 `.AnimateConfig__select { width: 92px }` 给）： `background: var(--input-bg-color); color: var(--text-primary-color); border-color: var(--input-border-color); border-radius: var(--border-radius-md); box-shadow: none;`
    - `.AnimateConfig__select .ant-select-content-value`：`color: var(--text-primary-color);`
    - `.AnimateConfig__select.ant-select-open .ant-select-content-value`、`.AnimateConfig__select.ant-select-focused .ant-select-content-value`：`color: var(--text-primary-color);`（用 `.excalidraw .AnimateModalRoot ...` 复合选择器特异性 ≥ (0,5,0) 压过 antd `.ant-select-open .ant-select-content-value` 的 placeholder 色，无需 `!important`）。
    - `.AnimateConfig__select .ant-select-suffix`：`color: var(--icon-fill-color);`
    - `.AnimateConfig__select .ant-select-input:focus-visible`：`box-shadow: none; outline: none;`（特异性 `.excalidraw .AnimateModalRoot .AnimateConfig__select .ant-select-input:focus-visible` 远高于 `.excalidraw input:focus-visible`，去掉内部双层框）。
    - `.AnimateConfig__select:hover`：`border-color: var(--color-primary);`；`.AnimateConfig__select.ant-select-focused`：`border-color: var(--color-primary); box-shadow: 0 0 0 2px var(--color-primary-light);`（外发光用 `--color-primary-light` 可见紫底）。
  - `.ant-btn-default`：保留现有主题变量背景/文字/边框/hover 规则（无需 `!important`）。`.ant-btn-primary`：`background: var(--color-primary); border-color: var(--color-primary); color: #ffffff;` 且 `&:hover:not(:disabled)` 内同时写 `background: var(--color-primary-darker); border-color: var(--color-primary-darker); color: #ffffff;`。在暗色覆盖选择器 `.excalidraw.theme--dark .AnimateModalRoot .ant-btn-primary`（及 `:hover:not(:disabled)`）中设 `color: #121212`、背景分别 `var(--color-primary)` / `var(--color-primary-darker)`（亮白字 4.68/5.63，暗深字 8.47/9.27 均达标；`.excalidraw.theme--dark` 在 `theme.scss:112` 已确认挂载在根 `.excalidraw` 上，而 Modal portal 挂到其内部后代可匹配）。
  - `.ant-switch-checked`：`background: var(--color-primary);`（或依赖全局 `colorPrimary` token，保留显式规则统一视觉）。
- `.excalidraw` 下但**在 `.AnimateModalRoot` 外**新增下拉规则（因 portal 与 Modal root 平级）：
  - `.animate-select-dropdown`：背景由 `colorBgElevated` token 提供（也可显式 `background-color: var(--island-bg-color)` 到 dropdown 根，特异性够即可；优先让 token 管背景、SCSS 管文字，避免破坏 antd 圆角内部 list 背景）与 `color: var(--text-primary-color)`；
  - `.animate-select-dropdown .ant-select-item`：`color: var(--text-primary-color);`
  - `.animate-select-dropdown .ant-select-item-option-selected`：`color: var(--text-primary-color);`（背景交给已显式安全配置的 `optionSelectedBg` token，绝不用 `--color-primary-light` 覆盖暗色背景；若设计审查希望 CSS 也固定，则用精确 hex 值亮 `#f3f0ff`/暗 `#40405b` 配对，但优先 token 一处管理背景）。
  - `.animate-select-dropdown .ant-select-item-option-active`：`color: var(--text-primary-color);`（背景用 `optionActiveBg` token）。
- 布局与紧凑规则：
  - `.AnimateModal__body`：`flex: 1 1 auto; min-height: 0; height: 100%; display: flex; flex-direction: column; gap: 12px;`
  - `.AnimateModal__viewer`：`flex: 1 1 auto; min-height: 180px; position: relative; border: 1px solid var(--dialog-border-color); border-radius: var(--border-radius-md); overflow: hidden; background: var(--island-bg-color);`（Viewer 内部 SVG 100% 铺满并提供画布背景色，外层只作 loading/空态底色）。
  - `.AnimateModal__svgHost`（若 Viewer 加内层 host）：`width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden;`；`.AnimateModal__error` 绝对或 flex 居中覆盖层，使用 `--island-bg-color`/`--text-primary-color`/`--dialog-border-color` 主题色与按钮。
  - `.AnimateConfig`：flex row、wrap、`gap: 12px`、`padding: 4px 0`；`.AnimateConfig__select { width: 92px; }`；`.AnimateConfig__actions { display:flex; align-items:center; gap:8px; margin-left:auto; flex-wrap:wrap; }`。
  - 紧凑断点由 `AnimateApp` 根据画布/容器宽度计算并加到 Modal `rootClassName`（`clsx("AnimateModalRoot", isCompact && "AnimateModalRoot--compact")`），同时 SCSS 提供 `@media (max-width: 640px)` 覆盖 window 直接窄屏场景。紧凑规则（用局部 SCSS mixin 复用给 `.AnimateModalRoot--compact` 与媒体查询，避免重复维护两份值）：
    - `.ant-modal-body { height: min(72dvh, 680px); min-height: 300px; padding: 1rem; }`（带 `height: min(72vh, 680px)` 回退行在前）；
    - `.AnimateModal__viewer { min-height: 140px; }`；
    - `.AnimateConfig { gap: 8px 12px; }`；
    - `.AnimateConfig__actions { margin-left: 0; flex-wrap: wrap; }`（小屏不强制整行 `width:100%` 导致按钮全挤或过度拉伸，允许自然换行靠左排列；在 ≤375px 很窄时按钮组两枚共宽 <200px 轻松放下）。

### D14. 键盘控制器、动画时间轴与样式保真（`src/animate/animate.ts`）

保留 `animateSvg(svg, opts)` 导出入口并导出纯函数 `computeTimeline` 供直接单测。

**公开类型与选项**：

```ts
export interface AnimateSvgOptions {
  duration: number;
  loop: boolean;
  initialPaused?: boolean;
}
export interface AnimateSvgController {
  cancel(): void;
  pause(): void;
  play(): void;
  seek(time: number): void;
  setLoop(loop: boolean): void;
}
```

返回对象直接标注/推导为 `AnimateSvgController`（`Viewer` 的 `controllerRef` 也复用 `ReturnType<typeof animateSvg>` 或该类型，消除两处重复手写接口漏掉 `setLoop`）。

**A. WAAPI 能力检测必须在任何样式改写之前**：

- `const supportsWaapi = typeof Element !== "undefined" && typeof (Element.prototype as any).animate === "function";`
- 若不支持（或 `children` 可绘制项为 0）：直接返回静态 no-op 控制器 `{ cancel(){}, pause(){}, play(){}, seek(){}, setLoop(){} }`（`setLoop` 等存在但无副作用），**绝不预先给元素设 `opacity=0`、绝不写 `strokeDasharray`**。这样 Safari 12 或测试未 mock `animate` 时看到的是完整静态 SVG，而不是空白板。
- 测试中要验证动画逻辑时必须在调用前给 `Element.prototype` 装 mock `animate`（构造返回可控假 `Animation` 对象：`play/pause/cancel` jest.fn、`currentTime` 属性）并 mock `SVGPathElement.prototype.getTotalLength`（或 `Element.prototype.getTotalLength` 兼容自定义元素）——测试假 `animate` 函数本身验证确实调用了 WAAPI，不假绿。

**B. 可绘制子节点筛选与路径筛选**：

- 顶层排除 tag 集合：`defs, style, metadata, mask, symbol, title, desc` 以及顶层 `<rect>`（`exportToSvg` 背景矩形是直接子 `<rect>`；Excalidraw 几何图形均由 rough 包在 `<g>` 内的 `<path>` 输出，不会把业务矩形以顶层裸 `<rect>` 放在 `svgRoot` 下；在 `animate.test.ts` 用真实 `exportToSvg` 快照确认这一点）。
- 每个候选子元素 `el` 的**有效路径** `pathsOf(el)`：`Array.from(el.querySelectorAll("path")).filter(p => !(p.closest("mask") || p.closest("defs") || p.closest("symbol")))`。
- 最终可绘制项 `items`：保留满足以下之一的顶层候选：
  - `pathsOf(el).length > 0`（普通图形、带 link 包裹的图形）；
  - 或 `el.matches("text, image")` 或 `el.querySelector("text, image, use")`（文本 `<g>`、图片 `<g><use/></g>` 等非 path 淡入项）。
  - 像 `<a>` 或包装 `<g>` 只含一个空 `<mask>`/`<rect>` 的情况会被这两条同时排除 → **彻底消灭“空气槽”**。图片的 `<symbol>` 本身在顶层被排除，但其对应 `<g><use/></g>` 命中第二条参与整体淡入，`symbol` 保持原样可被 `<use>` 正常克隆显示。

**C. 原始样式快照与透明度基准**：

- `originalInlineStyles = new Map<SVGElement, string | null>()`：第一次触碰任何 `el` 或 `path` 之前记录 `el.getAttribute("style")`（`null` 表示原本无 style 属性）。
- 同时记录计算初始隐藏所用的基准值（在改写前从当前属性/内联值读取，保证多轮恢复后读取也一致）：
  - `baseOpacityOf(el)`：优先读原始 `el.style.opacity`，其次 `el.getAttribute("opacity")`，解析为有限数则 `clamp(0,1,n)`，否则 `1`。
  - 对每个 path 记录：`baseFillOpacity`（优先原 `path.style.fillOpacity`，其次 `path.getAttribute("fill-opacity")`，有限数 clamp 0..1，默认 `1`）、`basePathOpacity`（原 `path.style.opacity` 有限值否则 `1`）、`length`（`getTotalLength()` 包 try/catch，仅接受 `Number.isFinite(v) && v > 0 ? v : 0`——`length=0` 的退化路径按 0 安全处理，后续 dasharray 写 `"0"` 对零长路径不可见但不抛错；为避免 0 长度 dash 造成单点异常可把 `drawLength = Math.max(length, 0)`）。
  - `hasFill`：`const fill = (path.getAttribute("fill") || path.style.fill || "").trim(); return !!fill && fill !== "none" && fill !== "transparent";`
  - `hasStroke`：`const stroke = (path.getAttribute("stroke") || path.style.stroke || "").trim(); return stroke !== "none" && (!!stroke || hasFill === false)`——更简单的确定规则：rough 纯填充 path 显式带 `stroke="none"`（已核实 `roughjs/bin/svg.js:31-40`），所以 `hasStroke = (path.getAttribute("stroke") || "").trim() !== "none" && path.style.stroke !== "none"`（无 stroke 属性时也允许描边处理，非 `none` 即为真）。
  - `isDashed`：`const dash = (path.getAttribute("stroke-dasharray") || path.style.strokeDasharray || "").trim(); return dash !== "" && dash !== "none";`（命中 `"8 8"` 等；若 dash 属性值含小数点/空格数组仍为非 none 字符串）。
- `restoreOriginalInlineStyles()`：遍历 `originalInlineStyles`：value 为 `null` 时 `el.removeAttribute("style")`，否则 `el.setAttribute("style", value)`。**必须先 cancel 当前 `activeAnimations`（清除 `fill:"forwards"` 效果）再恢复 style attribute**，否则 WAAPI forwards 效果会在恢复后仍盖在样式之上。

**D. `computeTimeline(metrics, duration)` 纯函数与精确时长分配**：

```ts
export const normalizeAnimationDuration = (value: number): number =>
  Number.isFinite(value) && value > 0 ? value : 10000;

export const computeTimeline = (metrics: number[], duration: number) => {
  const D = normalizeAnimationDuration(duration);
  if (!metrics.length) return { delays: [], durations: [], totalDuration: D };
  const cleanMetrics = metrics.map((m) =>
    Number.isFinite(m) && m > 0 ? Math.max(m, 50) : 50,
  );
  const sumMetric = cleanMetrics.reduce((a, b) => a + b, 0);
  const delays: number[] = [];
  const durations: number[] = [];
  let cursor = 0;
  cleanMetrics.forEach((m, i) => {
    delays.push(cursor);
    const d = i === cleanMetrics.length - 1 ? D - cursor : (m / sumMetric) * D;
    durations.push(Math.max(0, d));
    cursor += Math.max(0, d);
  });
  // 把最后一项结束时刻精确钉在 D（消除逐项相加的浮点尾差）：
  if (durations.length) {
    durations[durations.length - 1] = Math.max(
      0,
      D - delays[delays.length - 1],
    );
  }
  return { delays, durations, totalDuration: D };
};
```

- **没有逐项 `Math.max(d, 100)`**：200 项、5s 时每项约 25ms，WAAPI 原生支持小数毫秒时长。
- **没有 10% 末尾推进缩水**：起始时间顺序衔接（`delays[i+1] = delays[i] + durations[i]`），元素内部用 fill 叠在 stroke 尾段做层次；所有 stroke/fade 从 `start_i` 持续 `d_i`、fill 从 `start_i + 0.7*d_i` 持续 `0.3*d_i` → **最后一项全部动画恰在 `D` 结束**（±1ms 内断言）。`totalDuration` 恒等于有效 `D`（不再 `+1000`）。

**E. `buildGeneration()`（只构建当前一代，不递归）**：

- 输入当前 `D = normalizeAnimationDuration(opts.duration)` 和预先收集的 `items`（DOM 节点引用固定，SVG 在控制器生命周期内不替换）。
- 先取消旧 `activeAnimations` 并置空数组，再 `restoreOriginalInlineStyles()`；然后为本次计算各 `path` 的长度（每条 path 只调一次 `getTotalLength` 并缓存到局部 Map 供 metric 与 dasharray 共用，较旧代码少一半长度读取/layout 开销）。
- 若 `items.length === 0`：返回 `cycleDuration = D` 且 `activeAnimations = []`（外层据此不排循环 timer，避免纯背景 SVG 空转）。
- 逐项处理（`start = timeline.delays[i]`、`d = timeline.durations[i]`）：
  - **有有效 `paths` 的项**：不改容器 `el.style.opacity`（保留容器原本 transform/opacity/样式，避免多余一层 `showAnim`）。
    - 对每个 path 记录原始 style 后按类型：
      1. **`isDashed` 虚线/点线**：**完全不写 `strokeDasharray` 或 `strokeDashoffset`**；记录并设 `path.style.opacity = "0"`；push `path.animate([{ opacity: "0" }, { opacity: String(basePathOpacity) }], { duration: d, delay: start, fill: "forwards", easing: "ease-in" })`。它若同时有 fill，透明度淡入一起呈现 fill 与 stroke 且不覆盖 `fill-opacity` 属性。dash 模式从头到尾、乃至 cancel 后都保持原值。
      2. **实线 `hasStroke` 路径**：`path.style.strokeDasharray = String(len)`；`path.style.strokeDashoffset = String(len)`；push `path.animate([{ strokeDashoffset: String(len) }, { strokeDashoffset: "0" }], { duration: d, delay: start, fill: "forwards", easing: "ease-out" })`。若 `hasFill`：`path.style.fillOpacity = "0"`；push `path.animate([{ fillOpacity: "0" }, { fillOpacity: String(baseFillOpacity) }], { duration: d * 0.3, delay: start + d * 0.7, fill: "forwards", easing: "ease-in" })`（`0.7*d + 0.3*d = d`，恰好该项结束点完成，且终点为原透明度 `baseFillOpacity` 而非固定 1）。
      3. **纯填充（非虚线、非 `hasStroke`）路径**：不碰 dash 属性；`path.style.fillOpacity = "0"`；push `path.animate([{ fillOpacity: "0" }, { fillOpacity: String(baseFillOpacity) }], { duration: d, delay: start, fill: "forwards", easing: "ease-out" })`（消除旧代码对纯填充 path 做不可见 dash 动画的冗余 WAAPI 对象）。
  - **无有效 `paths` 的非路径项（文本/图片 `<g>`）**：`el.style.opacity = "0"`；push `el.animate([{ opacity: "0" }, { opacity: String(baseElOpacity) }], { duration: d, delay: start, fill: "forwards", easing: "ease-in" })`（保留 `baseElOpacity` 且 image `<use>` 上的暗色反色 filter 属性不动）。
- 所有 push 创建的 `Animation` 赋给新的局部数组后一次性赋给闭包 `activeAnimations`（WAAPI `el.animate` 创建即自动 play；暂停分支在外层或循环重建后立即同步处理）。
- `buildGeneration` 返回 `D`，并同时重置周期计时基准（见下）。

**F. 单代扁平状态机与周期时钟**：

- 闭包状态：`activeAnimations: Animation[] = []`、`timerId: ReturnType<typeof setTimeout> | null = null`、`cancelled = false`、`paused = !!opts.initialPaused`、`loopEnabled = !!opts.loop`、`cycleDuration = D`、`remainingMs = cycleDuration`（`pause` 时保存的距下次循环剩余毫秒，供测试与状态清晰）、`cycleElapsedMs = 0`（本周期已累计播放毫秒）、`cycleRunningSince: number | null = null`（当前未暂停片段起点 `now()`；暂停/未起跑为 `null`）。
- 时钟函数 `now()`：`typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now()`（测试用 fake timers 同步推进 `performance.now` mock，或 mock `global.performance.now = () => Date.now()` 配合 `jest.useFakeTimers()` 的现代 fake timers 自动 mock performance——Jest 27 现代假定时器会同时推进 `performance.now`，测试中显式断言）。
- 辅助 `getElapsedInCycle()` = `cycleElapsedMs + (cycleRunningSince !== null && !paused && !cancelled ? Math.max(0, now() - cycleRunningSince) : 0)`。
- `buildAndStartGeneration()`：
  - 先取消旧 `activeAnimations`、清 timer（调用 `clearTimer()` 仅清 `timerId` 不改 elapsed），调 `buildGeneration()` 得 `cycleDuration`；
  - `cycleElapsedMs = 0; remainingMs = cycleDuration;`
  - 若 `paused`：`cycleRunningSince = null`；对每个 `activeAnimations` 安全 `.pause()`（新建动画在 WAAPI 默认 play，立即 pause 会把 currentTime 设在 0/开始点并保持，且不启动 timer）；
  - 否则：`cycleRunningSince = now()`；若 `loopEnabled` 调 `scheduleTimer(remainingMs)`。
- `scheduleTimer(ms)`：先 `clearTimer()`；`remainingMs = Math.max(0, ms)`；若 `cancelled || paused || !loopEnabled || activeAnimations.length === 0` 则 `timerId = null` 直接 return；`timerStartedAt = now()`（或直接依赖 `cycleElapsedMs` 计算剩余），`timerId = setTimeout(onLoopTimer, remainingMs)`。
- `onLoopTimer()`：`timerId = null`；若 `cancelled || paused || !loopEnabled` return；调 `buildAndStartGeneration()` 开启新一代（此时 `cycleElapsedMs` 重置 0、动画全为新实例、timer 重新排 `cycleDuration`）。周期严格为 `D`。
- 控制器方法（每个 timer 和 WAAPI 调用都 try/catch 容错单个动画异常不影响其余清理）：
  - `pause()`：若 `paused || cancelled` return；先算 `cycleElapsedMs = getElapsedInCycle()` 并置 `cycleRunningSince = null`；`remainingMs = Math.max(0, cycleDuration - cycleElapsedMs)`；`clearTimer()`；`paused = true`；只对当前 `activeAnimations` 调 `.pause()`。
  - `play()`：若 `cancelled || !paused` return（**未暂停时重复 play 直接早退，不重播不叠 timer**）；`paused = false`；`cycleRunningSince = now()`；对当前 `activeAnimations` 调 `.play()`；若 `loopEnabled` `scheduleTimer(Math.max(0, cycleDuration - cycleElapsedMs))`。
  - `seek(time)`：若 `cancelled` return；`const t = Number.isFinite(Number(time)) ? Math.max(0, Number(time)) : 0`（负值 →0、NaN/Infinity→0）；对当前 `activeAnimations` 逐个 try `{ anim.currentTime = t; }`；更新 `cycleElapsedMs = t`、`remainingMs = Math.max(0, cycleDuration - t)`，若 `!paused` 则 `cycleRunningSince = now()`；若 `loopEnabled && !paused` 调 `scheduleTimer(remainingMs)`，否则 `clearTimer()`（暂停时不启动 timer）。适用于任意周期，因为永远只操作当前 `activeAnimations`。
  - `setLoop(next)`：`const nextEnabled = !!next; if (nextEnabled === loopEnabled) return; loopEnabled = nextEnabled; if (cancelled) return; if (!nextEnabled) { clearTimer(); return; }`（关循环只清未来循环 timer，**不动当前活动动画**，它们自然播完并靠 `fill:"forwards"` 保持终帧）；若开启循环且 `!paused`：`scheduleTimer(Math.max(0, cycleDuration - getElapsedInCycle()))`（从当前周期已播放进度算剩余；若当前非循环已播完 `elapsed >= D`，remaining 为 0，下一 tick 立即开启新一轮，行为可预期）。**不重新导出 SVG、不重建 WAAPI 动画、不调用 `.play()` 打断进度。**
  - `cancel()`：若 `cancelled` return；`cancelled = true; paused = false; cycleRunningSince = null;` `clearTimer()`；取消当前 `activeAnimations` 并清空数组 `[]`；`restoreOriginalInlineStyles()`（恢复干净静态画面，不留 `opacity:0` 或临时 dash）。此后所有方法第一行 `if (cancelled) ...` 早退，时钟推进不再有任何 timer 或新动画。
- **构建中途异常的内部回滚（责任收拢在 `animateSvg`，不泄漏半套 WAAPI）**：`buildGeneration()` 通过辅助 `trackAnimation(anim)` 把每次 `target.animate(...)` 返回的实例**立即推入本次局部 `nextAnimations` 数组**，不等到循环结束才整体赋值。`buildAndStartGeneration()` 对“构建新一代 + 初始暂停处理”包在 try/catch 中：任何一次 `animate()` 或 `pause()` 意外抛错时，catch 中先取消 `nextAnimations` 里**全部已创建实例**并清空数组、再 `clearTimer()`、再 `restoreOriginalInlineStyles()` 撤销已写入的临时内联样式，随后进入静态降级状态（`staticFallback = true`，之后控制器所有方法仅做幂等安全早退/清理，绝不新建动画或 timer），非生产环境记录一次 `console.error` 而不向外抛出。无 WAAPI 时也走同一个 `createStaticController()` 工厂返回合法接口（`cancel/pause/play/seek/setLoop` 全部幂等 no-op）。因此 Viewer 总能拿到合法 `AnimateSvgController`，画面保持/恢复完整静态可见 SVG，且 document 时间线上无残留半套动画。

**备选否决**：保留旧 D12 的 `buildCycle` 内 min-100ms、0.1 overlap 与 `currentDelay+1000`（那只是修多代复活，仍保留用户能感知的“选 5s 实际不 5s”缺陷 A6，所以本设计一并修正并让规格明确）；每轮循环克隆替换整棵 SVG DOM（会因替换节点导致外部引用/测试复杂度上升，单节点恢复 style 快照已足够精确且无内存代链）；用 WAAPI 原生 `onfinish` 串链推进（元素异步长链易在 pause/seek 时错位，单一周期 timer + 同步 WAAPI 更确定且便于 fake timer 单测）。

### D15. `Viewer.tsx` 两阶段导出/播放、降级与样式

文件：`src/animate/Viewer.tsx`。Props 保持 `{ elements, appState, duration, loop, version, paused }`（`version` 仍由父组件重播递增）。

- **数据获取**：`const actionManager = useExcalidrawActionManager();` `const files = actionManager?.app?.files;`（`BinaryFiles` 对象）。暗色布尔 `const isDark = appState.theme === THEME.DARK;`（`THEME` 从 `../constants` import；不用 `appState.exportWithDarkMode` 用户导出偏好）。`viewBackgroundColor = appState.viewBackgroundColor`。
- **refs**：`svgHostRef = useRef<HTMLDivElement | null>(null)`（专门承载命令式插入的 SVG）、`controllerRef = useRef<ReturnType<typeof animateSvg> | null>(null)`、`pausedRef`/`loopRef` 同步最新 props、删除未使用的 `svgRef`。
- **本地状态**：`const [sourceSvg, setSourceSvg] = useState<SVGSVGElement | null>(null)`（导出的**原始未变异** SVG，脱离文档保存，播放只使用它的 `cloneNode(true)`）、`const [failed, setFailed] = useState(false)`、`const [retryNonce, setRetryNonce] = useState(0)`。
- **最新值 refs（render 期间同步赋值，避免同一次 render 同时改多个 props 时被动 effect 读取旧值）**：`pausedRef = useRef(paused)`、`loopRef = useRef(loop)`、`viewBackgroundColorRef = useRef(viewBackgroundColor)`，在函数体中直接执行 `pausedRef.current = paused; loopRef.current = loop; viewBackgroundColorRef.current = viewBackgroundColor;`。controller 引用为 `controllerRef = useRef<ReturnType<typeof animateSvg> | null>(null)`；不使用旧 `svgRef`。
- **effect 声明顺序与职责固定为以下 1→4**（React 18 提交被动 effect 时先对整棵树执行全部 passive unmount/destroy，再按声明顺序执行 passive mount/setup）：

  **① `paused` 控制 effect（第一个声明，deps 仅 `[paused]`）**：若 `controllerRef.current` 非空，执行 `paused ? controller.pause() : controller.play()`。当 `duration` 与 `paused` 同一次 render 改变时，旧 controller 会在 passive unmount 阶段先被取消且 `controllerRef.current` 置 `null`，随后本 effect 的 setup 对 `null` 安全跳过，新 controller 由 ③ 以最新 `pausedRef.current` 创建；仅改 `paused` 时 ③ 不重跑，由本 effect 直接暂停/恢复现有 controller。

  **② 纯导出 effect（deps 严格为 `[elements, files, viewBackgroundColor, isDark, retryNonce]`，不含 `duration`/`loop`/`version`）**：

  - 每次 setup：`let cancelled = false;`；取消并清空 `controllerRef.current`；清空 `svgHostRef.current`；`setSourceSvg(null)`；`setFailed(false)`。若 `!elements.length` 直接 return（cleanup 仍返回 `() => { cancelled = true; }`）。
  - async 导出：`await exportToSvg(elements, { exportBackground: true, viewBackgroundColor, exportWithDarkMode: isDark }, files ?? {})`——第三参**永远传非 null 对象**（真实 `files` 或空对象 `{}`，绝不传 `null`）。resolve 后若 `cancelled || !svgHostRef.current` 则忽略；否则 `setSourceSvg(svg)`（不在此 effect 挂 DOM 或建动画）。
  - reject：仅当 `!cancelled` 时非生产 `console.error` 并 `setFailed(true)`、`setSourceSvg(null)`（React JSX 渲染本地化错误与重试按钮，生产同样显示，不静默空白）。
  - cleanup 返回 `() => { cancelled = true; }`；`retryNonce` 由错误区“重试”按钮 `setRetryNonce(n => n + 1)` 递增（强制重跑本 effect 重新导出）。

  **③ 时间轴构建 effect（deps 严格为 `[sourceSvg, duration, version]`，不含 `loop`/`paused`/`viewBackgroundColor`）**：

  - setup 先取消并清空 `controllerRef.current`，再清空 `svgHostRef.current`；若 `!sourceSvg` return。
  - `const liveSvg = sourceSvg.cloneNode(true) as SVGSVGElement;` 设 `liveSvg.style.width = "100%"`、`liveSvg.style.height = "100%"`、`liveSvg.style.maxWidth = "100%"`、`liveSvg.style.backgroundColor = viewBackgroundColorRef.current`、`liveSvg.setAttribute("preserveAspectRatio", "xMidYMid meet")`（不设 `objectFit`——CSS `width:100%` 覆盖导出固定像素 width 属性使小图可等比放大，根 `backgroundColor` 铺满整个 SVG 视口含 letterbox 区域并随暗色根 filter 一起反色，消除异色横带）。清空 host 后 `appendChild(liveSvg)`。
  - `controllerRef.current = animateSvg(liveSvg, { duration, loop: loopRef.current, initialPaused: pausedRef.current });`。`animateSvg` 自身负责无 WAAPI 与内部构建异常时的干净静态回退（见 D14），正常或回退都返回可调用的 `AnimateSvgController`；外层只对 `cloneNode`/DOM 挂载等不可恢复异常做兜底：catch 中清理 host 与非生产日志并 `setFailed(true)`（此时无法保证有效预览 SVG，显示错误+重试）。
  - cleanup：`controllerRef.current?.cancel(); controllerRef.current = null;`。`version` 变化（父组件 Replay）或 `duration` 变化只重跑 ③，不重跑 ② 的 `exportToSvg`。

  **④ `loop` 同步 effect（最后一个声明，deps 仅 `[loop]`）**：调用 `controllerRef.current?.setLoop(loop)`。首次挂载时 ③ 已用最新 `loopRef.current` 建 controller，本 effect 同值调用触发 `setLoop` 的 `next === loopEnabled` 早退；之后仅切 `loop` 时 ③ 不动，只更新当前 controller 循环模式；若 `loop` 与 `duration` 同次变化，③ 先按最新 `loopRef.current` 建新 controller，④ 再调同值 `setLoop` 为 no-op。

- **JSX（React 管理错误层、命令式只操作 host 子节点，二者 DOM 父级分离）**：外层 `<div className="AnimateModal__viewerInner">`（SCSS 设 `position:relative; width:100%; height:100%; min-height:0;`），内部渲染 `<div ref={svgHostRef} className="AnimateModal__svgHost" />` 与 `{failed && (<div className="AnimateModal__error" role="alert"><div>{t("other.animateError")}</div><Button size="small" type="primary" onClick={() => setRetryNonce(n => n + 1)}>{t("other.animateRetry")}</Button></div>)}`（`Button` 从 `antd` import，`t` 从 `../i18n` import）。点击重试只递增 `retryNonce` → ② 清理失败残留并重新导出 → `sourceSvg` 更新后 ③ 挂载克隆并播放 → `failed` 已为 false 错误层消失。

### D16. 受控 Modal 生命周期、`ToolButton` 透传与响应式

#### A. `ToolButton.tsx` 与 `ToolIcon.scss`

- `ToolButtonBaseProps` 增加 `"aria-disabled"?: boolean;`；在 `<button>` JSX 属性中显式加 `"aria-disabled"={props["aria-disabled"]}`（`ToolButton` 解构是直接用 `props.xxx` 形式，按现有写法补一行）。
- icon variant 类型改为 `onClick?(event: React.MouseEvent): void;`（`ToolButton.tsx:45`）。现有无参回调赋给带参函数类型在 TS 合法；内部 `onClick`（`:64`）已是 `(event: React.MouseEvent)` 并传 `props.onClick?.(event)`，类型与运行对齐。`"aria-disabled"` 不映射为 HTML `disabled`（保持空态按钮可 Tab 聚焦以朗读提示）。
- `src/components/ToolIcon.scss` 增加通用规则：`.ToolIcon[aria-disabled="true"]`（或文件内既有的 button 基类选择器嵌套 `[aria-disabled="true"]`，先读该文件顶部类结构匹配风格）设置 `opacity: 0.45; cursor: default;` 并在 hover 时不提亮/不变色（可用 `:not([aria-disabled="true"])` 约束已有 hover 规则或后置覆盖）。不加全局 `.disabled` 泛类名污染。

#### B. `AnimateButton.tsx`

- `ToolButton` 传：`type="icon"`、`title={t("other.animatePlay")}`、`aria-label={t("other.animatePlay")}`、`data-testid="toolbar-animate"`、`icon={PlayIcon}`、`aria-disabled={isEmpty || undefined}`，**去掉无效的 `className={isEmpty ? "disabled" : undefined}`**。
- `onClick` 保持空画布时 `message.info(t("other.animateEmptyDisabled")); return;`（不打开），非空 `setOpen(true)`。
- **渲染改为无条件挂载 `AnimateApp`**：`<AnimateApp open={open} onCancel={() => setOpen(false)} />`（去掉 `{open && !isEmpty && ...}` 外层条件）。`Modal` 自身初始 `open=false` 且未设 `forceRender` 时内部内容不会提前挂载，因此首次未打开页面不会运行 `exportToSvg` 或 WAAPI；首次打开后 `open` true→false 走完整受控关闭，`destroyOnHidden` 在关闭过渡后销毁 Viewer。
- 外部清空显式复位 `open`：新增 `useEffect(() => { if (isEmpty && open) setOpen(false); }, [isEmpty, open]);`。这样清空时 `open` 从 true 变 false（而不是组件突然消失且 state 残留 true），后续撤销/新增元素不会自动重弹；清空瞬间 `elements=[]` 也让 Viewer 导出 effect 清理旧控制器并清空 SVG host，无后台残留。

#### C. `AnimateApp.tsx`

- 移除 `animateModalStyles` inline 对象和 `import type { ModalProps }`（不再需要），移除 `styles` prop 交给 SCSS 单一来源；移除 `window.innerWidth < 500` 的本地 `isSmallScreen` state 与 window resize effect（不再只靠窗口宽度）。
- 紧凑判断基于**画布/实例状态宽度**与容器宽度：`const { container } = useExcalidrawContainer();` `const appState = useExcalidrawAppState();`（已有）。`const canvasWidth = container?.clientWidth || appState.width || (typeof window !== "undefined" ? window.innerWidth : 1024);` `const isCompact = canvasWidth < 640;`（`appState.width` 在画布 ResizeObserver 更新时随 App context 重渲染——打开 SimpleChat 侧栏挤压画布时 `appState.width` 变小会触发 `AnimateApp` 重渲染，解决窗口没 resize 但容器变窄的错位）。`appState.width` 类型在 `AppState` 中存在（`App.tsx:2055` 使用 `this.state.width`），TS 验证。
- `rootClassName={isCompact ? "AnimateModalRoot AnimateModalRoot--compact" : "AnimateModalRoot"}`（用 `clsx` 或模板字符串均可，`clsx` 已是项目依赖）。
- `Modal` props：
  - `open={open}`、`onCancel={onCancel}`、`footer={null}`、`centered`、`maskClosable={false}`、`destroyOnHidden`
  - `title={t("other.animateTitle")}`、`rootClassName` 如上（删除无 SCSS 引用的 `className="AnimateModal"` 或保留并在 SCSS 实际使用——选定省略 `className`，全部样式走 `.AnimateModalRoot` 与 BEM 子类）
  - `width={isCompact ? "calc(100vw - 16px)" : "min(1200px, calc(100vw - 32px))"}`（CSS `min()` 是合法 width 字符串；`style` 不再传 `top`，若需 maxWidth 保护只传 `style={isCompact ? { margin: "8px auto" } : { margin: "0 auto" }}`——`centered` 默认 margin 由 antd 处理，最稳妥是**完全不传 `style` 或只传无 top 的小屏 margin**，让 `centered` 正常垂直居中）。实施时验证 `.ant-modal` computed `top` 为 0（`centered` 容器内）且视觉居中无下移。
  - `afterClose={() => { setPaused(false); }}`（关闭动画结束、Viewer 已销毁后清暂停态，不在淡出过程中恢复播放）。
  - `getContainer`：`const getModalContainer = () => container || document.body;`（稳定用 `useCallback([container])` 或直接函数 prop——rc-dialog 对函数引用变化会重新 portal？每次 render 新函数引用可能导致 React 重挂 portal？antd `getContainer` 每次 render 内部调用返回相同 DOM 节点时 rc-portal 不重建容器；为稳妥用 `useCallback(() => container || document.body, [container])` 固定引用）。同理 `AnimateConfig` 的 `getPopupContainer` 用 `useCallback` 依赖 `container` 固定引用。
- 状态与回调：
  - `duration` 初值 `10000`、`loop` 初值 `false`、`version` 初值 `0`、`paused` 初值 `false`（`AnimateApp` 常驻后 `duration`/`loop` 在同次工具栏挂载内跨开关记忆）。
  - `handleDurationChange = (next: number) => { setDuration(next); setPaused(false); }`（修改时长自动恢复播放并从 0 开始；Viewer 的 duration 依赖触发在缓存 `sourceSvg` 上重建时间轴，不重跑 `exportToSvg`）。
  - `setLoop` 直接传 `setLoop`（只切循环模式，Viewer `setLoop` 不打断进度）。
  - `handleReplay = () => { setPaused(false); setVersion(v => v + 1); }`（重播始终复位暂停并从头）。
  - `open` 边沿自动从头播放 effect：用 `prevOpenRef = useRef(open)`，`useEffect(() => { const prev = prevOpenRef.current; prevOpenRef.current = open; if (open && !prev) { setPaused(false); setVersion(v => v + 1); } }, [open])`。这样每次关闭后重新打开（`duration`/`loop` 保留）都会 `version+1` 让 Viewer 在当前 `sourceSvg` 上重建从 0 播放，无需重导 SVG；首次挂载 `prevOpenRef.current` 初值等于 `open`（若首次渲染 open=true 直接挂载，Viewer 初次挂载 effect 本就从 0 播，也不重复 version+1）。`paused` 在关闭期间保留旧值也没关系：Viewer 在 `destroyOnHidden` 后已卸载，重开时 `setPaused(false)` 批处理保证 Viewer 挂载收到 `paused=false`。

### D17. i18n 新增键、README 与文档同步

#### A. 新增语言键（只写入 `en.json` 和 `zh-CN.json`，小语种靠 `en` 回退，不填机翻或 `{defaultValue}`）

- 对话公开 labels（12 个新键 + 复用 `chatPanelTitle` 作 `title`）： | key | en | zh-CN | | --- | --- | --- | | `chatLabelNew` | `New chat` | `新会话` | | `chatLabelThreads` | `Conversations` | `会话` | | `chatLabelSettings` | `Settings` | `设置` | | `chatLabelClose` | `Close` | `关闭` | | `chatLabelDeleteCurrent` | `Delete current chat` | `删除当前会话` | | `chatLabelPlaceholder` | `Ask about or edit the canvas…` | `询问或编辑当前画布…` | | `chatLabelComposerHint` | `Enter to send · Shift+Enter for new line` | `Enter 发送 · Shift+Enter 换行` | | `chatLabelSend` | `Send` | `发送` | | `chatLabelStop` | `Stop` | `停止` | | `chatLabelStopping` | `Stopping…` | `停止中…` | | `chatLabelEmptyTitle` | `Start a conversation` | `开始对话` | | `chatLabelEmptySubtitle` | `Ask about your canvas or draw with tools` | `询问画布内容，或通过工具绘制图形` |
- 对话设置插槽说明与链接/主题按钮（8 个新键）：
  - `chatScopeNote` / `chatBaseUrlNote` / `chatProviderNote` / `chatKeySecurityNote` / `chatLegacyKeyHint`（按 D9 第 1–5 点内容给出完整自然语句，zh-CN 与 en 一一对应，不直接拼接长字符串在代码里硬编码）；
  - `chatSourceLink`（`SimpleExcalidraw (open source)` / `SimpleExcalidraw 开源仓库`）、`chatUpstreamLink`（`SimpleChat (upstream)` / `SimpleChat 上游开源项目`）；
  - `chatFollowThemeButton`（`Follow app light/dark theme` / `跟随应用明暗主题`）。
  - 其中 `chatScopeNote`、`chatBaseUrlNote`、`chatProviderNote`、`chatKeySecurityNote` 内若需举例 URL，可用 i18n 插值参数或静态示例文案，避免 `t` 把 URL 当占位符误替换；直接用自然语句写完整字符串最简单。
- 动画新增 3 键：
  - `animateResume`：`"Play"` / `"播放"`
  - `animateError`：`"Animation preview could not be rendered. Please retry."` / `"动画预览渲染失败，请重试。"`
  - `animateRetry`：`"Retry"` / `"重试"`
- 繁中既有键修正（`zh-TW.json` 与 `zh-HK.json`）：
  - `other.animateTitle` → `"Excalidraw 動畫"`
  - `other.animatePause` → `"暫停"`
  - `other.animateEmptyDisabled` → `"空白畫布無法播放動畫"`
- `zh-CN.json` 中 `chatPanelTitle` 已存在（检查现值若为中文则沿用；若英文 `"AI Chat Assistant"` 在 `zh-CN` 中也补为 `"AI 对话助手"`，同步核对 `chatToggleLabel` 为 `"Chat"` 可接受或改 `"对话"`——先读当前 zh-CN 值，最小必要修改，保持工具栏/tooltip 一致）。其他 5 个小语种新增键**不写入**（由 `t` 回退 en）；经典旧键按 D4 清除；`node scripts/build-locales-coverage.js` 最后运行一次并检查 `percentages.json` diff 只含数字更新。

#### B. 文档重写（`README.md`、`README.en.md`、`src/vendor/simplechat/README.md`）

- `README.md` 与 `README.en.md`：
  - 首行语言切换图片语法 `![...]` 改为合法 Markdown 链接（中文 README 指 README、英文 README 指 README.en.md，文字链接非图片）。
  - 特性列表删除 `AI Modal`、Mermaid 转换、经典“替换/插入/新建画布”和 PDF Prompt 上传相关条目，改为真实的 SimpleChat 画布对话能力（读取选区/场景摘要工具、追加并安全插入元素、OpenAI 兼容云端模型与可选 Chrome 内置 Nano 纯聊天、消息时间戳/日期分隔线、Markdown/代码块/附件图片、会话搜索与隔离历史）与动画预览准确描述。
  - 重写 AI 助手章节（删掉 `### 旧版 AI Modal` / `### Legacy AI Modal` 整节和 Shift+点击说明）：
    - 入口：工具栏 AI 按钮或右侧边缘 Chat 标签打开对话面板；首次打开后懒加载并保活，关闭不中断回复，切画布切换历史库。
    - 设置与作用域：Chat ⚙ 是唯一模型/密钥/提示词/主题配置入口；AI 配置存 `localStorage["simpleexcalidraw-chat:ai-settings"]`（`settings-storage-key="simpleexcalidraw-chat"`），主题与工具样式存 `simpleexcalidraw-chat:settings`，均在本应用所有画布间全局共享；宽度在 `simplechat:sidebar-width`；历史在按画布区分的 IndexedDB 库 `simplechat:simpleexcalidraw-chat-<画布名>`。说明“全局”指同一 origin 的 SimpleExcalidraw 内（跨标签持久化同步，内存 Key 按页面共享），不与同源其他默认全局 SimpleChat 实例串配置，也不跨域名共享。
    - Key 规则：默认不勾“记住 API Key”时只存页面内存（刷新即清），勾了才写 localStorage（提示 XSS 风险、公用电脑勿勾）；**升级迁移说明**：旧经典 Base URL/Model 自动一次性迁移到新全局 AI 键；旧 localStorage 明文 `secret` 会清除、旧 sessionStorage 密钥桥接退役，旧会话里仅有旧 Key 的用户需在 ⚙ 重新输入一次；后续切画布/关面板不丢会话 Key。
    - Base URL 格式：填基础地址（如 `https://api.openai.com/v1`），**不要包含 `/chat/completions`**（上游原生输入框只去尾斜杠，若粘贴完整 completions URL 会拼出双后缀导致请求 404）；默认模型 `zai-org/GLM-5.3-Flash`；`my-` 混淆 Key 上游支持但不在文档鼓励存放明文。
    - Provider 说明：`openai`（OpenAI 兼容 SSE，支持 `get_selection`/`get_scene_summary`/`insert_elements` 画布工具与图片附件）与 `chrome-ai`（Chrome 内置 Gemini Nano，需浏览器启用 Prompt API，**不支持工具调用和图片附件**，只能纯对话且界面有提示）。
    - systemPrompt 与上下文：默认全局 systemPrompt 播种画布助手规则、用户可在 ⚙ 修改并全局生效；实时选区/场景信息由模型调用读取工具按需获取（切画布后当前画布名/语言由 `get_scene_summary` 返回，不会把旧画布选区写死在 systemPrompt）。
    - 环境变量段：删除 `REACT_APP_AI_API`、`REACT_APP_AI_MODEL` 配置样例和 `REACT_APP_AI_SECRET` 旧弹窗说明，明确这两个经典变量已随旧弹窗移除；vendor bundle 默认构建不内联本机 `.env` OpenAI Key（禁止用 `--with-env` 产物提交）。删除 `api/README.md` 链接。
    - Vendor 更新段：改为在 SimpleExcalidraw 根目录运行 `yarn sync:simplechat`（支持 `-- --source ../SimpleChat` / `-- --dist ../SimpleChat/dist` / `-- --help`；干净上游默认直接执行上游 `build-min.mjs --no-copy`，不同步污染 SimpleMind；脏上游需先处理或显式 `--allow-dirty` 联调），说明同步三件套 + `manifest` 哈希校验 + `LICENSES.txt` 署名；**不要**再写 `cd ../SimpleChat && yarn build:min` 默认双仓拷贝命令（或明确警告默认命令会改 SimpleMind，推荐本仓库脚本）。
    - Node/工具链最小说明：只更新与 vendor 构建/本仓库测试相关的准确命令（如 `yarn test:app --watchAll=false`、`yarn test:typecheck`），Node 版本管理改动留给旧提案保留任务，避免两份提案同时抢改 `.nvmrc`。
  - `src/vendor/simplechat/README.md` 手写部分说明：此目录包含上游三件套 + 生成的 `index.d.ts`/`index.d.ts` 对应 `index.js`（已有）+ `LICENSES.txt`；本仓库通过 `yarn sync:simplechat` 更新并校验，min.js 与 min.d.ts 均不手改；保留 `<!-- BEGIN SC-PROVENANCE -->` / `<!-- END SC-PROVENANCE -->` 块供脚本维护；说明全局拆键键名与默认无密钥内联保证。

### D18. 测试策略：防假绿、隔离与真实浏览器验收

1. **环境基线先复位**（在改业务逻辑前先做依赖卸载任务组并记录）：
   - `yarn remove mermaid react-pdftotext` → `yarn install --frozen-lockfile` → 验证 `yarn why canvas`/`yarn why @types/d3-dispatch` 不存在、`yarn test:typecheck` 退出码 0、`CI=true yarn test:app --watchAll=false --runTestsByPath src/math.test.ts src/element/bounds.test.ts` 实际执行非零用例且通过。
   - **立刻跑一次改动业务代码前的全量 `CI=true yarn test:app --watchAll=false` 记录基线**（此时 `canvas` 已移除、功能尚未改），保存套件数/失败用例名清单到实施记录。旧提案曾记录 Node 25 下 `linearElementEditor.test.tsx` 在字体度量/选中态下可能有失败——本变更不把它当作自己的回归，也不为它加预加载 hack；若基线有非相关失败，后续验收要求**所有覆盖本变更的测试 100% 通过，且全量套件相对该基线零新增失败**，并在交付说明逐项列出未修复的非相关既有失败（若可用 Node 20 临时运行，也记录 Node 20 对照结果，绝不批量 `-u` 覆盖快照）。
2. **Vendor 契约测试必须跑真实字节**（`src/vendor/simplechat/simplechat.contract.test.ts`，配合 D3 transformer 直接 import `./simplechat.min.js` 和 `./index.js`）：
   - `beforeAll` 补 jsdom 16 缺失的最小环境 stub（不 mock bundle 本身）：`window.matchMedia`（返回 matches:false、addEventListener/removeEventListener/addListener/removeListener/dispatchEvent 等）、`global.ResizeObserver`（observe/unobserve/disconnect）、`Element.prototype.scrollTo`/`HTMLElement.prototype.scrollTo` 与 `scrollIntoView`（如上游调用）、必要的 `window.visualViewport` 只读 stub；`fake-indexeddb/auto` 已在 `setupTests.ts` 提供。若实测还缺具体 API（如 `CSS.escape` 或 `HTMLDialogElement`），按错误精确补最小 stub 并记录在测试注释。
   - 静态与哈希断言：读取磁盘 `simplechat.min.js` 和 `simplechat.min.d.ts` 计算 `crypto.createHash("sha256")`，与 `simplechat.manifest.json` 的 `sha256`、`files` 完全一致；manifest `sourceCommit` 40 hex、`dirty` 为 boolean（干净交付基准测试断言 `sourceCommit === "d17a317..." && dirty === false`，未来显式升级时同步更新该基准常量）；`files` 两键齐全；d.ts 文本不含 `@simplechat/` 和相对 `packages/` import；`index.d.ts` 存在且含 `export * from "./simplechat.min.js"`；`LICENSES.txt` 含上游 `LICENSE` 全文关键段和 `marked` MIT/John Gruber 段；`README.md` 含成对 provenance 标记。
   - 导出与方法断言：`Object.keys(sc).sort()` 恰等于预期 13 个运行时导出名字排序数组；`Object.keys(vendorIndex).sort()` 相同；`sc.SimpleChatElement.observedAttributes` 排序后等于 12 个属性数组；`prototype` 上 `setConfig, setTools, registerTool, unregisterTool, setLabels, setFeatures, setTheme, applyThemeCss, setToolStyle, focusComposer, getWidth, setWidth, sendMessage, stop, newThread, selectThread, getThreads, getCurrentThreadId` 均为 function；宽度常量 320/720/400/640、`SC_WIDTH_STORAGE_KEY === "simplechat:sidebar-width"`、`DEFAULT_MODEL === "zai-org/GLM-5.3-Flash"`。
   - **真实挂载与原生设置保存链路**（不调用私有方法）：创建两个元素，为隔离模块级 `sessionAiKeys` 跨用例残留，**每个测试用唯一测试命名空间** `ns = \`sc-contract-${testCounter++}\``（最后一个固定落点用例单独验证 `"simpleexcalidraw-chat"` 并在最后通过原生设置覆盖清理或放最后执行）：
     - `<simple-chat settings-storage-key=ns storage-key="simpleexcalidraw-chat-A" layout="panel">` 与第二个同 `settings-storage-key`、不同 `storage-key="...-B"` 元素 append 到 document.body；
     - 点击第一个元素 shadow 内 `[data-act="settings"]` 打开设置抽屉；在 shadow 内找 `input[data-field="apiBaseUrl"]`、`input[data-field="apiKey"]`、`input[data-field="model"]` 设 value 并 `dispatchEvent(new Event("input", { bubbles: true }))`，checkbox `input[data-field="rememberKey"]` 保持 `false`（若初值 false 不动，确保 dirty 状态按需要触发——只改 Key 已 dirty）；监听 host `sc-settings` 收集 detail；点击 `[data-act="settings-save"]`（`.click()`）。
     - 断言：`localStorage` 存在 `${ns}:ai-settings` 且解析后不含 `apiKey`（`rememberKey:false`）、`apiBaseUrl/model` 正确；`${ns}:settings` 若存在只由外观字段更新（不含被改写的 `apiKey`）；`localStorage` **不存在** `simplechat:global-ai-settings`（或预先放一个 sentinel 字符串在 `simplechat:global-ai-settings` 验证它完全未被读写改变——更好用 sentinel 断言绝不被碰！）；`sc-settings` detail 不含 `apiKey`；**第二个同 AI 键元素调用公开 `apiKey` getter 返回刚保存的非记忆 Key**（验证同页共享）；把第一个元素 `setAttribute("storage-key", "simpleexcalidraw-chat-C")` 并等待微任务/短暂 tick（`switchStorageKey` 是 async，断言轮询直到 `getCurrentThreadId` 或线程列表稳定且超时上限 1s）后 `apiKey` 与 Base URL/Model 仍生效、工具仍注册（先 `el.setTools([toolSpy])` 切键后验证 `setTools` 注册保留——可通过再读或触发行为验证公开状态）。
     - 另测 `rememberKey:true` 分支：勾选 checkbox（`.click()`）改 Key 保存 → localStorage `${ns}:ai-settings` 含 `apiKey` 与 `rememberKey:true`，第二个实例经 `notifyLocalAiSaved` 同步后 getter 为新 Key。测完移除 DOM 元素（触发 `disconnectedCallback` 取消订阅与清理 listener），清理本用例 localStorage 键。
   - 契约测试一个 describe 块顺带验证 JSX 类型编译（`const _check: JSX.IntrinsicElements["simple-chat"] = { "settings-storage-key": "x", "width-storage-key": "w", provider: "openai" }` 或 `React.createElement("simple-chat", { "settings-storage-key": "x" })` 在 `tsc` 下通过）。
3. **纯函数优先单测**：
   - `src/ai/safeParseJson.test.ts`：纯 JSON 数组/对象、围栏、前后说明文字、`{elements}` 包裹、尾逗号修复、坏文本返回 `null`、含 `alert()`/函数代码输入不执行代码。
   - `src/ai/chatSettingsBridge.test.ts`：内存 fake `local`/`session`（记录调用顺序、可注入指定 key 的 get/set/remove 异常）覆盖 D7 全部矩阵：URL 规范化（`/v1/chat/completions` → `/v1`、裸 `.../completions` 后缀去除、尾斜杠、空值忽略）；目标 `null` 时按候选优先级合成、静态 systemPrompt 种子；目标 `{}` 或缺 `systemPrompt`/`apiBaseUrl` 已存在时**原字节不改写、不回填、不播种**；原生 `themeId`+`rememberKey:true` Key 保留 vs `rememberKey:false` 残留 Key 丢弃 vs classic `secret` 绝不入目标；classic localStorage 擦除 `secret` 且保留其他字段（坏 JSON classic 重写 `{}`）；session 旧键删除；MARKER 最后写且存在即早退；模拟 TARGET 写成功但 MARKER 首次抛错 → 用户随后修改目标 → 第二次运行不覆盖目标、只补完清理和 MARKER；存储全抛错不向外抛异常。
   - `src/ai/chatPanelModel.test.ts`：宽度 320/720 夹取、NaN/Infinity 默认 400、640/641 窄屏分界、900px/700px 视口主画布保护；`read/writeChatThemeMode` 存储异常与非法值回 auto；`shouldSwitchToUserTheme` 只在非空合法主题 ID 且不等于当前 auto 默认时为 true。
   - `src/ai/simpleChatTools.test.ts`：mock `randomId` 恒为 `"collision"` 验证有界分配器不挂死且所有输出 `id` 唯一；重复旧 ID 输入各元素 `id` 唯一且内部引用指向首项一致映射；分组全新映射无旧 gid 回退；内部 `containerId`/`frameId`/`boundElements`/首尾 binding 重映射、外部引用置 `null`/剔除；`insert_elements` schema `elements.type === "array"`、`items.type === "object"`；`get_scene_summary` 含 `language`、`selectedCount` 对 `{a:true,b:false}` 为 1；API null 返回 `{ok:false}` 不抛；坏输入/`restoreElements` 结果为空/`updateScene` 抛错不改场景或返回失败；插入只追加（原元素对象 ID/位置/数量不变）、重叠整体平移 48px 间距且非有限 bounds 不 NaN；用 spy 调用顺序断言 `getSceneElements` 的放置读取发生在 `withNewIds` 之后且紧邻 `updateScene`（实现时可把放置读取函数注入或简单断言 handler 中 `getSceneElements` 最后一次调用紧邻 `updateScene` 前，无中间异步边界）。
4. **封装与面板测试隔离 bundle 副作用但不断言假存储**：
   - `src/components/SimpleChatSidebar.test.tsx`：顶部 `jest.mock("../vendor/simplechat/simplechat.min.js", () => ({}));`（factory mock 在模块注册层拦截副作用 import，不加载真实文件，故不会触发 `import.meta`；type import 编译期擦除不受影响）。`beforeAll` 用 `customElements.get("simple-chat") || customElements.define("simple-chat", FakeChatElement)` 注册假元素类，prototype 定义 `setConfig/setTools/setLabels/setFeatures/setTheme/applyThemeCss/setToolStyle/focusComposer/getWidth/setWidth` jest 可 spy 方法与 `apiKey` getter、`open` property。测试覆盖 D8 每个分支（稀疏 config 单次 setConfig、null/空串透传、无属性 setter 重复写、HTML 属性无 `api-base-url`/`model` 常驻覆盖、`setTools` 对账与同名 handler 更新、theme 非空 → 空调 `setTheme("")`、themeCss 非空 →`undefined`/`""` 清覆盖、事件透传 `phase` 与最新 callback、卸载解绑、原生 slot 子节点 light DOM 关系与卸载无错、Escape 在 host 冒泡被 `preventDefault`/`defaultPrevented` 并触发关闭而非 Escape 键不触发、无内部层时事件到 host）。
   - `src/components/SimpleChatPanel.test.tsx`：mock `../components/SimpleChatSidebar`（或相对 `./SimpleChatSidebar` 按测试文件位置）为 `forwardRef` 测试替身，用 props 回调手动触发 `onSettings`/`onResize`/`onClose`，通过 `useImperativeHandle` 暴露 handle spy；mock `../ai/chatSettingsBridge` 的迁移入口验证只在首次挂载调用一次且早于 child 渲染记录（调用顺序 log）；验证无 `key={storageKey}`（切 storageKey 子组件不 unmount/remount）、`hidden`/`inert`/`aria-hidden` 随 open 切换、`settingsStorageKey` 固定 `"simpleexcalidraw-chat"`、`storageKey` 随 prop 变、稳态 `config` 不含 `apiKey`/`apiBaseUrl`/`model`/`systemPrompt`/`provider`（`toEqual({ temperature: 0.6 })`）、children 只有一个 `slot="settings"` 根节点且无经典按钮；`onResize({width, phase:"move"})` 多次调用根 CSS 变量更新但 React 探针 render 计数不增加（rAF mock 手动 flush 验证 resize 事件节流一次），`phase:"end"` 提交 state 并按视口二次夹取调 `setWidth`；auto/user 主题 state 与 `setTheme` 链路（通过 props.themeId 断言 auto 传 `bw`/`terminal`、user 传 `""`、恢复按钮点击回 auto）；labels 13 键随 lang 切换为 en/zh-CN 且不残留上游中文默认。
   - `src/components/AiButton.test.tsx`：用 `ExcalidrawContainerContext.Provider`（从 `./App` 导出，已在 `App.tsx:296` export）提供 `{ container: div, id: "t" }` 渲染简化 `AIButton`；断言按钮点击和 `{ shiftKey: true }` 点击都各发一次 `simpleexcalidraw:open-chat`（detail.focus true、cancelable true），不渲染任何 `.ant-modal`/`.AiModal`，`localStorage` 不被写入，手动发 `open-ai-modal` 无任何弹窗出现。
5. **动画纯控制器与 Viewer 测试（显式 WAAPI mock，拒绝假绿）**：
   - 测试工具函数 `installWaapiMock()`：保存原 `Element.prototype.animate` 与 path `getTotalLength`，在 `beforeEach` 设置 `Element.prototype.animate = jest.fn(function (keyframes, timing) { const anim = { keyframes, timing, currentTime: 0, playState: "running", play: jest.fn(), pause: jest.fn(), cancel: jest.fn(), ... }; createdAnimations.push(anim); return anim; })`；`afterEach` 恢复并用 `jest.useRealTimers()`。用 `jest.useFakeTimers()`（modern fake timers 同时接管 `performance.now`）并 `jest.setSystemTime` 或 `advanceTimersByTime` 同步推进（若 performance.now 未随 advance 推进，额外 `jest.spyOn(performance, "now").mockImplementation(() => Date.now())`——fake timers 下 `Date.now()` 与定时器同步，是最稳做法）。
   - `src/animate/animate.test.ts` 覆盖：
     - 纯 `computeTimeline`：10 等权 5000ms 末项结束在 5000（±1e-6）；200 等权 5000ms 每项约 25ms、末项结束 5000；非正/NaN duration 回退 10000；空 metrics 安全。
     - 真实 `exportToSvg` 小集成或手工 SVG 顶层含背景 `<rect>` + `<g><path/></g>` + 空 `<mask>` + 带 binding 箭头 `<g mask>` 与相邻 `<mask><rect/></mask>` + `<symbol>` + `<defs>`：断言只有可绘制 `<g>`/`<a>` 内容产生动画和初始隐藏，背景 rect/mask/symbol 原 `style` 不变，mask 内 path 不计入长度。
     - 虚线 `stroke-dasharray="8 8"` 全过程和 `cancel` 后属性不变、`style.strokeDasharray` 未被写成长度；纯填充 `stroke="none"` 无 `strokeDashoffset` keyframe 动画但有 `fillOpacity` 动画；`fill-opacity="0.5"` 的 fill 动画终点 keyframe 为 `"0.5"`。
     - `initialPaused:true` 所有首代 `pause` 被调、timer 数为 0（`jest.getTimerCount()`），推进 6000ms 无新 `animate`；`loop:true` 周期在 5000ms 触发而非 5500ms。
     - 循环跨 ≥3 轮后记录实例代际：每个新代实例打标签，在最新周期调用 `pause()`/`play()` 断言**仅最新一代实例**的 `pause/play` spy 被调，所有历史已 cancel 实例 spy 调用次数为 0；`jest.getTimerCount()` 始终 ≤1（未暂停 loop 时恰为 1）；跑 50 轮后再次验证无累积（控制器闭包无法直接读内部数组时通过副作用 spy 调用矩阵验证旧代不再被触碰，内存方面用行为代理而非脆弱堆快照）。
     - 暂停 400ms 后等 500ms 再 play 只在剩余时间触发下一周期（配合 performance.now→Date.now mock）；重复 pause 幂等；`seek` 在循环第 2 轮以后仍设置当前代 `currentTime`，暂停时 seek 不启动 timer，播放时按 `max(0,D-t)` 重排；`setLoop(false)` 不清空/取消当前 `activeAnimations`（当前代实例未新增 `cancel` 调用、timer 清 0），`setLoop(true)` 按当前周期已流逝时间排剩余 timer；`cancel` 幂等并恢复每个元素原始 `style` 属性字符串（含原本无 style 属性移除），之后所有方法调用零副作用。
     - 无 WAAPI（临时置 `Element.prototype.animate = undefined as any`）调用 `animateSvg`：返回的控制器方法齐全，不抛错、不写任何元素 inline `opacity`/`strokeDasharray`、无 timer。
   - `src/animate/Viewer.test.tsx`：`jest.spyOn(exportModule, "exportToSvg")`（或直接 `jest.mock("../scene/export", ...)` 对纯 Viewer 单测 mock 导出，再另保留一个用真实 `exportToSvg` 的图片/暗色集成断言）返回可控 deferred Promise 与带 `<rect>`/`<g><path/></g>` 的可控 SVG；`Element.prototype.animate` mock 已装。断言：
     - `exportToSvg` 第 2 参 `exportWithDarkMode` 随 `appState.theme` dark/light 为 true/false、第 3 参传入 `files` 对象（非 null）；图片场景（可构造含 image element 的 fixture 或用真实 `exportToSvg` + fixture fileData）生成 `<use>`。
     - 两次 prop 更新导出、第一次晚 resolve 时只挂载第二次 SVG；unmount 调 controller `cancel`。
     - 修改 `duration` **不增加** `exportToSvg` 调用次数（断言仍为 1），但创建新 controller 且从头开始（spy 新控制器/新动画 delay 0 起）；修改 `loop` 既不增加导出次数也不重建 controller，只调 controller `setLoop`。
     - SVG inline `width === "100%"`、`height === "100%"`、`backgroundColor` 已设、无 `objectFit`；无 WAAPI 时容器内仍有完整 SVG 且无元素 inline opacity 0；`exportToSvg` 首次 reject 显示 `role="alert"` 本地化错误与重试按钮、点重试后第二次成功挂载且 alert 消失；`exportToSvg` 第二次仍未 resolve 前卸载不挂载迟到结果。
6. **组件、Select DOM、主题 token 与画布键盘集成测试**：
   - `src/excalidraw-app/antdTheme.test.ts`：调用 `createAntdThemeConfig(false/true)`，用 `getDesignToken`（`import getDesignToken from "antd/lib/theme/getDesignToken"` 按 CJS 互操作断言）算 token；纯相对亮度 helper（自己用 `RGB` 公式算 WCAG relative luminance，不调用 FastColor 不存在的方法）断言：
     - `colorPrimaryBg` 不是无彩色灰（`#404040`/`#0e0e0e` 排除），`Select.optionSelectedBg/optionSelectedColor` 或对应 resolved `colorText` 对比度 ≥4.5（亮 9.68/暗 5.04）；`optionActiveBg` 对比度 ≥4.5（亮 9.18/暗 6.21）；`colorPrimaryHover` 亮 `#5b57d1`/暗 `#b2aeff`；`colorTextPlaceholder` 合成对比度 ≥4.5；主按钮色对 ≥4.5。
     - SCSS 静态读取断言包含 `.ant-select-content-value`、`.ant-select-open`、`.animate-select-dropdown`，且**不包含** `.ant-select-selector` 和 `.ant-modal-footer`，不存在无配对 `!important` 的重复 padding（检查 SCSS 不含 `!important` 或仅限明确白名单——本设计动画 SCSS 目标 0 个 `!important`）。
   - `src/animate/AnimateModal.test.tsx`（组件 + 真实 antd 6 DOM + 真实 `<Excalidraw>` 键盘集成）：
     - `ToolButton` 单测：`aria-disabled` 透传到 `<button>`、icon onClick 收到 event 对象。
     - `Select` v6 DOM 契约：挂载带 container provider 的 `AnimateConfig` 或完整 `AnimateApp`（在 `<Excalidraw>` 内通过自定义子组件渲染触发按钮最稳，保证 `useExcalidrawContainer` 非空）：`querySelector(".ant-select")` 非空、`.ant-select-selector` 为 `null`、`.ant-select-content-value` 文本 `"10s"`；对 `.ant-select` `fireEvent.mouseDown`（若 antd v6 需要点在 `.ant-select-content` 或 selector 根——按实测触发打开，断言 `.ant-select-open` class 出现）展开下拉，断言当前 container 内存在 `.animate-select-dropdown` 且其中有 `.ant-select-item-option-selected` 文本含 `10s`，且下拉节点不在 `.AnimateModalRoot` 内但同在 `.excalidraw` 内（验证 SCSS 兄弟作用域路径正确）。`AnimateDialog.scss` 不做 jsdom computed 颜色断言（jsdom 不加载 SCSS），由上面的 token 计算测试 + 浏览器实测覆盖真实颜色。
     - 弹窗受控开关/状态：在测试 wrapper 中用 state 控制 `<AnimateApp open={...}>`（或渲染 `<AnimateButton>` 模拟真实父子）→ 修改 Select 到 `30000`（在测试里直接 fireEvent 或通过 `onChange` 触发器选择 `30s` 选项）与 Loop Switch，点关闭 → 断言传入 Modal 的 open 变 false 后内容在 `destroyOnHidden` 关闭流程后卸载（用 `waitFor`/`findBy` 并配置 timeout，不硬编码 `sleep`），焦点在 `afterClose`/关闭完成后回到触发按钮；重开弹窗 `duration`/`loop` 保留但按钮为 `Pause`/`暂停`（paused false）。外部 elements 变空 effect 复位 open、再加元素不重开；空态按钮 `aria-disabled` 点击只弹 message。
     - **键盘穿透集成**（关键防数据丢失测试）：用 `src/tests/test-utils.ts` 渲染 `<Excalidraw handleKeyboardGlobally={true}>`（参考现有 `zindex.test.tsx`/`dragCreate.test.tsx` 用法）并在内部 children 渲染打开动画弹窗的测试触发器（或直接渲染 `<AnimateButton />`），预置 1 个矩形/箭头并选中（`h`/`GlobalTestState` 或 `api` 设置 `selectedElementIds`）。WAAPI 和 `getTotalLength` mock 装好。打开 Modal 后分别在以下元素上 focus 并派发事件（**不用固定 target=document 的 `Keyboard.keyDown` 作为唯一测试**，必须 `fireEvent.keyDown(targetEl, ...)` 和 `fireEvent.keyUp(targetEl, ...)` 让真实冒泡走到 document）：初始 focus 的 dialog 容器/哨兵、暂停按钮、重播按钮、Switch、Select 的 `.ant-select-input`、以及下拉打开后的选项节点。按键矩阵：`Delete`、`Backspace`、`ArrowLeft/Right/Up/Down`（含 keyup）、`Space`（含 keyup）、`5`、`r`、`Enter`、`q`、`Ctrl/Cmd+z`、`Ctrl/Cmd+d`、`Ctrl/Cmd+a`、`Ctrl/Cmd+s`、`?`、`Alt+r`。每个动作后断言：画布元素未 `isDeleted` 且 x/y 不变、选中集合不变、`activeTool.type` 不变、history 未回退（用 scene elements version 或 spy `actionManager` 效果/历史栈对比，选最稳定可观察状态）、`viewModeEnabled` 为 false、`appState.openDialog` 为 `null`、Modal 仍打开；并断言在 Select input 上按 ArrowDown/Enter 等 Select 自身功能未被 `preventDefault`（事件 `defaultPrevented` 来自 Select 而非我们的 guard——我们的 guard 不 preventDefault，检查 guard 单独纯函数测试返回 true 且不 mutate event）。再测下拉展开按 Esc 只关下拉不关 Modal，再按 Esc 关 Modal 且选中集合不变。最后测当焦点在弹窗内但直接对 `document` 派发 keydown 时也被 activeElement 分支拦截。
7. **存储与容器生命周期小回归测试**：
   - `src/excalidraw-app/data/chatStorageKeyReservation.test.ts`（文件名特意不与旧提案规划的 `localStorage.test.ts` 相撞）：`validateContainerName("simpleexcalidraw-chat:ai-settings")`、`("simpleexcalidraw-chat:settings")`、`("simplechat:sidebar-width")`、`("simplechat:global-ai-settings")` 均 `{ ok:false, reason:"reserved" }`；普通 `"团队架构:A"` 或 `"chat:demo"` 合法；重命名路径同样拦截。
   - `src/excalidraw-app/data/containerLifecycle.test.ts`（或并入上面唯一文件避免与旧任务文件名冲突——用 `src/excalidraw-app/data/containerChangeTypes.test.ts`）：验证 `ContainerChangeDetail` 运行时请求 `new`/`switch`/`rename`/`delete` 事件正常派发，源码/类型中不再有 `newWithElements`（类型测试 `// @ts-expect-error` 断言 `requestContainerChange({ type:"newWithElements", ... })` 编译报错——在测试中写 `@ts-expect-error` 并跑 `tsc` 验证它被真正使用且无 unused 错误，非常精确），且模块 import 不依赖 antd `message`。
8. **静态门禁、构建与真实浏览器验收**：
   - 定向/全量静态检查：对全部触及 TS/TSX/JS 文件跑 `eslint --max-warnings=0`（或直接全量 `yarn test:code`，旧基线已知全绿，目标全绿），`yarn test:typecheck`（纯 `tsc` 退出码 0），对本次触及的文本/JSON/SCSS/MD 文件跑 `prettier --check`（只定向 `--write` 这些文件，不跑 `yarn fix` 全仓）。两份 OpenSpec change 跑 `openspec validate ... --strict`。
   - 隔离生产构建冒烟：用 `BUILD_PATH` 指向临时目录（如 `mktemp -d` 或仓库下 `.tmp-build-smoke-$$` 用后 `rm -rf` **仅限自己刚创建的明确路径**）执行 `cross-env BUILD_PATH=... REACT_APP_DISABLE_SENTRY=true REACT_APP_DISABLE_TRACKING=true react-scripts build`，不污染既有 `build/`。检查产物：vendor 异步 chunk 存在（说明懒加载分包）、入口首屏 JS 不含 `<simple-chat>` 大段注册源码或至少通过浏览器 Network 验证首屏未请求异步 chunk（webpack 分包名/内容比硬编码字节数可靠）、产物中无 `import.meta.env` 残留语法错误（webpack ImportMetaPlugin 已处理）、无测试假 Key 或本机 `.env` 值。构建后清理临时目录。
   - **真实浏览器矩阵**（通过本地 dev server 或 `npx http-server` 指向刚构建的临时目录；有可用浏览器自动化工具则用自动化记录截图与断言，无则用明确人工验收清单——交付时未执行项必须如实标未验证，绝不声称通过）：
     - 尺寸与主题矩阵：`1280px` 桌面、`900px` 桌面（侧栏挤压）、`641px`、`640px`、`375×667` 移动，各在亮色与暗色（至少核心项全覆盖亮/暗）下检查。
     - SimpleChat：单套头部无经典按钮；工具栏 AI 点击与 Shift 点击都只开 Chat；右侧边缘 Chat 可用；设置齿轮图标、搜索框上下留白对称非零；英文公开 labels 无中文默认残留、中文 labels 正常；设置说明完整可读；消息时间戳/日期分隔线显示；`messageTime` 开关若暴露测试或 DOM `hidden` 状态正确。
     - 全局配置实测（无需真实付费 API Key 也能验存储与同步）：在画布 A ⚙ 填 Base URL（如 `https://api.openai.com/v1`）、假测试 Key（如 `test-key-not-real`）、Model 保存（不勾记住）→ DevTools 检查 localStorage 只有 `simpleexcalidraw-chat:ai-settings` 且**无** `apiKey`、外观写 `simpleexcalidraw-chat:settings`；切画布 B 重开设置确认 Base URL/Model/systemPrompt 仍是 A 的值；在 B 改 Model 回 A 确认共享；勾记住保存后 localStorage 含 `apiKey` 且开第二个同源标签页验证 `storage` 同步；取消记住清掉 localStorage Key。用户选非默认主题包后切明暗与画布主题不变，点“跟随应用明暗主题”恢复 auto。面板关闭重开草稿保留、焦点不进入隐藏 aside；切画布历史各自恢复、组件 DOM 节点引用不变；拖动宽度 move 平滑松手持久化，375/640/641 覆盖与手柄状态正确。
     - 动画弹窗实测：含图片画布图片出现在预览；虚线仍虚线、箭头与绑定文字不错位透明；暗色预览为暗底反色笔画；小图放大、宽图背景无横带；Select 关闭/展开文字颜色一致清晰，选中项和方向键高亮明显、无双焦点框；在按钮/Select/下拉上按 Delete/Space/方向键/数字/Ctrl+Z 画布完全不动；下拉 Esc 再 Esc 分层关闭且选区不丢、关闭后焦点回工具栏按钮；循环跨 3 轮后暂停/恢复无残影乱序；暂停恢复与重播正确；375/640/画布被压窄 600px 布局换行不溢出；用 DevTools 删除 `Element.prototype.animate`（需新开页面并在加载前覆盖或用 CDP `Page.addScriptToEvaluateOnNewDocument`）验证静态完整预览；用 DevTools 阻断图片/导出异常不易触发时可在单测已覆盖并在浏览器确认错误 UI 样式。

## Risks / Trade-offs

- **[旧提案与本变更同时实施导致互相回写/重复交付]** → 强制把旧提案裁剪放在 Task 1.1 并先通过两份 `openspec validate --strict`；在 proposal/design/tasks 顶部声明单一代码变更归属。若用户在实施中途改主意先跑旧提案剩余任务，保留的旧任务已不含经典/Chat/动画/`newWithElements`，互不冲突。
- **[同步脚本在脏上游生成 bundle，来源 commit 单独不可复现]** → 默认拒绝 dirty（要求显式 `--allow-dirty`），manifest 如实写 `dirty: true` 与双文件 SHA-256；正式交付验收用当前干净 `d17a317`（`dirty: false`）重跑 `--no-copy` 同步并在契约测试锁定 `sourceCommit` 与哈希。脚本绝不替上游 commit。上游 `build-min.mjs` 会重写 `styles.ts`（由 CSS 生成），脚本在构建前排除该生成文件做 dirty 检查并在构建后验证 `git diff` 为空或如实计入 dirty。
- **[上游包版本仍是 `0.2.0`，外部人员只看 package version 误以为没变]** → README、vendor README 和 manifest 均突出 `sourceCommit` 与 SHA-256；契约测试锁定 commit/哈希和 `d17a317` 特有契约（`settings-storage-key` 拆键、`messageTime`、`stopping` label、`:ai-settings` 键后缀）。
- **[取消旧 Key 桥接使旧 sessionStorage 中的会话 Key 升级后不再自动可用]** → 这是为避免不可见 hostOverride 锁死新 Key 和避免擅自把会话 Key 落盘的有意安全取舍；在 proposal（BREAKING）、设置插槽 `chatLegacyKeyHint`、双语 README 三处明确告知，用户在统一的全局 ⚙ 输入一次即可跨画布共享；旧 Base URL/Model 已自动迁移，重输成本仅一次。相比旧方案（每次迁移清掉用户 `rememberKey:true`、旧 Key 反压新 Key），可靠性显著提升。
- **[静态全局 systemPrompt 改为模型按需调工具读画布，首轮可能多一次工具调用；且模型是否先调工具依赖遵循度]** → 静态种子明确指示“涉及选区/画布修改前先调读取工具”，工具 description 同步提示，`get_scene_summary` 一次返回画布名、语言、统计和样本足够做轻量问答上下文。换来 systemPrompt 真正全局可编辑、不含旧画布/旧选区脏快照、删除整套易错的 prompt 刷新定时器。若后续希望免首轮工具往返，可在上游另提“非覆盖式 system context 追加 API”（而非宿主 `setConfig.systemPrompt` 覆盖）再接入，当前 Non-Goal。
- **[`rememberKey:false` 会话 Key 只存页面内存 Map，刷新页面即失效（不同于 sessionStorage 关标签才失效）]** → 这是上游 `d17a317` 既定新契约（`sessionAiKeys` 模块 Map），已写入规格、设置说明与 README，避免用户误以为刷新仍在。勾选记住才持久化并提供跨标签同步。
- **[auto/user 主题判别依赖 `detail.themeId !== autoDefaultThemeId`**，用户点选恰好等于当前 auto 默认的主题包不会退出 auto] → 已写入规格边界；用户可任选其他主题包或用恢复按钮，auto 模式本来就不写外观存储。不为这个小概率手势引入 shadow 内部 MutationObserver。
- **[画布重命名沿用 `storage-key` 按名称拼键，改名后旧名称 IndexedDB 历史库不会自动改名，新名字下聊天从零开始]** → 为保持现有所有未重命名画布的历史库名 100% 兼容（避免全量历史迁移风险），本次不改键格式；旧库不删除，可手动在原名称找回（回滚/历史导出场景）。列入 Non-Goal，建议后续多画布模块引入稳定 `containerId` 映射时统一迁移 IndexedDB。
- **[窄屏/紧凑宽度下保活隐藏 aside 与 `display:flex` 冲突]** → 显式 `.ai-side-panel[hidden] { display:none !important; }` + DOM `inert` 双保险，组件测试断言 hidden 属性与样式表规则同时存在；`layout="panel"` 下上游 `open=false` 不管闭合样式的问题由宿主 `<aside>` 完全接管。
- **[Jest 自定义 transform 用字符串替换 `import.meta.env` 若上游未来改成 `import.meta.url` 等其他 `import.meta` 语法]** → 当前只精确替换 `\bimport\.meta\.env\b`，不全局篡改 `import.meta.url`（bundle 若依赖资源 URL 会另有语义）；契约测试锁定 `sourceCommit`/SHA-256，升级 vendor 时契约测试和 webpack 构建双重把关。transformer 只对 `simplechat.min.js` 一个文件生效，不影响应用源码。
- **[移除 `mermaid`/`react-pdftotext` 后 Yarn offline 缓存或 lock 解析差异]** → 用项目指定 Yarn 1.22.22 正常 `yarn remove` 更新 lock（离线加 `--offline`），随后 `yarn install --frozen-lockfile` 验证 lock 完整；断言 lockfile v1 头不变、直接依赖不再含两包、传递 `canvas` 和 `@types/d3-dispatch` 经 `yarn why` 消失。若意外有其他依赖仍引用它们，以 `yarn why` 查出的真实来源处理而非硬删 `node_modules`。
- **[全局 `colorPrimary` 从 CSS `var()` 改为固定 hex 在运行时换肤场景的差异]** → 当前应用换肤就是 light/dark 两套（`theme === THEME.DARK` 驱动 `useMemo` 重建整个 antd theme config），`theme.scss` 的两套 primary 本身就是固定 hex `#6965db`/`#a8a5ff`，没有第三套自定义 primary 色。若未来引入自定义主题色，应从 CSS 计算值或主题对象取具体 hex 传入 `createAntdThemeConfig`，不再传 `var()` 给色板生成器（写入该模块注释与 token 测试守护）。
- **[Select 下拉 portal 到 `.excalidraw` 内，极端贴底/窄高窗口受 overflow 裁剪]** → Modal 居中、compact body 用 `dvh` 约束使 Select 不贴视口底；rc-select 自带 placement 翻转（默认 bottomLeft 可自动 top 翻转），浏览器矩阵包含 375×667 与低高度窗口实测下拉 6 项全部可见可滚（选项 6 项总高约 200px，上方空间充足时向上翻转）。若发现极端裁剪，可在保留主题变量继承前提下给下拉根类配置合适 `zIndex`/placement（不盲目改挂 `document.body` 丢主题变量）。
- **[无 WAAPI 静态回退时 Loop/Pause 控件视觉还在但无动画可播]** → 这是静态降级而非崩溃：规格保证完整图形可见不白屏；控制器方法都是安全 no-op，用户点按钮不会报错。可在 Viewer 检测到不支持 WAAPI 时额外通过现有 props/回调提示“当前浏览器仅支持静态预览”（非必须，单测以静态 SVG 可见与无 timer 为准，不增加新规格约束）。
- **[全量 Jest 在 Node 25 下非本变更的 `linearElementEditor` 快照/字体度量差异]** → 先靠本次依赖卸载恢复 Jest 可运行性并在改业务代码前记录真实全量基线；本变更覆盖的所有测试必须 100% 绿，全量套件要求相对该基线零新增失败；如本机有 Node 20 再补 Node 20 对照。线性中点/选区本身的问题归旧提案保留的独立任务，不在本变更中盲目改断言或 `-u`。
- **[键盘总入口按 DOM 类名拦截动画弹窗事件，未来弹窗根类或下拉根类改名导致漏拦]** → 用共享常量/集中常量管理类名（`ANIMATE_MODAL_ROOT_CLASS` 供 `AnimateApp` 与 guard 同源引用或常量字符串单测断言组件渲染类名与 selector 一致），并在集成测试中对 Modal 内多种焦点目标与下拉 portal 选项派发真实冒泡键盘事件覆盖 keydown+keyup。
- **[设置抽屉内部仍有部分上游中文硬编码与主题包中文名]** → 公开 13 个 labels、宿主插槽说明和 README 已完整本地化；抽屉内部 `systemPrompt` 等上游 label 不在公开 `labels` 字段中，遵守“不在宿主用私有 shadow 选择器硬改”的安全边界，在 README 如实注明上游部分设置项文案跟随 SimpleChat 版本，后续由上游 i18n 改进。

- **[生产构建 InnerGraph 断开预构建 vendor 的 helper import（实施与浏览器验收实测发现并已修复）]** → CRA `react-scripts build`（webpack 生产构建）中，Babel 把 `simplechat.min.js` 内原生对象展开转成 `import _objectSpread` helper，webpack 5 `InnerGraphPlugin` 将其中 `marked` 类方法内 8 处引用标记为 `usedByExports: false`（连接 inactive，模板跳过标识符替换）且 Terser 保留所在方法体，产物出现裸 `_objectSpread(...)`：真实 Chrome 中导致助手 Markdown 渲染抛 `ReferenceError: _objectSpread is not defined`、正文不显示且已有助手历史时切画布 `switchStorageKey` 中途抛错中断。Jest 不经 webpack 生产 `InnerGraph` 无法暴露此问题（已实测 62 项浏览器矩阵先 56/62 失败 6 项同源）。修复：新增零依赖幂等脚本 `scripts/patch-cra-innergraph.js` 挂入 `package.json` `postinstall`，在 `yarn install` 时把 `optimization.innerGraph: false` 写入 `node_modules/react-scripts/config/webpack.config.js`（webpack 官方配置项，anchor 唯一性校验失败时拒绝写入并退出非 0，不修改 `simplechat.min.js` 磁盘字节与 SHA-256、不污染相邻仓库）。修复后 10.3 隔离生产构建 vendor 异步 chunk 裸 `_objectSpread(` 为 0，真实 Chrome 10.4 矩阵 62/62 全过且 0 未捕获异常；`simplechat.contract.test.ts` 含补丁幂等/在位回归断言，双语 README 已说明。

## Migration Plan

本变更无服务端数据迁移，浏览器端 localStorage/IndexedDB 采用“增量建新键、保留可回滚旧记录、清理明文隐患”的策略。

1. **规划与旧提案裁剪（先于一切代码）**：确认工作区状态快照；按 D1 表修订 `polish-simplechat-and-recent-ux` 并格式化两份 change 目录触及文件；运行两份 `openspec validate --strict` 全绿后再动代码。
2. **经典弹窗/专属代码/依赖原子退场并恢复 Jest 与 tsc 底座**：在一个连续任务组内完成全部解耦后再跑组末门禁——建立 `safeParseJson.ts` 与 `chatPrompt.ts`；把 `AiButton.tsx` 精简为纯对话按钮；一次性完整改造 `simpleChatTools.ts`（改用 `safeParseJson` 与 `chatPrompt` 常量、工具 schema/ID 闭包/上下文修复，删除旧 `loadHostChatSessionApiKey`/`migrateHostChatSettingsOnce` 等，彻底切断对 `AiButtonAction` 的 import）；`index.tsx` 同组最小移除对已删函数/`chatSessionApiKey` 的引用与调用（暂时保留外层旧 `<aside>` JSX，仅让 `simpleChatConfig` 不再传 `apiKey`，下一步组 5 整体替换面板 JSX）；清理 `containerLifecycle.newWithElements` 与多余 `message`/`t` import；删除 `AiButtonAction.tsx`、`AiDialog.scss`、`src/mermaid-to-excalidrawjson/`；用 Yarn Classic `yarn remove mermaid react-pdftotext` 并 `yarn install --frozen-lockfile`；删除 `setupTests.ts` 对应两个 mock 和 `transformIgnorePatterns` 的 `pdfjs-dist|react-pdf`；同步删除经典专属 i18n 键与更新 `toolBar.aiAssistant`（保留共享词条）。本组同时编写并通过 `safeParseJson.test.ts`、`simpleChatTools.test.ts`（此时工具测试需要的场景工具逻辑已完整改好）与 `AiButton.test.ts(x)`；组末统一验证 `yarn why canvas`/`@types/d3-dispatch` 不存在、`yarn test:typecheck` 退出码 0、上述测试与基础测试真实执行通过，并立即记录全量 Jest 基线（此后再改其他 UI/动画逻辑时可对照非相关既有失败）。`api/README.md` 与 README 链接留到文档组同步删改，避免中途死链。
3. **同步最新 vendor、类型、许可与 Jest transformer**：编写并测试 `scripts/sync-simplechat-vendor.mjs` 纯函数逻辑，用干净上游 `d17a317` 执行 `yarn sync:simplechat`（`build-min.mjs --no-copy`）生成三件套 + manifest（`dirty:false`）+ `index.d.ts` + `LICENSES.txt` + provenance README 标记块；扩充 `src/simple-chat.d.ts`；加入 `scripts/jest-babel-transform.js` 与 CRA 支持的 `jest.transform` 合并键（本组在步骤 2 之后，Jest 已能运行）；立即运行真实 bundle 契约测试 `simplechat.contract.test.ts` 全绿。
4. **设置迁移与面板纯模型**：新建 `src/ai/chatSettingsBridge.ts` 与 `src/ai/chatPanelModel.ts` 并同组完成纯函数单测（目标 null 门控、两阶段幂等、明文擦除、URL 规范化、宽度视口保护、主题 auto/user 纯判别），全部测试与 typecheck 通过。
5. **接入全局配置与保活面板**：重构 `SimpleChatSidebar.tsx` → 新建 `SimpleChatPanel.tsx`（含首次渲染前迁移、懒加载宽度 vendor 引用、auto/user 主题、`slot="settings"` 说明、13 labels/features）→ 完整替换 `index.tsx` 旧 SimpleChat JSX（去掉第 2 组暂留的旧 aside 外壳，改 `hasOpenedChat` 懒挂载保活、`appShellRef` 宽度 CSS 变量、边缘按钮 ref 与焦点归还）与 `index.scss`（去外层 bar/classicBtn 样式、`[hidden]` 强制隐藏、640px `100dvh`）→ 补齐本组所需的 12 个 `chatLabel*` 与 8 个设置说明 `other` 新词条（`en`/`zh-CN`）→ 在 `utils.ts`/`App.tsx` 落地 `isEventInsideSimpleChat`（含 keydown 非 Esc 与 keyup 全键隔离）并在 wrapper 落地 host 冒泡 Esc 分层。同组跑 `SimpleChatSidebar.test.tsx`、`SimpleChatPanel.test.tsx`、Chat 键盘隔离测试、相关 i18n 键断言与 `tsc`。
6. **动画纯时间轴与扁平控制器先行**：重写 `src/animate/animate.ts` 并同组完成 `src/animate/animate.test.ts`（WAAPI/getTotalLength mock + fake timers/performance.now），全部控制器、时长预算、虚线/透明度、内部异常回滚、无 WAAPI 静态控制器与清理测试通过。
7. **动画键盘隔离、基础按钮与全局 antd token**：新建 `src/animate/constants.ts`，在 `utils.ts` 与 `App.tsx` 落地动画 Modal/下拉全键 keydown+keyup guard；给 `ToolButton`/`ToolIcon.scss` 加 `aria-disabled` 透传/禁用视觉与 icon onClick 事件类型；抽出 `src/excalidraw-app/antdTheme.ts`（`createAntdThemeConfig`）并让 `index.tsx` 改用它（移除本地内联 `colorPrimary: var()` 旧对象）。同组通过 guard 纯函数测试、`ToolButton` 测试与 `antdTheme.test.ts` token/对比度测试。
8. **动画 Viewer、受控弹窗、Select v6 样式与组件集成**：同组完成 `Viewer.tsx`、`AnimateApp.tsx`、`AnimateConfig.tsx`、`AnimateDialog.scss`、`AnimateButton.tsx`，新增 3 个动画 locale 键并修正繁中 3 项占位；编写并通过 `Viewer.test.tsx` 与 `AnimateModal.test.tsx`（含真实 antd v6 Select DOM/下拉 portal 断言、受控开关/焦点/参数粒度、空画布守卫、真实 `<Excalidraw>` 上的键盘穿透与 Esc 分层矩阵），并在 `antdTheme.test.ts` 补上 SCSS 选择器/死规则静态契约断言。
9. **文档与 locales 生成物收尾**：更新双语 `README.md`/`README.en.md`（删除旧 AI Modal、Shift、Mermaid 转换、`REACT_APP_AI_API/MODEL`、`api/README.md` 链接与图片语言链接，重写全局配置/密钥/Base URL/provider/迁移说明和 `yarn sync:simplechat` 说明）、删 `api/README.md` 与空目录、清理 `scripts/locales-template.json` 的 9 个经典键、修正小语种残留 `"{defaultValue}"` 的 `toolBar.aiAssistant`、运行 `node scripts/build-locales-coverage.js` 并核对 `percentages.json` diff，补 README/i18n 回退与死链断言测试（如新测试文件或 node 校验脚本）。
10. **跨模块集成门禁、隔离生产构建与真实浏览器验收（只做集成检查，不补前面组欠的测试/文档）**：全量 `yarn test:typecheck`、全量 `yarn test:code`、触及文件定向 Prettier、全量 `CI=true yarn test:app --watchAll=false` 与步骤 2 基线对比零新增失败且本变更覆盖套件 100% 绿；隔离 `BUILD_PATH` 生产构建冒烟并清理临时产物；两份 `openspec validate --strict`；按 D18 矩阵做真实浏览器验收并记录证据与未测项。
11. **真实浏览器矩阵验收并记录证据**：按 D18 矩阵保存截图或自动化断言输出到执行总结；任何因无浏览器/无模型 Key 未实测的项目单独列出，不伪造完成勾选（纯存储/设置/动画 UI 均不需要真实模型 Key 即可验证；模型实际发流需用户提供测试 Key 或本地 mock OpenAI SSE 端点——可在验收时启动一个临时本地 HTTP SSE stub 返回简单 completion/chunk 来验证 Base URL `/chat/completions` 拼接与流式 UI，测试后关闭进程，不把 stub 密钥写入仓库）。
12. **回滚策略（代码与存储分离）**：
    - 代码回滚按本变更文件集整体回退（vendor `min.js` + `min.d.ts` + `manifest` + `index.d.ts` + 封装/面板一起回，避免新封装配旧 bundle）；`mermaid`/`react-pdftotext` 依赖若随代码整体回滚会经 lockfile 一起恢复（仅整体回退时需要）。
    - 存储侧：**没有删除任何画布元素、画布名单或 IndexedDB 历史库**；旧按画布 `${storage-key}:settings` 保留原样，因此回滚到旧代码后仍能读取原来的按画布设置。回滚前被阶段 B 擦掉的只有旧经典 `localStorage` 里本就不安全的明文 `secret` 和废弃 sessionStorage 会话 Key（安全清理，用户可在 ⚙ 重新输入）；新全局 `simpleexcalidraw-chat:ai-settings`、`simpleexcalidraw-chat:settings` 和迁移/主题模式标记保留在 localStorage 中，对旧代码无害（旧代码只读 `simpleexcalidraw-chat-<name>:settings`），重新升级回来时因目标键和迁移标记已存在会直接沿用用户最新全局配置，不重复迁移或覆盖。浏览器名称保留前缀新增在旧代码里仅表现为更严格的名字校验，不影响已有画布加载。
