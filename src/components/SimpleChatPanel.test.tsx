import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import {
  SimpleChatPanel,
  resetSimpleChatPanelMigrationForTests,
} from "./SimpleChatPanel";
import type { SimpleChatPanelProps } from "./SimpleChatPanel";
import { setLanguage } from "../i18n";
import type { SimpleChatSettingsDetail } from "./SimpleChatSidebar";
import { CHAT_SETTINGS_KEY } from "../ai/chatSettingsBridge";
import enLocale from "../locales/en.json";
import {
  CHAT_THEME_MODE_STORAGE_KEY,
  DARK_DEFAULT_THEME_ID,
  LIGHT_DEFAULT_THEME_ID,
} from "../ai/chatPanelModel";

jest.mock("./SimpleChatSidebar", () => {
  const ReactLocal = require("react");
  const renderedProps: any[] = [];
  const order: string[] = [];
  let mounts = 0;
  let unmounts = 0;
  const handleSpies = {
    getElement: jest.fn(() => null),
    focusComposer: jest.fn(),
    getWidth: jest.fn(() => 400),
    setWidth: jest.fn(),
    setTheme: jest.fn(),
    setConfigPatch: jest.fn(),
    getApiKey: jest.fn(() => ""),
  };

  const MockSidebar = ReactLocal.forwardRef(
    (props: Record<string, unknown>, ref: unknown) => {
      order.push("childRender");
      renderedProps.push(props);
      ReactLocal.useImperativeHandle(ref, () => handleSpies);
      ReactLocal.useEffect(() => {
        mounts += 1;
        return () => {
          unmounts += 1;
        };
      }, []);
      return ReactLocal.createElement(
        "div",
        {
          "data-testid": "fake-sidebar",
          "data-theme-id": props.themeId,
          "data-storage-key": props.storageKey,
          "data-settings-key": props.settingsStorageKey,
        },
        props.children,
      );
    },
  );
  MockSidebar.displayName = "MockSimpleChatSidebar";

  return {
    __esModule: true,
    default: MockSidebar,
    SimpleChatSidebar: MockSidebar,
    __getMockState: () => ({
      renderedProps,
      order,
      handleSpies,
      get mounts() {
        return mounts;
      },
      get unmounts() {
        return unmounts;
      },
    }),
    __resetMockState: () => {
      renderedProps.length = 0;
      order.length = 0;
      mounts = 0;
      unmounts = 0;
      for (const value of Object.values(handleSpies)) {
        value.mockClear();
      }
    },
  };
});

jest.mock("../ai/chatSettingsBridge", () => ({
  ...jest.requireActual("../ai/chatSettingsBridge"),
  runHostChatSettingsMigration: jest.fn(() => ({ skipped: false })),
}));

interface MockSidebarState {
  renderedProps: Array<Record<string, any>>;
  order: string[];
  handleSpies: {
    getElement: jest.Mock;
    focusComposer: jest.Mock;
    getWidth: jest.Mock;
    setWidth: jest.Mock;
    setTheme: jest.Mock;
    setConfigPatch: jest.Mock;
    getApiKey: jest.Mock;
  };
  mounts: number;
  unmounts: number;
}

const sidebarMockModule = jest.requireMock("./SimpleChatSidebar") as {
  __getMockState: () => MockSidebarState;
  __resetMockState: () => void;
};
const bridgeMockModule = jest.requireMock("../ai/chatSettingsBridge") as {
  runHostChatSettingsMigration: jest.Mock;
};

const getMockState = (): MockSidebarState => sidebarMockModule.__getMockState();

const makeDetail = (themeId: string): SimpleChatSettingsDetail => ({
  apiBaseUrl: "https://api.example.com/v1",
  model: "zai-org/GLM-5.3-Flash",
  systemPrompt: "sp",
  rememberKey: false,
  themeId,
  toolStyle: {},
  provider: "openai",
});

