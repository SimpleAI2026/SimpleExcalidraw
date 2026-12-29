import { DEFAULT_CHAT_SYSTEM_PROMPT } from "./chatPrompt";

export const CHAT_SETTINGS_KEY = "simpleexcalidraw-chat";
export const CHAT_AI_SETTINGS_STORAGE_KEY = "simpleexcalidraw-chat:ai-settings";
export const CHAT_APPEARANCE_STORAGE_KEY = "simpleexcalidraw-chat:settings";
export const CHAT_SETTINGS_MIGRATION_KEY =
  "simpleexcalidraw_chat_settings_migration_v3";
export const LEGACY_CLASSIC_SETTINGS_KEY = "simpleexcalidraw_ai_settings";
export const LEGACY_SESSION_SECRET_KEY = "simpleexcalidraw_ai_secret_session";

export interface KeyValueStorage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface ChatSettingsMigrationResult {
  skipped: boolean;
  targetReadable: boolean;
  targetExisted: boolean;
  targetPersisted: boolean;
  secretScrubOk: boolean;
  sessionCleanOk: boolean;
  wroteMarker: boolean;
}

type RecordMap = Record<string, unknown>;

const hasOwn = (obj: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

const safeRecord = (raw: string | null): RecordMap | null => {
  if (typeof raw !== "string" || raw.length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed as RecordMap;
    }
    return null;
  } catch {
    return null;
  }
};

export const normalizeChatBaseUrl = (raw: string): string => {
  let url = raw.trim();
  if (!url) {
    return "";
  }
  url = url.replace(/\/+$/, "");
  url = url.replace(/(?:\/chat\/completions|\/completions)$/i, "");
  url = url.replace(/\/+$/, "");
  return url.trim();
};

const createMemoryStorage = (): KeyValueStorage => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
};

const fallbackLocalStorage = createMemoryStorage();
const fallbackSessionStorage = createMemoryStorage();

const resolveBrowserStorage = (
  getter: () => Storage | undefined,
  fallback: KeyValueStorage,
): KeyValueStorage => {
  try {
    const storage = getter();
    if (
      storage &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function" &&
      typeof storage.removeItem === "function"
    ) {
      return storage;
    }
  } catch {
    // fall through to in-memory fallback
  }
  return fallback;
};

