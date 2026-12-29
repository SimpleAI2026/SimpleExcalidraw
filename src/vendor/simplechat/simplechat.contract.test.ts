// jsdom 16 minimal environment stubs installed in beforeAll (bundle itself is never mocked):
// - window.matchMedia (with legacy addListener/removeListener and modern add/removeEventListener)
// - global/window ResizeObserver
// - Element.prototype.scrollTo / HTMLElement.prototype.scrollTo / Element.prototype.scrollIntoView
// - window.visualViewport (read-only geometry + no-op listeners)
// - requestAnimationFrame / cancelAnimationFrame fallback when jsdom lacks them
// - CSS.escape fallback when missing
// globalThis.fetch is replaced with an offline 503 stub so sendMessage exercises the real public
// request-building path without touching the network; original fetch and stubs are restored in afterAll.
import crypto from "crypto";
import fs from "fs";
import path from "path";
import * as sc from "./simplechat.min.js";
import * as vendorIndex from "./index.js";
import { createElement } from "react";
import { act, render } from "@testing-library/react";
import { SimpleChatSidebar } from "../../components/SimpleChatSidebar";

const EXPECTED_COMMIT = "d17a317defdbab192870b123c2e228200243843d";
const EXPECTED_EXPORTS = [
  "DEFAULT_MODEL",
  "SC_NARROW_BREAKPOINT",
  "SC_WIDTH_DEFAULT",
  "SC_WIDTH_MAX",
  "SC_WIDTH_MIN",
  "SC_WIDTH_STORAGE_KEY",
  "SimpleChatElement",
  "clampSidebarWidth",
  "getTheme",
  "getThemeCss",
  "listThemes",
  "loadSidebarWidth",
  "saveSidebarWidth",
];
// Upstream d17a317 defines exactly these 12 observedAttributes; `backend` is intentionally
// not observed and is only read on first connection.
const EXPECTED_OBSERVED_ATTRIBUTES = [
  "api-base-url",
  "layout",
  "model",
  "open",
  "position",
  "provider",
  "settings-storage-key",
  "storage-key",
  "system-prompt",
  "theme-css",
  "theme-id",
  "width-storage-key",
];
const EXPECTED_PROTOTYPE_METHODS = [
  "setConfig",
  "setTools",
  "registerTool",
  "unregisterTool",
  "setLabels",
  "setFeatures",
  "setTheme",
  "applyThemeCss",
  "setToolStyle",
  "focusComposer",
  "getWidth",
  "setWidth",
  "sendMessage",
  "stop",
  "newThread",
  "selectThread",
  "getThreads",
  "getCurrentThreadId",
];

function sha256File(filePath: string): string {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  check: () => boolean | Promise<boolean>,
  timeoutMs = 3000,
): Promise<void> {
  const startedAt = Date.now();
  for (;;) {
    if (await check()) {
      return;
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    }
    await sleep(20);
  }
}

