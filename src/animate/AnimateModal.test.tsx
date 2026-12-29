import React, { useEffect, useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ConfigProvider, message } from "antd";
import { Excalidraw } from "../packages/excalidraw/index";
import { AnimateApp } from "./AnimateApp";
import * as animateModule from "./animate";
import {
  ANIMATE_MODAL_ROOT_CLASS,
  ANIMATE_SELECT_DROPDOWN_CLASS,
} from "./constants";
import { createAntdThemeConfig } from "../excalidraw-app/antdTheme";
import {
  mockBoundingClientRect,
  restoreOriginalGetBoundingClientRect,
} from "../tests/test-utils";
import { newElement, newLinearElement } from "../element";
import type { NonDeletedExcalidrawElement } from "../element/types";
import type { ExcalidrawImperativeAPI } from "../types";
import { reseed } from "../random";
import { setLanguage, t } from "../i18n";

jest.setTimeout(30000);

const EN = { code: "en", label: "English" };
const SVG_NS = "http://www.w3.org/2000/svg";

const mockExportToSvg = jest.fn();

jest.mock("../scene/export", () => ({
  ...jest.requireActual("../scene/export"),
  exportToSvg: (...args: unknown[]) => mockExportToSvg(...args),
}));

interface MockAnimation {
  target: Element;
  keyframes: unknown;
  timing: { duration?: number; delay?: number; [key: string]: unknown };
  currentTime: number;
  playState: string;
  play: jest.Mock;
  pause: jest.Mock;
  cancel: jest.Mock;
}

interface ControllerRecord {
  svg: SVGSVGElement;
  opts: { duration: number; loop: boolean; initialPaused?: boolean };
  cancel: jest.Mock;
  pause: jest.Mock;
  play: jest.Mock;
  seek: jest.Mock;
  setLoop: jest.Mock;
}

const originalAnimateSvg = animateModule.animateSvg;
const originalAnimateDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "animate",
);
const originalGetTotalLengthDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "getTotalLength",
);
const originalScrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "scrollIntoView",
);
const originalResizeObserverDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "ResizeObserver",
);

let createdAnimations: MockAnimation[] = [];
let animateMock: jest.Mock;
let controllerRecords: ControllerRecord[] = [];

const createFixtureSvg = (): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 200 120");
  svg.setAttribute("width", "200");
  svg.setAttribute("height", "120");
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("width", "200");
  bg.setAttribute("height", "120");
  bg.setAttribute("fill", "#ffffff");
  svg.appendChild(bg);

  const g1 = document.createElementNS(SVG_NS, "g");
  const p1 = document.createElementNS(SVG_NS, "path");
  p1.setAttribute("d", "M0 0L50 50");
  p1.setAttribute("stroke", "#000000");
  p1.setAttribute("fill", "none");
  g1.appendChild(p1);
  svg.appendChild(g1);

  const g2 = document.createElementNS(SVG_NS, "g");
  const p2 = document.createElementNS(SVG_NS, "path");
  p2.setAttribute("d", "M20 20L90 80");
  p2.setAttribute("stroke", "#000000");
  p2.setAttribute("fill", "none");
  g2.appendChild(p2);
  svg.appendChild(g2);
  return svg;
};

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

const makeRect = (x: number, y: number, width = 120, height = 80) =>
  newElement({
    ...styleDefaults,
    type: "rectangle",
    x,
    y,
    width,
    height,
  }) as NonDeletedExcalidrawElement;

const installWaapiMocks = () => {
  createdAnimations = [];
  controllerRecords = [];
  animateMock = jest.fn(function (
    this: Element,
    keyframes: unknown,
    timing: { duration?: number; delay?: number },
  ) {
    const anim: MockAnimation = {
      target: this,
      keyframes,
      timing: timing || {},
      currentTime: 0,
      playState: "running",
      play: jest.fn(),
      pause: jest.fn(),
      cancel: jest.fn(),
    };
    anim.play.mockImplementation(() => {
      anim.playState = "running";
    });
    anim.pause.mockImplementation(() => {
      anim.playState = "paused";
    });
    anim.cancel.mockImplementation(() => {
      anim.playState = "idle";
    });
    createdAnimations.push(anim);
    return anim;
  });
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: animateMock,
  });
  Object.defineProperty(Element.prototype, "getTotalLength", {
    configurable: true,
    writable: true,
    value: jest.fn(() => 100),
  });
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: jest.fn(),
  });
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    writable: true,
    value: class MockResizeObserver {
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    },
  });

  jest.spyOn(animateModule, "animateSvg").mockImplementation((svg, opts) => {
    const inner = originalAnimateSvg(svg, opts);
    const rec: ControllerRecord = {
      svg,
      opts,
      cancel: jest.fn(() => inner.cancel()),
      pause: jest.fn(() => inner.pause()),
      play: jest.fn(() => inner.play()),
      seek: jest.fn((time: number) => inner.seek(time)),
      setLoop: jest.fn((loopVal: boolean) => inner.setLoop(loopVal)),
    };
    controllerRecords.push(rec);
    return rec;
  });
};

const flushFakeTimersUntil = async (
  predicate: () => boolean,
  maxSteps = 40,
) => {
  for (let i = 0; i < maxSteps; i++) {
    if (predicate()) {
      return;
    }
    await act(async () => {
      await Promise.resolve();
      jest.advanceTimersByTime(16);
      await Promise.resolve();
    });
  }
  if (!predicate()) {
    throw new Error("Condition not met while advancing fake timers");
  }
};

interface MountedExcalidraw {
  api: ExcalidrawImperativeAPI;
  instanceContainer: HTMLElement;
  getByTestId: (id: string) => HTMLElement;
}

const renderExcalidrawTree = async (options?: {
  children?: React.ReactNode;
  handleKeyboardGlobally?: boolean;
  isDark?: boolean;
  initialElements?: readonly NonDeletedExcalidrawElement[];
  langCode?: string;
}): Promise<MountedExcalidraw> => {
  let api: ExcalidrawImperativeAPI | null = null;
  const tree = (isDark: boolean) => (
    <ConfigProvider theme={createAntdThemeConfig(isDark)}>
      <Excalidraw
        ref={(value: unknown) => {
          if (value && typeof value === "object" && "updateScene" in value) {
            api = value as ExcalidrawImperativeAPI;
          }
        }}
        langCode={options?.langCode ?? "en"}
        handleKeyboardGlobally={options?.handleKeyboardGlobally ?? false}
        initialData={
          options?.initialElements
            ? { elements: options.initialElements }
            : undefined
        }
      >
        {options?.children}
      </Excalidraw>
    </ConfigProvider>
  );

  const result = render(tree(!!options?.isDark));
  await waitFor(
    () => {
      expect(api).toBeTruthy();
      expect(result.container.querySelector("canvas")).toBeTruthy();
    },
    { timeout: 10000 },
  );
  const instanceContainer = result.container.querySelector(
    ".excalidraw",
  ) as HTMLElement | null;
  expect(instanceContainer).toBeTruthy();

  if (options?.initialElements) {
    await waitFor(
      () => {
        expect(mountedSceneCount(api!)).toBe(options.initialElements!.length);
        const btn = result.getByTestId("toolbar-animate") as HTMLElement;
        expect(btn.getAttribute("aria-disabled")).toBeNull();
      },
      { timeout: 10000 },
    );
  }

  return {
    api: api!,
    instanceContainer: instanceContainer!,
    getByTestId: (id: string) => result.getByTestId(id),
  };
};

