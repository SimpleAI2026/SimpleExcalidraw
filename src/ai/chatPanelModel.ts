import {
  SC_NARROW_BREAKPOINT,
  SC_WIDTH_DEFAULT,
  SC_WIDTH_MAX,
  SC_WIDTH_MIN,
  clampSidebarWidth,
} from "../vendor/simplechat/simplechat.min.js";

export const CHAT_THEME_MODE_STORAGE_KEY = "simpleexcalidraw_chat_theme_mode";
export const LIGHT_DEFAULT_THEME_ID = "bw";
export const DARK_DEFAULT_THEME_ID = "terminal";

export type ChatThemeMode = "auto" | "user";

export function resolveEffectivePanelWidth(
  width: number,
  viewportWidth: number,
): number {
  const clamped = clampSidebarWidth(
    Number.isFinite(width) ? width : SC_WIDTH_DEFAULT,
  );
  if (
    !Number.isFinite(viewportWidth) ||
    viewportWidth <= SC_NARROW_BREAKPOINT
  ) {
    return clamped;
  }
  const maxAllowed = Math.max(
    SC_WIDTH_MIN,
    Math.min(
      SC_WIDTH_MAX,
      Math.floor(viewportWidth * 0.6),
      viewportWidth - SC_WIDTH_MIN,
    ),
  );
  return Math.min(clamped, maxAllowed);
}

export function readChatThemeMode(
  storage?: Pick<Storage, "getItem"> | null,
): ChatThemeMode {
  try {
    const target =
      storage === undefined
        ? typeof window !== "undefined"
          ? window.localStorage
          : null
        : storage;
    if (!target) {
      return "auto";
    }
    return target.getItem(CHAT_THEME_MODE_STORAGE_KEY) === "user"
      ? "user"
      : "auto";
  } catch {
    return "auto";
  }
}

export function writeChatThemeMode(
  mode: ChatThemeMode,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  try {
    const target =
      storage === undefined
        ? typeof window !== "undefined"
          ? window.localStorage
          : null
        : storage;
    target?.setItem(CHAT_THEME_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write failures (private mode / quota).
  }
}

export function shouldSwitchToUserTheme(
  detailThemeId: unknown,
  autoDefaultThemeId: string,
  validThemeIds?: ReadonlySet<string>,
): boolean {
  return (
    typeof detailThemeId === "string" &&
    detailThemeId.trim() !== "" &&
    detailThemeId !== autoDefaultThemeId &&
    (validThemeIds ? validThemeIds.has(detailThemeId) : true)
  );
}
