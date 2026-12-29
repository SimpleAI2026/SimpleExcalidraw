# Spec Delta

## Purpose

本能力定义 SimpleExcalidraw 内嵌 SimpleChat 对话助手的对外行为基线：统一对话入口并彻底下线经典生成弹窗，在最新可追溯 vendored SimpleChat 上提供应用内全局 AI/外观配置与按画布隔离的历史，保证密钥持久化边界、安全追加工具、宿主封装同步、面板生命周期、主题与响应式体验可预期且不被宿主覆盖锁死。

## ADDED Requirements

### Requirement: AI 入口统一打开对话且不再提供经典生成弹窗

系统 SHALL 让桌面工具栏、移动端工具栏的 AI 按钮以及右侧边缘 Chat 入口统一打开右侧 SimpleChat 对话面板。AI 按钮普通点击与 Shift+点击行为一致，仅触发对话打开事件；系统 MUST NOT 再渲染经典生成弹窗、应用模式确认弹窗、外层经典弹窗按钮，也 MUST NOT 监听或响应 `simpleexcalidraw:open-ai-modal`。宿主监听打开事件时 SHALL 调用 `preventDefault()` 并保证重复监听或已处理事件不重复打开。

#### Scenario: 工具栏普通点击与 Shift 点击都只打开对话

- **WHEN** 用户在画布未打开面板时分别普通点击或按住 Shift 点击工具栏 AI 按钮
- **THEN** 两种方式都打开右侧 SimpleChat 面板并聚焦聊天输入框，不出现任何经典生成弹窗

#### Scenario: 移动端与边缘入口行为一致

- **WHEN** 用户在移动设备点击工具栏 AI 按钮，或在桌面点击右侧边缘 Chat 标签
- **THEN** 对应入口打开同一个 SimpleChat 面板，且画布让位或窄屏覆盖布局正确生效

#### Scenario: 不存在经典弹窗入口与事件响应

- **WHEN** 检查渲染后的工具栏、对话面板头部、菜单与全局事件监听，或手动派发 `simpleexcalidraw:open-ai-modal`
- **THEN** 页面中没有经典弹窗打开按钮或双标题栏，手动派发该旧事件不会打开任何弹窗

### Requirement: 经典生成专属能力与依赖彻底清理

系统 MUST 移除仅服务经典生成弹窗的请求/提示词构建/密钥读写代码、应用确认与新建带元素画布分支、Mermaid 转 Excalidraw 目录、PDF/文本 Prompt 上传解析、专属样式与专属语言键，并从依赖清单移除 `mermaid` 和 `react-pdftotext` 及其 mock。经典 `REACT_APP_AI_API`、`REACT_APP_AI_MODEL` 环境变量 MUST 不再被代码读取。系统 MUST 保留 Chat 工具使用的 JSON 修复解析能力、画布导入导出/多画布能力以及全局 antd 主题配置；被经典词条夹在中间的动画、多画布删除确认与配额提示语言键 MUST 保留。

#### Scenario: 清理后无残留模块引用与专属词条

- **WHEN** 在源码中检索 `AiButtonAction`、`AiDialog.scss`、`mermaid-to-excalidrawjson`、`react-pdftotext`、`newWithElements`、`chatOpenClassicModal` 与经典专属 `ai*` 语言键
- **THEN** 除一次性迁移读取旧存储字符串与历史文档记录外无运行时代码引用，且 `animate*`、`deleteCanvasConfirm`、`storageQuotaExceeded`、`chatToggleLabel`、`chatPanelTitle` 均仍存在

#### Scenario: 依赖移除后测试与类型检查底座恢复

- **WHEN** 使用 Yarn Classic 更新安装树和锁文件后运行 `yarn why canvas`、`yarn why @types/d3-dispatch`、`yarn test:typecheck` 与一个基础 Jest 测试
- **THEN** `canvas` 与 `@types/d3-dispatch` 不再作为依赖存在，`tsc` 无 `@types/d3-dispatch` 语法错误退出码为 0，Jest 不再报 `canvas.node` 缺失且实际执行非零测试用例

#### Scenario: 不通过破坏性方式更新锁文件或小语种文件

- **WHEN** 检查 `package.json`、`yarn.lock` 和 `src/locales/*.json` 的变更
- **THEN** 包管理器为 Yarn 1.22.22，lockfile 版本格式不变，小语种 JSON 为合法 JSON 且未新增字面量 `"{defaultValue}"`

### Requirement: 面板首次懒加载并在关闭后保活

系统 SHALL 在首次打开面板前不加载 SimpleChat 运行时 chunk，首次打开后挂载组件并保持实例常驻。关闭面板 MUST 仅通过视觉隐藏和不可聚焦（`hidden`、对应的 `aria-hidden`、`inert` 及强制 `display:none` 规则）将其移出交互与 Tab 顺序，MUST NOT 卸载组件或修改 `key` 重建实例；`.excalidraw-app` 的画布让位 class 在关闭时移除。打开时 SHALL 在内容可用后聚焦输入框一次，关闭时焦点 SHALL 回到当前可见的重新打开入口。

#### Scenario: 未打开前不请求对话运行时

- **WHEN** 页面刚加载且用户尚未点击任何 Chat 入口
- **THEN** DOM 中不存在 `<simple-chat>` 元素，SimpleChat vendor 运行时代码未被入口同步 import 打进首屏执行路径

