/** Chat backend: OpenAI-compatible cloud vs Chrome Built-in AI (Gemini Nano). */
type ChatProviderId = 'openai' | 'chrome-ai';

interface SimpleChatConfig {
    /** OpenAI-compatible base URL without trailing /chat/completions */
    apiBaseUrl: string;
    apiKey: string;
    model: string;
    systemPrompt?: string;
    temperature?: number;
    maxTokens?: number;
    headers?: Record<string, string>;
    /** Max messages sent to the model (excluding system) */
    maxMessages?: number;
    /** Max tool-call rounds per user turn (default 5) */
    maxToolRounds?: number;
    /**
     * Chat backend: `openai` (cloud, tools OK) or `chrome-ai` (Gemini Nano, no tools).
     * Default resolved in settings merge / element.
     */
    provider?: ChatProviderId;
}
interface ChatThread {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    metadata?: Record<string, unknown>;
}
/** Attachment input for ChatEngine.send (already resolved URLs / data URLs). */
interface SendAttachment {
    url: string;
    mime?: string;
    name?: string;
    detail?: 'auto' | 'low' | 'high';
}
/** Host-pluggable upload; return a model/UI reference. */
type UploadFileResult = {
    url: string;
    mime?: string;
    name?: string;
} | {
    base64: string;
    mime: string;
    name?: string;
} | {
    id: string;
    url?: string;
    mime?: string;
    name?: string;
};
type UploadFileHandler = (file: File, ctx: {
    signal: AbortSignal;
    threadId: string | null;
}) => Promise<UploadFileResult>;
interface ToolContext {
    threadId: string;
    abortSignal: AbortSignal;
}
interface HostTool {
    name: string;
    description: string;
    parameters: object;
    handler: (args: any, ctx: ToolContext) => Promise<unknown> | unknown;
}

/** Full SimpleChat CSS custom-property tokens (sidebar + tool cards). */
interface ThemeTokens {
    background: string;
    foreground: string;
    muted: string;
    mutedBg: string;
    border: string;
    primary: string;
    primaryFg: string;
    assistantBg: string;
    assistantBorder: string;
    ring: string;
    /** Tool card */
    toolBg: string;
    toolBorder: string;
    toolRadius: string;
    toolFontSize: string;
    toolHeadBorder: string;
    toolArgsBg: string;
    toolDotDone: string;
    toolDotError: string;
    toolDotPending: string;
    link?: string;
    codeBg?: string;
    userBg?: string;
    userFg?: string;
    danger?: string;
    errorBg?: string;
    errorBorder?: string;
}
interface ThemePack {
    id: string;
    label: string;
    /** Small swatch colors for pickers: [primary, background, border] */
    swatch: [string, string, string];
    dark?: boolean;
    tokens: ThemeTokens;
}
/** Editable tool-card style overrides (persist in settings). */
interface ToolStyleOverrides {
    bg?: string;
    border?: string;
    radius?: string;
    fontSize?: string;
}
declare function listThemes(): ThemePack[];
declare function getTheme(id: string | null | undefined): ThemePack;
declare function getThemeCss(id: string | null | undefined): string;

/** localStorage key for in-panel settings, scoped by element storage-key. */
/** Sidebar / host panel width (px). Shared UI chrome, not per-thread. */
/** Default OpenAI-compatible model id when none is set via host / storage / env. */
declare const DEFAULT_MODEL = "zai-org/GLM-5.3-Flash";
declare const SC_WIDTH_MIN = 320;
declare const SC_WIDTH_MAX = 720;
declare const SC_WIDTH_DEFAULT = 400;
declare const SC_WIDTH_STORAGE_KEY = "simplechat:sidebar-width";
/** Viewport width (px) at/below which mobile / narrow adaptations apply. */
declare const SC_NARROW_BREAKPOINT = 640;
declare function clampSidebarWidth(n: number): number;
declare function loadSidebarWidth(key?: string): number;
declare function saveSidebarWidth(width: number, key?: string): void;

