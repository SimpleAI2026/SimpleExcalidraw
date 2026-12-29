# Spec Delta

## Purpose

本能力定义 SimpleExcalidraw 画布动画预览与回放的对外行为基线：时长选择与弹窗在明暗主题下清晰可读、所有按键不会穿透误改画布，预览完整呈现图片/暗色/虚线与原始透明度并严格遵守所选时长，播放控制只驱动当前一代动画且在开关、清空、竞态、窄屏和无动画能力环境下均可预期、安全降级。

## ADDED Requirements

### Requirement: 空画布守卫提供可感知禁用态且不会误重开

画布没有非删除元素时，工具栏动画按钮 SHALL 呈现真实 `aria-disabled="true"` 与可见禁用样式但保持可 Tab 聚焦；通过鼠标点击、Enter 或 Space 激活时 MUST NOT 打开动画弹窗，只显示本地化空画布提示。非空画布激活 SHALL 打开弹窗。若弹窗打开期间因外部修改或协作同步导致画布变为空，系统 MUST 将打开状态显式重置为 `false` 并关闭弹窗，使之后重新新增元素时不会未经用户操作自动弹出。

#### Scenario: 空画布激活只提示不开窗

- **WHEN** 画布为空时用户通过鼠标点击、Tab 聚焦后按 Enter 或 Space 激活动画按钮
- **THEN** 动画弹窗不打开，出现本地化空画布提示，按钮保持可聚焦且带 `aria-disabled="true"` 与灰化视觉

#### Scenario: 非空画布正常打开

- **WHEN** 画布存在至少一个非删除元素时用户激活动画按钮
- **THEN** 打开状态变为 `true`，动画弹窗挂载并显示当前非删除元素预览

#### Scenario: 打开后被外部清空不自动重弹

- **WHEN** 动画弹窗打开期间场景变为空，随后撤销或重新绘制使元素再次非空
- **THEN** 清空发生时弹窗关闭且 `open` 状态复位为 `false`，后续元素恢复时弹窗保持关闭、不自行弹出

### Requirement: 受控关闭流程保留过渡、焦点归还与状态边界

动画弹窗 SHALL 作为受控组件经历真实的 `open: true → false` 关闭过程，待关闭过渡完成后再按销毁隐藏配置卸载内部预览，MUST NOT 在关闭动作发生时直接从父级条件渲染中删除整个弹窗组件。用户点击关闭按钮或按下未展开下拉时的 Esc SHALL 触发 `onCancel` 等价关闭路径；点击遮罩 MUST NOT 关闭弹窗。关闭后焦点 SHALL 归还到仍挂载的工具栏动画触发按钮（若触发按钮未被外部卸载），且 MUST NOT 改动画布选中元素或 `openDialog`。

#### Scenario: 关闭走完整受控过渡而非直接消失

- **WHEN** 用户点击弹窗右上角关闭按钮或按 Esc 关闭动画弹窗
- **THEN** `open` prop 先变为 `false` 触发关闭过渡与关闭回调，过渡结束后内部预览销毁，焦点回到工具栏动画按钮，画布选中态不变

#### Scenario: 遮罩点击不关闭

- **WHEN** 用户在动画弹窗外的遮罩区域点击鼠标
- **THEN** 弹窗保持打开且当前播放/暂停状态不被意外重置

#### Scenario: 同次工具栏挂载内记忆时长与循环但每次打开自动从头播放

- **WHEN** 用户把时长改为 30s、开启循环后关闭弹窗，再次打开弹窗
- **THEN** 时长 30s 与循环开关保持上次选择，但暂停状态重置为播放中且预览从 0 时刻开始播放，不残留上次关闭前的控制器或计时器

### Requirement: 打开自动播放、暂停继续与重播语义一致

每次从关闭状态打开非空动画预览时，系统 SHALL 从 0 进度自动播放，运行中按钮显示本地化“暂停”（`animatePause`）。点击暂停 SHALL 冻结当前活动动画进度、停止循环计时并保存剩余周期毫秒数，按钮切换为短“播放”（`animateResume`）；再次点击播放 SHALL 从冻结点继续而非从头重播。点击“重播” SHALL 取消当前动画与计时器、清除暂停态并从 0 重新开始。重复调用暂停或播放 MUST 幂等。