#### Scenario: 关闭再打开保留草稿、会话密钥与流式回复

- **WHEN** 用户在面板内留有未发送草稿、页面内存会话 Key 或正在进行的流式回复，关闭面板后再次打开
- **THEN** `<simple-chat>` 组件实例引用不变，草稿、会话 Key、当前会话和已生成回复内容均保留，流式过程未因关闭被中止

#### Scenario: 隐藏面板不抢 Tab 焦点且焦点归还正确

- **WHEN** 用户通过 Chat 头部关闭按钮关闭面板并连续按 Tab
- **THEN** 焦点落在可见的 Chat 重新打开入口，隐藏面板内部输入框、按钮和抽屉控件均不进入 Tab 顺序，画布宽度恢复全宽

### Requirement: 聊天历史按画布隔离且切画布不重建实例

系统 SHALL 以 `simpleexcalidraw-chat-<画布名>` 形式的按画布 `storage-key` 使用 IndexedDB 隔离会话历史，同时保持固定 `settings-storage-key` 不变。切换画布时 MUST 原地更新 `storage-key` 让组件切换历史库，MUST NOT 通过 React `key` 或条件卸载销毁重建元素；切换后 MUST 继续使用同一套全局 AI 与外观设置以及页面内存会话 Key。

#### Scenario: 两张画布各自恢复自己的历史

- **WHEN** 用户在画布 A 产生对话后切换到画布 B 对话，再切回画布 A
- **THEN** 画布 A 只显示 A 的历史会话，画布 B 只显示 B 的历史会话，两者 IndexedDB 历史库互不混写

#### Scenario: 切画布保留全局配置与会话 Key

- **WHEN** 用户在画布 A 的 Chat ⚙ 保存 Base URL、Model、systemPrompt 以及未勾选记住的 Key 和主题后切换到画布 B
- **THEN** 画布 B 使用相同的 AI/外观设置和未记忆 Key，组件实例未重建，已注册画布工具仍然可用

#### Scenario: 切画布时旧画布进行中回合安全收尾

- **WHEN** 画布 A 正在流式回复时用户切换到画布 B
- **THEN** 组件按上游历史切换语义停止旧库当前回合并切换到 B 的历史基线，后续 B 的消息不写入 A 的历史线程，也不会卡死在新库 loading 状态

### Requirement: AI 与外观配置在应用内全局共享并与历史分离

系统 MUST 向对话组件传入固定非空 `settings-storage-key="simpleexcalidraw-chat"`。AI 设置（`provider`、`apiBaseUrl`、`model`、`systemPrompt`、`rememberKey` 及勾选记住时的 `apiKey`）SHALL 持久化到 `simpleexcalidraw-chat:ai-settings`；外观设置（`themeId`、`toolStyle`）SHALL 持久化到 `simpleexcalidraw-chat:settings`；面板宽度 SHALL 持久化到 `simplechat:sidebar-width`。系统 MUST NOT 写入 `simplechat:global-ai-settings` 或按画布的 `:ai-settings` 键，也 MUST NOT 把 AI 字段混入全局外观键的更新逻辑。

#### Scenario: 跨画布修改即时共享并落对存储键

- **WHEN** 用户在画布 A 的 Chat ⚙ 修改 Base URL、Model、provider、systemPrompt 或工具样式并保存，随后切换到画布 B 或关闭重开面板
- **THEN** 新值写入 `simpleexcalidraw-chat:ai-settings`（外观写入 `simpleexcalidraw-chat:settings`）并在画布 B 与重开面板后生效

#### Scenario: 外观与 AI 拆键且不与同源其他应用串配置

- **WHEN** 用户只保存 AI 设置或只切换主题/工具样式后检查 localStorage
- **THEN** AI 键只承载 AI 字段、外观键更新保留外观字段，且未读写上游默认同源全局键 `simplechat:global-ai-settings`

#### Scenario: 全局边界为同源同浏览器环境

- **WHEN** 对比同一 origin 下两个画布与不同 origin（不同端口、协议或域名）下的页面
- **THEN** 同一 origin 的各画布共享全局 AI 与外观设置，不同 origin 之间因 localStorage 物理隔离而不共享

### Requirement: 用户设置不被宿主常驻覆盖锁死且 systemPrompt 可全局编辑

系统稳态 SHALL 只向宿主配置传入设置抽屉不管理的运行参数（如 `temperature: 0.6`），MUST NOT 常驻写入非空 `apiKey`、`apiBaseUrl`、`model`、`provider`、`systemPrompt` 宿主覆盖，也 MUST NOT 设置对应的 `api-base-url`、`model`、`system-prompt` HTML 属性。Chat ⚙ 中的 Base URL、Key、记住 Key、Model、provider、systemPrompt、主题与工具样式编辑项 SHALL 保持可用并立即对后续对话生效。初始播种的默认 systemPrompt SHALL 是静态画布助手规则（引导按需调用画布工具并跟随用户语言），不包含过期选区快照，用户保存或清空后宿主不得重新覆盖。

#### Scenario: 用户在设置中修改 systemPrompt 后请求使用新提示词

- **WHEN** 用户在 Chat ⚙ 把 systemPrompt 改为自定义文本保存并发起下一轮对话
- **THEN** 请求使用用户保存的 systemPrompt（而非宿主自动注入的提示词覆盖），面板重开或切画布后仍保持该文本