const mountedSceneCount = (api: ExcalidrawImperativeAPI): number =>
  api.getSceneElements().length;

const getToolbarAnimateButton = (
  mounted: MountedExcalidraw,
): HTMLButtonElement =>
  mounted.getByTestId("toolbar-animate") as HTMLButtonElement;

const getModalRoot = (instanceContainer: HTMLElement): HTMLElement => {
  const el = instanceContainer.querySelector(
    `.${ANIMATE_MODAL_ROOT_CLASS}`,
  ) as HTMLElement | null;
  expect(el).toBeTruthy();
  return el!;
};

const isModalOpenInDom = (instanceContainer: HTMLElement): boolean => {
  const wrap = instanceContainer.querySelector(
    `.${ANIMATE_MODAL_ROOT_CLASS} .ant-modal-wrap`,
  ) as HTMLElement | null;
  return !!wrap && wrap.style.display !== "none";
};

const waitForModalPanelOpen = async (
  instanceContainer: HTMLElement,
  expectedLabel = "10s",
) => {
  await waitFor(
    () => {
      expect(isModalOpenInDom(instanceContainer)).toBe(true);
      expect(
        instanceContainer.querySelector(
          `.${ANIMATE_MODAL_ROOT_CLASS} .ant-select-content-value`,
        )?.textContent,
      ).toBe(expectedLabel);
    },
    { timeout: 10000 },
  );
};

const waitForModalClosed = async (instanceContainer: HTMLElement) => {
  await waitFor(
    () => {
      expect(isModalOpenInDom(instanceContainer)).toBe(false);
    },
    { timeout: 10000 },
  );
  await waitFor(
    () => {
      expect(
        instanceContainer.querySelector(
          `.${ANIMATE_MODAL_ROOT_CLASS} .ant-modal-container`,
        ),
      ).toBeNull();
    },
    { timeout: 10000 },
  );
};

const openSelectDropdown = async (
  instanceContainer: HTMLElement,
): Promise<{ selectEl: HTMLElement; dropdownEl: HTMLElement }> => {
  const modalRoot = getModalRoot(instanceContainer);
  const selectEl = modalRoot.querySelector(".ant-select") as HTMLElement;
  expect(selectEl).toBeTruthy();

  const tryStep = async (fn: () => void) => {
    fn();
    try {
      await waitFor(
        () => {
          expect(selectEl.classList.contains("ant-select-open")).toBe(true);
        },
        { timeout: 600 },
      );
    } catch {
      // retry with alternative trigger target below
    }
  };

  if (!selectEl.classList.contains("ant-select-open")) {
    await tryStep(() =>
      fireEvent.mouseDown(
        (selectEl.querySelector(".ant-select-content") as HTMLElement) ||
          selectEl,
      ),
    );
  }
  if (!selectEl.classList.contains("ant-select-open")) {
    await tryStep(() => fireEvent.mouseDown(selectEl));
  }
  const inputEl = selectEl.querySelector(".ant-select-input") as HTMLElement;
  if (!selectEl.classList.contains("ant-select-open") && inputEl) {
    await tryStep(() => fireEvent.mouseDown(inputEl));
  }
  if (!selectEl.classList.contains("ant-select-open") && inputEl) {
    await tryStep(() =>
      fireEvent.keyDown(inputEl, {
        key: "ArrowDown",
        keyCode: 40,
        which: 40,
      }),
    );
  }
  expect(selectEl.classList.contains("ant-select-open")).toBe(true);

  const dropdownEl = await waitFor(
    () => {
      const el = instanceContainer.querySelector(
        `.${ANIMATE_SELECT_DROPDOWN_CLASS}`,
      ) as HTMLElement | null;
      expect(el).toBeTruthy();
      expect(el!.querySelectorAll(".ant-select-item-option")).toHaveLength(6);
      return el!;
    },
    { timeout: 10000 },
  );
  return { selectEl, dropdownEl };
};

const selectDurationByLabel = async (
  instanceContainer: HTMLElement,
  label: string,
) => {
  const { dropdownEl } = await openSelectDropdown(instanceContainer);
  const option = Array.from(
    dropdownEl.querySelectorAll(".ant-select-item-option"),
  ).find((el) => {
    const content = el.querySelector(".ant-select-item-option-content");
    return (content?.textContent || el.textContent || "").trim() === label;
  }) as HTMLElement | undefined;
  expect(option).toBeTruthy();
  fireEvent.click(option!);

  const selectEl = getModalRoot(instanceContainer).querySelector(
    ".ant-select",
  ) as HTMLElement;
  await waitFor(
    () => {
      expect(
        selectEl.querySelector(".ant-select-content-value")?.textContent,
      ).toBe(label);
    },
    { timeout: 10000 },
  );
  await waitFor(
    () => {
      expect(selectEl.classList.contains("ant-select-open")).toBe(false);
    },
    { timeout: 10000 },
  );
};

interface ProbeRecord {
  opens: boolean[];
  mounts: number;
  unmounts: number;
  cancels: number;
}

const AnimateProbe = ({
  open,
  onCancel,
  record,
}: {
  open: boolean;
  onCancel: () => void;
  record: ProbeRecord;
}) => {
  if (record.opens[record.opens.length - 1] !== open) {
    record.opens.push(open);
  }
  useEffect(() => {
    record.mounts += 1;
    return () => {
      record.unmounts += 1;
    };
  }, [record]);
  return <AnimateApp open={open} onCancel={onCancel} />;
};

const ControlledHarness = ({ record }: { record: ProbeRecord }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="harness-trigger"
        onClick={() => setOpen(true)}
      >
        open animation
      </button>
      <AnimateProbe
        open={open}
        onCancel={() => {
          record.cancels += 1;
          setOpen(false);
        }}
        record={record}
      />
    </>
  );
};

beforeEach(async () => {
  localStorage.clear();
  reseed(7);
  mockBoundingClientRect();
  await setLanguage(EN);
  mockExportToSvg.mockReset();
  mockExportToSvg.mockImplementation(async () => createFixtureSvg());
  installWaapiMocks();
});

afterEach(async () => {
  cleanup();
  jest.restoreAllMocks();
  jest.clearAllTimers();
  jest.useRealTimers();
  restoreOriginalGetBoundingClientRect();
  if (originalAnimateDescriptor) {
    Object.defineProperty(
      Element.prototype,
      "animate",
      originalAnimateDescriptor,
    );
  } else {
    delete (Element.prototype as unknown as { animate?: unknown }).animate;
  }
  if (originalGetTotalLengthDescriptor) {
    Object.defineProperty(
      Element.prototype,
      "getTotalLength",
      originalGetTotalLengthDescriptor,
    );
  } else {
    delete (Element.prototype as unknown as { getTotalLength?: unknown })
      .getTotalLength;
  }
  if (originalScrollIntoViewDescriptor) {
    Object.defineProperty(
      Element.prototype,
      "scrollIntoView",
      originalScrollIntoViewDescriptor,
    );
  } else {
    delete (Element.prototype as unknown as { scrollIntoView?: unknown })
      .scrollIntoView;
  }
  if (originalResizeObserverDescriptor) {
    Object.defineProperty(
      globalThis,
      "ResizeObserver",
      originalResizeObserverDescriptor,
    );
  } else {
    delete (globalThis as unknown as { ResizeObserver?: unknown })
      .ResizeObserver;
  }
  document
    .querySelectorAll(
      "body > .ant-modal-root, body > .ant-select-dropdown, body > .ant-message, [data-testid='decoy-excalidraw']",
    )
    .forEach((node) => node.remove());
  localStorage.clear();
  await setLanguage(EN);
});

