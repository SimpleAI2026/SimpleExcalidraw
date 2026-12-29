[简体中文](./README.md)

SimpleExcalidraw is a customized fork of [Excalidraw](https://github.com/excalidraw/excalidraw): Chinese handwriting fonts, multi-canvas, AI canvas chat (SimpleChat), and draw replay animation preview.

## Features

- [x] Chinese handwriting (Zhushiti fallback stack)
- [x] Multi-canvas (in-app switch without full reload; delete/rename guards)
- [x] Field adapter scripts for multi-templates
- [x] More color choices
- [ ] Extra border styles
- [ ] Font picker UI (fonts/fallbacks are wired; picker not built)
- [x] Mobile UX polish (full-screen narrow-viewport chat overlay, toolbar overflow, etc.)
- [x] AI canvas chat (SimpleChat): read current selection and scene summary via tools (`get_selection` / `get_scene_summary`) and safely append elements (`insert_elements`, with automatic internal ID remapping and collision avoidance); OpenAI-compatible cloud models support canvas tools and image attachments (optional Chrome built-in Nano on-device chat is text-only, without tools/attachments); message timestamps and date dividers, Markdown/code block rendering, conversation search, and per-canvas isolated history
- [x] Drag segment midpoints on a selected polyline to keep bending
- [x] Animation preview: generate a draw-on animation preview of the current canvas shapes, with duration options (5/10/15/30/60/90s), loop, pause/resume, and replay, respecting light/dark theme and dashed/opacity styles
- [x] Readable custom modals in dark theme

See [`plan/`](./plan/README.md) for bugs and roadmap detail.

## Screenshots

![Handwriting canvas with multi-canvas menu](./dev-docs/images/ScreenShot1.png)  
![SimpleChat AI canvas assistant panel](./dev-docs/images/ScreenShot2.png)

## AI assistant

### Entry point and keep-alive

- Click the toolbar **AI** button or the right-edge **Chat** tab to open the right-side chat panel. There is no legacy generation modal in the UI anymore.
- **Lazy load and keep-alive**: SimpleChat's async chunk is loaded on demand only when the panel is first opened (never fetched on initial page load before opening). Once loaded, the instance stays mounted; closing only hides the DOM (`hidden` / `inert`), so in-flight responses are not interrupted and neither your composer draft nor your page-level session key is lost.
- **Canvas switches do not recreate the component**: switching canvases only updates the `storage-key` attribute (which selects the history database) in place. The `<simple-chat>` DOM node reference stays unchanged and never remounts.
- **Narrow viewports and keyboard isolation**: at viewport widths ≤ 640px the panel becomes a full-screen overlay (`100dvh`) with the resize handle hidden; on desktop it sits side by side with the canvas while keeping a minimum canvas width. Typing characters, digits, Delete, Space, or arrow keys (including keyup) inside Chat never leaks through to modify the canvas. When an inner drawer is open, Esc closes that inner layer first; with no inner layer open, Esc closes the panel and returns focus to the right-edge Chat button—without clearing the canvas selection.

### Single configuration entry and global scope

The **⚙ (Settings)** button in the top-right of the Chat panel is the single configuration entry for provider, Base URL, model, API key, system prompt, theme, and tool style.

- The host always passes `settings-storage-key="simpleexcalidraw-chat"`, which splits persistence into separate keys by purpose:
  - AI settings (`provider`, Base URL (`apiBaseUrl`), model, `systemPrompt`, `rememberKey`, plus `apiKey` when "remember key" is checked) are persisted in `localStorage["simpleexcalidraw-chat:ai-settings"]`.
  - Appearance settings (theme preset `themeId` and tool card style `toolStyle`) are persisted in `localStorage["simpleexcalidraw-chat:settings"]`.
  - Both are shared globally across all canvases inside this SimpleExcalidraw app, and editing appearance never touches AI keys or model settings.
- **Panel width**: stored in `localStorage["simplechat:sidebar-width"]` (shared across canvases; integer range 320–720px, default 400px; on desktop the effective width is also clamped against the viewport to protect the canvas).
- **Per-canvas chat history**: stored in IndexedDB database `simplechat:simpleexcalidraw-chat-<canvas name>`. The host passes `storage-key` in the format `simpleexcalidraw-chat-<canvas name>` and switches it in place when switching canvases, keeping each canvas's history isolated and preserving existing history with zero migration.
- **Meaning of "global"**: scoped to the SimpleExcalidraw app on the **same origin** in the **same browser profile**. Across different tabs on the same origin, persisted settings sync via the `storage` event (without clobbering a dirty, unsaved form). Settings are **not shared across origins** (different protocol, domain, or port) and the component **never reads or writes** the upstream default origin-wide key `simplechat:global-ai-settings`, so it never mixes settings with other apps on the same origin that embed default SimpleChat (such as SimpleMind).
- **Reserved canvas name prefixes**: canvas names cannot start with `simpleexcalidraw-` or `simplechat:` (and remain subject to the existing reserved-key and `excalidraw_` / `excalidraw-` / `simpleexcalidraw_` prefix checks), preventing a canvas's local storage keys from overwriting shared Chat settings or the panel width key.

### API key rules and upgrade migration (BREAKING)

- **In-memory session key by default**: when "Remember API Key" is unchecked (`rememberKey: false`, the default), the key lives only in current-page JS memory (upstream's module-level `sessionAiKeys` Map, indexed by the global AI key `simpleexcalidraw-chat:ai-settings`). It is shared across canvases and panel instances within that same page, and **is cleared on page reload or closing the tab**. It is never written to `localStorage`, `sessionStorage`, or HTML attributes.
- **Remembering keys and XSS risk**: only checking "Remember API Key" and saving writes `apiKey` into `simpleexcalidraw-chat:ai-settings` and syncs it across same-origin tabs (and live across instances on the same page). Keys persisted in localStorage can be read by same-origin scripts (including XSS payloads)—**do not check this on shared computers**. Unchecking and saving removes the persisted `apiKey`.
- **One-time safe migration**: on first panel open, a versioned migration runs synchronously **before** `<simple-chat>` mounts and reads settings, guarded by a version marker (`localStorage["simpleexcalidraw_chat_settings_migration_v3"] = "1"`):
  - **Only when the target key is absent**: only when the global target `localStorage["simpleexcalidraw-chat:ai-settings"]` does not exist (`getItem` returns `null`), non-empty non-secret fields are composed once in priority order from old fixed Chat settings (`simpleexcalidraw-chat:settings`), the current canvas's old Chat settings (`<old storage-key>:settings`), and legacy modal settings (`simpleexcalidraw_ai_settings`). Base URL has trailing `/chat/completions` or `/completions` suffixes and trailing slashes stripped, and the legacy `api` field maps to Base URL.
  - **Existing target is never rewritten**: once the target key exists (even as `{}` or malformed JSON text), none of its fields are ever rewritten. Omitted fields that the user cleared are never backfilled, and a retry after a failed marker write skips composition and only finishes cleanup idempotently.
  - **Key preservation boundary**: a key is preserved only from an old native Chat record that has `rememberKey: true`, includes a `themeId` field, and has a non-blank `apiKey`. Secrets in the legacy modal record are never migrated into the target.
  - **Plaintext scrubbing**: migration removes the plaintext `secret` field from the legacy modal localStorage object (keeping other fields; corrupted JSON is rewritten to `{}`) and deletes the deprecated sessionStorage key (`simpleexcalidraw_ai_secret_session`). Old per-canvas `:settings` records are left untouched for rollback compatibility.
- **No legacy key bridging — re-enter once after upgrade**: old session keys and legacy plaintext `secret` values are **not** bridged into the new settings. **After upgrading, if you previously used a key only in an old session or the legacy modal, you must enter it once in the Chat ⚙ password field.** Once entered without "remember", it works across canvases and open/close cycles on that page (re-enter after a reload); with "remember" checked, it persists. Your old Base URL and model are migrated automatically and do not need re-entering.
- **Appearance and rename notes**: old `themeId` values are not auto-migrated (to avoid persisting former host defaults as user choices), so initial mode is `auto`. Renaming a canvas uses its name in `storage-key`, so a renamed canvas uses a new IndexedDB history database; the old-name database stays on disk and is neither deleted nor renamed.

### Base URL, model, and provider boundaries

- **Base URL**: enter a base address (example `https://api.openai.com/v1`) and **do not include `/chat/completions`**. Upstream's native input only strips trailing slashes, so pasting a full completions URL produces a duplicated suffix and a 404 response. For a proxy, enter the proxy's base address (also without `/chat/completions`) in Base URL along with a non-empty key.
- **Default model**: `zai-org/GLM-5.3-Flash`, editable in the Model field in ⚙.
- **Provider and canvas tool boundaries**:
  - `openai`: OpenAI-compatible Chat Completions (SSE streaming). Supports all three canvas tools (`get_selection`, `get_scene_summary`, `insert_elements`) and image attachments (`image/*`). `get_scene_summary` returns the current canvas name `name`, preferred output `language`, total element count, type breakdown, and active selection count.
  - `chrome-ai`: Chrome built-in Gemini Nano (requires the browser Prompt API / `LanguageModel` to be enabled). **Does not support tool calls or image attachments**—plain text chat only. The settings UI states this explicitly and blocks sending with guidance while the on-device model is not ready.

### systemPrompt, live context, and UI labels

- **Static systemPrompt seed**: on first migration composition, a static canvas-assistant prompt is seeded once globally (role, read-before-modify, append-only—never replace or clear the whole canvas, language-neutral reply rules; contains no specific canvas name or selection IDs) and shared across all canvases.
- **User-editable, never overridden by host**: you can edit or clear systemPrompt in ⚙ and it takes effect globally. In steady state the host no longer injects `apiBaseUrl`, `model`, `apiKey`, `systemPrompt`, or `provider` via `setConfig` or HTML attributes (it passes only `{ temperature: 0.6 }`), so dynamic selection snapshots never lock or overwrite your prompt.
- **Live context read on demand**: selection and scene state are fetched by the model via the read tools when needed (`get_selection` before answering selection questions, `get_scene_summary` before overview questions or edits), so there are no stale canvas/selection snapshots baked into the prompt. After switching canvases, `get_scene_summary` returns the current canvas name and preferred UI language.
- **Localized labels and message times**: all 13 public `labels` (`title`, `newChat`, `threads`, `settings`, `close`, `deleteCurrent`, `placeholder`, `composerHint`, `send`, `stop`, `stopping`, `emptyTitle`, `emptySubtitle`) are localized by UI language: native strings for `en` and `zh-CN`, with English fallback for other languages. Message timestamps and date dividers (`messageTime`) are on by default; the redundant `threadBar` sub-bar is off (conversation search and switching live in the conversations drawer). A small amount of built-in text inside the upstream theme drawer (such as theme preset names) follows the SimpleChat upstream version and is intentionally not patched via private selectors.

### Theme modes (auto / user)

- Default `auto` mode follows the app's light/dark theme: `bw` in light mode and `terminal` in dark mode, applied via `setTheme(..., { persist: false })` **without writing to user appearance storage**. The mode flag is stored in `localStorage["simpleexcalidraw_chat_theme_mode"]` (global across canvases).
- When you pick a theme preset **different from the current auto default** in ⚙ and save, the panel enters `user` mode: the theme is written to `simpleexcalidraw-chat:settings` and shared across canvases (unaffected by app light/dark toggles). Re-saving `bw` unchanged while in light `auto` does not accidentally leave `auto`.
- In `user` mode, a "Follow app light/dark theme" button appears in the settings notes; clicking it restores `auto`.

### SimpleChat vendor and update commands

- **Vendor directory**: `src/vendor/simplechat/`, with no npm portal or `@simplechat/*` packages. It contains upstream `simplechat.min.js` (minified ESM, registers `<simple-chat>` as a side effect), upstream self-contained types `simplechat.min.d.ts`, provenance and hash manifest `simplechat.manifest.json`, this repo's `index.js` / `index.d.ts` re-exports, and third-party `LICENSES.txt`. Never hand-edit `simplechat.min.js` or `simplechat.min.d.ts`.
- **Related code**: React wrapper `src/components/SimpleChatSidebar.tsx`, lazy panel `src/components/SimpleChatPanel.tsx`, canvas tools `src/ai/simpleChatTools.ts`, one-time migration `src/ai/chatSettingsBridge.ts`, default prompt `src/ai/chatPrompt.ts`, and vendor sync script `scripts/sync-simplechat-vendor.mjs`.
- **Update commands**: run from the **SimpleExcalidraw repository root**:

  ```bash
  # Build from sibling ../SimpleChat by default and sync
  yarn sync:simplechat

  # Or explicitly specify the upstream source checkout
  yarn sync:simplechat -- --source ../SimpleChat

  # Or use an already-built upstream dist directory directly (no rebuild)
  yarn sync:simplechat -- --dist ../SimpleChat/dist

  # Show all options (--target, --allow-dirty, --license-source, etc.)
  yarn sync:simplechat -- --help
  ```

- **Never pollutes sibling repos**: the script invokes upstream `node scripts/build-min.mjs --no-copy` directly (which writes only upstream `dist/`). It does **not** run upstream's default `yarn build:min` copy step (which runs without `--no-copy`), so it never overwrites SimpleMind's vendor files or upstream's README.
- **Dirty-source guard**: by default upstream build-related sources (`packages`, `scripts`, `package.json`, `yarn.lock`, `tsconfig.json`, excluding build-generated `packages/element/src/styles.ts`) must be clean in git; if dirty, the script lists the dirty files and aborts without writing any vendor files. For local debugging you can explicitly pass `-- --allow-dirty`, which records `dirty: true` in the manifest. A `--dist` directory outside an eligible git repository also requires explicit `--allow-dirty`.
- **Validation and atomic writes**: all checks run in memory before any file is written (upstream manifest `sha256` and `files` SHA-256 hashes match actual bytes, `sourceCommit` is a 40-char hex SHA, d.ts is self-contained with no `@simplechat/` or `packages/` imports, `index.js` re-export names match bundle exports, and license files exist). Files are then written to `.tmp-*` siblings and atomically replaced via `renameSync`:
  - `simplechat.min.js` and upstream self-contained `simplechat.min.d.ts` (byte-identical copies);
  - `simplechat.manifest.json` (upstream fields plus extended `dirty` and `sourceRepo`);
  - `index.d.ts` (`export * from "./simplechat.min.js";`) and full third-party license file `LICENSES.txt` (concatenating upstream `LICENSE` and `marked`'s `LICENSE.md` verbatim);
  - `src/vendor/simplechat/README.md`: replaces only the generated content inside the `SC-PROVENANCE` markers, preserving all hand-written text outside the markers.
- **Version vs. commit**: the currently pinned source commit is `d17a317defdbab192870b123c2e228200243843d`. The upstream package version is still `0.2.0`, so identify the actual build by `sourceCommit` and SHA-256 in `simplechat.manifest.json` rather than `version`.
- **Third-party licenses**: SimpleChat is MIT-licensed, and bundled `marked` includes MIT and John Gruber license terms; full texts are in [LICENSES.txt](./src/vendor/simplechat/LICENSES.txt). Upstream project: [SimpleChat](https://github.com/SimpleAI2026/SimpleChat).
- **Production webpack compatibility patch**: the `postinstall` step of `yarn install` runs `node scripts/patch-cra-innergraph.js`, which idempotently writes `optimization.innerGraph: false` into `node_modules/react-scripts/config/webpack.config.js` (no vendor byte changes, no extra npm dependencies). webpack 5's InnerGraph can misclassify a subset of Babel-injected object-spread helper imports in the prebuilt `simplechat.min.js` as unused and skip binding their identifiers, throwing `_objectSpread is not defined` during assistant Markdown rendering in production builds. With InnerGraph disabled, webpack's standard import binding resolves every reference. If `node_modules` was reinstalled with lifecycle scripts disabled, run `yarn install` (or the script directly) before running `./node_modules/.bin/react-scripts build`.

## Environment variables and secret safety

- **Vendor never inlines local `.env` secrets by default**: the vendor bundle build inlines no local `.env` OpenAI secrets. The sync script runs upstream `build-min.mjs --no-copy`, which forces compile-time `__SIMPLECHAT_ENV_DEFAULTS__ = {}` (an empty object) and never passes `--with-env`. Never commit artifacts built with `--with-env` containing plaintext keys.
- **Legacy environment variables removed**: the legacy modal environment variables `REACT_APP_AI_API` and `REACT_APP_AI_MODEL` were removed together with the legacy modal and are no longer read by frontend code; the old standalone proxy documentation was taken offline along with the legacy modal.
- **General secret hygiene**: do not read or commit `.env*.local`, and never put secrets into any `REACT_APP_*` frontend environment variable (Create React App inlines them in plaintext into browser JS). To use a proxy for model requests, simply enter the proxy base URL (without `/chat/completions`) in Chat ⚙ Base URL along with a non-empty key.

## Live demo

https://excalidraw-phi-woad.vercel.app/

## Local installation

### Requirements

- [Node.js](https://nodejs.org/en/) (`.nvmrc` says 14; for day-to-day work Node ≥ 18 is fine)
- [Yarn Classic v1](https://yarnpkg.com/getting-started/install) (**not** Yarn Berry / 2+; this repo uses a v1 lockfile — see `.yarnrc`)
- [Git](https://git-scm.com/downloads)

If `yarn -v` shows 2.x+:

```bash
npm i -g yarn@1.22.22
# or: npx yarn@1.22.22
```

### Clone and start

```bash
git clone https://github.com/linkxzhou/SimpleExcalidraw.git
cd SimpleExcalidraw
yarn
yarn start   # same as yarn dev; http://localhost:3000
```

### Collaboration

For live collab, deploy a collab server: https://github.com/excalidraw/excalidraw-room

### Commands

| Command | Purpose |
| --- | --- |
| `yarn` / `yarn start` | Install dependencies / local dev |
| `yarn build` | Production build |
| `yarn test:typecheck` | TypeScript check (`tsc`, with `noEmit: true` in `tsconfig.json`) |
| `CI=true yarn test:app --watchAll=false` | Run all Jest tests once (non-watch, CI mode) |
| `CI=true yarn test:app --watchAll=false --runTestsByPath src/vendor/simplechat/simplechat.contract.test.ts` | Run specific test files by path (example: vendor contract test) |
| `yarn test:code` | ESLint across the repo (`--max-warnings=0`) |
| `yarn fix` | Prettier + ESLint autofix |
| `yarn sync:simplechat` | Safely build and sync vendor from sibling `../SimpleChat` |
| `yarn sync:simplechat -- --help` | Show all vendor sync script options |

### Docker Compose

If you don't want to install Node locally:

```sh
docker-compose up --build -d
```

## Animation (brief)

Code lives under `src/animate/` (`animate.ts`, `Viewer.tsx`, `AnimateApp.tsx`, `AnimateConfig.tsx`), with the toolbar entry in `src/components/AnimateButton.tsx`. Click the toolbar animation button to open the draw-on animation preview modal (an empty canvas only shows an info toast and does not open it).

- **Export and style fidelity**: exports current canvas elements to SVG (always passing `files` so image elements render; dark preview follows the app's light/dark theme rather than the user's export preference), skips non-drawing nodes such as the background rect, `<mask>`, `<defs>`, and `<symbol>`, preserves rough dashed `stroke-dasharray`, skips stroke-offset animation on pure fills, and preserves original `fill-opacity` endpoints. The SVG viewport uses `width: 100%; height: 100%` with the canvas background color filling the root, so small scenes scale up and wide scenes show no mismatched bands.
- **Exact duration and loop**: allocates the timeline by path length and draw weight within the selected total duration (5/10/15/30/60/90s options), finishing the last item right at the selected duration with no extra 1-second dead gap per loop cycle. Across multiple loops only the current generation of `Animation` instances is controlled, avoiding ghost frames from stale generations.
- **Playback controls**: supports toggling loop without losing progress, pause/resume, and replay. Changing duration does not re-export the SVG—it rebuilds the timeline on the cached SVG and restarts from 0. Closing the modal resets pause state, destroys the preview after the close transition (`destroyOnHidden`), and returns focus to the toolbar animation button. Clearing the canvas externally closes the modal and adding elements back does not auto-reopen it.
- **Fallbacks and keyboard safety**: when WAAPI (`Element.prototype.animate`) is unavailable, the full static SVG stays visible without hidden elements. Export or render failures show a localized error message with a Retry button instead of a silent blank panel. Inside the modal and its Select dropdown portal (including options and a fallback for focus on `document`), keydown/keyup events (Delete, Backspace, Space, arrows, characters, shortcuts, and Esc) are isolated from the canvas so they never mutate elements, selection, history, or the active tool. Esc closes the open dropdown first, then the modal.

## Project sources

1. https://github.com/korbinzhao/excalidraw-cn
2. https://github.com/excalidraw/excalidraw
3. https://github.com/dai-shi/excalidraw-animate
4. https://github.com/sindrel/excalidraw-converter