#### Scenario: 首次打开与暂停继续

- **WHEN** 用户在非空画布打开弹窗，播放约三分之一后点击暂停、等待一段时间再点击播放
- **THEN** 打开时自动从 0 播放并显示“暂停/Pause”；暂停期间进度不推进并显示“播放/Play”；恢复后从暂停位置继续剩余动画

#### Scenario: 暂停中点击重播立即恢复播放

- **WHEN** 动画处于暂停状态时用户点击“重播/Replay”
- **THEN** 暂停状态清除、按钮变为“暂停/Pause”，所有旧动画与计时器被取消，预览从 0 时刻按原所选时长重新播放

#### Scenario: 重复暂停与重复播放幂等

- **WHEN** 连续点击两次暂停或连续触发两次播放恢复
- **THEN** 剩余时间不被二次扣减，循环计时器始终最多一个，动画进度不发生意外跳变或重开

### Requirement: 修改时长与开关循环采用不同更新粒度

时长选项 SHALL 为数值 `5000、10000、15000、30000、60000、90000`，受控值类型为数字且不可清空为 `undefined`。修改时长时系统 SHALL 在已导出的预览 SVG 基础上重建时间轴（MUST NOT 重新执行完整 SVG 导出）并从 0 开始以新时长播放（暂停状态复位为 false）。切换循环开关 SHALL 只更新当前控制器循环模式而不销毁活动动画、不重导 SVG、不重置当前进度：关闭循环后当前一代动画播完并保持完成帧，不再进入下一轮；开启循环后按当前周期剩余时间调度下一次循环。

#### Scenario: 播放或暂停中修改时长按新时长从头播放

- **WHEN** 动画正在播放或暂停时用户把时长从 10s 改为 5s
- **THEN** 不触发新的完整 SVG 导出，旧控制器被取消并在现有 SVG 上按 5s 重建时间轴，暂停状态复位为播放中并从 0 开始播放

#### Scenario: 切换循环开关不重置当前播放进度

- **WHEN** 动画播放到中途时用户打开或关闭循环开关
- **THEN** 当前活动动画实例继续播放且进度不回零，不重跑 SVG 导出；若关闭循环，当前代结束后无下一轮；若开启循环，在本周剩余时间后进入下一轮

### Requirement: 时长 Select 在明暗主题下文字与选项清晰可读

时长选择器 MUST 针对当前实际渲染的 Select DOM 结构与专属下拉浮层作用域编写样式，不得依赖不存在的旧版内部类名。无论下拉关闭或展开，框内当前选中值文字 MUST 使用正文主色（不得在展开时退化为低对比度占位灰）。下拉中的普通项、当前选中项与键盘/鼠标悬停项背景及文字 MUST 清晰可区分，选中项文字与其背景在亮色和暗色下的 WCAG 对比度 MUST 均不低于 4.5:1；hover/focus 边框与焦点外发光 SHALL 使用可见的品牌主题色而非灰度派生黑色或近不可见轮廓，且内部搜索输入框不得叠加突兀的双层焦点框。

#### Scenario: 亮色与暗色展开下拉时框内文字不变淡

- **WHEN** 分别在亮色与暗色主题打开动画弹窗，记录 Select 关闭态选中文字颜色后展开下拉
- **THEN** 展开态与关闭态选中值文字均为可读的 `--text-primary-color`（解析后对比度 ≥4.5:1），不变成 25% 透明度的浅灰

#### Scenario: 默认 10s 选中项在亮色下拉中不隐身

- **WHEN** 亮色主题下展开默认时长 Select 下拉（默认选中 10s）
- **THEN** “10s”选中项使用主题浅紫选中背景与深色正文文字，实测文字/背景对比度 ≥4.5:1（不再出现深灰字配 `#404040` 背景约 1.05:1 的情况）