describe("AnimateModal (antd v6 DOM, container, controlled lifecycle)", () => {
  it("mounts Modal and Select dropdown in current instance container (decoy ignored), matches antd v6 DOM and survives theme switch", async () => {
    const decoy = document.createElement("div");
    decoy.className = "excalidraw";
    decoy.setAttribute("data-testid", "decoy-excalidraw");
    document.body.prepend(decoy);
    expect(document.querySelector(".excalidraw")).toBe(decoy);

    const rect = makeRect(50, 60);
    const mounted = await renderExcalidrawTree({
      initialElements: [rect],
    });
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(1));

    const toolbarBtn = getToolbarAnimateButton(mounted);
    expect(screen.getAllByTestId("toolbar-animate")).toHaveLength(1);
    expect(toolbarBtn.getAttribute("aria-disabled")).toBeNull();
    expect(mockExportToSvg).not.toHaveBeenCalled();

    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(mounted.instanceContainer);

    const modalRoot = getModalRoot(mounted.instanceContainer);
    expect(modalRoot.classList.contains(ANIMATE_MODAL_ROOT_CLASS)).toBe(true);
    expect(modalRoot.closest(".excalidraw")).toBe(mounted.instanceContainer);
    expect(modalRoot.closest(".excalidraw")).not.toBe(decoy);
    expect(decoy.querySelector(".AnimateModalRoot")).toBeNull();

    expect(modalRoot.querySelector(".ant-select")).toBeTruthy();
    expect(modalRoot.querySelector(".ant-select-selector")).toBeNull();
    expect(
      modalRoot.querySelector(".ant-select-content-value")?.textContent,
    ).toBe("10s");
    expect(modalRoot.querySelector(".ant-modal-container")).toBeTruthy();
    expect(modalRoot.querySelector(".ant-modal-footer")).toBeNull();
    expect(modalRoot.querySelector(".ant-modal")).not.toBeNull();
    expect(
      (modalRoot.querySelector(".ant-modal") as HTMLElement).style.top,
    ).toBe("");
    expect(modalRoot.querySelector(".ant-modal-wrap")?.className).toContain(
      "ant-modal-centered",
    );

    const { selectEl, dropdownEl } = await openSelectDropdown(
      mounted.instanceContainer,
    );
    expect(selectEl.classList.contains("ant-select-open")).toBe(true);
    expect(dropdownEl.classList.contains("ant-select-dropdown")).toBe(true);
    expect(dropdownEl.classList.contains(ANIMATE_SELECT_DROPDOWN_CLASS)).toBe(
      true,
    );
    expect(dropdownEl.closest(".excalidraw")).toBe(mounted.instanceContainer);
    expect(dropdownEl.closest(".AnimateModalRoot")).toBeNull();
    expect(decoy.contains(dropdownEl)).toBe(false);
    expect(
      dropdownEl.querySelector(".ant-select-item-option-selected"),
    ).toBeTruthy();
    expect(
      dropdownEl
        .querySelector(".ant-select-item-option-selected")
        ?.textContent?.includes("10s"),
    ).toBe(true);

    const exportCallsBeforeThemeChange = mockExportToSvg.mock.calls.length;
    act(() => {
      mounted.api.updateScene({ appState: { theme: "dark" } });
    });
    await waitFor(() =>
      expect(mounted.instanceContainer.classList.contains("theme--dark")).toBe(
        true,
      ),
    );
    await waitFor(() => {
      expect(mockExportToSvg.mock.calls.length).toBeGreaterThan(
        exportCallsBeforeThemeChange,
      );
    });
    expect(
      mockExportToSvg.mock.calls[mockExportToSvg.mock.calls.length - 1][1],
    ).toMatchObject({ exportWithDarkMode: true });
    expect(selectEl.classList.contains("ant-select-open")).toBe(true);
    expect(dropdownEl.isConnected).toBe(true);
    expect(dropdownEl.closest(".excalidraw")).toBe(mounted.instanceContainer);
    expect(modalRoot.isConnected).toBe(true);
    expect(modalRoot.closest(".excalidraw")).toBe(mounted.instanceContainer);
    expect(decoy.querySelector(".animate-select-dropdown")).toBeNull();

    act(() => {
      mounted.api.updateScene({ appState: { theme: "light" } });
    });
    await waitFor(() =>
      expect(mounted.instanceContainer.classList.contains("theme--dark")).toBe(
        false,
      ),
    );
    expect(dropdownEl.isConnected).toBe(true);
    expect(dropdownEl.closest(".excalidraw")).toBe(mounted.instanceContainer);
    expect(modalRoot.closest(".excalidraw")).toBe(mounted.instanceContainer);
  });

  it("uses compact width and root class when instance container clientWidth < 640 and drops inline top", async () => {
    const rect = makeRect(50, 60);
    const mounted = await renderExcalidrawTree({
      initialElements: [rect],
    });
    let clientWidth = 600;
    Object.defineProperty(mounted.instanceContainer, "clientWidth", {
      configurable: true,
      get: () => clientWidth,
    });

    const toolbarBtn = getToolbarAnimateButton(mounted);
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(mounted.instanceContainer);

    let modalRoot = getModalRoot(mounted.instanceContainer);
    expect(
      modalRoot.classList.contains(`${ANIMATE_MODAL_ROOT_CLASS}--compact`),
    ).toBe(true);
    const modalDialog = modalRoot.querySelector(".ant-modal") as HTMLElement;
    expect(modalDialog.style.width).toBe("calc(100vw - 16px)");
    expect(modalDialog.style.top).toBe("");

    clientWidth = 1200;
    fireEvent.click(
      modalRoot.querySelector(".AnimateConfig__pause") as HTMLElement,
    );
    await waitFor(() =>
      expect(
        modalRoot.querySelector(".AnimateConfig__pause")?.textContent,
      ).toBe("Play"),
    );
    modalRoot = getModalRoot(mounted.instanceContainer);
    expect(
      modalRoot.classList.contains(`${ANIMATE_MODAL_ROOT_CLASS}--compact`),
    ).toBe(false);
    // jsdom cssstyle drops CSS min() from inline width; source contract asserts min() string
    expect(
      (modalRoot.querySelector(".ant-modal") as HTMLElement).style.top,
    ).toBe("");
  });

  it("empty canvas toolbar button is aria-disabled focusable and only shows info message on activation", async () => {
    const mounted = await renderExcalidrawTree();
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(0));
    const infoSpy = jest
      .spyOn(message, "info")
      .mockImplementation(() => (() => {}) as unknown as never);

    const toolbarBtn = getToolbarAnimateButton(mounted);
    expect(toolbarBtn.getAttribute("aria-disabled")).toBe("true");
    expect(toolbarBtn.disabled).toBe(false);
    expect(toolbarBtn.classList.contains("disabled")).toBe(false);

    act(() => {
      toolbarBtn.focus();
    });
    expect(document.activeElement).toBe(toolbarBtn);
    fireEvent.click(toolbarBtn);

    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenCalledWith(t("other.animateEmptyDisabled"));
    expect(isModalOpenInDom(mounted.instanceContainer)).toBe(false);
    expect(
      mounted.instanceContainer.querySelector(".AnimateModalRoot .ant-select"),
    ).toBeNull();
    expect(mockExportToSvg).not.toHaveBeenCalled();
    expect(toolbarBtn.getAttribute("aria-disabled")).toBe("true");
  });

  it("controlled close transitions open prop true->false while AnimateApp stays mounted, destroys preview after close and restores focus", async () => {
    const rect = makeRect(100, 100);
    const record: ProbeRecord = {
      opens: [false],
      mounts: 0,
      unmounts: 0,
      cancels: 0,
    };
    const mounted = await renderExcalidrawTree({
      initialElements: [rect],
      children: <ControlledHarness record={record} />,
    });
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(1));
    const selectedIds = { [rect.id]: true };
    act(() => {
      mounted.api.updateScene({
        appState: { selectedElementIds: selectedIds },
      });
    });
    await waitFor(() =>
      expect(mounted.api.getAppState().selectedElementIds[rect.id]).toBe(true),
    );

    expect(record.mounts).toBe(1);
    expect(record.opens).toEqual([false]);
    expect(mockExportToSvg).not.toHaveBeenCalled();

    const trigger = mounted.getByTestId("harness-trigger") as HTMLButtonElement;
    act(() => {
      trigger.focus();
    });
    fireEvent.click(trigger);
    await waitForModalPanelOpen(mounted.instanceContainer);
    await waitFor(() => expect(controllerRecords.length).toBe(1));
    expect(record.opens[record.opens.length - 1]).toBe(true);
    expect(record.mounts).toBe(1);

    const closeButton = getModalRoot(mounted.instanceContainer).querySelector(
      ".ant-modal-close",
    ) as HTMLButtonElement;
    expect(closeButton).toBeTruthy();
    fireEvent.click(closeButton);

    expect(record.cancels).toBe(1);
    expect(record.opens[record.opens.length - 1]).toBe(false);
    expect(record.unmounts).toBe(0);

    await waitForModalClosed(mounted.instanceContainer);
    expect(record.unmounts).toBe(0);
    expect(record.mounts).toBe(1);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(mounted.api.getAppState().selectedElementIds[rect.id]).toBe(true);
    expect(mounted.api.getAppState().openDialog).toBeNull();
  });

  it("AnimateButton remembers duration/loop across close-reopen, resets paused to play from 0, ignores mask click, and stays closed after external clear+re-add", async () => {
    const rect = makeRect(80, 80);
    const mounted = await renderExcalidrawTree({
      initialElements: [rect],
    });
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(1));
    act(() => {
      mounted.api.updateScene({
        appState: { selectedElementIds: { [rect.id]: true } },
      });
    });

    const toolbarBtn = getToolbarAnimateButton(mounted);
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(mounted.instanceContainer);
    await waitFor(() => expect(controllerRecords).toHaveLength(1));

    const firstController = controllerRecords[0];
    await selectDurationByLabel(mounted.instanceContainer, "30s");

    let modalRoot = getModalRoot(mounted.instanceContainer);
    const switchEl = modalRoot.querySelector(".ant-switch") as HTMLElement;
    expect(switchEl).toBeTruthy();
    fireEvent.click(switchEl);
    await waitFor(() =>
      expect(switchEl.classList.contains("ant-switch-checked")).toBe(true),
    );

    const pauseBtn = modalRoot.querySelector(
      ".AnimateConfig__pause",
    ) as HTMLElement;
    fireEvent.click(pauseBtn);
    await waitFor(() =>
      expect(
        getModalRoot(mounted.instanceContainer).querySelector(
          ".AnimateConfig__pause",
        )?.textContent,
      ).toBe("Play"),
    );

    const mask = modalRoot.querySelector(".ant-modal-mask") as HTMLElement;
    fireEvent.mouseDown(mask);
    fireEvent.mouseUp(mask);
    fireEvent.click(mask);
    expect(isModalOpenInDom(mounted.instanceContainer)).toBe(true);
    expect(
      getModalRoot(mounted.instanceContainer).querySelector(
        ".AnimateConfig__pause",
      )?.textContent,
    ).toBe("Play");

    const closeBtn = modalRoot.querySelector(".ant-modal-close") as HTMLElement;
    fireEvent.click(closeBtn);
    await waitForModalClosed(mounted.instanceContainer);
    expect(firstController.cancel).toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(toolbarBtn));

    const controllerCountBeforeReopen = controllerRecords.length;
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(mounted.instanceContainer, "30s");
    modalRoot = getModalRoot(mounted.instanceContainer);
    await waitFor(() => {
      expect(
        modalRoot.querySelector(".ant-select-content-value")?.textContent,
      ).toBe("30s");
      expect(
        modalRoot
          .querySelector(".ant-switch")
          ?.classList.contains("ant-switch-checked"),
      ).toBe(true);
      expect(
        modalRoot.querySelector(".AnimateConfig__pause")?.textContent,
      ).toBe("Pause");
    });
    await waitFor(() =>
      expect(controllerRecords.length).toBeGreaterThan(
        controllerCountBeforeReopen,
      ),
    );
    const reopenedController = controllerRecords[controllerRecords.length - 1];
    expect(reopenedController.opts).toMatchObject({
      duration: 30000,
      loop: true,
      initialPaused: false,
    });
    expect(reopenedController.svg.isConnected).toBe(true);
    expect(
      mounted.instanceContainer.querySelector(".AnimateModal__svgHost svg"),
    ).toBe(reopenedController.svg);
    expect(
      controllerRecords
        .slice(0, controllerCountBeforeReopen)
        .every((rec) => rec.cancel.mock.calls.length > 0),
    ).toBe(true);

    act(() => {
      mounted.api.updateScene({ elements: [] });
    });
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(0));
    await waitForModalClosed(mounted.instanceContainer);
    expect(toolbarBtn.getAttribute("aria-disabled")).toBe("true");
    expect(reopenedController.cancel).toHaveBeenCalled();
    const exportsAfterCloseSettled = mockExportToSvg.mock.calls.length;
    const controllersAfterCloseSettled = controllerRecords.length;

    act(() => {
      mounted.api.updateScene({ elements: [rect] });
    });
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(1));
    await waitFor(() =>
      expect(toolbarBtn.getAttribute("aria-disabled")).toBeNull(),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });
    expect(isModalOpenInDom(mounted.instanceContainer)).toBe(false);
    expect(mockExportToSvg.mock.calls.length).toBe(exportsAfterCloseSettled);
    expect(controllerRecords.length).toBe(controllersAfterCloseSettled);
  });
});

