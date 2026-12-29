import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { t } from "../i18n";
import type { ExcalidrawImperativeAPI } from "../types";
import {
  clampSidebarWidth,
  loadSidebarWidth,
  listThemes,
} from "../vendor/simplechat/simplechat.min.js";
import type {
  SimpleChatFeatures,
  SimpleChatLabels,
} from "../vendor/simplechat/simplechat.min.js";
import {
  CHAT_SETTINGS_KEY,
  runHostChatSettingsMigration,
} from "../ai/chatSettingsBridge";
import {
  DARK_DEFAULT_THEME_ID,
  LIGHT_DEFAULT_THEME_ID,
  resolveEffectivePanelWidth,
  shouldSwitchToUserTheme,
  writeChatThemeMode,
  readChatThemeMode,
} from "../ai/chatPanelModel";
import type { ChatThemeMode } from "../ai/chatPanelModel";
import { createExcalidrawChatTools } from "../ai/simpleChatTools";
import SimpleChatSidebar from "./SimpleChatSidebar";
import type {
  SimpleChatConfig,
  SimpleChatSettingsDetail,
  SimpleChatSidebarHandle,
} from "./SimpleChatSidebar";

export interface SimpleChatPanelProps {
  open: boolean;
  storageKey: string;
  langCode: string;
  isDarkTheme: boolean;
  excalidrawAPI: ExcalidrawImperativeAPI | null;
  appShellRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
}

export const STEADY_CHAT_CONFIG: SimpleChatConfig = Object.freeze({
  temperature: 0.6,
});

export const CHAT_FEATURES: SimpleChatFeatures = {
  threadBar: false,
  messageTime: true,
  newButton: true,
  threadsButton: true,
  settingsButton: true,
  closeButton: true,
  attachments: true,
  composerHint: true,
  providerPicker: true,
  themePicker: true,
  toolStyleEditor: true,
  cloudSettings: true,
  systemPromptField: true,
  resizeHandle: true,
  githubLink: false,
};

let panelMigrationAttempted = false;

export const resetSimpleChatPanelMigrationForTests = (): void => {
  panelMigrationAttempted = false;
};

