/**
 * React 封装 vendored <simple-chat>（对应上游公开 API，不依赖私有方法或私有 shadow 查询）。
 * - 副作用 import 注册自定义元素；原生 light DOM `children`（如 `slot="settings"`）直接由 React 管理父子关系。
 * - 稀疏三态 config：仅透传自有且非 `undefined` 的已知键（保留 `null` 清覆盖与 `""` 空值），
 *   统一经 `setConfig` 下发，绝不写 `el.apiKey` / `el.systemPrompt` setter，也不写 config/theme 常驻 HTML 属性。
 * - 主题覆盖：`themeId` 非空时 `setTheme(id, { persist: false })`，由非空变空时 `setTheme("", { persist: false })`；
 *   `themeCss` 仅在变化时 `applyThemeCss(themeCss ?? "")`，避免重复覆盖与多余落盘。
 * - 通过 ref 暴露 `SimpleChatSidebarHandle`：getElement / focusComposer / getWidth / setWidth /
 *   setTheme / setConfigPatch / getApiKey。
 */
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import "../vendor/simplechat/simplechat.min.js";
import type {
  SimpleChatElement,
  SimpleChatFeatures,
  SimpleChatLabels,
} from "../vendor/simplechat/simplechat.min.js";

type SetConfigInput = Parameters<SimpleChatElement["setConfig"]>[0];
type HostToolInput = Parameters<SimpleChatElement["setTools"]>[0];

type HostTool = HostToolInput[number];
type ToolContextArg = Parameters<HostTool["handler"]>[1];

export type SimpleChatConfig = Partial<SetConfigInput>;
export type SimpleChatTool = Omit<HostTool, "handler"> & {
  handler: (args?: any, ctx?: ToolContextArg) => Promise<any> | any;
};
export type SimpleChatToolStyle = Parameters<
  SimpleChatElement["setToolStyle"]
>[0];

export interface SimpleChatSettingsDetail {
  apiBaseUrl: string;
  model: string;
  systemPrompt: string;
  rememberKey: boolean;
  themeId: string;
  toolStyle: Record<string, string>;
  provider: string;
}

export interface SimpleChatSidebarProps {
  open?: boolean;
  config?: SimpleChatConfig;
  tools?: SimpleChatTool[];
  storageKey?: string;
  settingsStorageKey?: string;
  widthStorageKey?: string;
  layout?: string;
  position?: string;
  className?: string;
  themeStyle?: React.CSSProperties;
  themeId?: string;
  theme?: string;
  themeCss?: string;
  labels?: SimpleChatLabels;
  features?: SimpleChatFeatures;
  toolStyle?: SimpleChatToolStyle;
  children?: React.ReactNode;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  onResize?: (payload: { width: number; phase?: "move" | "end" }) => void;
  onSettings?: (
    detail: SimpleChatSettingsDetail,
    el: SimpleChatElement,
  ) => void;
}

export interface SimpleChatSidebarHandle {
  getElement: () => SimpleChatElement | null;
  focusComposer: () => void;
  getWidth: () => number;
  setWidth: (
    width: number,
    opts?: Parameters<SimpleChatElement["setWidth"]>[1],
  ) => void;
  setTheme: (id: string) => void;
  setConfigPatch: (patch: SimpleChatConfig) => void;
  getApiKey: () => string;
}

const EMPTY_TOOLS: SimpleChatTool[] = [];

const CONFIG_KEYS = [
  "apiBaseUrl",
  "apiKey",
  "model",
  "systemPrompt",
  "provider",
  "temperature",
  "maxTokens",
  "headers",
  "maxMessages",
  "maxToolRounds",
] as const;

export function pickDefinedConfig(
  config?: SimpleChatConfig | null,
): SimpleChatConfig {
  const out: Record<string, unknown> = {};
  if (!config || typeof config !== "object") {
    return out as SimpleChatConfig;
  }
  const source = config as Record<string, unknown>;
  for (const key of CONFIG_KEYS) {
    if (
      Object.prototype.hasOwnProperty.call(source, key) &&
      source[key] !== undefined
    ) {
      out[key] = source[key];
    }
  }
  return out as SimpleChatConfig;
}

export const SimpleChatSidebar = forwardRef<
  SimpleChatSidebarHandle,
  SimpleChatSidebarProps