describe("SimpleChatPanel (lazy panel contract)", () => {
  let appShell: HTMLDivElement;
  let appShellRef: React.RefObject<HTMLDivElement | null>;
  let originalInnerWidth: number;
  let originalMatchMedia: typeof window.matchMedia | undefined;

  const makeProps = (
    overrides: Partial<SimpleChatPanelProps> = {},
  ): SimpleChatPanelProps => ({
    open: true,
    storageKey: "simpleexcalidraw-chat-画布A",
    langCode: "en",
    isDarkTheme: false,
    excalidrawAPI: null,
    appShellRef,
    onClose: jest.fn(),
    ...overrides,
  });

  const lastChildProps = (): Record<string, any> => {
    const propsList = getMockState().renderedProps;
    return propsList[propsList.length - 1];
  };

  beforeAll(() => {
    originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: jest.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(() => false),
      })),
    });
  });

  afterAll(() => {
    if (originalMatchMedia) {
      window.matchMedia = originalMatchMedia;
    }
  });

  beforeEach(async () => {
    jest.useFakeTimers();
    sidebarMockModule.__resetMockState();
    bridgeMockModule.runHostChatSettingsMigration.mockReset();
    bridgeMockModule.runHostChatSettingsMigration.mockImplementation(() => {
      getMockState().order.push("migration");
      return { skipped: false };
    });
    resetSimpleChatPanelMigrationForTests();
    localStorage.clear();
    sessionStorage.clear();

    originalInnerWidth = window.innerWidth;
    window.innerWidth = 1280;

    appShell = document.createElement("div");
    document.body.appendChild(appShell);
    appShellRef = { current: appShell };

    await act(async () => {
      await setLanguage({ code: "en", label: "English" });
    });
  });

  afterEach(() => {
    cleanup();
    jest.clearAllTimers();
    jest.useRealTimers();
    window.innerWidth = originalInnerWidth;
    localStorage.clear();
    sessionStorage.clear();
    appShell.remove();
  });

  test("migration runs once before first child render and stays once across rerenders and StrictMode", () => {
    const props = makeProps();
    const { rerender, unmount } = render(<SimpleChatPanel {...props} />);

    expect(bridgeMockModule.runHostChatSettingsMigration).toHaveBeenCalledTimes(
      1,
    );
    expect(bridgeMockModule.runHostChatSettingsMigration).toHaveBeenCalledWith(
      "simpleexcalidraw-chat-画布A",
    );
    const order = getMockState().order;
    const firstChildIdx = order.indexOf("childRender");
    const migrationIdx = order.indexOf("migration");
    expect(migrationIdx).toBeGreaterThanOrEqual(0);
    expect(firstChildIdx).toBeGreaterThanOrEqual(0);
    expect(migrationIdx).toBeLessThan(firstChildIdx);

    rerender(
      <SimpleChatPanel
        {...props}
        storageKey="simpleexcalidraw-chat-另一画布"
      />,
    );
    expect(bridgeMockModule.runHostChatSettingsMigration).toHaveBeenCalledTimes(
      1,
    );
    unmount();

    // StrictMode double-render must also run migration at most once.
    sidebarMockModule.__resetMockState();
    bridgeMockModule.runHostChatSettingsMigration.mockClear();
    resetSimpleChatPanelMigrationForTests();

    render(
      <React.StrictMode>
        <SimpleChatPanel {...makeProps()} />
      </React.StrictMode>,
    );
    const strictCalls =
      bridgeMockModule.runHostChatSettingsMigration.mock.calls.length;
    expect(strictCalls).toBeLessThanOrEqual(1);
    expect(strictCalls).toBeGreaterThanOrEqual(1);
    if (strictCalls === 1) {
      const strictOrder = getMockState().order;
      expect(strictOrder[0]).toBe("migration");
      expect(strictOrder.indexOf("migration")).toBeLessThan(
        strictOrder.indexOf("childRender"),
      );
    }
  });

  test("does not remount child across open toggles and storageKey switches; settingsStorageKey fixed", () => {
    const props = makeProps({
      open: true,
      storageKey: "simpleexcalidraw-chat-A",
    });
    const { container, rerender } = render(<SimpleChatPanel {...props} />);
    const initialSidebarNode = container.querySelector(
      '[data-testid="fake-sidebar"]',
    );

    rerender(<SimpleChatPanel {...props} open={false} />);
    rerender(
      <SimpleChatPanel
        {...props}
        open={true}
        storageKey="simpleexcalidraw-chat-B"
      />,
    );
    rerender(
      <SimpleChatPanel
        {...props}
        open={false}
        storageKey="simpleexcalidraw-chat-B"
      />,
    );
    rerender(
      <SimpleChatPanel
        {...props}
        open={true}
        storageKey="simpleexcalidraw-chat-B"
      />,
    );

    const state = getMockState();
    expect(state.mounts).toBe(1);
    expect(state.unmounts).toBe(0);
    expect(
      container.querySelectorAll('[data-testid="fake-sidebar"]'),
    ).toHaveLength(1);
    expect(container.querySelector('[data-testid="fake-sidebar"]')).toBe(
      initialSidebarNode,
    );
    expect(lastChildProps().storageKey).toBe("simpleexcalidraw-chat-B");
    expect(lastChildProps().settingsStorageKey).toBe("simpleexcalidraw-chat");
    expect(lastChildProps().settingsStorageKey).toBe(CHAT_SETTINGS_KEY);
    expect(lastChildProps().key).toBeFalsy();
  });

  test("closed aside has hidden/aria-hidden/inert and removes them when open; onClose/onOpenChange forward close", () => {
    const onClose = jest.fn();
    const props = makeProps({ open: false, onClose });
    const { container, rerender } = render(<SimpleChatPanel {...props} />);

    const aside = container.querySelector(
      "aside#simplechat-ai-panel",
    ) as HTMLElement;
    expect(aside).not.toBeNull();
    expect(aside.classList.contains("ai-side-panel")).toBe(true);
    expect(aside.classList.contains("ai-side-panel--chat")).toBe(true);
    expect(aside.hidden).toBe(true);
    expect(aside.hasAttribute("hidden")).toBe(true);
    expect(aside.getAttribute("aria-hidden")).toBe("true");
    expect(aside.hasAttribute("inert")).toBe(true);
    expect(lastChildProps().open).toBe(false);

    act(() => {
      lastChildProps().onClose();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      lastChildProps().onOpenChange(true);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      lastChildProps().onOpenChange(false);
    });
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(<SimpleChatPanel {...props} open={true} />);
    expect(aside.hidden).toBe(false);
    expect(aside.hasAttribute("hidden")).toBe(false);
    expect(aside.hasAttribute("aria-hidden")).toBe(false);
    expect(aside.hasAttribute("inert")).toBe(false);
    expect(lastChildProps().open).toBe(true);
  });

  test("steady config is only temperature 0.6 and themeStyle/themeCss/widthStorageKey are not passed", () => {
    render(<SimpleChatPanel {...makeProps()} />);
    const props = lastChildProps();
    expect(props.config).toEqual({ temperature: 0.6 });
    expect(Object.keys(props.config)).toEqual(["temperature"]);
    for (const forbidden of [
      "apiKey",
      "apiBaseUrl",
      "model",
      "systemPrompt",
      "provider",
    ]) {
      expect(forbidden in props.config).toBe(false);
    }
    expect(props.themeStyle).toBeUndefined();
    expect(props.themeCss).toBeUndefined();
    expect(props.widthStorageKey).toBeUndefined();
    expect(props.layout).toBe("panel");
    expect(props.features).toEqual({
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
    });
    expect(props.tools.length).toBeGreaterThan(0);
  });

  test("width move only writes CSS var and throttles rAF resize without React commits; end commits and re-clamps", () => {
    let commits = 0;
    const onRender = () => {
      commits += 1;
    };
    const props = makeProps();
    render(
      <React.Profiler id="simplechat-panel" onRender={onRender}>
        <SimpleChatPanel {...props} />
      </React.Profiler>,
    );

    const commitsAfterMount = commits;
    const childRendersAfterMount = getMockState().renderedProps.length;
    const resizeSpy = jest.fn();
    window.addEventListener("resize", resizeSpy);

    try {
      expect(appShell.style.getPropertyValue("--ai-panel-width")).toBe("400px");

      for (let i = 0; i < 5; i++) {
        act(() => {
          lastChildProps().onResize({ width: 500 + i, phase: "move" });
        });
      }

      expect(appShell.style.getPropertyValue("--ai-panel-width")).toBe("504px");
      expect(commits).toBe(commitsAfterMount);
      expect(getMockState().renderedProps.length).toBe(childRendersAfterMount);
      expect(resizeSpy).toHaveBeenCalledTimes(0);

      act(() => {
        jest.advanceTimersByTime(16);
      });
      expect(resizeSpy).toHaveBeenCalledTimes(1);
      expect(commits).toBe(commitsAfterMount);

      // End event cancels pending move rAF, dispatches one resize, commits, and re-clamps to viewport.
      window.innerWidth = 900;
      const resizeBeforeEnd = resizeSpy.mock.calls.length;
      act(() => {
        lastChildProps().onResize({ width: 720, phase: "end" });
      });
      const resizeAfterEnd = resizeSpy.mock.calls.length;
      expect(resizeAfterEnd).toBe(resizeBeforeEnd + 1);
      expect(appShell.style.getPropertyValue("--ai-panel-width")).toBe("540px");
      expect(commits).toBeGreaterThan(commitsAfterMount);
      expect(getMockState().handleSpies.setWidth).toHaveBeenCalledWith(540, {
        persist: true,
        emit: false,
      });

      // No lingering move rAF after end.
      act(() => {
        jest.advanceTimersByTime(100);
      });
      expect(resizeSpy).toHaveBeenCalledTimes(resizeAfterEnd);

      // End without secondary clamping does not call setWidth again.
      window.innerWidth = 1280;
      const setWidthCallsBefore =
        getMockState().handleSpies.setWidth.mock.calls.length;
      act(() => {
        lastChildProps().onResize({ width: 450 });
      });
      expect(appShell.style.getPropertyValue("--ai-panel-width")).toBe("450px");
      expect(getMockState().handleSpies.setWidth.mock.calls.length).toBe(
        setWidthCallsBefore,
      );

      // Window resize re-clamps effective width from requested width without self-dispatch loops.
      window.innerWidth = 700;
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
      expect(appShell.style.getPropertyValue("--ai-panel-width")).toBe("380px");
      window.innerWidth = 1280;
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
      expect(appShell.style.getPropertyValue("--ai-panel-width")).toBe("450px");
    } finally {
      window.removeEventListener("resize", resizeSpy);
    }
  });

  test("theme auto/user state machine switches on non-default user theme and resets via button", () => {
    const { container, rerender } = render(
      <SimpleChatPanel {...makeProps({ isDarkTheme: false })} />,
    );
    expect(lastChildProps().themeId).toBe(LIGHT_DEFAULT_THEME_ID);
    expect(container.querySelector(".ai-chat-theme-reset")).toBeNull();

    // Saving same auto default keeps auto.
    act(() => {
      lastChildProps().onSettings(makeDetail(LIGHT_DEFAULT_THEME_ID));
    });
    expect(lastChildProps().themeId).toBe(LIGHT_DEFAULT_THEME_ID);
    expect(localStorage.getItem(CHAT_THEME_MODE_STORAGE_KEY)).not.toBe("user");

    // Invalid theme id does not switch to user either.
    act(() => {
      lastChildProps().onSettings(makeDetail("not-a-real-theme-id"));
    });
    expect(lastChildProps().themeId).toBe(LIGHT_DEFAULT_THEME_ID);

    // Valid non-default theme switches to user mode and clears host theme override.
    act(() => {
      lastChildProps().onSettings(makeDetail("ocean"));
    });
    expect(lastChildProps().themeId).toBe("");
    expect(localStorage.getItem(CHAT_THEME_MODE_STORAGE_KEY)).toBe("user");
    const resetBtn = container.querySelector(
      ".ai-chat-theme-reset",
    ) as HTMLButtonElement;
    expect(resetBtn).not.toBeNull();
    expect(resetBtn.type).toBe("button");

    // Switching app dark/light in user mode keeps themeId "".
    rerender(<SimpleChatPanel {...makeProps({ isDarkTheme: true })} />);
    expect(lastChildProps().themeId).toBe("");

    // Reset button returns to auto (dark default) and persists "auto".
    fireEvent.click(resetBtn);
    expect(lastChildProps().themeId).toBe(DARK_DEFAULT_THEME_ID);
    expect(localStorage.getItem(CHAT_THEME_MODE_STORAGE_KEY)).toBe("auto");
    expect(container.querySelector(".ai-chat-theme-reset")).toBeNull();

    // Auto mode follows light/dark changes.
    rerender(<SimpleChatPanel {...makeProps({ isDarkTheme: false })} />);
    expect(lastChildProps().themeId).toBe(LIGHT_DEFAULT_THEME_ID);
    rerender(<SimpleChatPanel {...makeProps({ isDarkTheme: true })} />);
    expect(lastChildProps().themeId).toBe(DARK_DEFAULT_THEME_ID);
  });

  test("initial themeMode reads persisted user preference", () => {
    localStorage.setItem(CHAT_THEME_MODE_STORAGE_KEY, "user");
    const { container } = render(<SimpleChatPanel {...makeProps()} />);
    expect(lastChildProps().themeId).toBe("");
    expect(container.querySelector(".ai-chat-theme-reset")).not.toBeNull();
  });

  test("labels has complete 13 keys and switches cleanly between en and zh-CN", async () => {
    const { rerender } = render(
      <SimpleChatPanel {...makeProps({ langCode: "en" })} />,
    );
    const expectedKeys = [
      "title",
      "newChat",
      "threads",
      "settings",
      "close",
      "deleteCurrent",
      "placeholder",
      "composerHint",
      "send",
      "stop",
      "stopping",
      "emptyTitle",
      "emptySubtitle",
    ].sort();

    const enLabels = lastChildProps().labels as Record<string, string>;
    expect(Object.keys(enLabels).sort()).toEqual(expectedKeys);
    expect(enLabels.title).toBe("AI Chat Assistant");
    expect(enLabels.newChat).toBe("New chat");
    expect(enLabels.send).toBe("Send");
    expect(enLabels.stopping).toBe("Stopping…");
    expect(enLabels.placeholder).toBe("Ask about or edit the canvas…");

    await act(async () => {
      await setLanguage({ code: "zh-CN", label: "简体中文" });
    });
    rerender(<SimpleChatPanel {...makeProps({ langCode: "zh-CN" })} />);

    const zhLabels = lastChildProps().labels as Record<string, string>;
    expect(Object.keys(zhLabels).sort()).toEqual(expectedKeys);
    expect(zhLabels.title).toBe("AI 对话助手");
    expect(zhLabels.newChat).toBe("新会话");
    expect(zhLabels.send).toBe("发送");
    expect(zhLabels.stop).toBe("停止");
    expect(zhLabels.stopping).toBe("停止中…");
    expect(zhLabels.placeholder).toBe("询问或编辑当前画布…");
    for (const key of expectedKeys) {
      expect(zhLabels[key]).not.toBe(enLabels[key]);
    }

    await act(async () => {
      await setLanguage({ code: "en", label: "English" });
    });
  });

  test('slot="settings" contains 5 notes, 2 safe HTTPS links, optional reset button and no classic buttons or key escape', () => {
    const { container } = render(<SimpleChatPanel {...makeProps()} />);
    const aside = container.querySelector("aside") as HTMLElement;
    const slotRoots = container.querySelectorAll('[slot="settings"]');
    expect(slotRoots).toHaveLength(1);

    const note = slotRoots[0] as HTMLElement;
    expect(note.classList.contains("ai-chat-settings-note")).toBe(true);
    expect(aside.contains(note)).toBe(true);
    expect(note.closest('[data-testid="fake-sidebar"]')).not.toBeNull();

    const text = note.textContent || "";
    expect(text).toContain("/chat/completions");
    expect(text).toContain("localStorage");
    expect(text).toContain("Nano");
    expect(text).toContain("XSS");
    expect(text).toContain("zai-org/GLM-5.3-Flash");
    expect(text).toContain("https://api.openai.com/v1");
    expect(text).toContain(enLocale.other.chatScopeNote);
    expect(text).toContain(enLocale.other.chatBaseUrlNote);
    expect(text).toContain(enLocale.other.chatProviderNote);
    expect(text).toContain(enLocale.other.chatKeySecurityNote);
    expect(text).toContain(enLocale.other.chatLegacyKeyHint);

    const links = Array.from(note.querySelectorAll("a"));
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute("href")).toBe(
      "https://github.com/linkxzhou/SimpleExcalidraw",
    );
    expect(links[1].getAttribute("href")).toBe(
      "https://github.com/SimpleAI2026/SimpleChat",
    );
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      const rel = link.getAttribute("rel") || "";
      expect(rel.split(/\s+/)).toEqual(
        expect.arrayContaining(["noopener", "noreferrer"]),
      );
    }

    expect(note.hasAttribute("data-sc-allow-keys")).toBe(false);
    expect(aside.querySelector("[data-sc-allow-keys]")).toBeNull();
    expect(note.querySelectorAll("button")).toHaveLength(0);
    expect(container.querySelector(".ai-side-panel__classicBtn")).toBeNull();
    expect(container.querySelector(".classicBtn")).toBeNull();
    expect(note.querySelector(".ant-modal")).toBeNull();

    // Switch to user mode so reset button appears: still no classic buttons.
    act(() => {
      lastChildProps().onSettings(makeDetail("ocean"));
    });
    const buttons = Array.from(note.querySelectorAll("button"));
    expect(buttons).toHaveLength(1);
    expect(buttons[0].classList.contains("ai-chat-theme-reset")).toBe(true);
  });

  test("focusComposer is called once per open transition (double rAF + 50ms fallback) and cleaned up on unmount", () => {
    const focusSpy = getMockState().handleSpies.focusComposer;
    focusSpy.mockClear();

    // Initial open=true mount focuses exactly once.
    const first = render(<SimpleChatPanel {...makeProps({ open: true })} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focusSpy).toHaveBeenCalledTimes(1);
    first.unmount();

    // Initial open=false does not focus; false->true focuses once per transition.
    focusSpy.mockClear();
    const second = render(<SimpleChatPanel {...makeProps({ open: false })} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focusSpy).not.toHaveBeenCalled();

    second.rerender(<SimpleChatPanel {...makeProps({ open: true })} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focusSpy).toHaveBeenCalledTimes(1);

    second.rerender(<SimpleChatPanel {...makeProps({ open: false })} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    second.rerender(<SimpleChatPanel {...makeProps({ open: true })} />);
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focusSpy).toHaveBeenCalledTimes(2);
    second.unmount();

    // Unmount before timers fire cancels pending focus callbacks.
    focusSpy.mockClear();
    const third = render(<SimpleChatPanel {...makeProps({ open: true })} />);
    act(() => {
      jest.advanceTimersByTime(10);
    });
    third.unmount();
    act(() => {
      jest.advanceTimersByTime(200);
    });
    expect(focusSpy).not.toHaveBeenCalled();
  });
});
