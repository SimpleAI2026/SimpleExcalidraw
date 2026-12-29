[English](./README.en.md)

SimpleExcalidraw 是 [Excalidraw](https://github.com/excalidraw/excalidraw) 的定制 fork：中文手写体、多画布、AI 画布对话（SimpleChat）与绘图动画预览。

## 功能

- [x] 中文手写体（Zhushiti 回退栈）
- [x] 多画布（应用内切换，无需整页刷新；删除/重命名校验与兜底）
- [x] 多模板字段适配脚本
- [x] 更多颜色选项
- [ ] 边框样式
- [ ] 字体选择 UI（字体文件与回退已接入，选择器未做）
- [x] 移动端体验优化（窄屏对话全屏覆盖、工具栏横向滚动等）
- [x] AI 画布对话（SimpleChat）：通过工具读取当前选区与画布摘要（`get_selection` / `get_scene_summary`）、安全追加元素（`insert_elements`，自动重映射内部 ID、避让现有内容）；OpenAI 兼容云端模型支持画布工具与图片附件（可选 Chrome 内置 Nano 端侧纯聊天，但不支持工具/附件）；消息时间戳与日期分隔线、Markdown/代码块渲染、会话搜索与按画布隔离的历史
- [x] 选中线段后可拖中点连续折弯
- [x] 动画预览：对当前画布图形生成绘制动画预览，支持时长选择（5/10/15/30/60/90s）、循环、暂停/继续、重播，遵循明暗主题与虚线/透明度样式
- [x] 暗色主题下定制 Modal 可读性

更细的缺陷与阶段规划见 [`plan/`](./plan/README.md)。

## 截图

![中文手写体画布与多画布菜单](./dev-docs/images/ScreenShot1.png)  
![AI 画布对话（SimpleChat）面板](./dev-docs/images/ScreenShot2.png)

## AI 助手说明

### 入口与保活

- 单击工具栏 **AI** 按钮或右侧边缘 **Chat** 标签打开右侧对话面板；界面内已无经典生成弹窗。
- **按需懒加载与常驻保活**：首次打开时才按需加载 SimpleChat 异步 chunk，首屏未打开不请求该分包；加载后实例常驻保活，关闭面板仅隐藏 DOM（`hidden` / `inert`），不会中断正在进行的回复，也不会丢失输入草稿或当前页面的会话 Key。
- **切换画布不重建组件**：切换画布只原地切换 `storage-key`（对应历史库）属性，`<simple-chat>` DOM 节点引用保持不变，不会 remount。
- **窄屏与键盘隔离**：视口宽度 ≤ 640px 时面板为全屏覆盖层（`100dvh`）并隐藏拖拽手柄；桌面并排显示且自动为画布保留最小宽度。Chat 内输入字符、数字、删除、Space、方向键及其 keyup 均不会穿透修改画布；内部抽屉打开时 Esc 先关内部层，无内部层时 Esc 关闭面板并把焦点归还右侧边缘 Chat 按钮，均不清除画布选区。

### 唯一配置入口与全局作用域

Chat 面板右上角 **⚙（设置）** 是 Provider、Base URL、Model、API Key、systemPrompt、主题与工具样式的唯一配置入口。

- 宿主固定传 `settings-storage-key="simpleexcalidraw-chat"`，存储按用途拆键：
  - AI 配置（`provider`、Base URL（`apiBaseUrl`）、Model、`systemPrompt`、`rememberKey`，以及勾选记住时的 `apiKey`）持久化在 `localStorage["simpleexcalidraw-chat:ai-settings"]`；
  - 外观（主题包 `themeId` 与工具样式 `toolStyle`）持久化在 `localStorage["simpleexcalidraw-chat:settings"]`；
  - 二者在 SimpleExcalidraw 本应用的所有画布间全局共享，改外观不会触碰 AI Key 或模型设置。
- **面板宽度**：存 `localStorage["simplechat:sidebar-width"]`（跨画布共享，整数范围 320–720px，默认 400px；桌面有效宽度还会按视口二次夹取以保护画布）。
- **聊天历史按画布隔离**：存于 IndexedDB 数据库 `simplechat:simpleexcalidraw-chat-<画布名>`；宿主传入的 `storage-key` 格式为 `simpleexcalidraw-chat-<画布名>`，切换画布原地切换该属性，各画布历史互不相混，已有画布历史零迁移保留。
- **“全局”的边界**：指同源（同一 origin）同浏览器 profile 下的 SimpleExcalidraw 应用内。同一 origin 的不同标签页之间，持久化设置通过 `storage` 事件同步（表单有未保存修改时不强行覆盖表单）；**不跨 origin**（不同协议、域名或端口均不共享），也**不读写上游默认同源键** `simplechat:global-ai-settings`，因此不会与同源其他嵌入默认 SimpleChat 的应用（例如 SimpleMind）串配置。
- **画布名保留前缀**：画布名称不能以 `simpleexcalidraw-` 或 `simplechat:` 开头（同时仍受既有保留键及 `excalidraw_` / `excalidraw-` / `simpleexcalidraw_` 前缀限制），避免画布元素存储键覆盖共享 Chat 设置或面板宽度键。

### API Key 规则与升级迁移（BREAKING）

- **默认页面内存 Key**：默认未勾选“记住 API Key”（`rememberKey: false`）时，Key 只保存在当前页面的 JS 内存 Map（上游 `sessionAiKeys`，按全局 AI 键 `simpleexcalidraw-chat:ai-settings` 索引），在同一页面的不同画布、不同面板实例间共享；**刷新页面或关闭标签即清除**，绝不写 `localStorage`、`sessionStorage` 或 HTML 属性。
- **勾选记住与风险**：勾选“记住 API Key”保存后才会把 `apiKey` 写入 `simpleexcalidraw-chat:ai-settings` 并跨同源标签同步（同页内也实时同步）。写入 localStorage 的 Key 可能被同源脚本（含 XSS 注入脚本）读取，**公用电脑请勿勾选**；取消勾选并保存会移除已持久化的 `apiKey`。
- **一次性安全迁移**：首次打开面板时，在 `<simple-chat>` 挂载与上游首次读取设置之前同步执行一次带版本标记的迁移（标记键 `localStorage["simpleexcalidraw_chat_settings_migration_v3"] = "1"`）：
  - **仅当目标键不存在**：只有全局目标 `localStorage["simpleexcalidraw-chat:ai-settings"]` 不存在（`getItem` 返回 `null`）时，才按优先级从旧固定 Chat 设置（`simpleexcalidraw-chat:settings`）、当前画布旧 Chat 设置（`<旧 storage-key>:settings`）、旧经典设置（`simpleexcalidraw_ai_settings`）合成一次非空非密钥字段。其中 Base URL 会自动去掉末尾 `/chat/completions` 或 `/completions` 后缀与尾斜杠，旧经典的 `api` 字段映射为 Base URL。
  - **目标存在绝不改写**：目标键一旦存在（哪怕是 `{}` 或非空坏 JSON 字符串），绝不改写其中任何字段；用户清空后省略的字段不会被回填，版本标记写入失败后的重试也只跳过合成、幂等补做清理。
  - **Key 保留边界**：只有旧 Chat 记录中同时满足原生 `rememberKey: true`、含 `themeId` 字段且 `apiKey` 非空白的已授权记录，其 Key 才会被保留；经典记录中的密钥绝不迁入目标。
  - **明文清理**：迁移会清除旧经典 localStorage 设置对象中的明文 `secret` 字段（保留该记录其他字段；损坏 JSON 重写为 `{}`），并删除废弃的 `sessionStorage` 密钥键（`simpleexcalidraw_ai_secret_session`）。按画布旧 `:settings` 记录保留不删以兼容回滚。
- **不桥接旧会话 Key，升级需重输一次**：旧会话 Key / 经典明文 `secret` **不会**桥接进新配置。**从旧版升级后，如果之前只在旧会话或旧弹窗里用过 Key，需要在 Chat ⚙ 密码框重新输入一次**；输入后未勾记住时在同页跨画布、开关面板均有效（刷新页面需重输），勾选记住则持久保存。旧 Base URL 和 Model 已自动迁移，无需重填。
- **外观与改名说明**：旧 `themeId` 不做自动迁移（避免把宿主旧默认当成用户选择），初始为 `auto` 模式；画布重命名沿用名称拼接 `storage-key`，改名后新名称对应新的 IndexedDB 历史库，旧名称的历史库保留在磁盘上不做删除或改名迁移。

### Base URL、Model 与 Provider 边界

- **Base URL**：填基础地址（示例 `https://api.openai.com/v1`），**不要包含 `/chat/completions`**。上游原生输入框只去掉末尾斜杠，若粘贴完整 completions URL 会拼出双后缀导致请求 404。如需代理，把代理的基础地址（同样不含 `/chat/completions`）填进 Base URL 并填非空 Key。
- **默认模型**：`zai-org/GLM-5.3-Flash`，可在 ⚙ 的 Model 输入框中修改。
- **Provider 与画布工具边界**：
  - `openai`：OpenAI 兼容 Chat Completions（SSE 流式接口），支持 `get_selection`、`get_scene_summary`、`insert_elements` 三个画布工具与图片附件（`image/*`）。其中 `get_scene_summary` 返回当前画布名 `name`、首选输出语言 `language`、元素总数、类型统计与有效选中数等。
  - `chrome-ai`：Chrome 内置 Gemini Nano（需浏览器启用 Prompt API / `LanguageModel`），**不支持工具调用和图片附件**，只能纯对话；设置界面内有明确提示，端侧模型未就绪时会阻止发送并给出引导。

### systemPrompt、实时上下文与界面标签

- **静态 systemPrompt 种子**：首次迁移合成时默认播种静态画布助手规则（角色、先读后改、只追加不整页替换、按用户语言回复等语言无关规则，不含任何具体画布名或选区 ID），全局一份跨画布共享。
- **用户可编辑、不被宿主覆盖**：用户可在 ⚙ 中修改或清空 systemPrompt 并全局生效。宿主稳态不再通过 `setConfig` 或 HTML 属性注入 `apiBaseUrl`、`model`、`apiKey`、`systemPrompt` 或 `provider`（只传 `{ temperature: 0.6 }`），不再用动态选区快照覆盖锁死用户提示词。
- **实时上下文按需读取**：选区与场景状态由模型按需调用读取工具获得（问选区前调 `get_selection`，问概况或改图前调 `get_scene_summary`），提示词中不含过期画布/选区快照；切换画布后当前画布名和界面首选语言由 `get_scene_summary` 实时返回。
- **标签本地化与消息时间**：公开 13 项 `labels`（`title`、`newChat`、`threads`、`settings`、`close`、`deleteCurrent`、`placeholder`、`composerHint`、`send`、`stop`、`stopping`、`emptyTitle`、`emptySubtitle`）随界面语言本地化：`en` 与 `zh-CN` 使用原生词条，其他语言回退到英文。消息时间戳与日期分隔线（`messageTime`）默认开启；`threadBar` 次条默认关闭（会话搜索与切换在会话抽屉中）。主题抽屉内部少量上游内置文案（如主题包名称）跟随 SimpleChat 上游版本，宿主未用私有选择器改写。

### 主题模式（auto / user）

- 默认 `auto` 模式跟随应用明暗主题：亮色用 `bw`、暗色用 `terminal`，通过 `setTheme(..., { persist: false })` 应用，**不写入用户外观存储**；模式标记存于 `localStorage["simpleexcalidraw_chat_theme_mode"]`（全局跨画布）。
- 用户在 ⚙ 选择**非当前 auto 默认**的其他主题包保存后进入 `user` 模式，主题写入 `simpleexcalidraw-chat:settings` 并跨画布共享（不随应用明暗切换）。在亮色 `auto` 下原样保存默认 `bw` 不会被误判为退出 `auto`。
- `user` 模式下设置说明区会显示“跟随应用明暗主题”按钮，点击即恢复 `auto`。

### SimpleChat vendor 与更新命令

- **Vendor 目录**：`src/vendor/simplechat/`，不使用 npm portal / `@simplechat/*` 包。包含上游 `simplechat.min.js`（压缩 ESM，副作用注册 `<simple-chat>`）、上游生成的自包含类型 `simplechat.min.d.ts`、来源与哈希清单 `simplechat.manifest.json`、本仓库的 `index.js` / `index.d.ts` re-export 与第三方许可文件 `LICENSES.txt`。请勿手工编辑 `simplechat.min.js` 或 `simplechat.min.d.ts`。
- **相关代码**：React 封装 `src/components/SimpleChatSidebar.tsx`、懒加载面板 `src/components/SimpleChatPanel.tsx`、画布工具 `src/ai/simpleChatTools.ts`、一次性迁移 `src/ai/chatSettingsBridge.ts`、默认提示词 `src/ai/chatPrompt.ts`、vendor 同步脚本 `scripts/sync-simplechat-vendor.mjs`。
- **更新命令**：在 **SimpleExcalidraw 仓库根目录**运行：

  ```bash
  # 默认从相邻的 ../SimpleChat 构建并同步
  yarn sync:simplechat

  # 也可显式指定上游源码目录
  yarn sync:simplechat -- --source ../SimpleChat

  # 直接使用已构建好的上游 dist 目录（不重新构建）
  yarn sync:simplechat -- --dist ../SimpleChat/dist

  # 查看全部参数（--target、--allow-dirty、--license-source 等）
  yarn sync:simplechat -- --help
  ```

- **不污染兄弟仓库**：脚本直接调用上游 `node scripts/build-min.mjs --no-copy`（只写上游 `dist/`），**不会**执行上游不带 `--no-copy` 的默认 `yarn build:min` 双仓复制逻辑，因此不会覆盖 SimpleMind 的 vendor 或上游 README。
- **dirty 门禁**：默认要求上游构建相关源码（`packages`、`scripts`、`package.json`、`yarn.lock`、`tsconfig.json`，排除构建期生成的 `packages/element/src/styles.ts`）git 状态干净；脏时打印脏文件并中止，不写任何 vendor 文件。联调可显式加 `-- --allow-dirty` 放行，并在 manifest 中如实记录 `dirty: true`；`--dist` 指向非 git 目录时必须显式传 `--allow-dirty`。
- **校验与原子写入**：先在内存完成全部校验（上游 manifest `sha256` 与 `files` 的 SHA-256 和实际字节一致、`sourceCommit` 为 40 位 hex、d.ts 自包含即不含 `@simplechat/` 或 `packages/` import、`index.js` re-export 名单与 bundle 导出一致、许可文件存在），再写同目录 `.tmp-*` 文件并逐个 `renameSync` 原子替换：
  - `simplechat.min.js`、上游自包含 `simplechat.min.d.ts`（字节原样复制）；
  - `simplechat.manifest.json`（保留上游字段并扩展 `dirty` 与 `sourceRepo`）；
  - `index.d.ts`（`export * from "./simplechat.min.js";`）与完整第三方许可文件 `LICENSES.txt`（拼接上游 `LICENSE` 和 `marked` 的 `LICENSE.md` 全文）；
  - `src/vendor/simplechat/README.md`：只替换 `SC-PROVENANCE` 来源标记块内的生成内容，完整保留标记块外的手写说明。
- **版本与 commit 关联**：当前锁定来源 commit `d17a317defdbab192870b123c2e228200243843d`。上游包版本号仍为 `0.2.0`，判断实际构建版本应以 `simplechat.manifest.json` 的 `sourceCommit` 与 SHA-256 为准。
- **第三方许可**：SimpleChat 采用 MIT 许可，bundle 内 `marked` 含 MIT 及 John Gruber 许可条款，全文见 [LICENSES.txt](./src/vendor/simplechat/LICENSES.txt)。上游项目：[SimpleChat](https://github.com/SimpleAI2026/SimpleChat)。
- **生产构建 webpack 兼容补丁**：`yarn install` 的 `postinstall` 会运行 `node scripts/patch-cra-innergraph.js`，在 `node_modules/react-scripts/config/webpack.config.js` 幂等写入 `optimization.innerGraph: false`（不修改 vendor 字节、不新增依赖）。原因是 webpack 5 的 InnerGraph 会把 Babel 为预构建 `simplechat.min.js` 注入的部分对象展开 helper import 误判为未使用导出而不替换标识符，导致生产包 Markdown 渲染抛 `_objectSpread is not defined`；关闭 InnerGraph 后由 webpack 标准 import 绑定全部生效。脚本幂等可重复执行，若直接运行 `./node_modules/.bin/react-scripts build` 前发现 `node_modules` 被无脚本模式重装，先跑一次 `yarn install` 或该脚本即可。

## 环境变量与密钥安全

- **vendor 默认不内联本机 `.env` 密钥**：vendor bundle 默认构建不内联任何本机 `.env` OpenAI 密钥——同步脚本调用上游 `build-min.mjs --no-copy`，编译期强制 `__SIMPLECHAT_ENV_DEFAULTS__ = {}`（空对象），绝不使用 `--with-env`。请勿提交用 `--with-env` 构建出的含明文 Key 产物。
- **经典环境变量已移除**：旧版弹窗的 `REACT_APP_AI_API` / `REACT_APP_AI_MODEL` 环境变量已随旧弹窗移除不再使用，前端代码不再读取它们；旧版独立代理说明文档已随旧弹窗一并下线。
- **通用密钥安全**：不要读取或提交 `.env*.local`，也不要把任何密钥写进 `REACT_APP_*` 前端环境变量（Create React App 会将其明文内联进浏览器 JS）。如需代理访问模型，直接在 Chat ⚙ 的 Base URL 填不含 `/chat/completions` 的代理基础地址并填非空 Key 即可。

## 使用地址

https://excalidraw-phi-woad.vercel.app/

## 本地安装

### 环境要求

- [Node.js](https://nodejs.org/en/)（仓库 `.nvmrc` 为 14；实际开发可用更高 Node，建议 ≥ 18）
- [Yarn Classic v1](https://yarnpkg.com/getting-started/install)（**不要用 Yarn Berry / 2+**；本仓库 lockfile 为 v1，见 `.yarnrc`）
- [Git](https://git-scm.com/downloads)

若本机 `yarn -v` 显示 2.x+：

```bash
npm i -g yarn@1.22.22
# 或临时：npx yarn@1.22.22
```

### 克隆与启动

```bash
git clone https://github.com/linkxzhou/SimpleExcalidraw.git
cd SimpleExcalidraw
yarn
yarn start   # 等同 yarn dev；默认 http://localhost:3000
```

### 协作

如需实时协作，需自行部署 collab server：https://github.com/excalidraw/excalidraw-room

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `yarn` / `yarn start` | 安装依赖 / 本地开发 |
| `yarn build` | 生产构建 |
| `yarn test:typecheck` | TypeScript 类型检查（`tsc`，`tsconfig.json` 已设 `noEmit: true`） |
| `CI=true yarn test:app --watchAll=false` | 非交互单次运行全部 Jest 测试 |
| `CI=true yarn test:app --watchAll=false --runTestsByPath src/vendor/simplechat/simplechat.contract.test.ts` | 按路径运行指定测试文件（示例为 vendor 契约测试） |
| `yarn test:code` | 全仓 ESLint 检查（`--max-warnings=0`） |
| `yarn fix` | Prettier + ESLint 自动修复 |
| `yarn sync:simplechat` | 从相邻 `../SimpleChat` 安全构建并同步 vendor |
| `yarn sync:simplechat -- --help` | 查看 vendor 同步脚本全部参数 |

### Docker Compose

不想本地装 Node 时：

```sh
docker-compose up --build -d
```

## 动画实现（简要）

模块在 `src/animate/`（`animate.ts`、`Viewer.tsx`、`AnimateApp.tsx`、`AnimateConfig.tsx`），工具栏入口为 `src/components/AnimateButton.tsx`。单击工具栏动画按钮打开绘制动画预览弹窗（空画布仅弹出提示，不打开弹窗）。

- **导出与渲染保真**：把当前画布元素导出为 SVG（始终传入 `files` 以保留图片元素；暗色预览跟随应用明暗主题而非用户导出偏好），过滤背景矩形、`<mask>`、`<defs>`、`<symbol>` 等非绘制节点，不覆盖 rough 虚线 `stroke-dasharray`，纯填充路径不做位移描边，填充动画保留原 `fill-opacity`；SVG 视口宽高设为 `100%` 并以画布背景色铺满，小图可等比放大、宽图无异色横带。
- **精确时长与循环**：按路径长度与绘制权重在选定总时长内分配时间轴（可选 5/10/15/30/60/90s），末项在设定时长完成，循环周期不额外多 1s 空档；循环跨多轮只操作当前代动画实例，不产生旧代残影。
- **播放控制**：支持循环开关切换（不打断当前进度）、暂停/继续、重播；修改时长不重新导出 SVG，直接在缓存 SVG 上重建时间轴并从 0 播放；关闭弹窗时重置暂停态，关闭过渡完成后销毁预览（`destroyOnHidden`）并把焦点归还工具栏动画按钮；外部清空画布时自动关闭且后续新增元素不自动重弹。
- **降级与键盘安全**：浏览器不支持 WAAPI（`Element.prototype.animate`）时直接显示完整未隐藏的静态 SVG；导出或渲染失败显示本地化错误提示与“重试”按钮，不静默空白。弹窗与 Select 下拉 portal 内（含下拉选项与 document 焦点兜底）的按键（Delete、Backspace、Space、方向键、字符、快捷键与 Esc）均被隔离，不穿透修改画布元素、选区、历史或工具；Esc 先关下拉再关弹窗。

## 项目来源

1. https://github.com/korbinzhao/excalidraw-cn
2. https://github.com/excalidraw/excalidraw
3. https://github.com/dai-shi/excalidraw-animate
4. https://github.com/sindrel/excalidraw-converter