>((props, ref) => {
  const {
    open = true,
    config,
    tools = EMPTY_TOOLS,
    storageKey = "simplechat",
    settingsStorageKey,
    widthStorageKey,
    layout = "sidebar",
    position = "right",
    className,
    themeStyle,
    themeId,
    theme,
    themeCss,
    labels,
    features,
    toolStyle,
    children,
    onClose,
    onOpenChange,
    onResize,
    onSettings,
  } = props;

  const [el, setEl] = useState<SimpleChatElement | null>(null);
  const elRef = useRef<SimpleChatElement | null>(null);
  elRef.current = el;

  const callbacksRef = useRef({
    onClose,
    onOpenChange,
    onResize,
    onSettings,
  });
  callbacksRef.current = { onClose, onOpenChange, onResize, onSettings };

  const lastHostThemeIdRef = useRef("");
  const lastThemeCssRef = useRef<string | undefined>(undefined);

  const resolvedThemeId = (themeId || theme || "").trim();

  const setElRef = useCallback((node: HTMLElement | null) => {
    const next = (node as unknown as SimpleChatElement | null) ?? null;
    elRef.current = next;
    setEl(next);
  }, []);

  useEffect(() => {
    const currentEl = elRef.current;
    if (!currentEl) {
      return;
    }
    const shadow = currentEl.shadowRoot;

    const handleClose = () => {
      callbacksRef.current.onOpenChange?.(false);
      callbacksRef.current.onClose?.();
    };
    const handleResize = (event: Event) => {
      const detail = (event as CustomEvent).detail as
        | { width?: unknown; phase?: unknown }
        | undefined;
      const width = Number(detail?.width);
      if (detail?.width != null && Number.isFinite(width)) {
        callbacksRef.current.onResize?.({
          width,
          phase:
            detail.phase === "move" || detail.phase === "end"
              ? detail.phase
              : undefined,
        });
      }
    };
    const handleSettings = (event: Event) => {
      const detail = (event as CustomEvent).detail as SimpleChatSettingsDetail;
      callbacksRef.current.onSettings?.(detail, currentEl);
    };
    const handleEscape = (event: Event) => {
      const keyEvent = event as KeyboardEvent;
      if (keyEvent.key !== "Escape" || keyEvent.defaultPrevented) {
        return;
      }
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      currentEl.open = false;
      callbacksRef.current.onOpenChange?.(false);
      callbacksRef.current.onClose?.();
    };

    currentEl.addEventListener("sc-close", handleClose);
    currentEl.addEventListener("sc-resize", handleResize);
    currentEl.addEventListener("sc-settings", handleSettings);
    shadow?.addEventListener("keydown", handleEscape, true);
    currentEl.addEventListener("keydown", handleEscape, false);

    return () => {
      currentEl.removeEventListener("sc-close", handleClose);
      currentEl.removeEventListener("sc-resize", handleResize);
      currentEl.removeEventListener("sc-settings", handleSettings);
      shadow?.removeEventListener("keydown", handleEscape, true);
      currentEl.removeEventListener("keydown", handleEscape, false);
    };
  }, []);

  useEffect(() => {
    if (!el || !config) {
      return;
    }
    const patch = pickDefinedConfig(config);
    if (Object.keys(patch).length > 0) {
      el.setConfig(patch);
    }
  }, [el, config]);

  useEffect(() => {
    if (!el) {
      return;
    }
    if (resolvedThemeId && resolvedThemeId !== lastHostThemeIdRef.current) {
      el.setTheme(resolvedThemeId, { persist: false });
    } else if (!resolvedThemeId && lastHostThemeIdRef.current !== "") {
      el.setTheme("", { persist: false });
    }
    lastHostThemeIdRef.current = resolvedThemeId;
  }, [el, resolvedThemeId]);

  useEffect(() => {
    if (!el) {
      return;
    }
    if (
      themeCss !== lastThemeCssRef.current &&
      (themeCss !== undefined || lastThemeCssRef.current !== undefined)
    ) {
      el.applyThemeCss(themeCss ?? "");
    }
    lastThemeCssRef.current = themeCss;
  }, [el, themeCss]);

  useEffect(() => {
    if (el && labels !== undefined) {
      el.setLabels(labels, { replace: true });
    }
  }, [el, labels]);

  useEffect(() => {
    if (el && features !== undefined) {
      el.setFeatures(features, { replace: true });
    }
  }, [el, features]);

  useEffect(() => {
    if (el && toolStyle !== undefined) {
      el.setToolStyle(toolStyle, { replace: true, persist: false });
    }
  }, [el, toolStyle]);

  useEffect(() => {
    if (el) {
      el.setTools(tools);
    }
  }, [el, tools]);

  useEffect(() => {
    if (el) {
      el.open = open;
    }
  }, [el, open]);

  useImperativeHandle(
    ref,
    () => ({
      getElement: () => el,
      focusComposer: () => {
        el?.focusComposer();
      },
      getWidth: () => (el ? el.getWidth() : 0),
      setWidth: (width, opts) => {
        el?.setWidth(width, opts);
      },
      setTheme: (id) => {
        el?.setTheme(id, { persist: false });
      },
      setConfigPatch: (patch) => {
        el?.setConfig(pickDefinedConfig(patch));
      },
      getApiKey: () => el?.apiKey ?? "",
    }),
    [el],
  );

  const attrs: Record<string, unknown> = {
    ref: setElRef,
    className,
    style: themeStyle,
    layout,
    position,
    "storage-key": storageKey,
    open: open || undefined,
  };
  if (settingsStorageKey?.trim()) {
    attrs["settings-storage-key"] = settingsStorageKey;
  }
  if (widthStorageKey?.trim()) {
    attrs["width-storage-key"] = widthStorageKey;
  }

  return React.createElement("simple-chat", attrs, children);
});

SimpleChatSidebar.displayName = "SimpleChatSidebar";

export default SimpleChatSidebar;