#### Scenario: 用户清空 systemPrompt 不被种子逻辑回填

- **WHEN** 用户清空 systemPrompt 并保存后再次打开设置或切换画布
- **THEN** 有效 systemPrompt 为空或回退到存储契约规定的默认值，一次性种子迁移不会再次把默认提示词写回

#### Scenario: 用户修改 Base URL、Model 与 Key 后宿主不反写覆盖

- **WHEN** 用户在 Chat ⚙ 修改 Base URL、Model 和非记忆 Key 并保存，随后触发画布重渲染或明暗主题切换
- **THEN** 后续请求使用新保存的值，不出现宿主覆盖提示，也不回跳到旧宿主值

### Requirement: API 密钥持久化、同步与事件脱敏边界

系统 SHALL 遵循上游最新密钥契约：`rememberKey: false` 的 Key 仅存入按 AI 存储键索引的页面级内存，在同页不同画布/实例间共享并在页面刷新或关闭后清除，MUST NOT 写入 localStorage、`sessionStorage` 桥接键或 DOM 属性；只有用户显式勾选 `rememberKey: true` 时才写入 `simpleexcalidraw-chat:ai-settings` 的 `apiKey`。同一页面内一个实例保存设置 SHALL 让订阅同一 AI 键的其他已连接实例更新引擎配置；跨同源标签页的持久化变更 SHALL 通过浏览器 `storage` 事件同步且覆盖旧会话内存 Key，表单存在未保存修改时不得被强制重填覆盖。`sc-settings` 与 `sc-stream-*` 等事件的 detail MUST NOT 包含 `apiKey`。设置说明 SHALL 明确提示勾选记住后 Key 落 localStorage 的 XSS 风险。

#### Scenario: 不记住 Key 只在本页内存跨画布有效

- **WHEN** 用户输入 Key、不勾选记住并保存，随后切画布、关闭重开面板并检查 localStorage 与 sessionStorage
- **THEN** 新画布和重开面板可直接用该 Key 对话，而 localStorage 与 sessionStorage 中均无该 Key 明文，模拟刷新页面后内存 Key 清空

#### Scenario: 显式记住 Key 后跨同源标签同步持久化值

- **WHEN** 用户勾选记住 Key 保存，另一个同源标签页已打开面板且设置表单无未保存修改
- **THEN** 新值写入全局 AI 键的 localStorage 记录，另一标签页收到 `storage` 事件后清除本地旧临时 Key 并更新引擎生效配置

#### Scenario: 事件与提示详情不泄露密钥

- **WHEN** 用户在 Chat 内保存设置、发起流式对话并触发错误或选区上下文工具
- **THEN** 所有 `sc-*` CustomEvent 的 `detail`、错误横幅文本与工具返回摘要均不包含 API Key 原文或其 `my-` 解码值

### Requirement: 旧配置仅在全局目标不存在时按优先级合成一次

系统 SHALL 在首次挂载 `<simple-chat>` 之前检查目标 `simpleexcalidraw-chat:ai-settings`：若目标键已存在（`localStorage.getItem` 非 null，包括空对象或字段缺省，因为上游清空字段后也会省略该键），MUST 视为已初始化且绝不改写其任何 AI 字段；仅当目标键为 null 时才合成一次初始记录。候选顺序为“旧固定命名空间 `:settings` > 当前画布旧 Chat `:settings` > 旧经典设置”，按字段取首个有效非空 `apiBaseUrl`（去尾部斜杠、`/chat/completions` 或 `/completions` 后缀）、`model`、合法 `provider` 与非空 `systemPrompt`；仍无 `systemPrompt` 时播种静态画布助手规则。

#### Scenario: 目标不存在时当前画布 Chat 非密钥值优先并规范化 URL

- **WHEN** 目标 AI 键为 null，当前画布旧 `:settings` 含 `apiBaseUrl/model`，旧经典设置含带 `/chat/completions` 的 `api` 与另一 `model`
- **THEN** 新全局 AI 键采用当前画布 Chat 的非空字段并仅用经典值补缺，规范化后的 `apiBaseUrl` 不带 `/chat/completions` 或多余尾斜杠

#### Scenario: 目标已存在时不把上游省略的空字段当缺项回填

- **WHEN** 目标 `simpleexcalidraw-chat:ai-settings` 已存在但只含 `model` 而省略 `apiBaseUrl` 或 `systemPrompt`，候选旧记录含不同 Base URL 与提示词
- **THEN** 迁移不改动目标记录中的任何字段，不用旧候选回填被省略的 `apiBaseUrl` 或 `systemPrompt`，也不重新播种默认提示词

### Requirement: 迁移密钥安全、版本幂等与异常容错

迁移 MUST NOT 把旧经典 `secret` 或 `rememberKey:false` 来源的明文 Key 写入新 localStorage；仅当来源为原生保存特征（含 `themeId` 字段且 `rememberKey === true`）时才可保留其非空 `apiKey`。迁移 SHALL 擦除旧经典 localStorage 的 `secret` 并移除废弃的 `simpleexcalidraw_ai_secret_session` sessionStorage 项，成功后写入版本标记且后续运行完全跳过；无标记重入也 MUST 幂等且不改写已存在的目标记录。存储权限/配额异常或损坏 JSON MUST NOT 阻断面板打开。

