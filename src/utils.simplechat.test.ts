import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import {
  mockBoundingClientRect,
  restoreOriginalGetBoundingClientRect,
} from "./tests/test-utils";
import { Excalidraw } from "./packages/excalidraw/index";
import { newElement } from "./element";
import { reseed } from "./random";
import { getKeyboardEventPath, isEventInsideSimpleChat } from "./utils";
import type { ExcalidrawImperativeAPI } from "./types";

describe("getKeyboardEventPath", () => {
  it("reads composedPath from React-like synthetic nativeEvent", () => {
    const host = document.createElement("simple-chat");
    const inner = document.createElement("button");
    host.appendChild(inner);
    const outside = document.createElement("div");
    const pathNodes = [inner, host, document.body, document, window];

    const synthetic = {
      nativeEvent: { composedPath: () => pathNodes },
      target: outside,
    };
    expect(getKeyboardEventPath(synthetic)).toEqual(pathNodes);
    expect(
      isEventInsideSimpleChat(outside, null, getKeyboardEventPath(synthetic)),
    ).toBe(true);
  });

  it("falls back to event.composedPath, then event.target, and handles errors safely", () => {
    const target = document.createElement("div");
    const other = document.createElement("span");

    expect(
      getKeyboardEventPath({
        nativeEvent: { composedPath: () => [other] },
        target,
      }),
    ).toEqual([other]);

    expect(
      getKeyboardEventPath({
        nativeEvent: null,
        target,
      }),
    ).toEqual([target]);

    expect(
      getKeyboardEventPath({
        nativeEvent: { composedPath: "not-a-function" },
        composedPath: () => [other],
        target,
      } as any),
    ).toEqual([other]);

    expect(
      getKeyboardEventPath({
        nativeEvent: {
          composedPath: () => {
            throw new Error("native path error");
          },
        },
        target,
      }),
    ).toEqual([target]);

    expect(
      getKeyboardEventPath({
        nativeEvent: { composedPath: () => "not-an-array" },
        target,
      }),
    ).toEqual([target]);

    expect(
      getKeyboardEventPath({
        composedPath: () => {
          throw new Error("composedPath error");
        },
        target,
      }),
    ).toEqual([target]);

    expect(getKeyboardEventPath({ target: null })).toEqual([]);
    expect(getKeyboardEventPath({})).toEqual([]);
  });

  it("extracts native KeyboardEvent path during dispatch", () => {
    const host = document.createElement("simple-chat");
    const btn = document.createElement("button");
    host.appendChild(btn);
    document.body.appendChild(host);

    let extracted: EventTarget[] = [];
    const listener = (event: KeyboardEvent) => {
      extracted = getKeyboardEventPath(event);
    };
    document.addEventListener("keydown", listener);
    try {
      btn.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "x",
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      );
    } finally {
      document.removeEventListener("keydown", listener);
      host.remove();
    }

    expect(Array.isArray(extracted)).toBe(true);
    expect(extracted[0]).toBe(btn);
    expect(extracted).toContain(host);
  });
});