interface SimpleChatLabels {
    title?: string;
    newChat?: string;
    threads?: string;
    settings?: string;
    close?: string;
    deleteCurrent?: string;
    placeholder?: string;
    composerHint?: string;
    send?: string;
    stop?: string;
    stopping?: string;
    emptyTitle?: string;
    emptySubtitle?: string;
}
interface SimpleChatFeatures {
    threadBar?: boolean;
    messageTime?: boolean;
    newButton?: boolean;
    threadsButton?: boolean;
    settingsButton?: boolean;
    closeButton?: boolean;
    attachments?: boolean;
    composerHint?: boolean;
    providerPicker?: boolean;
    themePicker?: boolean;
    toolStyleEditor?: boolean;
    cloudSettings?: boolean;
    systemPromptField?: boolean;
    resizeHandle?: boolean;
    /** 三态：undefined 按布局默认；true 强制显示；false 强制隐藏 */
    githubLink?: boolean;
    /** 仅允许 http:/https: URL，非法值忽略 */
    githubUrl?: string;
}
interface SendMessageOptions {
    attachments?: SendAttachment[];
    files?: File[];
}
type SendMessageFailReason = 'empty' | 'busy' | 'aborted' | 'config' | 'provider-unavailable' | 'upload-error' | 'error';
type SendMessageResult = {
    ok: true;
} | {
    ok: false;
    reason: SendMessageFailReason;
    message?: string;
};

type ExternalTurnStatus = 'pending' | 'running' | 'done' | 'error' | 'cancelled';
type ExternalToolStatus = 'running' | 'done' | 'error';
type ExternalNoticeLevel = 'info' | 'warning' | 'error';
interface ExternalAction {
    id: string;
    label: string;
    /** 视觉样式标识，例如 default | primary | danger | ghost，宿主也可传自定义类名片段。 */
    variant?: string;
    disabled?: boolean;
    busy?: boolean;
}
interface ExternalTextBlock {
    type: 'text';
    id?: string;
    text: string;
}
interface ExternalThinkingBlock {
    type: 'thinking';
    id?: string;
    text: string;
}
interface ExternalToolBlock {
    type: 'tool';
    id?: string;
    name: string;
    summary?: string;
    status: ExternalToolStatus | string;
    input?: unknown;
    output?: unknown;
}
interface ExternalInlineNoticeBlock {
    type: 'notice';
    id?: string;
    text: string;
    level?: ExternalNoticeLevel;
}
type ExternalBlock = ExternalTextBlock | ExternalThinkingBlock | ExternalToolBlock | ExternalInlineNoticeBlock;
interface ExternalTurnError {
    summary: string;
    detail?: string;
}
interface ExternalTurn {
    id: string;
    userText?: string;
    status: ExternalTurnStatus | string;
    statusText?: string;
    error?: ExternalTurnError;
    actions?: ExternalAction[];
    blocks: ExternalBlock[];
}
interface ExternalNotice {
    id: string;
    text: string;
    level: ExternalNoticeLevel | string;
    action?: ExternalAction;
    closable?: boolean;
}
interface ExternalTopAction extends ExternalAction {
}
interface ExternalThreadItem {
    id: string;
    title: string;
    meta?: string;
}
interface ExternalComposerState {
    draft: string;
    disabled?: boolean;
    placeholder?: string;
    hint?: string;
}
interface ExternalChatState {
    threads: ExternalThreadItem[];
    threadId: string | null;
    subtitle?: string;
    loading?: boolean;
    turns: ExternalTurn[];
    topActions?: ExternalTopAction[];
    notices?: ExternalNotice[];
    composer: ExternalComposerState;
}
interface ExternalSendInput {
    threadId: string | null;
    text: string;
}
interface ExternalSendResult {
    accepted: boolean;
}
interface ExternalActionInput {
    actionId: string;
    turnId?: string;
    noticeId?: string;
}
interface ExternalBackend {
    send(input: ExternalSendInput): Promise<ExternalSendResult>;
    draftChange(threadId: string | null, text: string): void;
    selectThread(threadId: string): void;
    newThread(): void;
    action(input: ExternalActionInput): void;
    dismissNotice?(noticeId: string): void;
    deleteThread?(threadId: string): void;
}
/** 外部后端模式下组件自身产生的全部可见文案与无障碍名称；均可由宿主覆盖。 */
interface ExternalLabels {
    title: string;
    newChat: string;
    threads: string;
    close: string;
    emptyTitle: string;
    emptySubtitle: string;
    placeholder: string;
    composerHint: string;
    send: string;
    sending: string;
    loading: string;
    thinking: string;
    copyCode: string;
    copyCodeAria: string;
    toolInput: string;
    toolOutput: string;
    toolRunning: string;
    toolDone: string;
    toolError: string;
    statusPending: string;
    statusRunning: string;
    statusDone: string;
    statusError: string;
    statusCancelled: string;
    errorDetails: string;
    dismissNotice: string;
    deleteThread: string;
    jumpBottom: string;
}