#### Scenario: 清理旧明文 Key 残留但不误伤原生记住的 Key

- **WHEN** 旧经典记录含明文 `secret`，另一旧记录含 `rememberKey:false` 的遗留 `apiKey`，原生 Chat 记录含 `rememberKey:true`、`themeId` 与用户 Key
- **THEN** 新 AI 键绝不写入 `secret` 或 `rememberKey:false` 的 Key，原生 `rememberKey:true` 的用户 Key 被保留，旧经典 `secret` 与废弃 sessionStorage 键被清除

#### Scenario: 版本标记阻止二次运行覆盖用户后续选择

- **WHEN** 迁移写入版本标记后，用户修改并保存了模型、记忆 Key 或清空 systemPrompt，随后关闭重开面板或切换画布
- **THEN** 迁移检测到标记立即返回，用户的后续修改与清空结果完全不被覆盖

#### Scenario: 无持久化旧 Key 时不注入不可见宿主覆盖

- **WHEN** 旧配置仅含 sessionStorage 会话 Key 或经典 `secret`，迁移完成后用户打开 Chat
- **THEN** 宿主不注入长期 `apiKey` 覆盖且设置密码框保持可见可编辑；用户在 ⚙ 输入一次 Key 后立即生效（未勾记住则不落 localStorage），文档已说明该一次性重输行为

#### Scenario: 存储不可用或 JSON 损坏不白屏

- **WHEN** localStorage/sessionStorage 读取或写入抛出权限或配额异常，或候选记录为损坏 JSON
- **THEN** 迁移捕获异常并返回安全结果，`<simple-chat>` 仍能挂载并允许用户在 ⚙ 手动配置，不出现未捕获异常

### Requirement: 宿主配置三态与主题覆盖同步契约

宿主对 `<simple-chat>` 的 React 封装 MUST 使用上游 `SimpleChatElement` 类型：`setConfig` 只传对象自有且非 `undefined` 的已知键（`null` 透传清覆盖，字符串保留上游三态语义），每次 `config` 变更只调用一次 `setConfig`，MUST NOT 再写 `el.apiKey`/`el.systemPrompt` 属性 setter，也 MUST NOT 把连接配置写成 `api-base-url`/`model` HTML 属性常驻覆盖。主题 ID 从非空变空时 MUST 调用 `setTheme("", { persist: false })` 清除宿主覆盖；样式覆盖清空时传 `applyThemeCss("")`。

#### Scenario: 稀疏 config 更新只触发一次干净的 setConfig

- **WHEN** 在已挂载封装上更新仅含 `model` 或 `{ apiKey: null }` 的 `config`
- **THEN** `el.setConfig` 每次恰好调用一次且收到对应稀疏补丁，不写 `apiKey`/`systemPrompt` 属性 setter，也不触碰未列出的覆盖字段

#### Scenario: 空值语义不被真值判断吞掉

- **WHEN** 调用方传入 `{ apiKey: "", systemPrompt: "", apiBaseUrl: "", model: null }`
- **THEN** 这些空串与 `null` 原样传给 `setConfig` 以保留上游分字段清空/强制空语义，而不是被省略

#### Scenario: 主题与自定义样式覆盖可清除

- **WHEN** 主题 prop 由非空变为空，或自定义 `themeCss` 由非空变为空字符串
- **THEN** 封装分别调用 `setTheme("", { persist: false })` 与 `applyThemeCss("")`，使持久化主题和主题包默认样式重新生效

### Requirement: 宿主工具对账、原生插槽与事件订阅契约

封装 MUST 用 `setTools` 声明式同步工具列表（支持同名 handler 更新与移除项注销），并正确同步 `storage-key`、`settings-storage-key`、`width-storage-key`、`labels`、`features`、`toolStyle`、`open` 及原生具名插槽 `children`。`sc-close`、`sc-resize`（含 `phase`）与 `sc-settings` 监听 SHALL 在挂载时绑定一次、通过 ref 调用最新回调并在卸载时移除。React 管理的插槽节点 MUST 留在 light DOM 由原生 `<slot>` 投影，MUST NOT 调用会搬移节点父容器的 `setHostSettingsSlot`。

#### Scenario: 同名工具 handler 更新与移除工具对账

- **WHEN** 保持工具名称不变替换 `handler` 引用，随后从 `tools` 中移除一个工具
- **THEN** 封装调用 `setTools` 使后续调用使用新 handler，且被移除的托管工具被注销

#### Scenario: 设置与宽度属性同步到自定义元素

- **WHEN** 渲染封装时传入 `settingsStorageKey="simpleexcalidraw-chat"`、`widthStorageKey` 或 `storageKey`
- **THEN** `<simple-chat>` 对应 `settings-storage-key`/`width-storage-key`/`storage-key` 属性与 props 一致，未传的可选属性不被写成 `"undefined"` 字符串

#### Scenario: 事件回调最新且卸载后不再触发

- **WHEN** 重渲染传入新的回调引用后派发 `sc-resize`（含 `phase:"move"`）与 `sc-settings`，再卸载组件并再次派发事件
- **THEN** 挂载期间最新回调收到含 `phase` 的完整载荷，卸载后旧监听器不再被调用

#### Scenario: 原生插槽不破坏 React 父子 DOM