#### Scenario: 键盘方向键高亮与聚焦轮廓可辨认

- **WHEN** 展开下拉并用方向键移动高亮项、随后按 Esc 收起下拉但焦点仍留在 Select 上
- **THEN** 当前高亮项背景与相邻行明显可区分，Select 根框有可见品牌色焦点边框/外发光，选中文字周围无多余内层 input 焦点框

### Requirement: 下拉浮层与弹窗在明暗切换时正确继承主题

Select 下拉浮层 SHALL 挂载到当前 Excalidraw 容器并带有专属下拉根类，使其背景、边框、阴影与文字色在亮色和暗色下均使用对应主题变量；切换应用明暗主题时，即使弹窗或下拉已打开，框体与下拉选项也 MUST 随主题变量立即更新。下拉普通选项文字在暗色下 MUST 清晰可读、背景不反白；下拉打开状态不得被 `.excalidraw` 容器边界异常裁切导致选项不可达。

#### Scenario: 暗色主题下拉列表不反白且文字可读

- **WHEN** 暗色主题下展开时长下拉并查看背景与普通选项
- **THEN** 下拉容器与选项背景为暗色表面色、文字为暗色正文色，普通选项文字/背景对比度 ≥4.5:1，选中项对比度 ≥4.5:1

#### Scenario: 弹窗打开期间切换明暗主题即时更新

- **WHEN** 动画弹窗保持打开并展开时长下拉时切换应用暗色或亮色主题
- **THEN** Modal 容器、Select 框体与下拉选项无需关闭重开即切换为对应主题的颜色与边框

### Requirement: 动画弹窗与下拉内所有键盘事件不穿透画布

当动画弹窗或 Select 下拉浮层处于打开状态时，源自弹窗根容器（含头部关闭按钮、焦点哨兵、内容区按钮、Switch、Select 内部 `type="search"` 输入框）或下拉浮层 portal 的 `keydown` 与 `keyup`（包括事件目标为 `document`/`body` 但焦点位于弹窗内的情形）MUST NOT 被画布全局键盘处理消费。被隔离的按键至少包括 Delete/Backspace、方向键、Space、`Enter`、数字 `1`–`0`、形状字母键、`q`/`g`/`s`/`f`/`?`、`Ctrl/Cmd+Z/Y/D/A/S/V` 与 `Alt+R`。画布元素坐标/删除状态、选中集合、当前工具、历史记录、视图模式与 `openDialog` MUST 保持不变；弹窗内按钮 Space/Enter 激活与 Select 方向键选择 SHALL 正常工作。Escape SHALL 保持分层：下拉展开时只关下拉，下拉关闭时只关动画弹窗。

#### Scenario: 焦点在各控件上按 Delete/Space/方向键/字母数字均不伤画布

- **WHEN** 画布已有选中元素，打开动画弹窗并依次把焦点放在初始弹窗容器、暂停按钮、重播按钮、循环 Switch、Select 输入框和下拉选项上，派发 Delete、Backspace、Space、上下左右方向键、`5`、`r`、`Enter` 的 keydown 与 keyup
- **THEN** 画布元素数量、坐标、选中集合、活动工具、绑定关系与光标状态均不改变，弹窗内按钮与 Select 的键盘默认交互正常

#### Scenario: 组合快捷键与特殊快捷键不穿透

- **WHEN** 焦点位于弹窗内任意非文本输入控件上，按 `Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z`、`Ctrl/Cmd+D`、`Ctrl/Cmd+A`、`Ctrl/Cmd+S`、`Ctrl/Cmd+V`、`?` 或 `Alt+R`
- **THEN** 不触发画布撤销/重做/复制/全选/保存/粘贴、不打开被遮住的 Help 或导出弹窗、不进入只读 viewMode 导致动画弹窗异常消失

#### Scenario: Escape 先关下拉再关弹窗且不清画布选区

- **WHEN** 画布已有选中元素，先展开时长下拉按一次 Esc，再按一次 Esc
- **THEN** 第一次只关闭下拉而动画弹窗仍打开；第二次关闭动画弹窗；两次之后画布选中元素集合与 `openDialog` 均保持不变

