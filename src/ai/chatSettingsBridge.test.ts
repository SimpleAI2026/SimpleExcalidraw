import type { KeyValueStorage } from "./chatSettingsBridge";
import {
  CHAT_AI_SETTINGS_STORAGE_KEY,
  CHAT_APPEARANCE_STORAGE_KEY,
  CHAT_SETTINGS_KEY,
  CHAT_SETTINGS_MIGRATION_KEY,
  LEGACY_CLASSIC_SETTINGS_KEY,
  LEGACY_SESSION_SECRET_KEY,
  migrateChatSettingsToGlobal,
  normalizeChatBaseUrl,
  resetHostChatSettingsMigrationForTests,
  runHostChatSettingsMigration,
} from "./chatSettingsBridge";
import { DEFAULT_CHAT_SYSTEM_PROMPT } from "./chatPrompt";

const TARGET = CHAT_AI_SETTINGS_STORAGE_KEY;
const SHARED = CHAT_APPEARANCE_STORAGE_KEY;
const MARKER = CHAT_SETTINGS_MIGRATION_KEY;
const CLASSIC = LEGACY_CLASSIC_SETTINGS_KEY;
const SESSION_SECRET = LEGACY_SESSION_SECRET_KEY;

class FakeStorage implements KeyValueStorage {
  store = new Map<string, string>();
  calls: string[] = [];
  failGet = new Set<string>();
  failSet = new Set<string>();
  failRemove = new Set<string>();
  failSetTimes = new Map<string, number>();

  constructor(initial?: Record<string, string>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        this.store.set(k, v);
      }
    }
  }

  getItem(k: string): string | null {
    this.calls.push(`get:${k}`);
    if (this.failGet.has(k) || this.failGet.has("*")) {
      throw new Error(`injected get failure for ${k}`);
    }
    return this.store.has(k) ? (this.store.get(k) as string) : null;
  }

  setItem(k: string, v: string): void {
    this.calls.push(`set:${k}`);
    if (this.failSet.has(k) || this.failSet.has("*")) {
      throw new Error(`injected set failure for ${k}`);
    }
    const remaining = this.failSetTimes.get(k) || 0;
    if (remaining > 0) {
      this.failSetTimes.set(k, remaining - 1);
      throw new Error(`injected transient set failure for ${k}`);
    }
    this.store.set(k, v);
  }

  removeItem(k: string): void {
    this.calls.push(`remove:${k}`);
    if (this.failRemove.has(k) || this.failRemove.has("*")) {
      throw new Error(`injected remove failure for ${k}`);
    }
    this.store.delete(k);
  }
}

const setupStorages = (localInit?: Record<string, string>) => {
  const local = new FakeStorage(localInit);
  const session = new FakeStorage({
    [SESSION_SECRET]: "legacy-session-secret-value",
  });
  return { local, session };
};

const runMigration = (
  local: FakeStorage,
  session: FakeStorage,
  currentLegacyStorageKey = "simpleexcalidraw-chat-当前画布X",
) => migrateChatSettingsToGlobal({ local, session, currentLegacyStorageKey });