- **WHEN** 向封装传入带 `slot="settings"` 的 React 子节点并在之后更新文本或卸载
- **THEN** 插槽节点始终保留在 `<simple-chat>` light DOM 内并被原生 slot 投影，更新和卸载无 `NotFoundError`

### Requirement: 主题默认跟随应用明暗且用户选择跨画布共享

系统 SHALL 默认处于主题 `auto` 模式：亮色应用主题对应 `bw`、暗色应用主题对应 `terminal`，以 `persist:false` 应用且不写入用户外观存储，切换应用明暗时同步切换。系统 MUST 移除会覆盖主题包色彩的宿主 `--sc-*` 内联颜色变量和全量 `themeCss`。用户在 Chat ⚙ 选择不同于当前 auto 默认的主题包保存时，系统 SHALL 通过 `sc-settings` 切换到 `user` 模式、清除宿主 `themeId` 覆盖并采用已持久化的全局 `themeId`；`user` 模式下切换应用明暗或切换画布均保持用户主题。设置说明区在 `user` 模式下 SHALL 提供本地化“跟随应用明暗主题”操作，点击后回到 `auto` 模式。非敏感主题模式标记 SHALL 跨刷新保存在 localStorage 并容错读写。

#### Scenario: auto 模式随应用明暗切换且不污染外观存储

- **WHEN** 用户从未手动改选主题包，先后切换应用亮色与暗色并查看 `simpleexcalidraw-chat:settings`
- **THEN** Chat 默认主题相应为 `bw` 与 `terminal`，且外观存储不被宿主默认主题覆盖写入

#### Scenario: 用户选择主题后不被明暗或画布切换覆盖

- **WHEN** 用户在亮色 auto 模式选择 `ocean` 保存，随后切换应用暗色并切换画布
- **THEN** Chat 保持 `ocean` 主题包配色，不再被套回 `bw`/`terminal`，各画布看到同一主题选择

#### Scenario: 用户可恢复跟随应用明暗主题

- **WHEN** 处于 `user` 模式的用户点击设置说明区的“跟随应用明暗主题”按钮
- **THEN** 主题模式标记变为 `auto`，宿主主题覆盖更新为当前应用明暗对应的 `bw` 或 `terminal`，按钮按模式隐藏或转为非操作态

### Requirement: 单一头部与 13 项公开标签本地化

对话面板 SHALL 只呈现组件自带的一套头部工具栏，MUST NOT 保留宿主外层标题栏或经典生成器入口。宿主 SHALL 通过公开 `labels` 提供与界面语言一致的全部 13 个标签（含 `stopping`、空态标题/副标题等），使英语界面不残留组件默认中文标签、中文界面为简体中文。`features` SHALL 保持 `settingsButton`、`themePicker`、`toolStyleEditor`、`systemPromptField`、`providerPicker` 和 `messageTime` 开启，并隐藏默认外部 GitHub 图标（`githubLink:false`）。

#### Scenario: 英文界面公开标签无中文默认值残留

- **WHEN** 应用语言为 `en` 时检查面板标题、输入占位、快捷键提示、空态标题/副标题、发送/停止/停止中状态及新建/会话/设置/关闭按钮 tooltip 与 aria-label
- **THEN** 上述可见文本均来自英文 `labels` 配置，不出现上游默认中文文案

#### Scenario: 中文界面标签随语言切换更新

- **WHEN** 应用从英文切换为 `zh-CN` 后查看面板与头部按钮属性
- **THEN** 13 项公开标签全部更新为简体中文对应文案，组件不因 `setLabels` 重建或清空草稿

#### Scenario: 只保留一套头部且用户配置项均可见

- **WHEN** 打开对话面板并展开设置抽屉
- **THEN** 页面只有一套对话头部、无经典弹窗按钮，Base URL、Key、Model、provider、systemPrompt、主题与工具样式编辑区均可见且可用

### Requirement: 设置说明本地化与新 UI 特性正常呈现

设置抽屉的原生设置插槽 SHALL 提供本地化说明，解释：历史按画布隔离而 AI/外观配置全局共享、上下文通过画布工具按需读取、Base URL 不含 `/chat/completions`、云端与 Chrome Nano 差异（Nano 不支持画布工具）、Key 记忆与 XSS 风险边界，以及指向本仓库与上游 SimpleChat 的 HTTPS 开源链接。消息时间戳与日期分隔线默认开启且可开关；最新 vendor 自带的标准齿轮图标与上下对称、非零的搜索框留白 MUST 正常呈现。

#### Scenario: 设置说明解释作用域、工具限制与密钥安全

- **WHEN** 分别在 `en` 与 `zh-CN` 下展开 Chat 设置抽屉查看宿主说明区
- **THEN** 说明以对应语言覆盖配置/历史作用域、工具上下文、Base URL 格式、Nano 无画布工具与 Key 存储风险，链接以 `target="_blank" rel="noopener noreferrer"` 打开有效 HTTPS 地址

#### Scenario: 消息时间戳与日期分隔线默认显示并可关闭

- **WHEN** 会话中存在带有效 `createdAt` 的消息，先默认查看再切换 `messageTime` 关闭
- **THEN** 默认可见消息本地时间与按天日期分隔线（跨年含年份），关闭 `messageTime` 后二者均隐藏，开启后恢复

#### Scenario: 齿轮图标与搜索框留白符合新版样式