describe("AnimateModal playback controls and update granularity", () => {
  it("switches Pause/Play short labels, resumes without rebuild, replays from 0, resets pause on duration change without re-export, and toggles loop via setLoop only", async () => {
    const rect = makeRect(80, 80);
    const mounted = await renderExcalidrawTree({ initialElements: [rect] });
    await waitFor(() => expect(mounted.api.getSceneElements().length).toBe(1));

    const toolbarBtn = getToolbarAnimateButton(mounted);
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(mounted.instanceContainer);
    await waitFor(() => expect(controllerRecords).toHaveLength(1));
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);

    const getPauseBtn = () =>
      getModalRoot(mounted.instanceContainer).querySelector(
        ".AnimateConfig__pause",
      ) as HTMLButtonElement;
    const getReplayBtn = () =>
      getModalRoot(mounted.instanceContainer).querySelector(
        ".AnimateConfig__replay",
      ) as HTMLButtonElement;

    expect(getPauseBtn().textContent).toBe(t("other.animatePause"));
    expect(getPauseBtn().textContent).toBe("Pause");

    fireEvent.click(getPauseBtn());
    expect(getPauseBtn().textContent).toBe("Play");
    expect(getPauseBtn().textContent).toBe(t("other.animateResume"));
    expect(getPauseBtn().textContent).not.toBe(t("other.animatePlay"));
    expect(getPauseBtn().textContent).not.toBe("Play Animation");
    expect(controllerRecords[0].pause).toHaveBeenCalledTimes(1);
    expect(controllerRecords[0].cancel).not.toHaveBeenCalled();

    fireEvent.click(getPauseBtn());
    expect(getPauseBtn().textContent).toBe("Pause");
    expect(controllerRecords[0].play).toHaveBeenCalledTimes(1);
    expect(controllerRecords).toHaveLength(1);
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);

    fireEvent.click(getPauseBtn());
    expect(getPauseBtn().textContent).toBe("Play");
    expect(getReplayBtn().textContent).toBe(t("other.animateReplay"));

    fireEvent.click(getReplayBtn());
    await waitFor(() => expect(controllerRecords).toHaveLength(2));
    expect(getPauseBtn().textContent).toBe("Pause");
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    expect(controllerRecords[0].cancel).toHaveBeenCalled();
    expect(controllerRecords[1].opts).toMatchObject({
      duration: 10000,
      loop: false,
      initialPaused: false,
    });

    fireEvent.click(getPauseBtn());
    expect(getPauseBtn().textContent).toBe("Play");

    await selectDurationByLabel(mounted.instanceContainer, "5s");
    await waitFor(() => {
      expect(getPauseBtn().textContent).toBe("Pause");
      expect(
        getModalRoot(mounted.instanceContainer).querySelector(
          ".ant-select-content-value",
        )?.textContent,
      ).toBe("5s");
    });
    expect(controllerRecords.length).toBeGreaterThanOrEqual(3);
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    const currentBeforeLoop = controllerRecords[controllerRecords.length - 1];
    expect(currentBeforeLoop.opts).toMatchObject({
      duration: 5000,
      initialPaused: false,
    });
    expect(controllerRecords[1].cancel).toHaveBeenCalled();

    const controllerCountBeforeLoop = controllerRecords.length;
    const cancelCountBeforeLoop = currentBeforeLoop.cancel.mock.calls.length;
    const exportsBeforeLoop = mockExportToSvg.mock.calls.length;
    const switchEl = getModalRoot(mounted.instanceContainer).querySelector(
      ".ant-switch",
    ) as HTMLElement;

    fireEvent.click(switchEl);
    await waitFor(() =>
      expect(switchEl.classList.contains("ant-switch-checked")).toBe(true),
    );
    expect(currentBeforeLoop.setLoop).toHaveBeenCalledWith(true);
    expect(controllerRecords).toHaveLength(controllerCountBeforeLoop);
    expect(currentBeforeLoop.cancel.mock.calls.length).toBe(
      cancelCountBeforeLoop,
    );
    expect(mockExportToSvg.mock.calls.length).toBe(exportsBeforeLoop);

    fireEvent.click(switchEl);
    await waitFor(() =>
      expect(switchEl.classList.contains("ant-switch-checked")).toBe(false),
    );
    expect(currentBeforeLoop.setLoop).toHaveBeenLastCalledWith(false);
    expect(controllerRecords).toHaveLength(controllerCountBeforeLoop);
    expect(currentBeforeLoop.cancel.mock.calls.length).toBe(
      cancelCountBeforeLoop,
    );
    expect(mockExportToSvg.mock.calls.length).toBe(exportsBeforeLoop);
  });

  it("resumes loop from frozen remaining cycle time rather than restarting full duration or rebuilding controller", async () => {
    jest.useFakeTimers();
    jest.spyOn(performance, "now").mockImplementation(() => Date.now());

    const fakeSetTimeout = global.setTimeout;
    const fakeClearTimeout = global.clearTimeout;
    const activeLoopTimers = new Set<unknown>();
    const loopTimerDelays: number[] = [];
    jest.spyOn(global, "setTimeout").mockImplementation(((
      fn: TimerHandler,
      ms?: number,
    ) => {
      const isLoopTimer = typeof fn === "function" && fn.name === "onLoopTimer";
      if (!isLoopTimer) {
        return fakeSetTimeout(fn as TimerHandler, ms);
      }
      const holder: { handle?: unknown } = {};
      const wrapped = () => {
        if (holder.handle !== undefined) {
          activeLoopTimers.delete(holder.handle);
        }
        (fn as () => void)();
      };
      const handle = fakeSetTimeout(wrapped as TimerHandler, ms);
      holder.handle = handle;
      activeLoopTimers.add(handle);
      loopTimerDelays.push(ms || 0);
      return handle;
    }) as typeof setTimeout);
    jest.spyOn(global, "clearTimeout").mockImplementation(((
      handle?: unknown,
    ) => {
      if (handle !== undefined) {
        activeLoopTimers.delete(handle);
      }
      fakeClearTimeout(handle as Parameters<typeof fakeClearTimeout>[0]);
    }) as typeof clearTimeout);

    const rect = makeRect(80, 80);
    const mounted = await renderExcalidrawTree({ initialElements: [rect] });
    await flushFakeTimersUntil(
      () => mounted.api.getSceneElements().length === 1,
    );

    const toolbarBtn = getToolbarAnimateButton(mounted);
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await flushFakeTimersUntil(
      () =>
        controllerRecords.length === 1 &&
        !!mounted.instanceContainer.querySelector(".ant-select"),
    );

    const modalRoot = getModalRoot(mounted.instanceContainer);
    const switchEl = modalRoot.querySelector(".ant-switch") as HTMLElement;
    const pauseBtn = modalRoot.querySelector(
      ".AnimateConfig__pause",
    ) as HTMLElement;

    fireEvent.click(switchEl);
    await flushFakeTimersUntil(() =>
      switchEl.classList.contains("ant-switch-checked"),
    );
    expect(controllerRecords).toHaveLength(1);
    expect(activeLoopTimers.size).toBe(1);
    expect(loopTimerDelays.length).toBeGreaterThan(0);
    const initialLoopDelayMs = loopTimerDelays[loopTimerDelays.length - 1];
    expect(initialLoopDelayMs).toBeGreaterThan(9900);
    expect(initialLoopDelayMs).toBeLessThanOrEqual(10000);

    const waaapiAtStart = createdAnimations.length;
    expect(waaapiAtStart).toBeGreaterThan(0);

    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(activeLoopTimers.size).toBe(1);
    expect(createdAnimations.length).toBe(waaapiAtStart);

    fireEvent.click(pauseBtn);
    expect(pauseBtn.textContent).toBe("Play");
    expect(activeLoopTimers.size).toBe(0);
    const pausedWaaapiCount = createdAnimations.length;
    expect(createdAnimations.every((a) => a.pause.mock.calls.length > 0)).toBe(
      true,
    );

    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(activeLoopTimers.size).toBe(0);
    expect(createdAnimations.length).toBe(pausedWaaapiCount);

    const expectedRemainingMs = initialLoopDelayMs - 2000;
    const exportsBeforeResume = mockExportToSvg.mock.calls.length;
    fireEvent.click(pauseBtn);
    expect(pauseBtn.textContent).toBe("Pause");
    expect(controllerRecords).toHaveLength(1);
    expect(controllerRecords[0].cancel).not.toHaveBeenCalled();
    expect(controllerRecords[0].play).toHaveBeenCalledTimes(1);
    expect(mockExportToSvg.mock.calls.length).toBe(exportsBeforeResume);
    expect(activeLoopTimers.size).toBe(1);
    expect(loopTimerDelays[loopTimerDelays.length - 1]).toBeCloseTo(
      expectedRemainingMs,
      0,
    );

    act(() => {
      jest.advanceTimersByTime(expectedRemainingMs - 50);
    });
    expect(createdAnimations.length).toBe(pausedWaaapiCount);

    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(createdAnimations.length).toBeGreaterThan(pausedWaaapiCount);
    expect(activeLoopTimers.size).toBeLessThanOrEqual(1);
    expect(mockExportToSvg.mock.calls.length).toBe(exportsBeforeResume);
  });
});