export const SimpleChatPanel: React.FC<SimpleChatPanelProps> = ({
  open,
  storageKey,
  langCode,
  isDarkTheme,
  excalidrawAPI,
  appShellRef,
  onClose,
}) => {
  useState(() => {
    if (!panelMigrationAttempted) {
      panelMigrationAttempted = true;
      try {
        runHostChatSettingsMigration(storageKey);
      } catch {
        // Migration failures must never block rendering the chat panel.
      }
    }
    return true;
  });

  const chatHandleRef = useRef<SimpleChatSidebarHandle | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);

  const validThemeIds = useMemo(
    () => new Set(listThemes().map((item) => item.id)),
    [],
  );
  const [themeMode, setThemeMode] = useState<ChatThemeMode>(() =>
    readChatThemeMode(),
  );
  const themeModeRef = useRef(themeMode);
  themeModeRef.current = themeMode;

  const autoDefaultThemeId = isDarkTheme
    ? DARK_DEFAULT_THEME_ID
    : LIGHT_DEFAULT_THEME_ID;
  const autoDefaultThemeIdRef = useRef(autoDefaultThemeId);
  autoDefaultThemeIdRef.current = autoDefaultThemeId;
  const themeIdProp = themeMode === "auto" ? autoDefaultThemeId : "";

  const handleChatSettings = useCallback(
    (detail: SimpleChatSettingsDetail) => {
      if (
        themeModeRef.current === "auto" &&
        shouldSwitchToUserTheme(
          detail?.themeId,
          autoDefaultThemeIdRef.current,
          validThemeIds,
        )
      ) {
        writeChatThemeMode("user");
        themeModeRef.current = "user";
        setThemeMode("user");
      }
    },
    [validThemeIds],
  );

  const handleResetThemeAuto = useCallback(() => {
    writeChatThemeMode("auto");
    themeModeRef.current = "auto";
    setThemeMode("auto");
  }, []);

  const excalidrawAPIRef = useRef(excalidrawAPI);
  excalidrawAPIRef.current = excalidrawAPI;
  const chatTools = useMemo(
    () =>
      createExcalidrawChatTools({
        getExcalidrawAPI: () => excalidrawAPIRef.current,
        getLanguage: () => langCode,
      }),
    [langCode],
  );

  const labels = useMemo<SimpleChatLabels>(() => {
    // t() reads i18n module state; reference langCode so memo refreshes on language change.
    void langCode;
    return {
      title: t("other.chatPanelTitle"),
      newChat: t("other.chatLabelNew"),
      threads: t("other.chatLabelThreads"),
      settings: t("other.chatLabelSettings"),
      close: t("other.chatLabelClose"),
      deleteCurrent: t("other.chatLabelDeleteCurrent"),
      placeholder: t("other.chatLabelPlaceholder"),
      composerHint: t("other.chatLabelComposerHint"),
      send: t("other.chatLabelSend"),
      stop: t("other.chatLabelStop"),
      stopping: t("other.chatLabelStopping"),
      emptyTitle: t("other.chatLabelEmptyTitle"),
      emptySubtitle: t("other.chatLabelEmptySubtitle"),
    };
  }, [langCode]);

  const requestedWidthRef = useRef<number>(loadSidebarWidth());
  const aiPanelWidthRef = useRef<number>(requestedWidthRef.current);
  const [, setCommittedWidth] = useState<number>(() =>
    resolveEffectivePanelWidth(
      requestedWidthRef.current,
      typeof window !== "undefined" ? window.innerWidth : 1280,
    ),
  );
  const rafIdRef = useRef<number | null>(null);

  const applyCssWidth = useCallback(
    (effective: number) => {
      appShellRef.current?.style.setProperty(
        "--ai-panel-width",
        `${effective}px`,
      );
    },
    [appShellRef],
  );

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current != null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const flushResize = useCallback(() => {
    rafIdRef.current = null;
    window.dispatchEvent(new Event("resize"));
  }, []);

  useEffect(() => {
    const initialRequested = loadSidebarWidth();
    requestedWidthRef.current = initialRequested;
    const effective = resolveEffectivePanelWidth(
      initialRequested,
      window.innerWidth,
    );
    aiPanelWidthRef.current = effective;
    applyCssWidth(effective);

    const handleWindowResize = () => {
      const nextEffective = resolveEffectivePanelWidth(
        requestedWidthRef.current,
        window.innerWidth,
      );
      aiPanelWidthRef.current = nextEffective;
      applyCssWidth(nextEffective);
    };
    window.addEventListener("resize", handleWindowResize);
    return () => {
      window.removeEventListener("resize", handleWindowResize);
      cancelPendingRaf();
    };
  }, [applyCssWidth, cancelPendingRaf]);

  const onChatResize = useCallback(
    (payload: { width: number; phase?: "move" | "end" }) => {
      const { width, phase } = payload;
      if (!Number.isFinite(width)) {
        return;
      }
      const requested = clampSidebarWidth(width);
      requestedWidthRef.current = requested;
      const effective = resolveEffectivePanelWidth(
        requested,
        window.innerWidth,
      );
      aiPanelWidthRef.current = effective;
      applyCssWidth(effective);

      if (phase === "move") {
        if (rafIdRef.current == null) {
          rafIdRef.current = window.requestAnimationFrame(flushResize);
        }
        return;
      }

      cancelPendingRaf();
      window.dispatchEvent(new Event("resize"));
      setCommittedWidth(effective);
      if (Math.round(width) !== effective) {
        chatHandleRef.current?.setWidth(effective, {
          persist: true,
          emit: false,
        });
      }
    },
    [applyCssWidth, cancelPendingRaf, flushResize],
  );

  useEffect(() => {
    const node = asideRef.current;
    if (!node) {
      return;
    }
    if ("inert" in node) {
      (node as HTMLElement & { inert: boolean }).inert = !open;
    }
    if (!open) {
      node.setAttribute("inert", "");
    } else {
      node.removeAttribute("inert");
    }
  }, [open]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        onClose();
      }
    },
    [onClose],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    let focused = false;
    let raf2Id: number | null = null;
    const run = () => {
      if (cancelled || focused) {
        return;
      }
      focused = true;
      chatHandleRef.current?.focusComposer();
    };
    const raf1Id = window.requestAnimationFrame(() => {
      if (cancelled) {
        return;
      }
      raf2Id = window.requestAnimationFrame(run);
    });
    const timer = window.setTimeout(run, 50);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1Id);
      if (raf2Id != null) {
        window.cancelAnimationFrame(raf2Id);
      }
      window.clearTimeout(timer);
    };
  }, [open]);

  return (
    <aside
      id="simplechat-ai-panel"
      ref={asideRef}
      className="ai-side-panel ai-side-panel--chat"
      hidden={!open}
      aria-hidden={!open || undefined}
      aria-label={t("other.chatPanelTitle")}
    >
      <SimpleChatSidebar
        ref={chatHandleRef}
        open={open}
        layout="panel"
        storageKey={storageKey}
        settingsStorageKey={CHAT_SETTINGS_KEY}
        config={STEADY_CHAT_CONFIG}
        tools={chatTools}
        themeId={themeIdProp}
        labels={labels}
        features={CHAT_FEATURES}
        onClose={onClose}
        onOpenChange={handleOpenChange}
        onResize={onChatResize}
        onSettings={handleChatSettings}
      >
        <div slot="settings" className="ai-chat-settings-note">
          <p>{t("other.chatScopeNote")}</p>
          <p>{t("other.chatBaseUrlNote")}</p>
          <p>{t("other.chatProviderNote")}</p>
          <p>{t("other.chatKeySecurityNote")}</p>
          <p>{t("other.chatLegacyKeyHint")}</p>
          <p className="ai-chat-settings-links">
            <a
              href="https://github.com/linkxzhou/SimpleExcalidraw"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("other.chatSourceLink")}
            </a>
            <a
              href="https://github.com/SimpleAI2026/SimpleChat"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("other.chatUpstreamLink")}
            </a>
          </p>
          {themeMode === "user" && (
            <button
              type="button"
              className="ai-chat-theme-reset"
              onClick={handleResetThemeAuto}
            >
              {t("other.chatFollowThemeButton")}
            </button>
          )}
        </div>
      </SimpleChatSidebar>
    </aside>
  );
};

export default SimpleChatPanel;