- **WHEN** 查看头部设置按钮并打开会话搜索抽屉
- **THEN** 设置按钮显示标准齿轮齿廓图标而非太阳状图标，搜索框上下内边距相等且均大于 0

### Requirement: 画布读取工具返回实时有界上下文与正确统计

对话 SHALL 提供 `get_selection` 与 `get_scene_summary` 工具供模型按需读取当前画布实时状态，取代过期静态选区提示。`get_selection` SHALL 只统计 `selectedElementIds` 中为 truthy 的未删除元素，最多返回 80 条摘要；`get_scene_summary` SHALL 返回画布名称、当前首选输出语言、总元素数、有效选中数、按类型计数及最多 40 条样本，其 `selectedCount` MUST 按 truthy 选中项计数而非对象键数量。单条文本摘要 SHALL 截断到 120 字符；工具结果 SHALL 含 `ok` 标识且不修改场景。当 Excalidraw API 未就绪时 MUST 返回 `{ ok: false, error }` 而不抛未捕获异常或调用场景更新。

#### Scenario: 实时读取最新选区而非打开面板时的旧快照

- **WHEN** 面板打开后用户在画布上新选中另一组元素并让模型调用 `get_selection`
- **THEN** 工具返回调用时刻的新选区元素与准确数量，不返回面板初次挂载时的旧选区

#### Scenario: 选中映射含 false 键时计数准确

- **WHEN** `selectedElementIds` 同时含 truthy 与 false 值，模型调用 `get_scene_summary`
- **THEN** `selectedCount` 等于 truthy 选中项数量，样本不超过 40 条且长文本被截断至 120 字，并带有画布名与首选语言信息

#### Scenario: API 未就绪安全失败

- **WHEN** 在 `getExcalidrawAPI()` 返回 `null` 或 `undefined` 时调用任一读取工具
- **THEN** 工具 resolve 为 `{ ok: false, error: <非空说明> }`，不抛异常也不调用 `updateScene`

### Requirement: 插入工具提供标准 Schema 与宽容安全解析

`insert_elements` 工具声明的 JSON Schema SHALL 为 `elements` 属性声明 `{ type: "array", items: { type: "object" } }`（保留对象级 `required:["elements"]` 与 `additionalProperties:false`），避免供应商因缺少 `type` 拒绝请求或误输出字符串。工具 handler SHALL 兼容直接数组、`{ elements: [...] }` 对象以及 JSON 字符串（含 Markdown 代码围栏和可由 `jsonrepair` 修复的常见格式缺陷），但 MUST 先验证存在含字符串 `type` 的元素对象并经元素恢复流程补全字段。解析失败、空数组、无有效元素或恢复后为空时 MUST 返回 `{ ok: false, error }` 且不改变场景。JSON 解析工具 SHALL 位于独立共享模块并被 Chat 工具引用，不依赖已删除的经典请求模块，也 MUST NOT 执行代码。

#### Scenario: 供应商收到合法数组 Schema

- **WHEN** 检查发送给 OpenAI 兼容模型的工具定义中 `insert_elements.parameters`
- **THEN** `properties.elements.type === "array"`、`items.type === "object"`，且 `required` 包含 `elements`

#### Scenario: 围栏或轻微格式缺陷字符串可安全追加