describe("AnimateModal bilingual button labels", () => {
  it("zh-CN toggles 暂停/播放 and shows 重播 (en tested above toggles Pause/Play and Replay)", async () => {
    const rect = makeRect(40, 40);
    const mounted = await renderExcalidrawTree({
      initialElements: [rect],
      langCode: "zh-CN",
    });
    await waitFor(() =>
      expect(
        mounted.getByTestId("toolbar-animate").getAttribute("aria-label"),
      ).toBe("播放动画"),
    );
    const toolbarBtn = getToolbarAnimateButton(mounted);
    toolbarBtn.focus();
    fireEvent.click(toolbarBtn);
    await waitFor(() => {
      expect(isModalOpenInDom(mounted.instanceContainer)).toBe(true);
      expect(
        getModalRoot(mounted.instanceContainer).querySelector(
          ".AnimateConfig__pause",
        ),
      ).toBeTruthy();
    });

    const modalRoot = getModalRoot(mounted.instanceContainer);
    const pauseBtn = modalRoot.querySelector(
      ".AnimateConfig__pause",
    ) as HTMLButtonElement;
    const replayBtn = modalRoot.querySelector(
      ".AnimateConfig__replay",
    ) as HTMLButtonElement;
    const textOf = (el: HTMLElement) =>
      (el.textContent || "").replace(/\s+/g, "");

    expect(textOf(pauseBtn)).toBe("暂停");
    expect(textOf(replayBtn)).toBe("重播");

    fireEvent.click(pauseBtn);
    expect(textOf(pauseBtn)).toBe("播放");
    expect(textOf(pauseBtn)).not.toContain("{defaultValue}");

    fireEvent.click(pauseBtn);
    expect(textOf(pauseBtn)).toBe("暂停");
  });
});