interface SimpleChatElementProps {
    backend?: string;
    apiBaseUrl?: string;
    apiKey?: string;
    model?: string;
    systemPrompt?: string;
    provider?: ChatProviderId;
    storageKey?: string;
    settingsStorageKey?: string;
    position?: 'left' | 'right';
    layout?: 'sidebar' | 'panel' | 'extension';
    open?: boolean;
    themeId?: string;
    themeCss?: string;
    widthStorageKey?: string;
    labels?: SimpleChatLabels;
    features?: SimpleChatFeatures;
}
/** `undefined` = leave override untouched; `null` = clear host override and fall back. */
type SetConfigInput = {
    [K in keyof SimpleChatConfig]?: SimpleChatConfig[K] | null;
};
declare class SimpleChatElement extends HTMLElement {
    static get observedAttributes(): string[];
    private shadow;
    private engine;
    private hostOverrides;
    private _themeId;
    private _attrThemeCss;
    private _apiThemeCss;
    private _toolStyle;
    private streaming;
    private activeTurnToken;
    private activeTurnAssistantId;
    private stopping;
    private busyNoticeTimer;
    private sendToken;
    private turnAbort;
    private showThreads;
    private showSettings;
    private settingsRememberKey;
    private chromeAiStatus;
    private chromeAiProgress;
    private chromeAiChecking;
    private chromeAiDownloading;
    private suppressAttrSync;
    private messages;
    private threads;
    private errorText;
    private toolStyleDirty;
    private shellReady;
    private shadowEscBound;
    private isolatedEls;
    private engineUnsub;
    private viewDisposers;
    private activeDragCleanup;
    private lastStorageKey;
    private lastAiStorageKey;
    private lastAppearanceNamespace;
    private aiSettingsUnsub;
    private subscribedAiKey;
    private settingsDirtyFields;
    private settingsInitialValues;
    private externalModeInitialized;
    private externalMode;
    private externalBackendHandlers;
    private externalState;
    private externalView;
    private externalStyleEl;
    private _externalLabelOverrides;
    private externalSendPending;
    private externalComposing;
    private lastAppliedExternalDraft;
    private updateVvOffset;
    private rootEl;
    private messagesEl;
    private textarea;
    private sendBtn;
    private attachBtn;
    private fileInput;
    private chipsEl;
    private composerCardEl;
    private pendingAttachments;
    private uploadHandler;
    private maxAttachmentBytes;
    private maxAttachments;
    private acceptTypes;
    private threadNameEl;
    private drawerEl;
    private settingsEl;
    private hostSettingsSlotEl;
    private hostSettingsNode;
    private errorEl;
    private styleEl;
    private resizeHandleEl;
    private panelWidth;
    private resizing;
    private isNarrow;
    private narrowMq;
    private msgNodes;
    private msgSigs;
    private renderedThreadId;
    private expandedToolIds;
    private pendingRedrawIds;
    private stickToBottom;
    private forceScrollBottomOnce;
    private jumpBtn;
    private lightboxEl;
    private threadFilter;
    private confirmDeleteId;
    private confirmDeleteTimer;
    private settingsDirty;
    private dirtyBadgeEl;
    private rafRenderId;
    private _labelOverrides;
    private _featureOverrides;
    private managedToolNames;
    private directToolNames;
    private lastNotifiedThreadId;
    private threadChangeReady;
    private resizeMoveRafId;
    private pendingMoveWidth;
    constructor();
    connectedCallback(): void;
    disconnectedCallback(): void;
    attributeChangedCallback(name?: string): void;
    get apiKey(): string;
    set apiKey(v: string);
    get systemPrompt(): string;
    set systemPrompt(v: string);
    get provider(): ChatProviderId;
    set provider(v: ChatProviderId | string);
    get widthStorageKey(): string;
    set widthStorageKey(v: string);
    get settingsStorageKey(): string;
    set settingsStorageKey(v: string);
    get themeId(): string;
    set themeId(v: string);
    /** Apply a named theme pack (host-level themeId). Persists unless persist:false. */
    setTheme(id: string, opts?: {
        persist?: boolean;
    }): string;
    getToolStyle(): ToolStyleOverrides;
    get labels(): Required<SimpleChatLabels>;
    set labels(v: SimpleChatLabels);
    setLabels(partial: SimpleChatLabels | null | undefined, opts?: {
        replace?: boolean;
    }): void;
    get backend(): string;
    get externalBackend(): ExternalBackend | null;
    set externalBackend(v: ExternalBackend | null | undefined);
    setExternalBackend(handlers: ExternalBackend | null | undefined): void;
    setChatState(state: ExternalChatState | null | undefined): void;
    get externalLabels(): ExternalLabels;
    set externalLabels(v: ExternalLabels);
    setExternalLabels(partial: Partial<ExternalLabels> | null | undefined, opts?: {
        replace?: boolean;
    }): void;
    private applyLabels;
    get features(): SimpleChatFeatures;
    set features(v: SimpleChatFeatures);
    setFeatures(partial: SimpleChatFeatures | null | undefined, opts?: {
        replace?: boolean;
    }): void;
    private currentProviderSelection;
    private applyFeatures;
    setToolStyle(style: ToolStyleOverrides | null | undefined, opts?: {
        persist?: boolean;
        replace?: boolean;
    }): ToolStyleOverrides;
    getUiStyle(): {
        themeId: string;
        toolStyle: ToolStyleOverrides;
    };
    private persistThemeState;
    get open(): boolean;
    set open(v: boolean);
    setConfig(cfg: SetConfigInput): void;
    registerTool(tool: HostTool): void;
    unregisterTool(name: string): void;
    setTools(tools: HostTool[]): void;
    getThreads(): Promise<ChatThread[]>;
    getCurrentThreadId(): string | null;
    newThread(): Promise<void>;
    selectThread(id: string): Promise<void>;
    /** Host override CSS appended after theme pack + tool overrides (memory only). */
    applyThemeCss(css: string): void;
    setHostSettingsSlot(el: HTMLElement | null): void;
    setUploadHandler(handler: UploadFileHandler | null): void;
    get hooks(): {
        upload?: UploadFileHandler;
    };
    set hooks(v: {
        upload?: UploadFileHandler;
    } | null | undefined);
    get onUploadFile(): UploadFileHandler | null;
    set onUploadFile(fn: UploadFileHandler | null);
    setAttachmentLimits(opts: {
        accept?: string;
        maxAttachmentBytes?: number;
        maxAttachments?: number;
    }): void;
    focusComposer(): void;
    private hasAllowKeysFlag;
    private isolateKeyboard;
    private bindShadowEscape;
    private attachHostSettingsSlot;
    private resolveActiveThemeId;
    /** Layers: base styles → theme pack → tool overrides → host themeCss. */
    private rebuildThemeLayers;
    private storageKeyValue;
    private aiStorageKeyValue;
    private appearanceNamespaceValue;
    private syncAiSubscription;
    private handleExternalAiSync;
    private widthStorageKeyValue;
    /** Explicit host config only (never derived from localStorage/env defaults). */
    private hostConfigFromAttrs;
    /** Pure config resolution — never writes storage/env backfill into hostOverrides. */
    private resolveConfig;
    private createStore;
    private createEngine;
    private ensureEngine;
    private subscribeEngine;
    private unsubscribeEngine;
    private handleEngineEvent;
    private refresh;
    private switchStorageKey;
    private notifyThreadChange;
    private renderShell;
    private markToolStyleDirtyFromEvent;
    getWidth(): number;
    setWidth(width: number, opts?: {
        persist?: boolean;
        emit?: boolean;
    }): number;
    private ensureResizeHandle;
    private onResizeHandleKeyDown;
    private syncResizeHandleSide;
    private onResizePointerDown;
    private applyPanelWidth;
    private cancelPendingResizeMove;
    private isExtensionLayout;
    private keepThreadsOpen;
    private clearViewDisposers;
    private setupNarrowObserver;
    private setNarrow;
    private setupVisualViewportOffset;
    private applyLayout;
    private updateSendBtn;
    private updateThreadName;
    private emitEvent;
    private redactSecrets;
    private showError;
    private clearError;
    private renderError;
    private typingBubbleHtml;
    private scheduleRenderMessages;
    private renderMessagesNow;
    private resetMessageDomCache;
    private setupSelectionListener;
    private hasActiveSelectionInside;
    private flushPendingRedraws;
    private updateJumpButton;
    private renderMessages;
    private updateItemNode;
    private renderThreads;
    private syncHeaderState;
    private setConfirmDelete;
    private clearConfirmTimer;
    private clearConfirmDelete;
    private deleteThreadById;
    private toggleThreads;
    private toggleSettings;
    private openSettings;
    private closeSettings;
    private updateDirtyBadge;
    private markSettingsDirtyFromEvent;
    private autoResizeTextarea;
    private openLightbox;
    private closeLightbox;
    private handleMessagesClick;
    private syncProviderVisibilityOnly;
    private hasHostNonEmptyConfigForSettings;
    private fillSettingsForm;
    private renderThemeOptions;
    private querySettingsInput;
    private querySettingsTextarea;
    private saveSettings;
    private stopCurrentTurn;
    /** Invalidate the current UI turn token and reset loading UI immediately. */
    private abortUiTurnAndReset;
    private finishTurnIfCurrent;
    private abortError;
    private deleteCurrent;
    private loadThreadsFor;
    private loadThreads;
    private wireAttachmentUi;
    private emitAttachmentsChange;
    private emitUploadError;
    private addFiles;
    private removePendingAttachment;
    private clearPendingAttachments;
    private renderAttachmentChips;
    private resolveAttachmentsForSend;
    private isTurnCancelled;
    private handleSend;
    private showBusyNotice;
    private clearBusyNotice;
    sendMessage(text: string, opts?: SendMessageOptions): Promise<SendMessageResult>;
    stop(): void;
    private runTurn;
    private applyProviderPanelVisibility;
    private syncChromeAiPanel;
    private refreshChromeAiStatus;
    private hasExternalContent;
    private hasOpenExternalOverlay;
    private ensureExternalView;
    private externalViewCtx;
    private connectedExternal;
    private disconnectedExternal;
    private renderExternalShell;
    private applyExternalShellLabels;
    private applyExternalEntryVisibility;
    private renderExternalThreadsOnly;
    private renderExternalState;
    private renderExternalError;
    private updateExternalComposer;
    private notifyExternalDraftChange;
    private performExternalUiSend;
    private sendExternalDirect;
    private executeExternalSend;
    private downloadChromeAiModel;
}
declare global {
    interface HTMLElementTagNameMap {
        'simple-chat': SimpleChatElement;
    }
}

export { DEFAULT_MODEL, type ExternalAction, type ExternalActionInput, type ExternalBackend, type ExternalBlock, type ExternalChatState, type ExternalComposerState, type ExternalInlineNoticeBlock, type ExternalLabels, type ExternalNotice, type ExternalNoticeLevel, type ExternalSendInput, type ExternalSendResult, type ExternalTextBlock, type ExternalThinkingBlock, type ExternalThreadItem, type ExternalToolBlock, type ExternalToolStatus, type ExternalTopAction, type ExternalTurn, type ExternalTurnError, type ExternalTurnStatus, SC_NARROW_BREAKPOINT, SC_WIDTH_DEFAULT, SC_WIDTH_MAX, SC_WIDTH_MIN, SC_WIDTH_STORAGE_KEY, type SendMessageOptions, type SendMessageResult, SimpleChatElement, type SimpleChatElementProps, type SimpleChatFeatures, type SimpleChatLabels, clampSidebarWidth, getTheme, getThemeCss, listThemes, loadSidebarWidth, saveSidebarWidth };