- **WHEN** 模型传入带 ` ```json ` 围栏、尾逗号或包裹在 `{ elements: [...] }` 中的元素字符串
- **THEN** handler 解析并恢复有效元素后调用 `updateScene` 追加，返回 `{ ok: true, inserted, ids }`

#### Scenario: 恶意或无效输入不执行代码也不改画布

- **WHEN** 输入为无法修复的非 JSON 文本、纯表达式/函数代码、空数组或不含 `type` 的对象列表
- **THEN** 返回 `{ ok: false, error }`，不执行输入中的代码，原画布元素数组内容与长度完全不变

### Requirement: 插入元素 ID 与引用闭包一致且只追加避让

插入流程 SHALL 为批次内每个元素生成互不相同的新 ID（即使底层随机函数碰撞也通过重生成或后缀保证批内唯一），并将 `groupIds`、`containerId`、`frameId`、`boundElements`、`startBinding` 与 `endBinding` 中指向本批次内部的引用映射到新 ID；指向批次外部的 `containerId`/`frameId` 置 `null`、首尾绑定置 `null`、`boundElements` 剔除外部项、`groupIds` 不回退旧组 ID。完成引用重映射后 SHALL 在紧邻 `updateScene` 前重新读取最新场景元素，将插入集合在整体重叠时平移到现有内容外侧并保留 48px 间距后只追加到末尾；MUST NOT 删除、覆盖或修改原有元素 ID。

#### Scenario: 批内引用完整重映射而外部引用不粘连旧画布

- **WHEN** 插入批次包含分组、文本绑定容器、箭头首尾绑定，同时某个元素的外部 `containerId` 或 `startBinding` 指向当前画布已有但未包含在输入中的元素
- **THEN** 内部绑定、分组、容器与 `boundElements` 全部指向新 ID 且组 ID 全新唯一；外部 `containerId` 与外部绑定变为 `null`，外部 `boundElements` 项被剔除

#### Scenario: 同批重复旧 ID 或随机碰撞不产生重复新 ID

- **WHEN** 输入包含重复旧 ID 或测试中随机 ID 生成器连续返回碰撞值
- **THEN** 每个输出元素获得互不相同的有效新 ID，内部引用解析保持一致且不产生单边错绑

#### Scenario: 与现有内容重叠时避让追加且保留最新并发元素

- **WHEN** 在工具恢复输入到执行 `updateScene` 之间场景新增了元素，且插入结果包围盒与最新场景包围盒重叠
- **THEN** 实现基于 `updateScene` 前最新读取的场景计算 48px 间距平移，最终场景同时包含原最新全部元素与新插入元素，原元素数量与 ID 不变

### Requirement: 面板宽度来源唯一、拖拽流畅并保护主画布

宿主 SHALL 从 vendor 公开导出（而非本地重复实现）读取宽度常量与读写/夹取函数，且不传自定义 `width-storage-key`，使组件默认宽度键与 `loadSidebarWidth()`/`saveSidebarWidth()` 默认键同为 `simplechat:sidebar-width`。宽度限制在 320–720px 整数、默认 400px；桌面并排时实际有效宽度 SHALL 同时满足不超过视口宽度的 60% 且为主画布保留至少约 320px（受 320px 最小宽边界约束）。`sc-resize` 的 `phase === "move"` 阶段 MUST 只更新根容器 CSS 宽度变量、内部 ref 与 rAF 节流后的画布 resize 通知，不触发 React state 更新或对话组件重渲染；`phase === "end"` 或无 `phase` 的编程式调整 SHALL 提交一次最终有效宽度并持久化。

#### Scenario: 拖拽 move 阶段不引起宿主整树重渲染

- **WHEN** 用户在桌面拖动调宽手柄连续触发多个 `phase:"move"` 事件
- **THEN** 根容器 `--ai-panel-width` 实时更新并按 rAF 节流通知画布尺寸，面板 React state 不随每次 move 更新，`<simple-chat>` 实例不 remount、不重读历史

#### Scenario: 拖拽结束持久化并在刷新后恢复

- **WHEN** 用户松手触发 `phase:"end"`（或键盘调整触发带 `end` 的调整）后刷新页面
- **THEN** `simplechat:sidebar-width` 保存夹取后的整数值，重新打开面板恢复相同有效宽度

#### Scenario: 桌面较窄视口保护画布最小可用宽度

- **WHEN** 视口宽度为 900px 时用户尝试把面板拖到 720px
- **THEN** 实际面板宽度被限制在既符合 320–720 边界、又不挤占主画布预留空间的范围，画布与面板不产生横向页面滚动条

### Requirement: 窄屏断点与组件移动适配严格一致

宿主面板的窄屏覆盖媒体查询断点 MUST 等于上游 `SC_NARROW_BREAKPOINT`（640px，即 `max-width: 640px`）。在宽度不超过 640px 时，宿主 `<aside>` SHALL 以固定定位覆盖层铺满视口（`inset: 0`、宽度 `100%`、最大宽度 `100vw`、高度 `100dvh`），主画布恢复 `max-width: 100%`，组件处于 `data-narrow` 状态并隐藏调宽手柄；在 641px 时宿主与组件 MUST 同时退出窄屏状态。窄屏下组件自身的安全区、软键盘可视视口偏移与触控尺寸规则 SHALL 能正常生效，不得因 `layout="panel"` 缺少宿主全屏样式而只覆盖半屏或露出一截画布。

#### Scenario: 640px 与 641px 不出现宿主和组件状态夹缝

- **WHEN** 分别在视口宽度 640px 与 641px 下打开对话面板
- **THEN** 640px 时宿主覆盖样式、组件 `data-narrow`、隐藏手柄和全屏高度同时生效；641px 时二者同时恢复并排面板与桌面手柄规则

#### Scenario: 375px 手机宽度完整可操作且避开软键盘

- **WHEN** 在 375×667 移动视口（含模拟软键盘可视视口高度变化）打开面板并展开会话或设置抽屉、聚焦输入框
- **THEN** 面板铺满动态视口，输入区、发送/附件按钮、设置项与抽屉关闭控件可见可点击，无横向溢出且底部避让安全区与键盘遮挡

### Requirement: 对话输入键盘隔离与 Esc 分层不改动画布选区

当事件目标、激活焦点或 Shadow DOM 组合路径位于 `<simple-chat>` 内部时，系统 MUST 阻止画布全局键盘处理非 Escape 的 `keydown` 与 `keyup`（含 Space、方向键、字母数字、Delete/Backspace、Ctrl/Cmd 组合），且 MUST NOT `preventDefault` 文本输入、IME、Enter 发送或 Shift+Enter 换行。Escape SHALL 分层：内部灯箱、设置或会话抽屉打开时由上游关闭最内层；无内部层时由宿主拦截（`preventDefault` + `stopPropagation`）关闭面板——宿主在 `shadowRoot` 捕获阶段紧随上游 Escape 监听并跳过已 `defaultPrevented` 的事件（另配 host 冒泡兜底）。任何路径 MUST NOT 冒泡到 document 清空画布选区。

#### Scenario: 聊天输入与设置编辑不触发任何画布快捷键

- **WHEN** 焦点位于 Chat 输入框、设置抽屉输入框或面板内按钮，依次按下 `1`、`r`、`Space`、`Delete`、`Backspace`、方向键和 `Ctrl/Cmd+Z`
- **THEN** 输入和控件原生交互正常，画布元素不被删除或移动、选中集合不变、当前工具与历史记录不变、面板保持打开

#### Scenario: 内部抽屉打开时第一次 Esc 只关内部层

- **WHEN** 画布已有选中元素，焦点在 Chat 内且设置抽屉（或会话抽屉/图片灯箱）处于打开状态，用户按下一次 Esc
- **THEN** 仅最内层抽屉/灯箱关闭，面板仍保持打开，画布选中元素集合完全不变

#### Scenario: 无内部层时 Esc 关闭面板且不清选区

- **WHEN** 画布已有选中元素，Chat 内没有打开的抽屉或灯箱，焦点在输入框或插槽按钮上，用户按下 Esc
- **THEN** 对话面板关闭并隐藏、焦点回到重新打开入口，document 上的画布 Esc 处理不执行，选中元素集合保持不变

### Requirement: Vendored bundle 版本、来源清单与真实契约一致

仓库内 vendored `simplechat.min.js` MUST 来自上游干净构建且禁止手工编辑，禁止 `--with-env` 内联密钥。它 SHALL 与上游生成的 `simplechat.min.d.ts`、`simplechat.manifest.json` 同批同步；manifest 记录 `version`、`sourceCommit`、`dirty` 以及 JS 和 d.ts 的实际 SHA-256，并与上游 `sha256`/`files` 字段一致。bundle 加载后 MUST 只注册一次 `<simple-chat>`，导出全部 13 个运行时符号，具备全部 12 个 `observedAttributes` 及封装调用的公开方法，并在 Jest 真实导入测试中可正常执行。

#### Scenario: 真实 bundle 契约测试在 Jest 中直接运行通过

- **WHEN** 在 CRA Jest 环境中直接 import vendored `simplechat.min.js`（经仅针对该文件替换 `import.meta.env` 的 transformer）并注册检查 `<simple-chat>`
- **THEN** 模块加载无 `import.meta` 语法错误，13 个运行时导出、关键原型方法、12 个 `observedAttributes` 与单例自定义元素注册全部符合声明

#### Scenario: 文件哈希与来源元数据一致

- **WHEN** 同步脚本或契约测试重新计算 `simplechat.min.js` 与 `simplechat.min.d.ts` 的 SHA-256 并与 manifest 比较
- **THEN** 两者均与 manifest 的 `files`/`sha256` 完全一致，`sourceCommit` 指向 `d17a317defdbab192870b123c2e228200243843d`（或后续显式升级 commit），`dirty` 如实为 `false`（非本地显式允许 dirty 时）

#### Scenario: 全局设置拆键与页面内存会话 Key 在真实 bundle 中生效

- **WHEN** 契约测试挂载两个 `settings-storage-key="simpleexcalidraw-chat"` 但 `storage-key` 不同的元素，通过公开属性或原生设置流程保存非记忆 Key 与主题并切换 `storage-key`
- **THEN** AI 设置落入 `simpleexcalidraw-chat:ai-settings`、外观落入 `simpleexcalidraw-chat:settings`，未记忆 Key 不在 localStorage 但在同 AI 键的另一实例与切换 `storage-key` 后仍有效

### Requirement: Vendored 类型、JSX、许可与同步隔离完整

vendored `.d.ts` MUST 自包含（不引用 `@simplechat/*` 或源码相对路径）且可被项目 TypeScript 4.9 解析；JSX 声明 SHALL 补齐 `settings-storage-key`、`width-storage-key`、`provider` 等属性。vendor 目录 SHALL 提供 `index.d.ts`、保留手写段的 README（脚本只替换来源标记块）与 `LICENSES.txt`（完整 SimpleChat MIT 及 `marked` 许可全文，含 John Gruber 条款）。同步脚本 MUST 通过 `node scripts/build-min.mjs --no-copy` 或显式 `--dist` 复制三件套，绝不使用 `--with-env`、绝不改动 `SimpleMind` 或上游默认双仓 vendor，也绝不自动执行上游 git commit。

#### Scenario: 自包含类型、JSX 属性与许可文件齐全

- **WHEN** 类型检查与契约脚本读取 `.d.ts`、`index.d.ts`、`src/simple-chat.d.ts` 和 `LICENSES.txt`
- **THEN** d.ts 不含 `@simplechat/` 或源码路径 import 且 `tsc` 通过，JSX 支持全部新增属性，`LICENSES.txt` 同时包含 SimpleChat MIT 与 `marked` 完整许可文本

#### Scenario: 同步脚本不越权污染旁仓、README 手写段或密钥

- **WHEN** 分别在上游干净状态（默认模式）与带 `--allow-dirty` 的来源运行 `yarn sync:simplechat` 的 `--source` 与 `--dist` 模式
- **THEN** 干净模式拒绝未显式放行 dirty 的源码并在干净来源成功执行；两种模式都只更新本仓库 vendor 产物、manifest 与 README 标记块，`SimpleMind` 零新增改动，产物不含本机 `.env` 明文 Key

#### Scenario: 来源记录反映真实 git dirty 状态

- **WHEN** 上游 `packages/`、`scripts/`、`package.json` 或 `yarn.lock` 存在未提交改动但未传 `--allow-dirty`
- **THEN** `--source` 构建同步中止并给出明确提示、不写入半成品 vendor；显式传 `--allow-dirty` 时 manifest 的 `dirty` 记为 `true`