### Requirement: SVG 导出包含图片文件并匹配暗色画布与背景

预览导出 SVG 时 SHALL 传入当前非删除元素、真实的图片 `files` 映射（MUST NOT 传 `null` 导致图片缺失）、`exportBackground: true` 与当前 `viewBackgroundColor`，并传 `exportWithDarkMode: (appState.theme === THEME.DARK)`（而非用户导出偏好开关）。含图片的场景 MUST 生成并引用对应 `<symbol>`/`<use>`；暗色主题下预览背景与笔画/图片反色效果 MUST 与用户画布看到的暗色画面一致。预览 `<svg>` 的 CSS 宽高 SHALL 为 `100%`/`100%`（不依赖对内联 SVG 无效的 `object-fit`），其视口背景与画布背景色一致，使小图形等比放大适配预览区、宽图形上下留白区域与画布背景同色而非露出弹窗面板异色。

#### Scenario: 含图片画布在动画中显示图片

- **WHEN** 画布包含已加载文件数据的图片元素并打开动画弹窗
- **THEN** 传给 SVG 导出的 `files` 包含对应 `fileId` 数据，预览 DOM 中出现引用图片 `<symbol>` 的 `<use>` 并参与图像元素淡入，不丢失图片

#### Scenario: 暗色主题预览呈现暗底浅笔画而非白底亮板

- **WHEN** 应用处于暗色主题（`viewBackgroundColor` 仍为亮色默认）时打开动画弹窗
- **THEN** SVG 导出带 `exportWithDarkMode: true`（根节点具备主题反色 filter），预览整体呈现与画布一致的暗色观感和反色处理后的图片

#### Scenario: 小图与超宽图预览不留异色横带且小图可放大

- **WHEN** 分别在 100×100 小图形与 1600×200 超宽图形场景下打开大尺寸预览弹窗
- **THEN** `<svg>` 视口铺满预览容器且保持等比 `meet` 映射，小图内容在可用空间内放大居中，超宽图上下区域填充画布背景色而非弹窗面板背景色

### Requirement: 动画队列排除非绘制节点并保持虚线与原始透明度

动画序列 SHALL 只把可绘制内容子节点纳入调度，排除 `defs`、`style`、`metadata`、`mask`、`symbol` 以及导出背景的顶层 `<rect>`，并排除位于 `mask`、`defs`、`symbol` 内部的 `<path>`。这些非绘制节点 MUST NOT 被设置初始 `opacity:0` 或 dash 内联样式，`<mask>` 不得作为独立淡入项降低被遮罩箭头的透明度。实线描边路径 SHALL 用路径长度绘制；带非 `none` 的 `stroke-dasharray` 的虚线/点线路径 MUST NOT 被覆盖为实线 dash 数组，SHALL 保持原 dash 模式并淡入；`stroke="none"` 的纯填充路径 SHALL 跳过描边 dash 动画只做填充淡入。动画结束或取消后路径/元素的原始 `fill-opacity` 与 `opacity` 比例 SHALL 被保留，不得把半透明元素强制变成不透明。

#### Scenario: 背景 rect、空 mask 与 symbol 不抢占槽位

- **WHEN** 输入 SVG 顶层含背景 `<rect>`、`<g>` 图形元素、空 `<mask>` 和供 `<use>` 引用的 `<symbol>`
- **THEN** 只为 `<g>` 图形内容分配时间槽并应用绘制动画，背景 `<rect>`、`<mask>`、`<symbol>` 保持原样式且不被设置 `opacity:0` 或创建独立动画

#### Scenario: 带绑定文字的箭头 mask 不分离排程且遮罩内 path 不参与

- **WHEN** 导出 SVG 中箭头 `<g>` 带 `mask="url(#...)"` 且相邻顶层有对应 `<mask>`（内部含 `<rect>` 或 `<path>`）
- **THEN** `<mask>` 不获得透明度淡入或延迟槽位，其内部节点也不计入箭头长度，箭头在被正确遮罩的前提下按自身时间槽绘制显示

