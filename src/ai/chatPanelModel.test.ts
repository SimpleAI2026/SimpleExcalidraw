import {
  CHAT_THEME_MODE_STORAGE_KEY,
  DARK_DEFAULT_THEME_ID,
  LIGHT_DEFAULT_THEME_ID,
  readChatThemeMode,
  resolveEffectivePanelWidth,
  shouldSwitchToUserTheme,
  writeChatThemeMode,
} from "./chatPanelModel";
import {
  SC_NARROW_BREAKPOINT,
  listThemes,
} from "../vendor/simplechat/simplechat.min.js";

describe("chatPanelModel", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  test("theme constants and narrow breakpoint match vendor", () => {
    expect(CHAT_THEME_MODE_STORAGE_KEY).toBe(
      "simpleexcalidraw_chat_theme_mode",
    );
    expect(LIGHT_DEFAULT_THEME_ID).toBe("bw");
    expect(DARK_DEFAULT_THEME_ID).toBe("terminal");
    expect(SC_NARROW_BREAKPOINT).toBe(640);
  });

  describe("resolveEffectivePanelWidth", () => {
    test("clamps to 320–720 on wide desktop viewport", () => {
      expect(resolveEffectivePanelWidth(100, 1280)).toBe(320);
      expect(resolveEffectivePanelWidth(319, 1280)).toBe(320);
      expect(resolveEffectivePanelWidth(320, 1280)).toBe(320);
      expect(resolveEffectivePanelWidth(720, 1280)).toBe(720);
      expect(resolveEffectivePanelWidth(999, 1280)).toBe(720);
    });

    test("falls back to default 400 for NaN/Infinity/non-finite widths", () => {
      expect(resolveEffectivePanelWidth(NaN, 1280)).toBe(400);
      expect(resolveEffectivePanelWidth(Infinity, 1280)).toBe(400);
      expect(resolveEffectivePanelWidth(-Infinity, 1280)).toBe(400);
      expect(resolveEffectivePanelWidth(NaN, 640)).toBe(400);
    });

    test("640px viewport returns clamped width without desktop cap, 641px applies cap", () => {
      expect(resolveEffectivePanelWidth(720, 640)).toBe(720);
      expect(resolveEffectivePanelWidth(999, 640)).toBe(720);
      expect(resolveEffectivePanelWidth(100, 640)).toBe(320);
      expect(resolveEffectivePanelWidth(720, 641)).toBe(321);
      expect(resolveEffectivePanelWidth(720, 375)).toBe(720);
    });

    test("900px and 700px viewports protect canvas width", () => {
      expect(resolveEffectivePanelWidth(720, 900)).toBe(540);
      expect(resolveEffectivePanelWidth(400, 900)).toBe(400);
      expect(resolveEffectivePanelWidth(720, 700)).toBe(380);
      expect(resolveEffectivePanelWidth(999, 700)).toBe(380);
    });
  });

  describe("readChatThemeMode / writeChatThemeMode", () => {
    test("reads and writes via default window.localStorage", () => {
      expect(readChatThemeMode()).toBe("auto");
      writeChatThemeMode("user");
      expect(localStorage.getItem(CHAT_THEME_MODE_STORAGE_KEY)).toBe("user");
      expect(readChatThemeMode()).toBe("user");
      writeChatThemeMode("auto");
      expect(localStorage.getItem(CHAT_THEME_MODE_STORAGE_KEY)).toBe("auto");
      expect(readChatThemeMode()).toBe("auto");
    });

    test("supports custom storage and treats non-user values as auto", () => {
      const store = new Map<string, string>();
      const customStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      };
      writeChatThemeMode("user", customStorage);
      expect(readChatThemeMode(customStorage)).toBe("user");

      store.set(CHAT_THEME_MODE_STORAGE_KEY, "custom");
      expect(readChatThemeMode(customStorage)).toBe("auto");
      store.set(CHAT_THEME_MODE_STORAGE_KEY, "");
      expect(readChatThemeMode(customStorage)).toBe("auto");
      store.set(CHAT_THEME_MODE_STORAGE_KEY, "USER");
      expect(readChatThemeMode(customStorage)).toBe("auto");
    });

    test("handles null storage and throwing storage methods without throwing", () => {
      expect(readChatThemeMode(null)).toBe("auto");
      expect(() => writeChatThemeMode("user", null)).not.toThrow();

      const throwingStorage = {
        getItem: () => {
          throw new Error("get denied");
        },
        setItem: () => {
          throw new Error("set denied");
        },
      };
      expect(readChatThemeMode(throwingStorage)).toBe("auto");
      expect(() => writeChatThemeMode("user", throwingStorage)).not.toThrow();
      expect(localStorage.getItem(CHAT_THEME_MODE_STORAGE_KEY)).toBeNull();
    });
  });

  describe("shouldSwitchToUserTheme", () => {
    test("returns false for empty/whitespace/non-string or auto default theme id", () => {
      expect(shouldSwitchToUserTheme("", "bw")).toBe(false);
      expect(shouldSwitchToUserTheme("   ", "bw")).toBe(false);
      expect(shouldSwitchToUserTheme(null, "bw")).toBe(false);
      expect(shouldSwitchToUserTheme(undefined, "bw")).toBe(false);
      expect(shouldSwitchToUserTheme(123, "bw")).toBe(false);
      expect(shouldSwitchToUserTheme({}, "bw")).toBe(false);
      expect(shouldSwitchToUserTheme("bw", "bw")).toBe(false);
      expect(shouldSwitchToUserTheme("terminal", "terminal")).toBe(false);
    });

    test("returns true for a different non-empty theme id without validThemeIds", () => {
      expect(shouldSwitchToUserTheme("ocean", "bw")).toBe(true);
      expect(shouldSwitchToUserTheme("terminal", "bw")).toBe(true);
    });

    test("validates against validThemeIds when provided", () => {
      const validIds = new Set(listThemes().map((t) => t.id));
      expect(validIds.has("ocean")).toBe(true);
      expect(shouldSwitchToUserTheme("ocean", "bw", validIds)).toBe(true);
      expect(
        shouldSwitchToUserTheme("not-a-real-theme-id", "bw", validIds),
      ).toBe(false);
      expect(shouldSwitchToUserTheme("bw", "bw", validIds)).toBe(false);
    });
  });
});