describe("isEventInsideSimpleChat (pure)", () => {
  let fixture: HTMLDivElement;
  let host: HTMLElement;
  let innerButton: HTMLButtonElement;
  let nestedSpan: HTMLSpanElement;
  let outsideDiv: HTMLDivElement;
  let outsideInput: HTMLInputElement;
  let outsideButton: HTMLButtonElement;

  beforeEach(() => {
    fixture = document.createElement("div");
    host = document.createElement("simple-chat");
    const innerDiv = document.createElement("div");
    nestedSpan = document.createElement("span");
    innerButton = document.createElement("button");
    innerButton.type = "button";
    innerButton.textContent = "inner";

    const extraInput = document.createElement("input");
    extraInput.type = "text";
    const extraParagraph = document.createElement("p");
    extraParagraph.textContent = "text";

    nestedSpan.appendChild(innerButton);
    innerDiv.appendChild(nestedSpan);
    innerDiv.appendChild(extraInput);
    innerDiv.appendChild(extraParagraph);
    host.appendChild(innerDiv);

    outsideDiv = document.createElement("div");
    outsideInput = document.createElement("input");
    outsideInput.type = "text";
    outsideButton = document.createElement("button");
    outsideButton.type = "button";
    outsideDiv.appendChild(outsideInput);
    outsideDiv.appendChild(outsideButton);

    fixture.appendChild(host);
    fixture.appendChild(outsideDiv);
    document.body.appendChild(fixture);
  });

  afterEach(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    fixture.remove();
  });

  it("matches target inside <simple-chat> via closest and host itself", () => {
    expect(isEventInsideSimpleChat(innerButton, null)).toBe(true);
    expect(isEventInsideSimpleChat(nestedSpan, null)).toBe(true);
    expect(isEventInsideSimpleChat(host, null)).toBe(true);
    expect(
      isEventInsideSimpleChat(innerButton, document.body, [
        innerButton,
        nestedSpan,
        host,
      ]),
    ).toBe(true);
  });

  it("matches composedPath containing <simple-chat> or its descendants when target is retargeted outside", () => {
    expect(
      isEventInsideSimpleChat(outsideButton, outsideInput, [
        innerButton,
        host,
        document.body,
        document,
        window,
      ]),
    ).toBe(true);

    expect(
      isEventInsideSimpleChat(outsideDiv, null, [nestedSpan, document.body]),
    ).toBe(true);

    expect(
      isEventInsideSimpleChat(outsideButton, outsideButton, [
        document.createTextNode("t"),
        window,
        document,
      ]),
    ).toBe(false);
  });

  it("matches activeElement inside <simple-chat> even when target and path are outside or null", () => {
    expect(isEventInsideSimpleChat(null, innerButton)).toBe(true);
    expect(isEventInsideSimpleChat(null, host)).toBe(true);
    expect(
      isEventInsideSimpleChat(outsideInput, innerButton, [outsideInput]),
    ).toBe(true);

    innerButton.focus();
    expect(document.activeElement).toBe(innerButton);
    expect(
      isEventInsideSimpleChat(outsideDiv, document.activeElement, [outsideDiv]),
    ).toBe(true);
  });

  it("covers non-input elements (buttons, spans, paragraphs, extra text inputs) inside host", () => {
    const buttonInHost = host.querySelector("button")!;
    const inputInHost = host.querySelector("input")!;
    const pInHost = host.querySelector("p")!;
    expect(isEventInsideSimpleChat(buttonInHost, null)).toBe(true);
    expect(isEventInsideSimpleChat(inputInHost, null)).toBe(true);
    expect(isEventInsideSimpleChat(pInHost, null)).toBe(true);
  });

  it("returns false for outside elements, window, document, null, and non-Element targets", () => {
    const outsideArgs: Array<[EventTarget | null, Element | null]> = [
      [outsideDiv, null],
      [outsideInput, outsideInput],
      [outsideButton, outsideButton],
      [document.body, document.body],
      [document, null],
      [window, null],
      [null, null],
      [{} as EventTarget, {} as Element],
    ];
    for (const [target, active] of outsideArgs) {
      expect(isEventInsideSimpleChat(target, active)).toBe(false);
      expect(
        isEventInsideSimpleChat(target, active, [outsideDiv, document, window]),
      ).toBe(false);
    }
  });
});