#### Scenario: 虚线动画后不变成实线长条

- **WHEN** 某 `<path>` 带 `stroke-dasharray="8 8"`，播放完整动画并随后执行 `cancel()`
- **THEN** 动画全过程与取消后 `stroke-dasharray` 保持 `"8 8"`（或等价原始属性），不写入 `${length}` 覆盖，虚线通过透明度淡入呈现

#### Scenario: 半透明元素动画完成仍保持原透明度

- **WHEN** 路径或元素带原始 `fill-opacity="0.5"` 或 `opacity="0.4"` 完成绘制与填充动画
- **THEN** 最终内联/计算填充或整体透明度保持在 0.5 或 0.4 对应原值，不被动画终点强制改成 1

### Requirement: 绘制时间预算精确匹配所选时长与循环周期

时间分配 SHALL 按各可绘制项的指标加权：含有效 path 的项累加可读总长度（`getTotalLength` 抛错按 0 容错），无路径项使用估算指标 100，单项指标最小 50。设有效正数时长 `D`（非正数或非有限输入回退默认 10000ms），每项时长 `d_i = D × metric_i / totalMetric`（末项以剩余预算补齐浮点误差），起始时刻 `start_i` 为前序 `d_j` 之和；MUST NOT 使用会把总时长撑大的逐项最小 100ms 钳制或末尾净推进缩水。每项内部填充动画 SHALL 安排在该项 `[start_i, start_i + d_i]` 区间内完成，最后一项所有动画在 `D`（±1ms）结束。循环周期 SHALL 等于 `D`，到点才进入下一轮，MUST NOT 额外硬加 `+1000ms` 死寂尾巴。

#### Scenario: 10 个等权重元素选 5s 时总跨度为 5s 而非 4.5s

- **WHEN** 构造 10 个指标相等的可绘制元素并以 `duration: 5000` 构建动画序列
- **THEN** 首项从约 0ms 开始，最后一项的全部动画在 5000ms（±1ms）完成，没有任何单项被人为抬到最低 100ms 以上基准之外

#### Scenario: 200 个元素选 5s 不被最小 100ms 撑成 18s

- **WHEN** 构造 200 个文本/小指标元素并以 `duration: 5000` 构建序列
- **THEN** 每项分到约 25ms 时间预算而非被钳成 100ms，最后一项结束时刻约为 5000ms（±1ms），非循环总跨度不偏离设定值

#### Scenario: 循环间隔恰为所选周期且无额外 1 秒尾巴

- **WHEN** 开启 `loop: true` 且 `duration: 5000` 播放并推进虚拟时钟
- **THEN** 下一轮重播定时器在 5000ms 周期点触发（而非 5500ms），触发前当前代正常播放并在周期末完成

### Requirement: 扁平单代控制器只操作当前活动动画

控制器 MUST 采用扁平单代结构，只持有当前一代活动动画数组 `activeAnimations` 和最多一个循环定时器，MUST NOT 用递归 `childController` 保存历史代链。每轮循环重播 SHALL 先取消当前 `activeAnimations`、恢复构建前保存的原始内联样式，再构建新一代并替换数组，使控制器闭包不累积历史 `Animation` 对象。跨越至少 3 个周期后调用 `pause`/`play` MUST 只作用于最后一代活动实例，对任何已 `cancel()` 的历史代实例的 `play()`/`pause()` 调用次数 MUST 为 0。定时器记录剩余毫秒数并与动画同时起跑；`pause` 扣除已流逝时间并清 timer，`play` 按剩余时间恢复单 timer 且不在未暂停时重复重启，暂停期间 MUST NOT 触发循环重播。

#### Scenario: 多周期后暂停与播放只作用于最后一代

- **WHEN** 开启循环连续跨越 3 个以上周期后调用控制器的 `pause()` 和 `play()`
- **THEN** 只有最新一代未取消的 `Animation` 实例收到 `pause`/`play` 调用，所有历史已取消实例收到的调用数为 0，画面不出现旧代同时重播造成的笔画提前冒出或闪回

