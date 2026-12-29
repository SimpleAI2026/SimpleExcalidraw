# Vendored SimpleChat browser build

本目录是 SimpleExcalidraw 内嵌 SimpleChat 的浏览器构建 vendor（不使用 npm portal 或 `@simplechat/*` 包），包含：

- `simplechat.min.js`：上游压缩 ESM bundle，副作用注册 `<simple-chat>` 自定义元素并导出公开运行时符号。
- `simplechat.min.d.ts`：上游生成的自包含类型声明（不引用 `@simplechat/*`）。
- `simplechat.manifest.json`：来源与哈希清单（含 `version`、`sourceCommit`、`sha256`、`files`，以及同步脚本扩展的 `dirty` 与 `sourceRepo`）。
- `index.js` / `index.d.ts`：本仓库的 re-export 入口（`index.d.ts` 固定为 `export * from "./simplechat.min.js";`）。
- `LICENSES.txt`：完整第三方许可文件（SimpleChat MIT 全文及 `marked` MIT / John Gruber 条款）。

## 不要手工编辑产物

不要手工编辑或格式化 `simplechat.min.js` 与 `simplechat.min.d.ts`：两者都是上游原样字节，改动字节会导致 `simplechat.manifest.json` 的 `files` SHA-256 校验失配。React/TS 封装需要的类型请从上游导出类型派生，例如 `Parameters<SimpleChatElement["setConfig"]>[0]`、`Parameters<SimpleChatElement["setTools"]>[0]`（参考 `src/components/SimpleChatSidebar.tsx`）。

## 在本仓库安全更新

在 SimpleExcalidraw 仓库根目录运行同步脚本：

```bash
# 默认从相邻 ../SimpleChat 构建（干净上游）并同步
yarn sync:simplechat

# 显式指定上游源码仓库
yarn sync:simplechat -- --source ../SimpleChat

# 直接使用已构建的上游 dist 目录（不重新构建）
yarn sync:simplechat -- --dist ../SimpleChat/dist

# 查看全部参数（--target、--allow-dirty、--license-source 等）
yarn sync:simplechat -- --help
```

- 脚本直接调用上游 `node scripts/build-min.mjs --no-copy` 构建（只写上游 `dist/`），不会执行上游默认的双仓复制，因此不会污染 SimpleMind 的 vendor 或上游 README。
- 默认要求上游构建相关源码 git 干净，脏时中止且不写 vendor；联调可显式传 `-- --allow-dirty` 放行，并在 manifest 如实记录 `dirty: true`（不在 git 仓库内的 `--dist` 目录必须传 `--allow-dirty`）。
- 脚本在写盘前校验上游 manifest 的 SHA-256（`sha256` 与 `files` 中 JS / d.ts 哈希）与真实字节一致、`sourceCommit` 为 40 位 hex、`simplechat.min.d.ts` 自包含、`index.js` 导出名单与 bundle 一致，再原子写入 `simplechat.min.js`、`simplechat.min.d.ts`、`simplechat.manifest.json`（记录 `sourceCommit` / `dirty` / `sourceRepo` / SHA-256）、`index.d.ts` 与 `LICENSES.txt`。
- 对 `README.md` 只维护下方 `SC-PROVENANCE` 来源标记块（`BEGIN` 与 `END` 注释标记之间）的内容，保留标记外的手写说明。
- 上游包版本号仍为 `0.2.0`，判断实际构建版本请以 `simplechat.manifest.json` 的 `sourceCommit` 与 SHA-256 为准，不要只看 `version`。

## 密钥内联安全默认

默认构建不读取也不内联任何本机 `.env` 或 shell 中的 OpenAI 密钥：`build-min.mjs --no-copy` 使 `__SIMPLECHAT_ENV_DEFAULTS__` 编译期固定为空对象 `{}`。同步脚本绝不传 `--with-env`；也禁止把 `--with-env` 构建出的含明文 Key 产物提交进本目录。

## 设置拆键与存储隔离（宿主契约）

宿主固定传 `settings-storage-key="simpleexcalidraw-chat"`（按画布变化的 `storage-key` 另算）：

- AI 设置（`provider`、`apiBaseUrl`、`model`、`systemPrompt`、`rememberKey`，以及勾选记住时的 `apiKey`）持久化到 `localStorage["simpleexcalidraw-chat:ai-settings"]`，跨本应用所有画布共享。
- 外观设置（`themeId`、`toolStyle`）持久化到 `localStorage["simpleexcalidraw-chat:settings"]`，同样跨画布共享，与 AI 键物理分离。
- 未勾选记住的 API Key 只存当前页面内存（按 AI 键索引），刷新或关闭标签即清除，不写 localStorage / sessionStorage。
- 面板宽度默认存 `localStorage["simplechat:sidebar-width"]`（320–720px，默认 400px）。
- 聊天历史 IndexedDB 库按 `storage-key`（`simpleexcalidraw-chat-<画布名>`）隔离为 `simplechat:simpleexcalidraw-chat-<画布名>`。
- 显式非空 `settings-storage-key` 下上游不读写默认同源全局键 `simplechat:global-ai-settings`，不会与同源其他默认嵌入 SimpleChat 的应用串配置。

## 许可与上游

- 第三方许可全文：[LICENSES.txt](./LICENSES.txt)
- 上游开源项目：https://github.com/SimpleAI2026/SimpleChat

<!-- BEGIN SC-PROVENANCE -->

- sourceRepo: SimpleAI2026/SimpleChat
- sourceCommit: d17a317defdbab192870b123c2e228200243843d
- version: 0.2.0
- dirty: false
- sha256 (simplechat.min.js): 3548667c132df650638c6c1bd9cde09e0f08dd3ccdbd457b150851a3c2114da6
- sha256 (simplechat.min.d.ts): d399d035a8da4c7968942443840060f19eeb2687f6f6c8660fe215f5f287dbc9

Update command (run from this repository root):

```bash
yarn sync:simplechat
# From a specific upstream checkout:
yarn sync:simplechat -- --source ../SimpleChat
# From a prebuilt upstream dist directory:
yarn sync:simplechat -- --dist ../SimpleChat/dist
```

<!-- END SC-PROVENANCE -->