export function migrateChatSettingsToGlobal(input: {
  local: KeyValueStorage;
  session: KeyValueStorage;
  currentLegacyStorageKey: string;
}): ChatSettingsMigrationResult {
  const { local, session, currentLegacyStorageKey } = input;
  const TARGET = CHAT_AI_SETTINGS_STORAGE_KEY;
  const MARKER = CHAT_SETTINGS_MIGRATION_KEY;
  const CLASSIC = LEGACY_CLASSIC_SETTINGS_KEY;

  const result: ChatSettingsMigrationResult = {
    skipped: false,
    targetReadable: true,
    targetExisted: false,
    targetPersisted: false,
    secretScrubOk: false,
    sessionCleanOk: false,
    wroteMarker: false,
  };

  try {
    if (local.getItem(MARKER) === "1") {
      result.skipped = true;
      return result;
    }
  } catch {
    // Continue with best-effort migration when marker cannot be read.
  }

  const readRaw = (storage: KeyValueStorage, key: string): string | null => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };

  let targetRaw: string | null = null;
  try {
    targetRaw = local.getItem(TARGET);
    result.targetReadable = true;
  } catch {
    targetRaw = null;
    result.targetReadable = false;
  }
  result.targetExisted = targetRaw !== null;

  const sharedLegacyObj = safeRecord(
    readRaw(local, CHAT_APPEARANCE_STORAGE_KEY),
  );
  const canvasLegacyKey = `${currentLegacyStorageKey || "simplechat"}:settings`;
  const canvasLegacyObj = safeRecord(readRaw(local, canvasLegacyKey));
  const classicObj = safeRecord(readRaw(local, CLASSIC));

  const classicMapped: RecordMap | null = classicObj
    ? {
        apiBaseUrl: classicObj.api,
        model: classicObj.model,
        systemPrompt: classicObj.systemPrompt,
        provider: classicObj.provider,
      }
    : null;

  const candidates: RecordMap[] = [
    sharedLegacyObj,
    canvasLegacyObj,
    classicMapped,
  ].filter((c): c is RecordMap => c !== null);

  if (result.targetReadable && targetRaw === null) {
    const firstString = (
      pick: (c: RecordMap) => unknown,
      transform: (s: string) => string = (s) => s.trim(),
    ): string => {
      for (const c of candidates) {
        const raw = pick(c);
        if (typeof raw === "string" && raw.trim() !== "") {
          const next = transform(raw);
          if (typeof next === "string" && next.trim() !== "") {
            return next.trim();
          }
        }
      }
      return "";
    };

    const apiBaseUrl = firstString((c) => c.apiBaseUrl, normalizeChatBaseUrl);
    const model = firstString(
      (c) => c.model,
      (s) => s.trim(),
    );
    let provider = "";
    for (const c of candidates) {
      if (typeof c.provider === "string") {
        const p = c.provider.trim();
        if (p === "openai" || p === "chrome-ai") {
          provider = p;
          break;
        }
      }
    }
    const systemPrompt =
      firstString(
        (c) => c.systemPrompt,
        (s) => s.trim(),
      ) || DEFAULT_CHAT_SYSTEM_PROMPT;

    let rememberKey = false;
    let apiKey = "";
    for (const nativeRecord of [sharedLegacyObj, canvasLegacyObj]) {
      if (
        nativeRecord !== null &&
        hasOwn(nativeRecord, "themeId") &&
        nativeRecord.rememberKey === true &&
        typeof nativeRecord.apiKey === "string" &&
        nativeRecord.apiKey.trim() !== ""
      ) {
        rememberKey = true;
        apiKey = nativeRecord.apiKey.trim();
        break;
      }
    }

    const payload: RecordMap = {
      ...(apiBaseUrl ? { apiBaseUrl } : {}),
      ...(model ? { model } : {}),
      ...(provider ? { provider } : {}),
      ...(systemPrompt ? { systemPrompt } : {}),
      rememberKey,
      ...(rememberKey && apiKey ? { apiKey } : {}),
    };

    try {
      local.setItem(TARGET, JSON.stringify(payload));
      result.targetPersisted = true;
    } catch {
      result.targetPersisted = false;
    }
  }

  let secretScrubOk = false;
  try {
    let classicReadable = true;
    let classicRawB: string | null = null;
    try {
      classicRawB = local.getItem(CLASSIC);
    } catch {
      classicReadable = false;
    }
    if (!classicReadable) {
      secretScrubOk = false;
    } else if (classicRawB === null) {
      secretScrubOk = true;
    } else {
      const classicObjB = safeRecord(classicRawB);
      if (classicObjB !== null) {
        if (hasOwn(classicObjB, "secret")) {
          const rest: RecordMap = { ...classicObjB };
          delete rest.secret;
          try {
            local.setItem(CLASSIC, JSON.stringify(rest));
            secretScrubOk = true;
          } catch {
            secretScrubOk = false;
          }
        } else {
          secretScrubOk = true;
        }
      } else {
        try {
          local.setItem(CLASSIC, "{}");
          secretScrubOk = true;
        } catch {
          secretScrubOk = false;
        }
      }
    }
  } catch {
    secretScrubOk = false;
  }
  result.secretScrubOk = secretScrubOk;

  try {
    session.removeItem(LEGACY_SESSION_SECRET_KEY);
    result.sessionCleanOk = true;
  } catch {
    result.sessionCleanOk = false;
  }

  if (
    (result.targetExisted || result.targetPersisted) &&
    result.secretScrubOk &&
    result.sessionCleanOk
  ) {
    try {
      local.setItem(MARKER, "1");
      result.wroteMarker = true;
    } catch {
      result.wroteMarker = false;
    }
  }

  return result;
}

let hostMigrationAttempted = false;

export const resetHostChatSettingsMigrationForTests = (): void => {
  hostMigrationAttempted = false;
};

export function runHostChatSettingsMigration(
  currentLegacyStorageKey: string,
): ChatSettingsMigrationResult | null {
  if (hostMigrationAttempted) {
    return null;
  }
  hostMigrationAttempted = true;
  try {
    const local = resolveBrowserStorage(
      () => (typeof window !== "undefined" ? window.localStorage : undefined),
      fallbackLocalStorage,
    );
    const session = resolveBrowserStorage(
      () => (typeof window !== "undefined" ? window.sessionStorage : undefined),
      fallbackSessionStorage,
    );
    return migrateChatSettingsToGlobal({
      local,
      session,
      currentLegacyStorageKey,
    });
  } catch {
    return null;
  }
}