#### Scenario: 周期计时中途暂停恢复只等剩余时间

- **WHEN** 循环定时器已运行 400ms 后用户暂停 500ms，再恢复播放
- **THEN** 暂停期间定时器不触发、当前代动画保持暂停；恢复后仅在剩余周期毫秒数后触发下一次循环且只触发一次

#### Scenario: 长时间循环不累积历史代控制器或动画引用

- **WHEN** 循环连续运行 50 个周期后仍未停止
- **THEN** 控制器内部可遍历到的活动动画集合大小与单代动画数量相同，旧代数组可被垃圾回收，同步 `pause` 耗时不会随历史周期数线性增长

### Requirement: seek、initialPaused 与 cancel 状态边界正确

控制器接口 SHALL 提供 `pause`、`play`、`seek`、`cancel` 和 `setLoop`，并支持可选 `initialPaused`（默认 `false`）。`initialPaused: true` 时首代动画创建后立即暂停在 0 时刻且不启动循环定时器。`seek(time)` SHALL 将负值/非有限值按 0 或安全值夹取（非有限输入按 0），把当前代活动动画 `currentTime` 设为对应时间；循环模式下剩余时间更新为 `max(0, 周期时长 - time)`，仅在 `loop` 开启且未暂停、未取消时重新排 timer，暂停时只更新剩余时间而不启动 timer。`cancel()` MUST 幂等取消当前动画、清除定时器并恢复原始内联样式；取消后调用 `play`/`pause`/`seek`/`setLoop` MUST 全部为无副作用早退，推进时钟也不得新增动画或定时器。

#### Scenario: 循环任意周期后 seek 对当前画面生效

- **WHEN** 循环已进入第 3 个周期时调用 `seek(1200)`，分别处于播放态与暂停态
- **THEN** 当前代所有活动动画的 `currentTime` 变为 1200（受各自时间线自然约束），播放态按 `max(0, D-1200)` 重排单个 timer，暂停态只更新剩余时间且不启动 timer

#### Scenario: 初始暂停创建时不偷跑也不启动 timer

- **WHEN** 以 `{ duration: 5000, loop: true, initialPaused: true }` 创建控制器并推进时钟 6000ms
- **THEN** 所有首代动画处于暂停/0 起点状态，`setTimeout` 循环定时器数量为 0，推进时间后没有触发重播或新 `animate()` 调用

#### Scenario: cancel 幂等且取消后不复活

- **WHEN** 循环播放中调用两次 `cancel()`，随后调用 `play()`、`pause()`、`seek(500)`、`setLoop(true)` 并把时钟推进 60000ms
- **THEN** 活动动画只被取消且内联临时样式恢复原始状态，之后没有任何 `.play()` 调用、没有新增 `animate()` 调用、没有任何 pending 循环 timer

### Requirement: 异步 SVG 导出竞态与资源清理安全

预览组件 SHALL 在输入元素、图片文件、背景色或明暗主题变化导致重新导出 SVG 时，先取消旧控制器并忽略迟到 resolve 的过期结果；只有最新一次且组件仍挂载的导出可以替换预览并创建新控制器。重播、时长变化重建时间轴或开关弹窗内部预览时 MUST 先取消当前控制器并清理其定时器与动画，不得遗留后台定时器或孤儿 SVG。

#### Scenario: 旧导出晚于新导出 resolve 时不覆盖新画面

- **WHEN** 连续触发两次导出，第 1 次 Promise 在第 2 次已经 resolve 并挂载后才 resolve
- **THEN** 预览容器只保留第 2 次导出的 SVG，第 1 次 SVG 不被挂载也不启动动画，页面只存在最新控制器

#### Scenario: 卸载或关闭销毁时取消所有活动资源

- **WHEN** 循环播放期间卸载预览组件或关闭弹窗触发内部销毁
- **THEN** 当前控制器 `cancel` 被调用，所有活动 WAAPI 动画取消、循环 timeout 清除，之后推进时间不再触发任何回调或新建动画

### Requirement: 静态预览回退与导出失败错误可重试