describe("chatSettingsBridge", () => {
  afterEach(() => {
    resetHostChatSettingsMigrationForTests();
  });

  test("exports expected storage key constants", () => {
    expect(CHAT_SETTINGS_KEY).toBe("simpleexcalidraw-chat");
    expect(CHAT_AI_SETTINGS_STORAGE_KEY).toBe(
      "simpleexcalidraw-chat:ai-settings",
    );
    expect(CHAT_APPEARANCE_STORAGE_KEY).toBe("simpleexcalidraw-chat:settings");
    expect(CHAT_SETTINGS_MIGRATION_KEY).toBe(
      "simpleexcalidraw_chat_settings_migration_v3",
    );
    expect(LEGACY_CLASSIC_SETTINGS_KEY).toBe("simpleexcalidraw_ai_settings");
    expect(LEGACY_SESSION_SECRET_KEY).toBe(
      "simpleexcalidraw_ai_secret_session",
    );
  });

  describe("normalizeChatBaseUrl", () => {
    test.each([
      ["https://x.com/v1/chat/completions", "https://x.com/v1"],
      ["https://x.com/completions", "https://x.com"],
      ["https://x.com/v1/completions", "https://x.com/v1"],
      ["https://x.com/v1///", "https://x.com/v1"],
      ["https://x.com/v1/chat/completions/", "https://x.com/v1"],
      ["https://x.com/v1/chat/completions///", "https://x.com/v1"],
      ["https://x.com/v1///completions///", "https://x.com/v1"],
      ["https://x.com/v1/CHAT/COMPLETIONS", "https://x.com/v1"],
      ["https://x.com/v1/COMPLETIONS", "https://x.com/v1"],
      ["https://x.com/api/base", "https://x.com/api/base"],
      ["  https://x.com/v1/  ", "https://x.com/v1"],
      ["   ", ""],
      ["", ""],
    ])("normalizes %p to %p", (input, expected) => {
      expect(normalizeChatBaseUrl(input)).toBe(expected);
    });
  });

  describe("phase A synthesis when target is null", () => {
    test("candidate priority: sharedLegacy > canvasLegacy > classic, classic api mapped to apiBaseUrl", () => {
      const currentKey = "simpleexcalidraw-chat-画布甲";
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({
          apiBaseUrl: "https://shared.example.com/v1/chat/completions/",
          model: "shared-model",
          systemPrompt: "  shared prompt  ",
          provider: "chrome-ai",
        }),
        [`${currentKey}:settings`]: JSON.stringify({
          apiBaseUrl: "https://canvas.example.com/v1",
          model: "canvas-model",
          systemPrompt: "canvas prompt",
          provider: "openai",
        }),
        [CLASSIC]: JSON.stringify({
          api: "https://classic.example.com/v1/completions",
          model: "classic-model",
          provider: "openai",
          secret: "classic-secret-must-not-leak",
        }),
      });

      const res = runMigration(local, session, currentKey);
      expect(res.targetPersisted).toBe(true);
      expect(res.wroteMarker).toBe(true);

      const raw = local.store.get(TARGET) as string;
      const parsed = JSON.parse(raw);
      expect(parsed).toEqual({
        apiBaseUrl: "https://shared.example.com/v1",
        model: "shared-model",
        provider: "chrome-ai",
        systemPrompt: "shared prompt",
        rememberKey: false,
      });
      expect(raw).not.toContain("classic-secret-must-not-leak");
    });

    test("fills missing fields from next candidates and maps classic api/provider/model", () => {
      const currentKey = "simpleexcalidraw-chat-B";
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({
          apiBaseUrl: "   ",
          model: "",
          provider: "invalid-provider",
        }),
        [`${currentKey}:settings`]: JSON.stringify({
          model: "  canvas-model-2  ",
        }),
        [CLASSIC]: JSON.stringify({
          api: "https://classic.example.com/v1/chat/completions",
          model: "classic-model",
          provider: "openai",
        }),
      });

      runMigration(local, session, currentKey);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.apiBaseUrl).toBe("https://classic.example.com/v1");
      expect(parsed.model).toBe("canvas-model-2");
      expect(parsed.provider).toBe("openai");
    });

    test("uses first valid provider (openai|chrome-ai) skipping invalid values", () => {
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({ provider: "anthropic" }),
        [`simpleexcalidraw-chat-当前画布X:settings`]: JSON.stringify({
          provider: " chrome-ai ",
        }),
      });
      runMigration(local, session);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.provider).toBe("chrome-ai");
    });

    test("seeds DEFAULT_CHAT_SYSTEM_PROMPT when no candidate has non-empty systemPrompt and omits canvas name", () => {
      const canvasName = "绝密画布名XYZ";
      const currentKey = `simpleexcalidraw-chat-${canvasName}`;
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({
          api: "https://api.example.com/v1",
          systemPrompt: "   ",
        }),
      });
      runMigration(local, session, currentKey);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.systemPrompt).toBe(DEFAULT_CHAT_SYSTEM_PROMPT);
      expect(DEFAULT_CHAT_SYSTEM_PROMPT).not.toContain(canvasName);
      expect(parsed.systemPrompt).not.toContain(canvasName);
      expect("apiKey" in parsed).toBe(false);
    });

    test("candidate systemPrompt takes precedence over seed", () => {
      const { local, session } = setupStorages({
        [`simpleexcalidraw-chat-当前画布X:settings`]: JSON.stringify({
          systemPrompt: "我的自定义提示词",
        }),
      });
      runMigration(local, session);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.systemPrompt).toBe("我的自定义提示词");
      expect(parsed.systemPrompt).not.toBe(DEFAULT_CHAT_SYSTEM_PROMPT);
    });

    test("omits empty url/model fields and falls back to simplechat:settings when storage key is empty", () => {
      const { local, session } = setupStorages({
        [`simplechat:settings`]: JSON.stringify({ model: "fallback-canvas" }),
      });
      runMigration(local, session, "");
      const raw = local.store.get(TARGET) as string;
      const parsed = JSON.parse(raw);
      expect(parsed.model).toBe("fallback-canvas");
      expect("apiBaseUrl" in parsed).toBe(false);
      expect(parsed.rememberKey).toBe(false);
      expect(raw).not.toContain("undefined");
    });
  });

  describe("phase A skipped for any non-null target", () => {
    test.each([
      ["{}"],
      ['{"model":"user-kept-model"}'],
      ['{"apiBaseUrl":"https://kept.example.com"}'],
      ["not-json-at-all"],
      ["null"],
      ["[1,2,3]"],
    ])(
      "never rewrites existing target bytes %p, no backfill, no seeding",
      (targetRaw) => {
        const { local, session } = setupStorages({
          [TARGET]: targetRaw,
          [SHARED]: JSON.stringify({
            apiBaseUrl: "https://legacy.example.com/v1",
            model: "legacy-model",
            systemPrompt: "legacy prompt",
          }),
          [CLASSIC]: JSON.stringify({
            api: "https://classic.example.com/v1",
            secret: "secret-to-clean",
          }),
        });

        const res = runMigration(local, session);
        expect(res.targetExisted).toBe(true);
        expect(local.store.get(TARGET)).toBe(targetRaw);
        expect(local.calls.filter((c) => c === `set:${TARGET}`)).toHaveLength(
          0,
        );
        expect(res.secretScrubOk).toBe(true);
        expect(res.sessionCleanOk).toBe(true);
        expect(res.wroteMarker).toBe(true);
        expect(local.store.get(MARKER)).toBe("1");
        expect(JSON.parse(local.store.get(CLASSIC) as string)).toEqual({
          api: "https://classic.example.com/v1",
        });
        expect(
          JSON.parse(local.store.get(CLASSIC) as string).secret,
        ).toBeUndefined();
      },
    );
  });

  describe("apiKey / rememberKey rules", () => {
    test("native record with own themeId and rememberKey:true keeps trimmed apiKey", () => {
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({
          themeId: "ocean",
          rememberKey: true,
          apiKey: "  sk-remembered-native  ",
        }),
      });
      runMigration(local, session);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.rememberKey).toBe(true);
      expect(parsed.apiKey).toBe("sk-remembered-native");
    });

    test("rememberKey:false discards leftover apiKey and omits apiKey key", () => {
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({
          themeId: "bw",
          rememberKey: false,
          apiKey: "sk-leftover-key",
        }),
      });
      runMigration(local, session);
      const raw = local.store.get(TARGET) as string;
      const parsed = JSON.parse(raw);
      expect(parsed.rememberKey).toBe(false);
      expect("apiKey" in parsed).toBe(false);
      expect(raw).not.toContain("sk-leftover-key");
    });

    test("rememberKey:true without own themeId is not treated as native remembered record", () => {
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({
          rememberKey: true,
          apiKey: "sk-no-theme-id",
        }),
        [`simpleexcalidraw-chat-当前画布X:settings`]: JSON.stringify({
          themeId: "terminal",
          rememberKey: true,
          apiKey: "sk-with-theme-id",
        }),
      });
      runMigration(local, session);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.apiKey).toBe("sk-with-theme-id");
      expect(parsed.rememberKey).toBe(true);
    });

    test("classic secret is never copied into TARGET even with rememberKey in classic", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({
          api: "https://classic.example.com/v1",
          model: "m",
          secret: "sk-classic-secret-never",
          rememberKey: true,
          apiKey: "sk-classic-apikey-never",
          themeId: "bw",
        }),
      });
      runMigration(local, session);
      const raw = local.store.get(TARGET) as string;
      expect(raw).not.toContain("sk-classic-secret-never");
      expect(raw).not.toContain("sk-classic-apikey-never");
      const parsed = JSON.parse(raw);
      expect(parsed.rememberKey).toBe(false);
      expect("apiKey" in parsed).toBe(false);
      expect(parsed.apiBaseUrl).toBe("https://classic.example.com/v1");
    });

    test("falls through to canvasLegacy native Key when sharedLegacy has no valid remembered Key", () => {
      const currentKey = "simpleexcalidraw-chat-Key顺序";
      const { local, session } = setupStorages({
        [SHARED]: JSON.stringify({
          themeId: "bw",
          rememberKey: false,
          apiKey: "sk-shared-unremembered",
        }),
        [`${currentKey}:settings`]: JSON.stringify({
          themeId: "forest",
          rememberKey: true,
          apiKey: "sk-canvas-valid",
        }),
      });
      runMigration(local, session, currentKey);
      const parsed = JSON.parse(local.store.get(TARGET) as string);
      expect(parsed.rememberKey).toBe(true);
      expect(parsed.apiKey).toBe("sk-canvas-valid");
    });
  });

  describe("phase B cleanup and marker ordering", () => {
    test("scrubs classic secret keeping other fields and removes session key without deleting per-canvas settings", () => {
      const currentKey = "simpleexcalidraw-chat-画布C";
      const canvasSettingsRaw = JSON.stringify({ model: "keep-me" });
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({
          api: "https://c.example.com/v1",
          model: "keep-model",
          secret: "plain-secret-value",
        }),
        [`${currentKey}:settings`]: canvasSettingsRaw,
      });

      runMigration(local, session, currentKey);

      const classicAfter = local.store.get(CLASSIC) as string;
      expect(classicAfter).not.toContain("plain-secret-value");
      expect(JSON.parse(classicAfter)).toEqual({
        api: "https://c.example.com/v1",
        model: "keep-model",
      });
      expect(local.store.has(`${currentKey}:settings`)).toBe(true);
      expect(local.store.get(`${currentKey}:settings`)).toBe(canvasSettingsRaw);
      expect(session.store.has(SESSION_SECRET)).toBe(false);
      expect(session.calls).toContain(`remove:${SESSION_SECRET}`);
    });

    test.each([
      ['{"secret":"sk-bad-json-secret"', "{} contains raw"],
      ["null", "null literal"],
      ["[1,2]", "array json"],
      ["broken-plain-secret-token", "plain broken text"],
    ])("rewrites corrupt classic %s to {}", (rawClassic) => {
      const { local, session } = setupStorages({ [CLASSIC]: rawClassic });
      const res = runMigration(local, session);
      expect(res.secretScrubOk).toBe(true);
      expect(local.store.get(CLASSIC)).toBe("{}");
      expect(res.wroteMarker).toBe(true);
    });

    test("does not rewrite classic when it has no own secret property", () => {
      const rawClassic = '{"api":"https://a.example.com/v1","model":"m1"}';
      const { local, session } = setupStorages({ [CLASSIC]: rawClassic });
      runMigration(local, session);
      expect(local.store.get(CLASSIC)).toBe(rawClassic);
      expect(local.calls).not.toContain(`set:${CLASSIC}`);
    });

    test("MARKER is written last after all TARGET/cleanup writes", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({
          secret: "s3cr3t",
          model: "m",
        }),
      });
      runMigration(local, session);

      const markerSetIdx = local.calls.lastIndexOf(`set:${MARKER}`);
      expect(markerSetIdx).toBeGreaterThanOrEqual(0);
      expect(local.calls[local.calls.length - 1]).toBe(`set:${MARKER}`);

      const otherWrites = local.calls
        .map((call, idx) => ({ call, idx }))
        .filter(
          ({ call }) =>
            (call.startsWith("set:") || call.startsWith("remove:")) &&
            call !== `set:${MARKER}`,
        )
        .map(({ idx }) => idx);
      expect(otherWrites.every((idx) => idx < markerSetIdx)).toBe(true);
      expect(local.calls.indexOf(`set:${TARGET}`)).toBeLessThan(markerSetIdx);
    });

    test("early exits immediately when MARKER is already 1 without further get/set/remove", () => {
      const { local, session } = setupStorages({
        [MARKER]: "1",
        [CLASSIC]: JSON.stringify({ secret: "should-not-be-touched" }),
      });
      const res = runMigration(local, session);
      expect(res.skipped).toBe(true);
      expect(res.wroteMarker).toBe(false);
      expect(local.calls).toEqual([`get:${MARKER}`]);
      expect(session.calls).toEqual([]);
      expect(JSON.parse(local.store.get(CLASSIC) as string)).toEqual({
        secret: "should-not-be-touched",
      });
    });
  });

  describe("interruption self-healing and failures", () => {
    test("MARKER write fails once after TARGET succeeds: user edits TARGET, second run preserves user bytes, completes cleanup and writes MARKER", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({ secret: "run1-secret", api: "u" }),
      });
      local.failSetTimes.set(MARKER, 1);

      const first = runMigration(local, session);
      expect(first.targetPersisted).toBe(true);
      expect(first.wroteMarker).toBe(false);
      expect(local.store.has(MARKER)).toBe(false);
      expect(local.store.get(TARGET)).toBeTruthy();

      const userBytes = JSON.stringify({
        model: "user-edited-model-after-migration",
        apiBaseUrl: "https://user.example.com/v1",
        rememberKey: false,
      });
      local.store.set(TARGET, userBytes);
      local.store.set(
        CLASSIC,
        JSON.stringify({ secret: "new-secret", model: "m2" }),
      );
      session.store.set(SESSION_SECRET, "again-secret");

      const second = runMigration(local, session);
      expect(second.targetPersisted).toBe(false);
      expect(second.targetExisted).toBe(true);
      expect(local.store.get(TARGET)).toBe(userBytes);
      expect(local.store.get(MARKER)).toBe("1");
      expect(second.wroteMarker).toBe(true);
      expect(JSON.parse(local.store.get(CLASSIC) as string)).toEqual({
        model: "m2",
      });
      expect(session.store.has(SESSION_SECRET)).toBe(false);
    });

    test("cleanup failure prevents MARKER; second run skips phase A and completes phase B cleanup", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({ secret: "classic-secret-1", keep: 1 }),
      });
      session.failRemove.add(SESSION_SECRET);

      const first = runMigration(local, session);
      expect(first.targetPersisted).toBe(true);
      expect(first.sessionCleanOk).toBe(false);
      expect(first.wroteMarker).toBe(false);
      expect(local.store.has(MARKER)).toBe(false);

      session.failRemove.clear();
      const targetAfterFirst = local.store.get(TARGET) as string;
      const second = runMigration(local, session);
      expect(second.sessionCleanOk).toBe(true);
      expect(second.wroteMarker).toBe(true);
      expect(local.store.get(TARGET)).toBe(targetAfterFirst);
      expect(local.store.get(MARKER)).toBe("1");
    });

    test("TARGET set throws when target was null: no MARKER written and does not throw, cleanup still attempted", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({ secret: "still-scrubbed", api: "x" }),
      });
      local.failSet.add(TARGET);

      let res: ReturnType<typeof runMigration> | undefined;
      expect(() => {
        res = runMigration(local, session);
      }).not.toThrow();

      expect(res?.targetPersisted).toBe(false);
      expect(res?.wroteMarker).toBe(false);
      expect(local.store.has(MARKER)).toBe(false);
      expect(JSON.parse(local.store.get(CLASSIC) as string)).toEqual({
        api: "x",
      });
      expect(session.store.has(SESSION_SECRET)).toBe(false);
    });

    test("MARKER getItem throws: still performs migration", () => {
      const { local, session } = setupStorages();
      local.failGet.add(MARKER);
      const res = runMigration(local, session);
      expect(res.targetPersisted).toBe(true);
      expect(local.store.get(MARKER)).toBe("1");
      expect(JSON.parse(local.store.get(TARGET) as string).systemPrompt).toBe(
        DEFAULT_CHAT_SYSTEM_PROMPT,
      );
    });

    test("TARGET getItem throws: does not write TARGET, still runs cleanup, writes no MARKER and does not throw", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({ secret: "s", model: "m" }),
      });
      local.failGet.add(TARGET);
      const res = runMigration(local, session);
      expect(res.targetReadable).toBe(false);
      expect(res.targetPersisted).toBe(false);
      expect(local.store.has(TARGET)).toBe(false);
      expect(local.store.has(MARKER)).toBe(false);
      expect(res.secretScrubOk).toBe(true);
      expect(JSON.parse(local.store.get(CLASSIC) as string)).toEqual({
        model: "m",
      });
    });

    test("all storage methods throwing on local and session never throws out", () => {
      const { local, session } = setupStorages({
        [CLASSIC]: JSON.stringify({ secret: "x" }),
      });
      for (const s of [local, session]) {
        s.failGet.add("*");
        s.failSet.add("*");
        s.failRemove.add("*");
      }

      let res: ReturnType<typeof runMigration> | undefined;
      expect(() => {
        res = runMigration(local, session);
      }).not.toThrow();

      expect(res?.skipped).toBe(false);
      expect(res?.targetPersisted).toBe(false);
      expect(res?.secretScrubOk).toBe(false);
      expect(res?.sessionCleanOk).toBe(false);
      expect(res?.wroteMarker).toBe(false);
      expect(local.store.has(MARKER)).toBe(false);
    });
  });

  describe("runHostChatSettingsMigration once guard and resilience", () => {
    test("executes once per module guard, preserves subsequent user edits on repeat calls, and resets with resetHostChatSettingsMigrationForTests", () => {
      localStorage.clear();
      sessionStorage.clear();
      try {
        const currentKey = "simpleexcalidraw-chat-宿主Guard";
        localStorage.setItem(
          `${currentKey}:settings`,
          JSON.stringify({
            model: "from-canvas-guard",
            apiBaseUrl: "https://g.example.com/v1/",
          }),
        );
        sessionStorage.setItem(SESSION_SECRET, "old");

        resetHostChatSettingsMigrationForTests();
        const first = runHostChatSettingsMigration(currentKey);
        expect(first?.targetPersisted).toBe(true);
        expect(localStorage.getItem(MARKER)).toBe("1");

        const userEdit = JSON.stringify({ model: "user-later-model" });
        localStorage.setItem(TARGET, userEdit);

        const second = runHostChatSettingsMigration(currentKey);
        expect(second).toBeNull();
        expect(localStorage.getItem(TARGET)).toBe(userEdit);

        resetHostChatSettingsMigrationForTests();
        localStorage.removeItem(MARKER);
        const third = runHostChatSettingsMigration(currentKey);
        expect(third).not.toBeNull();
        expect(localStorage.getItem(TARGET)).toBe(userEdit);
      } finally {
        localStorage.clear();
        sessionStorage.clear();
      }
    });

    test("does not throw and falls back to memory storage when window.localStorage/sessionStorage access throws", () => {
      const localDesc = Object.getOwnPropertyDescriptor(window, "localStorage");
      const sessionDesc = Object.getOwnPropertyDescriptor(
        window,
        "sessionStorage",
      );
      try {
        Object.defineProperty(window, "localStorage", {
          configurable: true,
          get() {
            throw new Error("localStorage access denied");
          },
        });
        Object.defineProperty(window, "sessionStorage", {
          configurable: true,
          get() {
            throw new Error("sessionStorage access denied");
          },
        });
        resetHostChatSettingsMigrationForTests();
        expect(() =>
          runHostChatSettingsMigration("simpleexcalidraw-chat-denied"),
        ).not.toThrow();
      } finally {
        if (localDesc) {
          Object.defineProperty(window, "localStorage", localDesc);
        }
        if (sessionDesc) {
          Object.defineProperty(window, "sessionStorage", sessionDesc);
        }
      }
    });
  });
});
