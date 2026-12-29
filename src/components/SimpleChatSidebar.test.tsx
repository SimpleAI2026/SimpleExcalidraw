import React, { createRef } from "react";
import { act, render } from "@testing-library/react";
import type {
  SimpleChatSidebarHandle,
  SimpleChatSettingsDetail,
  SimpleChatTool,
} from "./SimpleChatSidebar";
import { SimpleChatSidebar, pickDefinedConfig } from "./SimpleChatSidebar";
import type { SimpleChatElement } from "../vendor/simplechat/simplechat.min.js";

jest.mock("../vendor/simplechat/simplechat.min.js", () => ({}));

const prototypeSetterSpies = {
  open: jest.fn(),
  apiKey: jest.fn(),
  systemPrompt: jest.fn(),
};

class FakeSimpleChatElement extends HTMLElement {
  _open = true;
  _apiKey = "fake-stored-api-key";
  _systemPrompt = "fake-stored-prompt";
  _toolRegistry = new Map<string, unknown>();
  fakeDrawerOpen = false;

  setConfig = jest.fn();
  setLabels = jest.fn();
  setFeatures = jest.fn();
  setTheme = jest.fn((id: string) => id);
  applyThemeCss = jest.fn();
  setToolStyle = jest.fn();
  focusComposer = jest.fn();
  getWidth = jest.fn(() => 400);
  setWidth = jest.fn(() => 400);
  setTools = jest.fn((tools: Array<{ name: string; handler: unknown }>) => {
    const next = new Map<string, unknown>();
    for (const t of tools) {
      next.set(t.name, t.handler);
    }
    this._toolRegistry = next;
  });

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    // Simulate upstream bindShadowEscape registered in constructor before React effects,
    // and isolateKeyboard bubble stopPropagation on the textarea.
    shadow.addEventListener(
      "keydown",
      (event) => {
        const e = event as KeyboardEvent;
        if (e.key === "Escape" && this.fakeDrawerOpen) {
          e.preventDefault();
          e.stopPropagation();
          this.fakeDrawerOpen = false;
        }
      },
      true,
    );
    shadow.innerHTML =
      '<div class="sc-root"><textarea class="fake-composer"></textarea></div>';
    const textarea = shadow.querySelector("textarea");
    textarea?.addEventListener("keydown", (e) => {
      e.stopPropagation();
    });
  }

  get open(): boolean {
    return this._open;
  }
  set open(value: boolean) {
    prototypeSetterSpies.open(value);
    this._open = Boolean(value);
  }

  get apiKey(): string {
    return this._apiKey;
  }
  set apiKey(value: string) {
    prototypeSetterSpies.apiKey(value);
    this._apiKey = value;
  }

  get systemPrompt(): string {
    return this._systemPrompt;
  }
  set systemPrompt(value: string) {
    prototypeSetterSpies.systemPrompt(value);
    this._systemPrompt = value;
  }
}

beforeAll(() => {
  if (!customElements.get("simple-chat")) {
    customElements.define("simple-chat", FakeSimpleChatElement);
  }
});

const getHost = (container: HTMLElement): FakeSimpleChatElement => {
  const host = container.querySelector(
    "simple-chat",
  ) as FakeSimpleChatElement | null;
  if (!host) {
    throw new Error("simple-chat host not found");
  }
  return host;
};

const makeTool = (
  name: string,
  handler: (args?: unknown) => unknown,
): SimpleChatTool => ({
  name,
  description: `desc-${name}`,
  parameters: { type: "object" },
  handler,
});