在隐藏或修改 SVG 样式之前，系统 SHALL 检测运行环境是否支持 `Element.prototype.animate`（Web Animations API）。不支持 WAAPI 时 MUST 直接展示未隐藏、未改写 dash 的完整静态 SVG，不抛未捕获异常、不启动循环 timer、不留空白。若单次动画构建在修改 DOM 后抛异常，但原始 SVG 已导出成功，系统 SHALL 取消本次已创建的全部动画、清理定时器并恢复原始内联样式，回退展示完整可见的静态预览。仅当 SVG 导出或预览 SVG 构建本身失败时，预览区才显示本地化错误说明与“重试”按钮（而非静默空白）；点击“重试” SHALL 重新导出并在成功后清除错误提示。

#### Scenario: 不支持 Element.animate 时展示完整静态图

- **WHEN** 测试环境中将 `Element.prototype.animate` 设为 `undefined` 后打开非空动画弹窗
- **THEN** 预览容器仍挂载完整 SVG，背景与图形元素保持可见原始透明度且无 dash 隐藏残留，无未捕获异常导致白屏，也不创建控制器循环 timer

#### Scenario: 动画创建中途异常时回退完整静态图

- **WHEN** SVG 导出成功但动画创建过程中抛出异常导致部分节点已被临时隐藏
- **THEN** 本次已创建的全部活动动画被取消且无循环 timer，临时写入的内联隐藏样式全部恢复原始值，预览为完整可见的原始静态 SVG，不显示空白板

#### Scenario: 导出失败后显示错误与重试并恢复

- **WHEN** mock 第一次 `exportToSvg` reject 错误、点击错误区的重试按钮后第二次 resolve 有效 SVG
- **THEN** 第一次失败时预览区显示本地化错误文案和可点击的重试按钮（不仅写 console），点击后第二次成功挂载 SVG 并开始播放且错误提示消失

#### Scenario: 路径长度读取异常只走兜底不中断整体

- **WHEN** 部分 `<path>` 的 `getTotalLength()` 抛出异常或返回非有限值
- **THEN** 对应长度按 0/安全兜底处理、该元素指标仍不低于最小值，其余元素和整体时间轴正常创建，不因单条路径异常让整次构建失败

### Requirement: 弹层挂到当前实例容器且样式来源单一

动画 Modal 与 Select 下拉浮层的挂载容器 SHALL 来自当前实例的 `useExcalidrawContainer().container`，MUST NOT 用全局 `document.querySelector(".excalidraw")` 取其他实例或工具栏弹层容器的首个节点，也不回退到丢失主题变量的 `document.body`（容器为 null 时仅退到当前稳定挂载根）。Modal 使用 `centered` 时 MUST NOT 叠加非零内联 `top` 偏移。Modal 背景、边框、圆角、内边距与文字色 SHALL 由 SCSS 主题变量单一来源控制，消除与内联 `styles` 的 `!important` 互搏以及未渲染 footer 的死样式。

#### Scenario: 多实例或存在工具栏 modal 容器时挂到当前编辑器容器

- **WHEN** 页面中存在多个 `.excalidraw` 节点且动画组件位于特定实例内
- **THEN** Modal 与 Select 下拉浮层挂载到该实例自己的容器节点，主题变量与弹窗作用域样式正常继承

#### Scenario: 居中位置与样式计算不受双重声明干扰

- **WHEN** 在桌面与移动端以 `centered` 打开弹窗并检查其位置与 header/body 的 computed padding、背景、边框
- **THEN** 弹窗垂直居中不额外下移固定 `top` 像素，computed 样式与 SCSS 单一来源规则一致，不存在 inline/SCSS `!important` 冲突或 footer 死规则

### Requirement: 紧凑响应式、暗色主按钮对比度与工具按钮属性契约