const takeCanvasSnapshot = (api: ExcalidrawImperativeAPI) => {
  const appState = api.getAppState();
  return {
    nonDeletedCount: api.getSceneElements().length,
    allCount: api.getSceneElementsIncludingDeleted().length,
    elements: api.getSceneElementsIncludingDeleted().map((el) => ({
      id: el.id,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      angle: el.angle,
      isDeleted: el.isDeleted,
      version: el.version,
      points:
        "points" in el ? JSON.parse(JSON.stringify(el.points ?? [])) : null,
      startBinding:
        "startBinding" in el
          ? JSON.parse(JSON.stringify(el.startBinding ?? null))
          : null,
      endBinding:
        "endBinding" in el
          ? JSON.parse(JSON.stringify(el.endBinding ?? null))
          : null,
      boundElements: el.boundElements
        ? JSON.parse(JSON.stringify(el.boundElements))
        : null,
    })),
    selectedIds: Object.keys(appState.selectedElementIds)
      .filter((id) => appState.selectedElementIds[id])
      .sort(),
    activeToolType: appState.activeTool.type,
    viewModeEnabled: appState.viewModeEnabled,
    openDialog: appState.openDialog,
    isBindingEnabled: appState.isBindingEnabled,
    scrollX: appState.scrollX,
    scrollY: appState.scrollY,
    zoom: appState.zoom.value,
  };
};

const mountKeyboardScene = async () => {
  const rectA = {
    ...makeRect(100, 120, 120, 80),
  };
  const rectB = {
    ...makeRect(340, 260, 140, 90),
  };
  const baseArrow = newLinearElement({
    ...styleDefaults,
    type: "arrow",
    x: 240,
    y: 160,
    width: 100,
    height: 80,
    points: [
      [0, 0],
      [100, 80],
    ],
    startArrowhead: null,
    endArrowhead: "arrow",
  });
  const arrowId = baseArrow.id;
  const boundList = [{ id: arrowId, type: "arrow" as const }];
  rectA.boundElements = boundList;
  rectB.boundElements = boundList;
  const arrow = {
    ...baseArrow,
    startBinding: { elementId: rectA.id, focus: 0.5, gap: 4 },
    endBinding: { elementId: rectB.id, focus: 0.5, gap: 4 },
  } as NonDeletedExcalidrawElement;

  const mounted = await renderExcalidrawTree({
    handleKeyboardGlobally: true,
    children: (
      <button type="button" data-testid="outside-btn">
        outside
      </button>
    ),
  });
  act(() => {
    mounted.api.updateScene({ elements: [rectA, rectB, arrow] });
    mounted.api.updateScene({
      appState: {
        selectedElementIds: {
          [rectA.id]: true,
          [rectB.id]: true,
          [arrow.id]: true,
        },
        isBindingEnabled: true,
      },
    });
  });
  await waitFor(
    () => {
      expect(mounted.api.getSceneElements()).toHaveLength(3);
      const sel = mounted.api.getAppState().selectedElementIds;
      expect(sel[rectA.id]).toBe(true);
      expect(sel[rectB.id]).toBe(true);
      expect(sel[arrow.id]).toBe(true);
    },
    { timeout: 10000 },
  );
  return { ...mounted, rectA, rectB, arrowId };
};

const KEY_MATRIX: Array<{
  key: string;
  keyCode: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}> = [
  { key: "Delete", keyCode: 46 },
  { key: "Backspace", keyCode: 8 },
  { key: "ArrowLeft", keyCode: 37 },
  { key: "ArrowRight", keyCode: 39 },
  { key: "ArrowUp", keyCode: 38 },
  { key: "ArrowDown", keyCode: 40 },
  { key: " ", keyCode: 32 },
  { key: "5", keyCode: 53 },
  { key: "r", keyCode: 82 },
  { key: "Enter", keyCode: 13 },
  { key: "q", keyCode: 81 },
  { key: "g", keyCode: 71 },
  { key: "?", keyCode: 191, shiftKey: true },
  { key: "1", keyCode: 49 },
  { key: "0", keyCode: 48 },
  { key: "z", keyCode: 90, ctrlKey: true },
  { key: "z", keyCode: 90, metaKey: true },
  { key: "z", keyCode: 90, ctrlKey: true, shiftKey: true },
  { key: "z", keyCode: 90, metaKey: true, shiftKey: true },
  { key: "y", keyCode: 89, ctrlKey: true },
  { key: "d", keyCode: 68, ctrlKey: true },
  { key: "d", keyCode: 68, metaKey: true },
  { key: "a", keyCode: 65, ctrlKey: true },
  { key: "a", keyCode: 65, metaKey: true },
  { key: "s", keyCode: 83, ctrlKey: true },
  { key: "s", keyCode: 83, metaKey: true },
  { key: "v", keyCode: 86, ctrlKey: true },
  { key: "r", keyCode: 82, altKey: true },
];