describe("SimpleChatSidebar (D8 wrapper contract)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prototypeSetterSpies.open.mockClear();
    prototypeSetterSpies.apiKey.mockClear();
    prototypeSetterSpies.systemPrompt.mockClear();
  });

  test("pickDefinedConfig filters undefined and unknown keys but keeps null and empty string", () => {
    const protoObj = Object.create({ model: "proto-model" }) as Record<
      string,
      unknown
    >;
    protoObj.temperature = undefined;
    protoObj.apiBaseUrl = "";
    protoObj.apiKey = null;
    protoObj.unknownField = "ignored";

    expect(pickDefinedConfig(protoObj)).toEqual({
      apiBaseUrl: "",
      apiKey: null,
    });
    expect(pickDefinedConfig(undefined)).toEqual({});
    expect(pickDefinedConfig(null)).toEqual({});
  });

  test("sparse config: one setConfig per change, null/empty string pass through, undefined filtered, no direct setters", () => {
    const { container, rerender, unmount } = render(
      <SimpleChatSidebar config={{ model: "m1" }} />,
    );
    const el = getHost(container);
    const setConfigSpy = el.setConfig as jest.Mock;

    expect(setConfigSpy).toHaveBeenCalledTimes(1);
    expect(setConfigSpy).toHaveBeenLastCalledWith({ model: "m1" });

    rerender(
      <SimpleChatSidebar
        config={{ model: "m2", apiKey: undefined, temperature: undefined }}
      />,
    );
    expect(setConfigSpy).toHaveBeenCalledTimes(2);
    expect(setConfigSpy).toHaveBeenLastCalledWith({ model: "m2" });

    rerender(
      <SimpleChatSidebar
        config={{
          apiKey: "",
          systemPrompt: "",
          apiBaseUrl: "",
          model: null,
        }}
      />,
    );
    expect(setConfigSpy).toHaveBeenCalledTimes(3);
    expect(setConfigSpy).toHaveBeenLastCalledWith({
      apiKey: "",
      systemPrompt: "",
      apiBaseUrl: "",
      model: null,
    });

    rerender(<SimpleChatSidebar config={{}} />);
    expect(setConfigSpy).toHaveBeenCalledTimes(3);

    rerender(<SimpleChatSidebar />);
    expect(setConfigSpy).toHaveBeenCalledTimes(3);

    expect(prototypeSetterSpies.apiKey).not.toHaveBeenCalled();
    expect(prototypeSetterSpies.systemPrompt).not.toHaveBeenCalled();
    unmount();
  });

  test("DOM attributes: no config/theme-id attributes, storage attributes mapped cleanly, open reflected", () => {
    const { container, rerender } = render(
      <SimpleChatSidebar
        storageKey="sk-1"
        settingsStorageKey="settings-ns"
        widthStorageKey="width-ns"
        themeId="ocean"
        config={{
          apiBaseUrl: "https://a.example.com/v1",
          model: "m",
          systemPrompt: "p",
          provider: "openai",
        }}
        open={true}
      />,
    );
    const host = getHost(container);
    expect(host.getAttribute("storage-key")).toBe("sk-1");
    expect(host.getAttribute("settings-storage-key")).toBe("settings-ns");
    expect(host.getAttribute("width-storage-key")).toBe("width-ns");
    for (const attr of [
      "api-base-url",
      "model",
      "system-prompt",
      "provider",
      "theme-id",
    ]) {
      expect(host.hasAttribute(attr)).toBe(false);
    }
    expect(host.hasAttribute("open")).toBe(true);

    rerender(
      <SimpleChatSidebar
        storageKey="sk-2"
        settingsStorageKey="   "
        widthStorageKey=""
        open={false}
      />,
    );
    expect(host.getAttribute("storage-key")).toBe("sk-2");
    expect(host.hasAttribute("settings-storage-key")).toBe(false);
    expect(host.hasAttribute("width-storage-key")).toBe(false);
    expect(host.hasAttribute("open")).toBe(false);
    expect(elOpenValue(host)).toBe(false);

    const bare = render(<SimpleChatSidebar />);
    const bareHost = getHost(bare.container);
    expect(bareHost.hasAttribute("settings-storage-key")).toBe(false);
    expect(bareHost.hasAttribute("width-storage-key")).toBe(false);
    for (const attr of Array.from(bareHost.attributes)) {
      expect(attr.value).not.toBe("undefined");
    }
    bare.unmount();
  });

  test("setTools reconciles handler updates for same tool name and removed tools via latest full list", () => {
    const h1 = jest.fn();
    const h2 = jest.fn();
    const hOther = jest.fn();
    const tools1 = [makeTool("alpha", h1), makeTool("beta", hOther)];
    const tools2 = [makeTool("alpha", h2)];

    const { container, rerender } = render(
      <SimpleChatSidebar tools={tools1} />,
    );
    const el = getHost(container);
    const setToolsSpy = el.setTools as jest.Mock;

    expect(setToolsSpy).toHaveBeenCalledTimes(1);
    expect(el._toolRegistry.size).toBe(2);
    expect(el._toolRegistry.get("alpha")).toBe(h1);

    rerender(<SimpleChatSidebar tools={tools2} />);
    expect(setToolsSpy).toHaveBeenCalledTimes(2);
    expect(setToolsSpy).toHaveBeenLastCalledWith(tools2);
    expect(el._toolRegistry.size).toBe(1);
    expect(el._toolRegistry.get("alpha")).toBe(h2);
    expect(el._toolRegistry.has("beta")).toBe(false);
  });

  test("themeId non-empty / cleared and themeCss non-empty -> undefined or empty apply correctly", () => {
    const { container, rerender } = render(
      <SimpleChatSidebar themeId="ocean" themeCss=":host { --x: 1; }" />,
    );
    const el = getHost(container);
    const setThemeSpy = el.setTheme as jest.Mock;
    const applyThemeCssSpy = el.applyThemeCss as jest.Mock;

    expect(setThemeSpy).toHaveBeenCalledTimes(1);
    expect(setThemeSpy).toHaveBeenLastCalledWith("ocean", { persist: false });
    expect(applyThemeCssSpy).toHaveBeenCalledTimes(1);
    expect(applyThemeCssSpy).toHaveBeenLastCalledWith(":host { --x: 1; }");

    rerender(
      <SimpleChatSidebar themeId="ocean" themeCss=":host { --x: 1; }" />,
    );
    expect(setThemeSpy).toHaveBeenCalledTimes(1);
    expect(applyThemeCssSpy).toHaveBeenCalledTimes(1);

    rerender(<SimpleChatSidebar themeId="" themeCss="" />);
    expect(setThemeSpy).toHaveBeenCalledTimes(2);
    expect(setThemeSpy).toHaveBeenLastCalledWith("", { persist: false });
    expect(applyThemeCssSpy).toHaveBeenCalledTimes(2);
    expect(applyThemeCssSpy).toHaveBeenLastCalledWith("");

    rerender(<SimpleChatSidebar theme={undefined} themeCss={undefined} />);
    expect(setThemeSpy).toHaveBeenCalledTimes(2);
    expect(applyThemeCssSpy).toHaveBeenLastCalledWith("");

    rerender(<SimpleChatSidebar theme="forest" />);
    expect(setThemeSpy).toHaveBeenCalledTimes(3);
    expect(setThemeSpy).toHaveBeenLastCalledWith("forest", { persist: false });

    const initialEmpty = render(<SimpleChatSidebar />);
    const emptyEl = getHost(initialEmpty.container);
    expect(emptyEl.setTheme).not.toHaveBeenCalled();
    expect(emptyEl.applyThemeCss).not.toHaveBeenCalled();
    initialEmpty.unmount();
  });

  test("labels, features and toolStyle use replace/persist flags only when provided", () => {
    const labels = { title: "Custom", send: "Go" };
    const features = { threadBar: false, messageTime: true };
    const toolStyle = { bg: "#123456" };

    const { container, rerender } = render(
      <SimpleChatSidebar
        labels={labels}
        features={features}
        toolStyle={toolStyle}
      />,
    );
    const el = getHost(container);
    expect(el.setLabels).toHaveBeenCalledWith(labels, { replace: true });
    expect(el.setFeatures).toHaveBeenCalledWith(features, { replace: true });
    expect(el.setToolStyle).toHaveBeenCalledWith(toolStyle, {
      replace: true,
      persist: false,
    });

    rerender(<SimpleChatSidebar />);
    const bare = render(<SimpleChatSidebar />);
    const bareEl = getHost(bare.container);
    expect(bareEl.setLabels).not.toHaveBeenCalled();
    expect(bareEl.setFeatures).not.toHaveBeenCalled();
    expect(bareEl.setToolStyle).not.toHaveBeenCalled();
    bare.unmount();
  });

  test("events forward latest callbacks with phase and settings element, unmount cleans listeners", () => {
    const oldClose = jest.fn();
    const oldOpenChange = jest.fn();
    const oldResize = jest.fn();
    const oldSettings = jest.fn();
    const newClose = jest.fn();
    const newOpenChange = jest.fn();
    const newResize = jest.fn();
    const newSettings = jest.fn();

    const { container, rerender, unmount } = render(
      <SimpleChatSidebar
        onClose={oldClose}
        onOpenChange={oldOpenChange}
        onResize={oldResize}
        onSettings={oldSettings}
      />,
    );
    const el = getHost(container);

    rerender(
      <SimpleChatSidebar
        onClose={newClose}
        onOpenChange={newOpenChange}
        onResize={newResize}
        onSettings={newSettings}
      />,
    );

    act(() => {
      el.dispatchEvent(
        new CustomEvent("sc-resize", {
          detail: { width: 512, phase: "move" },
        }),
      );
      el.dispatchEvent(
        new CustomEvent("sc-resize", {
          detail: { width: 520, phase: "end" },
        }),
      );
      el.dispatchEvent(
        new CustomEvent("sc-resize", { detail: { width: "bad" } }),
      );
    });

    expect(newResize).toHaveBeenCalledTimes(2);
    expect(newResize).toHaveBeenNthCalledWith(1, { width: 512, phase: "move" });
    expect(newResize).toHaveBeenNthCalledWith(2, { width: 520, phase: "end" });
    expect(oldResize).not.toHaveBeenCalled();

    const detail: SimpleChatSettingsDetail = {
      apiBaseUrl: "https://api.example.com/v1",
      model: "m",
      systemPrompt: "sp",
      rememberKey: false,
      themeId: "ocean",
      toolStyle: {},
      provider: "openai",
    };
    act(() => {
      el.dispatchEvent(new CustomEvent("sc-settings", { detail }));
    });
    expect(newSettings).toHaveBeenCalledTimes(1);
    expect(newSettings).toHaveBeenCalledWith(detail, el);
    expect(oldSettings).not.toHaveBeenCalled();

    act(() => {
      el.dispatchEvent(new CustomEvent("sc-close"));
    });
    expect(newOpenChange).toHaveBeenCalledTimes(1);
    expect(newOpenChange).toHaveBeenCalledWith(false);
    expect(newClose).toHaveBeenCalledTimes(1);
    expect(oldOpenChange).not.toHaveBeenCalled();
    expect(oldClose).not.toHaveBeenCalled();

    unmount();
    act(() => {
      el.dispatchEvent(new CustomEvent("sc-close"));
      el.dispatchEvent(
        new CustomEvent("sc-resize", { detail: { width: 300 } }),
      );
    });
    expect(newClose).toHaveBeenCalledTimes(1);
    expect(newResize).toHaveBeenCalledTimes(2);
  });

  test("native slot children keep light DOM parentage and unmount cleanly without setHostSettingsSlot", () => {
    const ref = createRef<SimpleChatSidebarHandle>();
    const { container, rerender, unmount } = render(
      <SimpleChatSidebar ref={ref}>
        <div slot="settings" data-testid="slot-node">
          {"hello"}
        </div>
        <span slot="header-actions" data-testid="slot-extra">
          {"extra"}
        </span>
      </SimpleChatSidebar>,
    );
    const host = getHost(container);
    const slotNode = host.querySelector(
      '[data-testid="slot-node"]',
    ) as HTMLElement;
    const extraNode = host.querySelector(
      '[data-testid="slot-extra"]',
    ) as HTMLElement;

    expect(slotNode.parentElement).toBe(host);
    expect(slotNode.getAttribute("slot")).toBe("settings");
    expect(extraNode.parentElement).toBe(host);
    expect(extraNode.getAttribute("slot")).toBe("header-actions");
    expect(ref.current).not.toBeNull();
    expect("setHostSettingsSlot" in (ref.current as object)).toBe(false);

    expect(() =>
      rerender(
        <SimpleChatSidebar ref={ref}>
          <div slot="settings" data-testid="slot-node">
            {"updated"}
          </div>
        </SimpleChatSidebar>,
      ),
    ).not.toThrow();
    expect(slotNode.parentElement).toBe(host);
    expect(slotNode.textContent).toBe("updated");

    expect(() => unmount()).not.toThrow();
    expect(container.querySelector("simple-chat")).toBeNull();
  });

  test("Escape without inner layer prevents default, stops document propagation, closes panel once; non-Escape ignored", () => {
    const onClose = jest.fn();
    const onOpenChange = jest.fn();
    const docKeydown = jest.fn();
    document.addEventListener("keydown", docKeydown);

    try {
      const { container } = render(
        <SimpleChatSidebar
          open={true}
          onClose={onClose}
          onOpenChange={onOpenChange}
        />,
      );
      const el = getHost(container);
      const textarea = el.shadowRoot?.querySelector(
        "textarea",
      ) as HTMLTextAreaElement;
      expect(textarea).toBeTruthy();

      for (const key of ["a", " ", "Delete", "Enter", "ArrowUp"]) {
        const ev = new KeyboardEvent("keydown", {
          key,
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        act(() => {
          textarea.dispatchEvent(ev);
        });
        expect(ev.defaultPrevented).toBe(false);
      }
      expect(onClose).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();

      const escEvent = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      let dispatchResult = true;
      act(() => {
        dispatchResult = textarea.dispatchEvent(escEvent);
      });
      expect(dispatchResult).toBe(false);
      expect(escEvent.defaultPrevented).toBe(true);
      expect(el.open).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(docKeydown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", docKeydown);
    }
  });

  test("Escape dispatched directly on host bubble closes once and stops document propagation", () => {
    const onClose = jest.fn();
    const onOpenChange = jest.fn();
    const docKeydown = jest.fn();
    document.addEventListener("keydown", docKeydown);

    try {
      const { container } = render(
        <SimpleChatSidebar
          open={true}
          onClose={onClose}
          onOpenChange={onOpenChange}
        />,
      );
      const el = getHost(container);
      const ev = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      act(() => {
        el.dispatchEvent(ev);
      });
      expect(ev.defaultPrevented).toBe(true);
      expect(el.open).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(docKeydown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", docKeydown);
    }
  });

  test("Escape layering with simulated upstream inner layer: first Esc closes inner layer only, second closes panel", () => {
    const onClose = jest.fn();
    const onOpenChange = jest.fn();
    const docKeydown = jest.fn();
    document.addEventListener("keydown", docKeydown);

    try {
      const { container } = render(
        <SimpleChatSidebar
          open={true}
          onClose={onClose}
          onOpenChange={onOpenChange}
        />,
      );
      const el = getHost(container);
      const textarea = el.shadowRoot?.querySelector(
        "textarea",
      ) as HTMLTextAreaElement;
      el.fakeDrawerOpen = true;

      const first = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      act(() => {
        textarea.dispatchEvent(first);
      });
      expect(first.defaultPrevented).toBe(true);
      expect(el.fakeDrawerOpen).toBe(false);
      expect(el.open).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(docKeydown).not.toHaveBeenCalled();

      const second = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      act(() => {
        textarea.dispatchEvent(second);
      });
      expect(second.defaultPrevented).toBe(true);
      expect(el.open).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(docKeydown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", docKeydown);
    }
  });

  test("imperative handle delegates to public SimpleChatElement methods", () => {
    const ref = createRef<SimpleChatSidebarHandle>();
    const { container } = render(<SimpleChatSidebar ref={ref} />);
    const el = getHost(container);
    const handle = ref.current as SimpleChatSidebarHandle;
    expect(handle).toBeTruthy();
    expect(handle.getElement()).toBe(el);

    handle.focusComposer();
    expect(el.focusComposer).toHaveBeenCalledTimes(1);

    handle.setTheme("ocean");
    expect(el.setTheme).toHaveBeenLastCalledWith("ocean", { persist: false });

    handle.setConfigPatch({ model: null, apiKey: undefined });
    expect(el.setConfig).toHaveBeenLastCalledWith({ model: null });

    el._apiKey = "current-runtime-key";
    expect(handle.getApiKey()).toBe("current-runtime-key");

    expect(handle.getWidth()).toBe(400);
    handle.setWidth(500, { persist: true, emit: false });
    expect(el.setWidth).toHaveBeenCalledWith(500, {
      persist: true,
      emit: false,
    });
  });

  test("SimpleChatConfig supports null and empty string values at compile time", () => {
    const cfg = {
      model: null,
      apiKey: "",
      apiBaseUrl: null,
      systemPrompt: "",
      provider: null,
      temperature: 0.6,
    };
    expect(pickDefinedConfig(cfg)).toEqual(cfg);
  });
});

function elOpenValue(el: FakeSimpleChatElement): boolean {
  return el.open as boolean;
}

// Compile-time type compatibility check for SimpleChatElement handle return.
type _HandleElementCheck = ReturnType<
  SimpleChatSidebarHandle["getElement"]
> extends SimpleChatElement | null
  ? true
  : never;
const _typeCheck: _HandleElementCheck = true;
void _typeCheck;