describe("<Excalidraw handleKeyboardGlobally> SimpleChat keyboard isolation", () => {
  jest.setTimeout(30000);

  beforeEach(() => {
    localStorage.clear();
    reseed(7);
  });

  afterEach(() => {
    cleanup();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    restoreOriginalGetBoundingClientRect();
    localStorage.clear();
  });

  const mountChatScene = async () => {
    mockBoundingClientRect();
    let api: ExcalidrawImperativeAPI | null = null;

    const result = render(
      React.createElement(
        Excalidraw,
        {
          ref: (value: unknown) => {
            if (value && typeof value === "object" && "updateScene" in value) {
              api = value as ExcalidrawImperativeAPI;
            }
          },
          handleKeyboardGlobally: true,
        },
        React.createElement(
          "simple-chat",
          { tabIndex: -1, "data-testid": "sc-host" },
          React.createElement(
            "button",
            { type: "button", "data-testid": "sc-slot-btn" },
            "go",
          ),
        ),
        React.createElement(
          "button",
          { type: "button", "data-testid": "outside-btn" },
          "outside",
        ),
      ),
    );

    await waitFor(
      () => {
        expect(api).toBeTruthy();
        expect(result.container.querySelector("canvas")).toBeTruthy();
      },
      { timeout: 5000 },
    );

    const excalidrawAPI = api!;
    const styleDefaults = {
      strokeColor: "#1e1e1e",
      backgroundColor: "#ffffff",
      fillStyle: "solid" as const,
      strokeWidth: 2,
      strokeStyle: "solid" as const,
      roughness: 1,
      opacity: 100,
      locked: false,
      roundness: null,
    };
    const rectA = newElement({
      ...styleDefaults,
      type: "rectangle",
      x: 100,
      y: 120,
      width: 120,
      height: 80,
    });
    const rectB = newElement({
      ...styleDefaults,
      type: "rectangle",
      x: 320,
      y: 240,
      width: 140,
      height: 90,
    });

    act(() => {
      excalidrawAPI.updateScene({ elements: [rectA, rectB] });
      excalidrawAPI.updateScene({
        appState: {
          selectedElementIds: { [rectA.id]: true, [rectB.id]: true },
          isBindingEnabled: false,
        },
      });
    });

    await waitFor(
      () => {
        const appState = excalidrawAPI.getAppState();
        expect(excalidrawAPI.getSceneElements()).toHaveLength(2);
        expect(appState.selectedElementIds[rectA.id]).toBe(true);
        expect(appState.selectedElementIds[rectB.id]).toBe(true);
        expect(appState.isBindingEnabled).toBe(false);
      },
      { timeout: 5000 },
    );

    const host = result.container.querySelector("simple-chat") as HTMLElement;
    const slotButton = result.getByTestId("sc-slot-btn") as HTMLButtonElement;
    const outsideButton = result.getByTestId(
      "outside-btn",
    ) as HTMLButtonElement;

    return {
      ...result,
      api: excalidrawAPI,
      host,
      slotButton,
      outsideButton,
      elementIds: [rectA.id, rectB.id],
    };
  };

  const takeSnapshot = (api: ExcalidrawImperativeAPI) => {
    const appState = api.getAppState();
    return {
      nonDeletedCount: api.getSceneElements().length,
      elements: api.getSceneElementsIncludingDeleted().map((el) => ({
        id: el.id,
        x: el.x,
        y: el.y,
        isDeleted: el.isDeleted,
        version: el.version,
      })),
      selectedIds: Object.keys(appState.selectedElementIds)
        .filter((id) => appState.selectedElementIds[id])
        .sort(),
      activeToolType: appState.activeTool.type,
      viewModeEnabled: appState.viewModeEnabled,
      openDialog: appState.openDialog,
      editingElementId: appState.editingElement?.id ?? null,
      isBindingEnabled: appState.isBindingEnabled,
    };
  };

  const nonEscKeyCases: Array<{
    key: string;
    modifiers?: { ctrlKey?: boolean; metaKey?: boolean };
  }> = [
    { key: "Delete" },
    { key: "Backspace" },
    { key: " " },
    { key: "ArrowLeft" },
    { key: "ArrowUp" },
    { key: "ArrowRight" },
    { key: "ArrowDown" },
    { key: "1" },
    { key: "5" },
    { key: "r" },
    { key: "t" },
    { key: "Enter" },
    { key: "z" },
    { key: "z", modifiers: { ctrlKey: true } },
    { key: "z", modifiers: { metaKey: true } },
  ];

  it("focused button inside <simple-chat>: keydown/keyup of non-Esc keys never alter canvas or get preventDefaulted", async () => {
    const { api, slotButton } = await mountChatScene();
    slotButton.focus();
    expect(document.activeElement).toBe(slotButton);

    const baseline = takeSnapshot(api);
    expect(baseline.nonDeletedCount).toBe(2);
    expect(baseline.selectedIds).toHaveLength(2);
    expect(baseline.activeToolType).toBe("selection");
    expect(baseline.viewModeEnabled).toBe(false);
    expect(baseline.openDialog).toBeNull();

    for (const { key, modifiers } of nonEscKeyCases) {
      const opts = { key, ...(modifiers || {}) };
      expect(fireEvent.keyDown(slotButton, opts)).toBe(true);
      expect(fireEvent.keyUp(slotButton, opts)).toBe(true);
      expect(takeSnapshot(api)).toEqual(baseline);
    }
  });

  it("events dispatched directly on <simple-chat> host (shadow retarget) are isolated on keydown and keyup", async () => {
    const { api, host, slotButton } = await mountChatScene();
    slotButton.focus();
    host.focus();
    expect(document.activeElement).toBe(host);

    const baseline = takeSnapshot(api);
    for (const { key, modifiers } of nonEscKeyCases) {
      const opts = { key, ...(modifiers || {}) };
      expect(fireEvent.keyDown(host, opts)).toBe(true);
      expect(fireEvent.keyUp(host, opts)).toBe(true);
      expect(takeSnapshot(api)).toEqual(baseline);
    }
  });

  it("isolates events whose composedPath includes <simple-chat> even when target and activeElement are outside", async () => {
    const { api, host, slotButton, outsideButton } = await mountChatScene();
    outsideButton.focus();
    expect(document.activeElement).toBe(outsideButton);

    const baseline = takeSnapshot(api);
    const shadowPath = [slotButton, host, document.body, document, window];

    for (const { key, modifiers } of nonEscKeyCases) {
      for (const type of ["keydown", "keyup"] as const) {
        const event = new KeyboardEvent(type, {
          key,
          bubbles: true,
          cancelable: true,
          composed: true,
          ...(modifiers || {}),
        });
        Object.defineProperty(event, "composedPath", {
          configurable: true,
          value: () => shadowPath,
        });
        act(() => {
          outsideButton.dispatchEvent(event);
        });
        expect(event.defaultPrevented).toBe(false);
        expect(takeSnapshot(api)).toEqual(baseline);
      }
    }
  });

  it("Escape inside <simple-chat> is not swallowed by the SimpleChat guard", async () => {
    const { slotButton } = await mountChatScene();
    slotButton.focus();
    expect(document.activeElement).toBe(slotButton);

    const docListener = jest.fn();
    document.addEventListener("keydown", docListener);
    try {
      const notPrevented = fireEvent.keyDown(slotButton, { key: "Escape" });
      expect(docListener).toHaveBeenCalledTimes(1);
      expect((docListener.mock.calls[0][0] as KeyboardEvent).key).toBe(
        "Escape",
      );
      expect(notPrevented).toBe(false);
    } finally {
      document.removeEventListener("keydown", docListener);
    }
  });

  it("control: same keys on an outside button reach canvas hotkeys (listeners are live)", async () => {
    const { api, outsideButton, elementIds } = await mountChatScene();
    outsideButton.focus();

    fireEvent.keyDown(outsideButton, { key: "r" });
    fireEvent.keyUp(outsideButton, { key: "r" });
    expect(api.getAppState().activeTool.type).toBe("rectangle");

    fireEvent.keyDown(outsideButton, { key: "5" });
    fireEvent.keyUp(outsideButton, { key: "5" });
    expect(api.getAppState().activeTool.type).toBe("arrow");

    act(() => {
      api.setActiveTool({ type: "selection" });
      api.updateScene({
        appState: {
          selectedElementIds: { [elementIds[0]]: true, [elementIds[1]]: true },
        },
      });
    });

    const beforeX = api.getSceneElements().map((el) => el.x);
    expect(fireEvent.keyDown(outsideButton, { key: "ArrowRight" })).toBe(false);
    fireEvent.keyUp(outsideButton, { key: "ArrowRight" });
    const afterX = api.getSceneElements().map((el) => el.x);
    expect(afterX).not.toEqual(beforeX);
    expect(afterX.every((x, i) => x > beforeX[i])).toBe(true);

    act(() => {
      api.updateScene({
        appState: {
          selectedElementIds: { [elementIds[0]]: true, [elementIds[1]]: true },
        },
      });
    });
    fireEvent.keyDown(outsideButton, { key: "Delete" });
    fireEvent.keyUp(outsideButton, { key: "Delete" });
    expect(api.getSceneElements()).toHaveLength(0);
    expect(api.getAppState().selectedElementIds).toEqual({});
  });
});