紧凑布局 SHALL 同时参考当前画布/容器宽度（如小于 640px，能感知侧边聊天面板挤压画布）与窗口宽度，使 375–640px 下控制组与按钮组自然换行、按钮组取消 `margin-left:auto` 左推、弹窗留安全边距、body 高度采用 `dvh` 预算且预览区保留非零最小高度。暗色“重播”主按钮 MUST 使用深色文字，使其在 `--color-primary` 和 `--color-primary-darker` 背景上对比度均 ≥4.5:1。`ToolButton` SHALL 支持并透传 `aria-disabled`，icon 类型 `onClick` 参数类型 SHALL 与运行时传入的 `React.MouseEvent` 一致，空态按钮 SHALL 有实际生效的禁用视觉类。

#### Scenario: 375px、640px 与画布被侧栏压缩时无横向溢出且按钮可达

- **WHEN** 分别在视口宽 375px、640px 以及窗口宽但画布容器被侧栏压窄到 600px 时打开动画弹窗
- **THEN** 弹窗不超出可用视口宽度、无横向滚动条；时长、循环、播放/暂停与重播控件完整换行可见，按钮组不被自动左边距推出屏幕，预览区高度大于 0

#### Scenario: 暗色重播按钮文字对比度达标

- **WHEN** 在暗色主题查看正常态与 hover 态的重播主按钮文字和背景色
- **THEN** 正常态文字与 `--color-primary`、hover 态文字与 `--color-primary-darker` 的对比度均 ≥4.5:1

#### Scenario: ToolButton 透传 aria-disabled 与点击事件类型

- **WHEN** 给 `ToolButton` 传入 `aria-disabled` 或给 icon 类型 `onClick` 声明带 `React.MouseEvent` 参数的回调
- **THEN** 类型检查通过、`<button>` 带对应 `aria-disabled` 属性且空态样式生效，点击回调收到真实鼠标事件对象

### Requirement: 工具栏与弹窗动画按钮文案分工准确

工具栏动画入口 tooltip/aria-label SHALL 使用 `other.animatePlay`（`Play Animation` / `播放动画`）；弹窗内恢复按钮 SHALL 使用新增 `other.animateResume`（`Play` / `播放`），暂停与重播分别使用 `other.animatePause`（`Pause` / `暂停`）和 `other.animateReplay`（`Replay` / `重播`）。弹窗标题、时长、循环、空画布提示、错误提示与重试按钮文案 MUST 全部来自本地化 `t()`（时长选项的 `s` 单位后缀除外），不得硬编码英文按钮文案。

#### Scenario: 中英文运行与暂停按钮文案长度与语义一致

- **WHEN** 分别在 `en` 与 `zh-CN` 下打开动画弹窗并在运行/暂停两态切换
- **THEN** 英文按钮在 `Pause` 与 `Play` 间切换（不是工具栏长文案 `Play Animation`），中文按钮在“暂停”与“播放”间切换，重播为“Replay”/“重播”

#### Scenario: 错误与重试提示随语言切换

- **WHEN** 在 `en` 或 `zh-CN` 下触发一次 SVG 导出失败进入错误态
- **THEN** 错误说明与重试按钮分别显示对应语言的本地化文本，不出现硬编码英文 `Error`/`Retry` 或原始异常堆栈

### Requirement: 动画语言键完整且小语种安全回退英文

`en.json` 与 `zh-CN.json` SHALL 包含全部新增及既有动画语言键；`zh-TW.json` 与 `zh-HK.json` 中已存在的 `animateTitle`、`animatePause`、`animateEmptyDisabled` 英文值 SHALL 修正为繁体中文。其他小语种未新增的键 SHALL 由 i18n 回退到 `en` 字符串；所有语言 JSON MUST 为合法 JSON，且不得向文件写入字面量 `"{defaultValue}"` 或在界面显示该字面量。

#### Scenario: 繁中既有英文值被替换且小语种缺失新键回退英文

- **WHEN** 语言为 `zh-TW` 或 `zh-HK` 时查看动画标题、暂停与空态提示；再切到缺少 `animateResume` 的小语种查看暂停态恢复按钮
- **THEN** 繁中三项显示繁体中文而非英文；缺少新键的小语种恢复按钮回退显示英文 `"Play"`，任何界面都不显示字面量 `"{defaultValue}"`