describe("vendored SimpleChat real bundle contract", () => {
  let namespaceCounter = 0;
  const mounted: HTMLElement[] = [];
  const unhandledRejections: string[] = [];
  let originalFetch: typeof globalThis.fetch | undefined;
  const fetchMock = jest.fn(async () => ({
    ok: false,
    status: 503,
    statusText: "Service Unavailable",
    text: async () => "contract-test-offline",
  }));
  let originalMatchMedia: typeof window.matchMedia | undefined;

  const onWindowUnhandled = (event: PromiseRejectionEvent) => {
    unhandledRejections.push(`window: ${String(event.reason)}`);
  };
  const onProcessUnhandled = (reason: unknown) => {
    unhandledRejections.push(`process: ${String(reason)}`);
  };

  function nextNs(): string {
    namespaceCounter += 1;
    return `sc-contract-${namespaceCounter}`;
  }

  function mountElement(attrs: Record<string, string>): sc.SimpleChatElement {
    const el = document.createElement("simple-chat");
    el.setAttribute("layout", "panel");
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, value);
    }
    document.body.appendChild(el);
    mounted.push(el);
    return el;
  }

  async function waitShadowReady(
    el: sc.SimpleChatElement,
  ): Promise<ShadowRoot> {
    await waitFor(() => {
      const root = el.shadowRoot;
      return Boolean(
        root &&
          root.querySelector('[data-act="settings"]') &&
          root.querySelector('input[data-field="apiBaseUrl"]'),
      );
    }, 3000);
    return el.shadowRoot as ShadowRoot;
  }

  function queryInput(root: ShadowRoot, field: string): HTMLInputElement {
    const input = root.querySelector(`input[data-field="${field}"]`);
    if (!(input instanceof HTMLInputElement)) {
      throw new Error(`Expected input[data-field="${field}"] in shadow root`);
    }
    return input;
  }

  function setInputValue(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  async function openSettingsDrawer(
    el: sc.SimpleChatElement,
  ): Promise<ShadowRoot> {
    const root = await waitShadowReady(el);
    const settingsBtn = root.querySelector(
      '[data-act="settings"]',
    ) as HTMLElement;
    settingsBtn.click();
    await waitFor(() => {
      const drawer = root.querySelector(
        ".sc-settings-drawer",
      ) as HTMLElement | null;
      return Boolean(drawer && !drawer.hidden);
    }, 2000);
    return root;
  }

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

    class ResizeObserverStub {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    Object.defineProperty(globalThis, "ResizeObserver", {
      writable: true,
      configurable: true,
      value: ResizeObserverStub,
    });
    Object.defineProperty(window, "ResizeObserver", {
      writable: true,
      configurable: true,
      value: ResizeObserverStub,
    });

    Element.prototype.scrollTo = () => {};
    HTMLElement.prototype.scrollTo = () => {};
    Element.prototype.scrollIntoView = () => {};

    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        width: 1024,
        height: 768,
        offsetLeft: 0,
        offsetTop: 0,
        scale: 1,
        onresize: null,
        onscroll: null,
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => true,
      },
    });

    if (typeof globalThis.requestAnimationFrame !== "function") {
      globalThis.requestAnimationFrame = (cb: FrameRequestCallback) =>
        setTimeout(() => cb(Date.now()), 16) as unknown as number;
      globalThis.cancelAnimationFrame = (id: number) =>
        clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
    }

    if (typeof window.CSS === "undefined" || !window.CSS.escape) {
      Object.defineProperty(window, "CSS", {
        configurable: true,
        value: {
          escape: (value: string) =>
            String(value).replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`),
        },
      });
    }

    originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;

    window.addEventListener("unhandledrejection", onWindowUnhandled);
    process.on("unhandledRejection", onProcessUnhandled);
  });

  afterEach(async () => {
    for (const el of mounted.splice(0)) {
      el.remove();
    }
    await sleep(30);
    localStorage.clear();
    sessionStorage.clear();
    fetchMock.mockClear();
    expect(unhandledRejections).toEqual([]);
  });

  afterAll(() => {
    expect(unhandledRejections).toEqual([]);
    window.removeEventListener("unhandledrejection", onWindowUnhandled);
    process.removeListener("unhandledRejection", onProcessUnhandled);
    if (originalFetch) {
      globalThis.fetch = originalFetch;
    }
    if (originalMatchMedia) {
      window.matchMedia = originalMatchMedia;
    }
  });

  test("disk hashes, manifest, self-contained d.ts, LICENSES.txt, and README provenance match contract", () => {
    const jsPath = path.join(__dirname, "simplechat.min.js");
    const dtsPath = path.join(__dirname, "simplechat.min.d.ts");
    const manifestPath = path.join(__dirname, "simplechat.manifest.json");
    const indexDtsPath = path.join(__dirname, "index.d.ts");
    const licensesPath = path.join(__dirname, "LICENSES.txt");
    const readmePath = path.join(__dirname, "README.md");

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const jsSha = sha256File(jsPath);
    const dtsSha = sha256File(dtsPath);

    expect(manifest.sha256).toBe(jsSha);
    expect(manifest.files["simplechat.min.js"]).toBe(jsSha);
    expect(manifest.files["simplechat.min.d.ts"]).toBe(dtsSha);
    expect(Object.keys(manifest.files).sort()).toEqual([
      "simplechat.min.d.ts",
      "simplechat.min.js",
    ]);
    expect(manifest.sourceCommit).toBe(EXPECTED_COMMIT);
    expect(typeof manifest.dirty).toBe("boolean");
    expect(manifest.dirty).toBe(false);
    expect(manifest.version).toBe("0.2.0");
    expect(manifest.sourceRepo).toBe("SimpleAI2026/SimpleChat");
    expect(sha256File(jsPath)).toBe(
      "3548667c132df650638c6c1bd9cde09e0f08dd3ccdbd457b150851a3c2114da6",
    );
    expect(dtsSha).toBe(
      "d399d035a8da4c7968942443840060f19eeb2687f6f6c8660fe215f5f287dbc9",
    );

    const dtsText = fs.readFileSync(dtsPath, "utf8");
    expect(dtsText).not.toContain("@simplechat/");
    expect(dtsText).not.toMatch(/\bfrom\s+["'][^"']*packages\//);
    expect(dtsText).not.toMatch(/(?:from\s+|import\s*\(\s*)["']\.{1,2}\//);

    expect(fs.existsSync(indexDtsPath)).toBe(true);
    expect(fs.readFileSync(indexDtsPath, "utf8")).toContain(
      'export * from "./simplechat.min.js"',
    );

    const licenses = fs.readFileSync(licensesPath, "utf8");
    const upstreamLicense = fs.readFileSync(
      path.resolve(__dirname, "../../../../SimpleChat/LICENSE"),
      "utf8",
    );
    expect(licenses).toContain(upstreamLicense.trim());
    expect(licenses).toContain("Copyright (c) 2026 SimpleAI2026");
    expect(licenses).toContain("Copyright (c) 2018+, MarkedJS");
    expect(licenses).toContain("Permission is hereby granted, free of charge");
    expect(licenses).toContain("Copyright © 2004, John Gruber");
    expect(licenses).toContain("daringfireball.net");
    expect(licenses).toContain(
      "Redistribution and use in source and binary forms",
    );

    const readme = fs.readFileSync(readmePath, "utf8");
    expect(readme.split("<!-- BEGIN SC-PROVENANCE -->").length - 1).toBe(1);
    expect(readme.split("<!-- END SC-PROVENANCE -->").length - 1).toBe(1);
    expect(readme.indexOf("<!-- BEGIN SC-PROVENANCE -->")).toBeLessThan(
      readme.indexOf("<!-- END SC-PROVENANCE -->"),
    );
  });

  test("exports, custom element registration, observedAttributes, prototype methods, constants and JSX types", () => {
    expect(Object.keys(sc).sort()).toEqual([...EXPECTED_EXPORTS].sort());
    expect(Object.keys(vendorIndex).sort()).toEqual(
      [...EXPECTED_EXPORTS].sort(),
    );

    expect(customElements.get("simple-chat")).toBe(sc.SimpleChatElement);
    const observed = sc.SimpleChatElement.observedAttributes.slice();
    expect(observed).toHaveLength(12);
    expect(observed.slice().sort()).toEqual(EXPECTED_OBSERVED_ATTRIBUTES);
    for (const attr of [
      "api-base-url",
      "model",
      "provider",
      "storage-key",
      "settings-storage-key",
      "position",
      "layout",
      "open",
      "system-prompt",
      "theme-id",
      "theme-css",
      "width-storage-key",
    ]) {
      expect(observed).toContain(attr);
    }

    const proto = sc.SimpleChatElement.prototype;
    for (const methodName of EXPECTED_PROTOTYPE_METHODS) {
      expect(
        typeof (proto as unknown as Record<string, unknown>)[methodName],
      ).toBe("function");
    }

    expect(sc.SC_WIDTH_MIN).toBe(320);
    expect(sc.SC_WIDTH_MAX).toBe(720);
    expect(sc.SC_WIDTH_DEFAULT).toBe(400);
    expect(sc.SC_NARROW_BREAKPOINT).toBe(640);
    expect(sc.SC_WIDTH_STORAGE_KEY).toBe("simplechat:sidebar-width");
    expect(sc.DEFAULT_MODEL).toBe("zai-org/GLM-5.3-Flash");

    const jsxCheck: JSX.IntrinsicElements["simple-chat"] = {
      "settings-storage-key": "x",
      "width-storage-key": "w",
      provider: "openai",
      backend: "local",
    };
    expect(jsxCheck["settings-storage-key"]).toBe("x");
    expect(jsxCheck["width-storage-key"]).toBe("w");
    expect(jsxCheck.provider).toBe("openai");
    expect(jsxCheck.backend).toBe("local");

    // Backend attribute is documented as non-observed; ensure bundle matches contract note.
    expect(observed).not.toContain("backend");
  });

  test("fresh element without localStorage gets no inlined .env API key", async () => {
    const ns = nextNs();
    expect(localStorage.getItem(`${ns}:ai-settings`)).toBeNull();
    const el = mountElement({ "settings-storage-key": ns });
    await waitShadowReady(el);
    expect(el.apiKey).toBe("");
    const root = await openSettingsDrawer(el);
    expect(queryInput(root, "apiKey").value).toBe("");
    expect(queryInput(root, "model").value).toBe(sc.DEFAULT_MODEL);
  });

  test("native settings save without rememberKey keeps key in memory, splits namespaces, syncs sibling instance and survives storage-key switch with tools", async () => {
    const ns = nextNs();
    localStorage.setItem("simplechat:global-ai-settings", "sentinel");

    const storageKeyA = `${ns}-storage-A`;
    const storageKeyB = `${ns}-storage-B`;
    const storageKeyC = `${ns}-storage-C`;
    const el1 = mountElement({
      "settings-storage-key": ns,
      "storage-key": storageKeyA,
    });
    const el2 = mountElement({
      "settings-storage-key": ns,
      "storage-key": storageKeyB,
    });

    const root1 = await openSettingsDrawer(el1);
    await waitShadowReady(el2);

    const baseInput = queryInput(root1, "apiBaseUrl");
    const keyInput = queryInput(root1, "apiKey");
    const modelInput = queryInput(root1, "model");
    const rememberInput = queryInput(root1, "rememberKey");
    expect(rememberInput.checked).toBe(false);

    const baseUrl = "https://contract.example.com/v1";
    const model = "contract-model-1";
    const sessionKey = "sk-contract-session-key-1";
    setInputValue(baseInput, baseUrl);
    setInputValue(keyInput, sessionKey);
    setInputValue(modelInput, model);

    const details: Array<Record<string, unknown>> = [];
    el1.addEventListener("sc-settings", (event) => {
      details.push((event as CustomEvent<Record<string, unknown>>).detail);
    });

    (root1.querySelector('[data-act="settings-save"]') as HTMLElement).click();

    await waitFor(() => details.length >= 1, 2000);

    const rawAi = localStorage.getItem(`${ns}:ai-settings`);
    expect(rawAi).not.toBeNull();
    const parsedAi = JSON.parse(rawAi as string);
    expect(parsedAi.apiBaseUrl).toBe(baseUrl);
    expect(parsedAi.model).toBe(model);
    expect(parsedAi.rememberKey).toBe(false);
    expect("apiKey" in parsedAi).toBe(false);
    expect(rawAi).not.toContain(sessionKey);

    const rawAppearance = localStorage.getItem(`${ns}:settings`);
    expect(rawAppearance).not.toBeNull();
    const parsedAppearance = JSON.parse(rawAppearance as string);
    expect("apiKey" in parsedAppearance).toBe(false);
    expect("rememberKey" in parsedAppearance).toBe(false);
    expect("apiBaseUrl" in parsedAppearance).toBe(false);

    expect(localStorage.getItem("simplechat:global-ai-settings")).toBe(
      "sentinel",
    );

    expect(details.length).toBe(1);
    const detail = details[0];
    expect(detail.apiBaseUrl).toBe(baseUrl);
    expect(detail.model).toBe(model);
    expect(detail.rememberKey).toBe(false);
    expect("apiKey" in detail).toBe(false);

    await waitFor(() => el2.apiKey === sessionKey, 1000);
    expect(el1.apiKey).toBe(sessionKey);
    expect(el2.apiKey).toBe(sessionKey);

    type ToolList = Parameters<sc.SimpleChatElement["setTools"]>[0];
    const tools: ToolList = [
      {
        name: "test_ping_tool",
        description: "ping",
        parameters: { type: "object", properties: {} },
        handler: jest.fn(async () => ({ ok: true })),
      },
    ];
    el1.setTools(tools);

    el1.setAttribute("storage-key", storageKeyC);
    await waitFor(async () => {
      if (el1.getAttribute("storage-key") !== storageKeyC) {
        return false;
      }
      const threads = await el1.getThreads();
      return Array.isArray(threads) && el1.apiKey === sessionKey;
    }, 2000);
    await sleep(50);

    expect(el1.getAttribute("storage-key")).toBe(storageKeyC);
    expect(el1.apiKey).toBe(sessionKey);
    expect(localStorage.getItem("simplechat:global-ai-settings")).toBe(
      "sentinel",
    );

    // Re-open settings to read Base URL / Model resolved after switch via native form fill.
    const rootAfterSwitch = await openSettingsDrawer(el1);
    expect(queryInput(rootAfterSwitch, "apiBaseUrl").value).toBe(baseUrl);
    expect(queryInput(rootAfterSwitch, "model").value).toBe(model);
    expect(queryInput(rootAfterSwitch, "apiKey").value).toBe(sessionKey);
    (
      rootAfterSwitch.querySelector(
        '[data-act="settings-close"]',
      ) as HTMLElement
    ).click();

    // Verify via public sendMessage request building (fetch stubbed to offline 503) that
    // Base URL, Model, session Key and the registered tool all survived switchStorageKey.
    fetchMock.mockClear();
    const sendResult = await el1.sendMessage("ping-after-switch");
    expect(sendResult.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [fetchUrl, fetchInit] = fetchMock.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(String(fetchUrl)).toBe(`${baseUrl}/chat/completions`);
    expect(fetchInit.headers.Authorization).toBe(`Bearer ${sessionKey}`);
    const requestBody = JSON.parse(fetchInit.body);
    expect(requestBody.model).toBe(model);
    const toolNames = (requestBody.tools || []).map(
      (t: { function?: { name?: string } }) => t.function?.name,
    );
    expect(toolNames).toContain("test_ping_tool");
  });

  test("rememberKey:true persists apiKey in localStorage and syncs sibling instance", async () => {
    const ns = nextNs();
    const el1 = mountElement({
      "settings-storage-key": ns,
      "storage-key": `${ns}-storage-A`,
    });
    const el2 = mountElement({
      "settings-storage-key": ns,
      "storage-key": `${ns}-storage-B`,
    });

    const root1 = await openSettingsDrawer(el1);
    await waitShadowReady(el2);

    const baseUrl = "https://remember.example.com/v1";
    const model = "remember-model-1";
    const rememberedKey = "sk-contract-remembered-key-2";

    setInputValue(queryInput(root1, "apiBaseUrl"), baseUrl);
    setInputValue(queryInput(root1, "model"), model);
    setInputValue(queryInput(root1, "apiKey"), "sk-first-draft");

    const rememberCheckbox = queryInput(root1, "rememberKey");
    rememberCheckbox.click();
    expect(rememberCheckbox.checked).toBe(true);

    setInputValue(queryInput(root1, "apiKey"), rememberedKey);

    (root1.querySelector('[data-act="settings-save"]') as HTMLElement).click();

    await waitFor(() => {
      const raw = localStorage.getItem(`${ns}:ai-settings`);
      if (!raw) {
        return false;
      }
      const parsed = JSON.parse(raw);
      return parsed.rememberKey === true && parsed.apiKey === rememberedKey;
    }, 2000);

    const stored = JSON.parse(
      localStorage.getItem(`${ns}:ai-settings`) as string,
    );
    expect(stored.apiKey).toBe(rememberedKey);
    expect(stored.rememberKey).toBe(true);
    expect(stored.apiBaseUrl).toBe(baseUrl);
    expect(stored.model).toBe(model);

    await waitFor(() => el2.apiKey === rememberedKey, 1000);
    expect(el1.apiKey).toBe(rememberedKey);
    expect(el2.apiKey).toBe(rememberedKey);

    const appearanceRaw = localStorage.getItem(`${ns}:settings`);
    if (appearanceRaw) {
      expect("apiKey" in JSON.parse(appearanceRaw)).toBe(false);
    }
  });

  test("integrates SimpleChatSidebar Escape layering with real upstream shadow handlers", async () => {
    const ns = `sc-esc-contract-ns-${nextNs()}`;
    const onCloseSpy = jest.fn();
    const onOpenChangeSpy = jest.fn();
    const docKeydownSpy = jest.fn();
    document.addEventListener("keydown", docKeydownSpy);

    const rendered = render(
      createElement(SimpleChatSidebar, {
        open: true,
        layout: "panel",
        storageKey: "sc-esc-contract-A",
        settingsStorageKey: ns,
        onClose: onCloseSpy,
        onOpenChange: onOpenChangeSpy,
      }),
    );

    let unmounted = false;
    const safeUnmount = () => {
      if (!unmounted) {
        unmounted = true;
        act(() => {
          rendered.unmount();
        });
      }
    };

    try {
      const host = rendered.container.querySelector(
        "simple-chat",
      ) as sc.SimpleChatElement | null;
      expect(host).not.toBeNull();
      const el = host as sc.SimpleChatElement;

      await waitFor(() => {
        const root = el.shadowRoot;
        return Boolean(
          root &&
            root.querySelector(".sc-composer textarea") &&
            root.querySelector('[data-act="settings"]'),
        );
      }, 3000);

      // Scenario A: settings drawer open -> first Escape only closes the inner drawer.
      const root = await openSettingsDrawer(el);
      const apiBaseInput = queryInput(root, "apiBaseUrl");
      act(() => {
        apiBaseInput.focus();
      });

      onCloseSpy.mockClear();
      onOpenChangeSpy.mockClear();
      docKeydownSpy.mockClear();

      const escFirst = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      let firstDispatchResult = true;
      act(() => {
        firstDispatchResult = apiBaseInput.dispatchEvent(escFirst);
      });

      expect(firstDispatchResult).toBe(false);
      expect(escFirst.defaultPrevented).toBe(true);
      expect(onCloseSpy).not.toHaveBeenCalled();
      expect(onOpenChangeSpy).not.toHaveBeenCalled();
      expect(docKeydownSpy).not.toHaveBeenCalled();

      await waitFor(() => {
        const drawer = root.querySelector(
          ".sc-settings-drawer",
        ) as HTMLElement | null;
        return Boolean(drawer && drawer.hidden);
      }, 2000);

      // Scenario B: no inner layer, focus on composer textarea -> Escape closes panel once.
      const textarea = root.querySelector(
        ".sc-composer textarea",
      ) as HTMLTextAreaElement | null;
      expect(textarea).not.toBeNull();
      const composer = textarea as HTMLTextAreaElement;

      onCloseSpy.mockClear();
      onOpenChangeSpy.mockClear();
      docKeydownSpy.mockClear();

      act(() => {
        composer.focus();
      });

      const escSecond = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      let secondDispatchResult = true;
      act(() => {
        secondDispatchResult = composer.dispatchEvent(escSecond);
      });

      expect(secondDispatchResult).toBe(false);
      expect(escSecond.defaultPrevented).toBe(true);
      expect(onCloseSpy).toHaveBeenCalledTimes(1);
      expect(onOpenChangeSpy).toHaveBeenCalledTimes(1);
      expect(onOpenChangeSpy).toHaveBeenCalledWith(false);
      expect(docKeydownSpy).not.toHaveBeenCalled();
      expect(el.open).toBe(false);

      // After unmount, listeners are removed cleanly and further events do nothing.
      safeUnmount();
      act(() => {
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            composed: true,
            cancelable: true,
          }),
        );
      });
      expect(onCloseSpy).toHaveBeenCalledTimes(1);
      expect(onOpenChangeSpy).toHaveBeenCalledTimes(1);
    } finally {
      safeUnmount();
      document.removeEventListener("keydown", docKeydownSpy);
      const suffixes = [":ai-settings", ":settings"];
      for (const suffix of suffixes) {
        localStorage.removeItem(`${ns}${suffix}`);
      }
      localStorage.removeItem("simplechat:sidebar-width");
    }
  });
});

describe("react-scripts innerGraph compatibility patch", () => {
  const {
    ANCHOR,
    applyInnerGraphPatch,
  } = require("../../../scripts/patch-cra-innergraph");

  test("patch is applied idempotently and is active in installed react-scripts", () => {
    const sample = `prefix\n${ANCHOR}    },\n`;
    const once = applyInnerGraphPatch(sample);
    expect(once).toContain("innerGraph: false");
    expect(applyInnerGraphPatch(once)).toBe(once);
    expect(() => applyInnerGraphPatch("unrelated source")).toThrow();

    const pkg = require("../../../package.json");
    expect(pkg.scripts.postinstall).toContain("patch-cra-innergraph.js");

    const installedConfig = fs.readFileSync(
      require.resolve("react-scripts/config/webpack.config.js"),
      "utf8",
    );
    expect(installedConfig).toContain("innergraph-simplechat-patch");
  });
});