const toKeyEventInit = (spec: typeof KEY_MATRIX[number]) => ({
  key: spec.key,
  keyCode: spec.keyCode,
  which: spec.keyCode,
  ...(spec.ctrlKey ? { ctrlKey: true } : {}),
  ...(spec.metaKey ? { metaKey: true } : {}),
  ...(spec.shiftKey ? { shiftKey: true } : {}),
  ...(spec.altKey ? { altKey: true } : {}),
});

describe("AnimateModal keyboard isolation in real Excalidraw", () => {
  it("isolates the full key matrix across modal sentinel, buttons, Switch, search input and dropdown options without blocking native propagation", async () => {
    const { api, instanceContainer } = await mountKeyboardScene();
    const toolbarBtn = instanceContainer.querySelector(
      '[data-testid="toolbar-animate"]',
    ) as HTMLButtonElement;
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(instanceContainer);

    const modalRoot = getModalRoot(instanceContainer);
    const selectInput = modalRoot.querySelector(
      ".ant-select-input",
    ) as HTMLInputElement;
    expect(selectInput).toBeTruthy();
    expect(selectInput.tagName).toBe("INPUT");
    expect(selectInput.type).toBe("search");

    const baseline = takeCanvasSnapshot(api);
    expect(baseline.selectedIds).toHaveLength(3);
    expect(baseline.activeToolType).toBe("selection");
    expect(baseline.viewModeEnabled).toBe(false);
    expect(baseline.openDialog).toBeNull();

    let windowKeydowns = 0;
    let windowKeyups = 0;
    const onWinDown = () => {
      windowKeydowns += 1;
    };
    const onWinUp = () => {
      windowKeyups += 1;
    };
    window.addEventListener("keydown", onWinDown);
    window.addEventListener("keyup", onWinUp);

    const assertCanvasUnchangedAndModalOpen = (context: string) => {
      try {
        expect(takeCanvasSnapshot(api)).toEqual(baseline);
        expect(isModalOpenInDom(instanceContainer)).toBe(true);
        expect(
          getModalRoot(instanceContainer).querySelector(".ant-select"),
        ).toBeTruthy();
      } catch (error) {
        throw new Error(
          `Keyboard isolation failed (${context}): ${(error as Error).message}`,
        );
      }
    };

    const dispatchPair = (
      target: HTMLElement,
      spec: typeof KEY_MATRIX[number],
      label: string,
      allowNativePreventDefault: boolean,
    ) => {
      const init = toKeyEventInit(spec);
      const downBefore = windowKeydowns;
      const upBefore = windowKeyups;
      try {
        const downNotPrevented = fireEvent.keyDown(target, init);
        const upNotPrevented = fireEvent.keyUp(target, init);

        expect(windowKeydowns).toBe(downBefore + 1);
        expect(windowKeyups).toBe(upBefore + 1);

        if (!allowNativePreventDefault) {
          expect(downNotPrevented).toBe(true);
          expect(upNotPrevented).toBe(true);
        }
        assertCanvasUnchangedAndModalOpen(label);
      } catch (error) {
        throw new Error(
          `Key dispatch assertion failed for ${label}: ${
            (error as Error).message
          }`,
        );
      }
    };

    try {
      const focusTargets: Array<{ label: string; resolve: () => HTMLElement }> =
        [
          {
            label: "modal-initial-focus-sentinel",
            resolve: () =>
              (modalRoot.querySelector(
                ".ant-modal div[tabindex='0']",
              ) as HTMLElement) ||
              (instanceContainer.querySelector(
                ".ant-modal-wrap",
              ) as HTMLElement),
          },
          {
            label: "pause-resume-button",
            resolve: () =>
              getModalRoot(instanceContainer).querySelector(
                ".AnimateConfig__pause",
              ) as HTMLElement,
          },
          {
            label: "replay-button",
            resolve: () =>
              getModalRoot(instanceContainer).querySelector(
                ".AnimateConfig__replay",
              ) as HTMLElement,
          },
          {
            label: "loop-switch",
            resolve: () =>
              getModalRoot(instanceContainer).querySelector(
                ".ant-switch",
              ) as HTMLElement,
          },
        ];

      for (const targetSpec of focusTargets) {
        const firstEl = targetSpec.resolve();
        expect(firstEl).toBeTruthy();
        act(() => {
          firstEl.focus();
        });
        expect(document.activeElement).toBe(firstEl);

        for (const keySpec of KEY_MATRIX) {
          const current = targetSpec.resolve();
          if (!current.isConnected) {
            throw new Error(
              `Target ${targetSpec.label} disconnected during matrix`,
            );
          }
          act(() => {
            current.focus();
          });
          expect(document.activeElement).toBe(current);
          dispatchPair(
            current,
            keySpec,
            `${targetSpec.label} key=${keySpec.key} mods=${JSON.stringify({
              ctrl: !!keySpec.ctrlKey,
              meta: !!keySpec.metaKey,
              shift: !!keySpec.shiftKey,
              alt: !!keySpec.altKey,
            })}`,
            false,
          );
        }
      }

      // Select search input: Select itself preventDefaults Enter/arrows, guard must not
      const inputEl = getModalRoot(instanceContainer).querySelector(
        ".ant-select-input",
      ) as HTMLInputElement;
      expect(inputEl.type).toBe("search");
      act(() => {
        inputEl.focus();
      });
      expect(document.activeElement).toBe(inputEl);
      for (const keySpec of KEY_MATRIX) {
        const currentInput = getModalRoot(instanceContainer).querySelector(
          ".ant-select-input",
        ) as HTMLInputElement;
        act(() => {
          currentInput.focus();
        });
        expect(document.activeElement).toBe(currentInput);
        const nativePrevented =
          keySpec.key === "Enter" ||
          keySpec.key === "ArrowUp" ||
          keySpec.key === "ArrowDown";
        dispatchPair(
          currentInput,
          keySpec,
          `select-search-input key=${keySpec.key}`,
          nativePrevented,
        );
      }

      // Dropdown portal option nodes: re-resolve live mounted options per key because
      // Enter/ArrowDown on Select can change option selection or open state natively.
      for (const keySpec of KEY_MATRIX) {
        const { dropdownEl } = await openSelectDropdown(instanceContainer);
        const options = dropdownEl.querySelectorAll(".ant-select-item-option");
        expect(options.length).toBe(6);
        const optionEl = options[
          KEY_MATRIX.indexOf(keySpec) % options.length
        ] as HTMLElement;
        expect(optionEl.isConnected).toBe(true);
        expect(optionEl.closest(".animate-select-dropdown")).toBe(dropdownEl);
        dispatchPair(
          optionEl,
          keySpec,
          `dropdown-option key=${keySpec.key}`,
          true,
        );
      }
    } finally {
      window.removeEventListener("keydown", onWinDown);
      window.removeEventListener("keyup", onWinUp);
    }
  });

  it("blocks document/body-targeted keys when focus is inside modal and keeps arrow bindings intact for dropdown arrow keys", async () => {
    const { api, instanceContainer } = await mountKeyboardScene();
    const toolbarBtn = instanceContainer.querySelector(
      '[data-testid="toolbar-animate"]',
    ) as HTMLButtonElement;
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(instanceContainer);

    const baseline = takeCanvasSnapshot(api);
    const pauseBtn = getModalRoot(instanceContainer).querySelector(
      ".AnimateConfig__pause",
    ) as HTMLButtonElement;
    act(() => {
      pauseBtn.focus();
    });
    expect(document.activeElement).toBe(pauseBtn);

    const docKeys = [
      { key: "Delete", keyCode: 46, which: 46 },
      { key: "Backspace", keyCode: 8, which: 8 },
      { key: "ArrowRight", keyCode: 39, which: 39 },
      { key: "ArrowLeft", keyCode: 37, which: 37 },
      { key: "5", keyCode: 53, which: 53 },
      { key: "r", keyCode: 82, which: 82 },
      { key: "z", keyCode: 90, which: 90, ctrlKey: true },
      { key: "s", keyCode: 83, which: 83, ctrlKey: true },
    ];
    for (const target of [document, document.body]) {
      for (const init of docKeys) {
        fireEvent.keyDown(target, init);
        fireEvent.keyUp(target, init);
        expect(takeCanvasSnapshot(api)).toEqual(baseline);
        expect(isModalOpenInDom(instanceContainer)).toBe(true);
      }
    }

    const inputEl = getModalRoot(instanceContainer).querySelector(
      ".ant-select-input",
    ) as HTMLInputElement;
    act(() => {
      inputEl.focus();
    });
    const { dropdownEl } = await openSelectDropdown(instanceContainer);
    const getActiveIndex = () =>
      Array.from(
        dropdownEl.querySelectorAll(".ant-select-item-option"),
      ).findIndex((el) =>
        el.classList.contains("ant-select-item-option-active"),
      );
    const beforeDownIndex = getActiveIndex();
    expect(beforeDownIndex).toBeGreaterThanOrEqual(0);
    expect(beforeDownIndex).toBeLessThan(5);

    const downNotPrevented = fireEvent.keyDown(inputEl, {
      key: "ArrowDown",
      keyCode: 40,
      which: 40,
    });
    fireEvent.keyUp(inputEl, {
      key: "ArrowDown",
      keyCode: 40,
      which: 40,
    });

    // Select itself preventDefaults arrow navigation and moves highlight natively
    expect(downNotPrevented).toBe(false);
    await waitFor(() => expect(getActiveIndex()).toBe(beforeDownIndex + 1));
    expect(takeCanvasSnapshot(api)).toEqual(baseline);

    fireEvent.keyDown(inputEl, {
      key: "ArrowUp",
      keyCode: 38,
      which: 38,
    });
    fireEvent.keyUp(inputEl, {
      key: "ArrowUp",
      keyCode: 38,
      which: 38,
    });
    await waitFor(() => expect(getActiveIndex()).toBe(beforeDownIndex));

    expect(takeCanvasSnapshot(api)).toEqual(baseline);
    const arrowEl = api.getSceneElements().find((el) => el.type === "arrow");
    expect(arrowEl).toBeTruthy();
    expect("startBinding" in arrowEl! && arrowEl.startBinding).toBeTruthy();
    expect("endBinding" in arrowEl! && arrowEl.endBinding).toBeTruthy();
  });

  it("layers Escape: first closes open dropdown only, second closes Modal and restores focus without changing canvas selection", async () => {
    const { api, instanceContainer } = await mountKeyboardScene();
    const toolbarBtn = instanceContainer.querySelector(
      '[data-testid="toolbar-animate"]',
    ) as HTMLButtonElement;
    act(() => {
      toolbarBtn.focus();
    });
    fireEvent.click(toolbarBtn);
    await waitForModalPanelOpen(instanceContainer);

    const baseline = takeCanvasSnapshot(api);
    expect(baseline.selectedIds).toHaveLength(3);

    const { selectEl } = await openSelectDropdown(instanceContainer);
    expect(selectEl.classList.contains("ant-select-open")).toBe(true);

    const inputEl = getModalRoot(instanceContainer).querySelector(
      ".ant-select-input",
    ) as HTMLInputElement;
    act(() => {
      inputEl.focus();
    });
    expect(document.activeElement).toBe(inputEl);

    fireEvent.keyDown(inputEl, {
      key: "Escape",
      keyCode: 27,
      which: 27,
    });
    fireEvent.keyUp(inputEl, {
      key: "Escape",
      keyCode: 27,
      which: 27,
    });

    await waitFor(
      () => {
        expect(selectEl.classList.contains("ant-select-open")).toBe(false);
      },
      { timeout: 5000 },
    );
    expect(isModalOpenInDom(instanceContainer)).toBe(true);
    expect(
      getModalRoot(instanceContainer).querySelector(".ant-modal-container"),
    ).toBeTruthy();
    expect(takeCanvasSnapshot(api)).toEqual(baseline);

    act(() => {
      inputEl.focus();
    });
    expect(document.activeElement).toBe(inputEl);
    fireEvent.keyDown(inputEl, {
      key: "Escape",
      keyCode: 27,
      which: 27,
    });
    fireEvent.keyUp(inputEl, {
      key: "Escape",
      keyCode: 27,
      which: 27,
    });

    await waitForModalClosed(instanceContainer);
    await waitFor(() => expect(document.activeElement).toBe(toolbarBtn));
    expect(takeCanvasSnapshot(api)).toEqual(baseline);
  });

  it("control: keys outside modal on an external button reach canvas hotkeys and undo history is live", async () => {
    const { api, getByTestId } = await mountKeyboardScene();
    const outsideButton = getByTestId("outside-btn") as HTMLButtonElement;
    act(() => {
      outsideButton.focus();
    });
    expect(document.activeElement).toBe(outsideButton);

    fireEvent.keyDown(outsideButton, { key: "r" });
    fireEvent.keyUp(outsideButton, { key: "r" });
    expect(api.getAppState().activeTool.type).toBe("rectangle");

    fireEvent.keyDown(outsideButton, { key: "5" });
    fireEvent.keyUp(outsideButton, { key: "5" });
    expect(api.getAppState().activeTool.type).toBe("arrow");

    const countExpectedSelected = 3;
    const selectedIds: Record<string, boolean> = {};
    for (const el of api.getSceneElements()) {
      selectedIds[el.id] = true;
    }
    act(() => {
      api.setActiveTool({ type: "selection" });
      api.updateScene({ appState: { selectedElementIds: selectedIds } });
    });
    await waitFor(() =>
      expect(
        Object.values(api.getAppState().selectedElementIds).filter(Boolean),
      ).toHaveLength(countExpectedSelected),
    );
    const countBefore = api.getSceneElements().length;
    expect(countBefore).toBe(3);

    fireEvent.keyDown(outsideButton, { key: "Delete", keyCode: 46 });
    fireEvent.keyUp(outsideButton, { key: "Delete", keyCode: 46 });
    expect(api.getSceneElements()).toHaveLength(0);

    fireEvent.keyDown(outsideButton, {
      key: "z",
      keyCode: 90,
      ctrlKey: true,
    });
    fireEvent.keyUp(outsideButton, {
      key: "z",
      keyCode: 90,
      ctrlKey: true,
    });
    await waitFor(() =>
      expect(api.getSceneElements().length).toBe(countBefore),
    );
  });
});
