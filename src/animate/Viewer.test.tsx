import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Viewer, ViewerProps } from "./Viewer";
import * as animateModule from "./animate";
import { exportToSvg } from "../scene/export";
import { getDefaultAppState } from "../appState";
import { THEME } from "../constants";
import { newElement, newImageElement } from "../element";
import type { NonDeletedExcalidrawElement } from "../element/types";
import type { AppState, BinaryFileData, BinaryFiles } from "../types";
import { setLanguage, t } from "../i18n";

const mockActionState: { files?: BinaryFiles } = { files: {} };
const mockExportToSvg = jest.fn();

jest.mock("../components/App", () => ({
  useExcalidrawActionManager: () => ({
    app: { files: mockActionState.files },
  }),
}));

jest.mock("../scene/export", () => {
  const actual = jest.requireActual("../scene/export");
  (globalThis as Record<string, unknown>).__realExportToSvg =
    actual.exportToSvg;
  return {
    ...actual,
    exportToSvg: (...args: unknown[]) => mockExportToSvg(...args),
  };
});

const originalAnimateSvg = animateModule.animateSvg;
const getRealExportToSvg = (): typeof exportToSvg =>
  (globalThis as Record<string, unknown>)
    .__realExportToSvg as typeof exportToSvg;

const SVG_NS = "http://www.w3.org/2000/svg";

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

const originalAnimateDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "animate",
);
const originalGetTotalLengthDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "getTotalLength",
);

let createdAnimations: MockAnimation[] = [];
let animateMock: jest.Mock;
let animateSpy: jest.SpyInstance;
let controllerRecords: ControllerRecord[] = [];

const createSvgFixture = (sourceTag = "fixture"): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("data-source", sourceTag);
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("width", "100");
  svg.setAttribute("height", "100");

  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("width", "100");
  bg.setAttribute("height", "100");
  bg.setAttribute("fill", "#ffffff");
  svg.appendChild(bg);

  const g1 = document.createElementNS(SVG_NS, "g");
  const p1 = document.createElementNS(SVG_NS, "path");
  p1.setAttribute("d", "M0 0L50 50");
  p1.setAttribute("stroke", "#1b1b1b");
  p1.setAttribute("fill", "none");
  g1.appendChild(p1);
  svg.appendChild(g1);

  const g2 = document.createElementNS(SVG_NS, "g");
  const p2 = document.createElementNS(SVG_NS, "path");
  p2.setAttribute("d", "M10 10L80 80");
  p2.setAttribute("stroke", "#1b1b1b");
  p2.setAttribute("fill", "none");
  g2.appendChild(p2);
  svg.appendChild(g2);

  return svg;
};

const makeAppState = (overrides: Partial<AppState> = {}): AppState => ({
  ...getDefaultAppState(),
  offsetTop: 0,
  offsetLeft: 0,
  width: 800,
  height: 600,
  ...overrides,
});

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

const makeRect = (x = 10, y = 20): NonDeletedExcalidrawElement =>
  newElement({
    ...styleDefaults,
    type: "rectangle",
    x,
    y,
    width: 120,
    height: 80,
  }) as NonDeletedExcalidrawElement;

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("Viewer (two-stage export + playback)", () => {
  beforeEach(async () => {
    await setLanguage({ code: "en", label: "English" });
    mockActionState.files = {};
    mockExportToSvg.mockReset();
    mockExportToSvg.mockImplementation(async () => createSvgFixture());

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

    animateSpy = jest
      .spyOn(animateModule, "animateSvg")
      .mockImplementation((svg, opts) => {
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
  });

  afterEach(async () => {
    cleanup();
    jest.restoreAllMocks();
    jest.clearAllTimers();
    jest.useRealTimers();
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
    await setLanguage({ code: "en", label: "English" });
  });

  const renderViewer = (props: Partial<ViewerProps> = {}) => {
    const defaultProps: ViewerProps = {
      elements: [makeRect()],
      appState: makeAppState(),
      duration: 10000,
      loop: false,
      version: 0,
      paused: false,
      ...props,
    };
    return render(<Viewer {...defaultProps} />);
  };

  const getHost = (container: HTMLElement): HTMLElement => {
    const host = container.querySelector(".AnimateModal__svgHost");
    expect(host).toBeTruthy();
    return host as HTMLElement;
  };

  it("passes exportWithDarkMode from theme (not user preference), background and non-null files by reference", async () => {
    const fileId = "file-abc";
    const files = {
      [fileId]: {
        id: fileId,
        mimeType: "image/png",
        dataURL: "data:image/png;base64,AAAA",
        created: 1,
      },
    } as unknown as BinaryFiles;
    mockActionState.files = files;

    const elements = [makeRect()];
    const appStateDark = makeAppState({
      theme: THEME.DARK,
      viewBackgroundColor: "#112233",
      exportWithDarkMode: false,
    });
    const { container, rerender } = render(
      <Viewer
        elements={elements}
        appState={appStateDark}
        duration={10000}
        loop={false}
        version={0}
        paused={false}
      />,
    );

    await waitFor(() => expect(mockExportToSvg).toHaveBeenCalledTimes(1));
    const firstCall = mockExportToSvg.mock.calls[0];
    expect(firstCall[0]).toEqual(elements);
    expect(firstCall[1]).toMatchObject({
      exportBackground: true,
      viewBackgroundColor: "#112233",
      exportWithDarkMode: true,
    });
    expect(firstCall[2]).toBe(files);
    expect(firstCall[2]).not.toBeNull();

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState({
          theme: THEME.LIGHT,
          viewBackgroundColor: "#fafafa",
          exportWithDarkMode: true,
        })}
        duration={10000}
        loop={false}
        version={0}
        paused={false}
      />,
    );
    await waitFor(() => expect(mockExportToSvg).toHaveBeenCalledTimes(2));
    const secondCall = mockExportToSvg.mock.calls[1];
    expect(secondCall[1]).toMatchObject({
      exportBackground: true,
      viewBackgroundColor: "#fafafa",
      exportWithDarkMode: false,
    });
    expect(secondCall[2]).toBe(files);
    await waitFor(() =>
      expect(getHost(container).querySelector("svg")).toBeTruthy(),
    );
  });

  it("never passes null files to exportToSvg even when actionManager has no files", async () => {
    mockActionState.files = undefined;
    renderViewer();
    await waitFor(() => expect(mockExportToSvg).toHaveBeenCalledTimes(1));
    const thirdArg = mockExportToSvg.mock.calls[0][2];
    expect(thirdArg).not.toBeNull();
    expect(typeof thirdArg).toBe("object");
    expect(thirdArg).toEqual({});
  });

  it("renders image <symbol> and <use> via real exportToSvg and dark filter in preview DOM", async () => {
    const fileId = "test-img-file-1";
    const pngDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const files = {
      [fileId]: {
        id: fileId,
        mimeType: "image/png",
        dataURL: pngDataUrl,
        created: Date.now(),
      },
    } as unknown as BinaryFiles;
    mockActionState.files = files;

    const realExport = getRealExportToSvg();
    mockExportToSvg.mockImplementation(
      (...args: Parameters<typeof exportToSvg>) => realExport(...args),
    );

    const imageElement = newImageElement({
      type: "image",
      x: 0,
      y: 0,
      width: 40,
      height: 40,
      fileId: fileId as unknown as BinaryFileData["id"],
      status: "saved",
      strokeColor: "transparent",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      locked: false,
      roundness: null,
    }) as NonDeletedExcalidrawElement;

    const { container } = renderViewer({
      elements: [imageElement],
      appState: makeAppState({
        theme: THEME.DARK,
        viewBackgroundColor: "#ffffff",
        exportWithDarkMode: false,
      }),
    });

    await waitFor(() => {
      expect(getHost(container).querySelector("use")).toBeTruthy();
    });

    const svg = getHost(container).querySelector("svg") as SVGSVGElement;
    const symbol = svg.querySelector("symbol");
    const use = svg.querySelector("use");
    expect(symbol).toBeTruthy();
    expect(symbol?.id).toBe(`image-${fileId}`);
    expect(symbol?.querySelector("image")?.getAttribute("href")).toBe(
      pngDataUrl,
    );
    expect(use?.getAttribute("href")).toBe(`#image-${fileId}`);
    expect(svg.getAttribute("filter")).toBeTruthy();
    expect(mockExportToSvg.mock.calls[0][1].exportWithDarkMode).toBe(true);
    expect(mockExportToSvg.mock.calls[0][2]).toBe(files);
    expect(animateMock.mock.calls.length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignores stale first export resolving after newer export already mounted", async () => {
    const first = deferred<SVGSVGElement>();
    const second = deferred<SVGSVGElement>();
    mockExportToSvg
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    const firstSvg = createSvgFixture("first");
    const secondSvg = createSvgFixture("second");
    const elements = [makeRect(10, 10)];

    const { container, rerender } = renderViewer({
      elements,
      appState: makeAppState({ viewBackgroundColor: "#ffffff" }),
    });
    await waitFor(() => expect(mockExportToSvg).toHaveBeenCalledTimes(1));

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState({ viewBackgroundColor: "#eeeeee" })}
        duration={10000}
        loop={false}
        version={0}
        paused={false}
      />,
    );
    await waitFor(() => expect(mockExportToSvg).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve(secondSvg);
      await second.promise;
    });
    await waitFor(() =>
      expect(container.querySelector('svg[data-source="second"]')).toBeTruthy(),
    );
    expect(firstSvg.isConnected).toBe(false);

    const animateCallsAfterSecond = animateMock.mock.calls.length;
    expect(animateCallsAfterSecond).toBeGreaterThan(0);
    expect(controllerRecords).toHaveLength(1);

    await act(async () => {
      first.resolve(firstSvg);
      await first.promise;
      await Promise.resolve();
    });

    expect(container.querySelector('svg[data-source="first"]')).toBeNull();
    expect(
      container.querySelectorAll(".AnimateModal__svgHost svg"),
    ).toHaveLength(1);
    expect(
      getHost(container).querySelector("svg")?.getAttribute("data-source"),
    ).toBe("second");
    expect(animateMock.mock.calls.length).toBe(animateCallsAfterSecond);
    expect(controllerRecords).toHaveLength(1);
  });

  it("does not mount a late export result after unmount", async () => {
    const pending = deferred<SVGSVGElement>();
    mockExportToSvg.mockImplementationOnce(() => pending.promise);
    const lateSvg = createSvgFixture("late");

    const { unmount } = renderViewer();
    await waitFor(() => expect(mockExportToSvg).toHaveBeenCalledTimes(1));
    unmount();

    await act(async () => {
      pending.resolve(lateSvg);
      await pending.promise;
      await Promise.resolve();
    });
    expect(lateSvg.isConnected).toBe(false);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it("cancels active controller and clears loop timers on unmount during loop playback", async () => {
    jest.useFakeTimers();
    jest.spyOn(performance, "now").mockImplementation(() => Date.now());

    const { unmount } = renderViewer({ loop: true, duration: 10000 });
    await flushMicrotasks();
    expect(controllerRecords).toHaveLength(1);
    expect(animateMock.mock.calls.length).toBeGreaterThan(0);
    expect(jest.getTimerCount()).toBe(1);

    const animateCallsBefore = animateMock.mock.calls.length;
    const waaapiCountBefore = createdAnimations.length;

    unmount();

    expect(controllerRecords[0].cancel).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    expect(createdAnimations.every((a) => a.cancel.mock.calls.length > 0)).toBe(
      true,
    );

    act(() => {
      jest.advanceTimersByTime(60000);
    });
    expect(animateMock.mock.calls.length).toBe(animateCallsBefore);
    expect(createdAnimations.length).toBe(waaapiCountBefore);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("changing only duration rebuilds timeline without re-export and uses latest paused when both change", async () => {
    const elements = [makeRect()];
    const { rerender } = renderViewer({
      elements,
      duration: 10000,
      paused: false,
    });
    await waitFor(() => expect(controllerRecords).toHaveLength(1));
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    const initialWaaapiCount = createdAnimations.length;
    expect(initialWaaapiCount).toBeGreaterThan(0);

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState()}
        duration={5000}
        loop={false}
        version={0}
        paused={false}
      />,
    );

    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    expect(controllerRecords).toHaveLength(2);
    expect(controllerRecords[0].cancel).toHaveBeenCalledTimes(1);
    expect(controllerRecords[1].cancel).not.toHaveBeenCalled();
    expect(controllerRecords[1].opts).toMatchObject({
      duration: 5000,
      loop: false,
      initialPaused: false,
    });
    expect(createdAnimations.length).toBeGreaterThan(initialWaaapiCount);
    const newGenAnims = createdAnimations.slice(initialWaaapiCount);
    expect(newGenAnims.length).toBeGreaterThan(0);
    expect(newGenAnims.some((a) => (a.timing.delay || 0) === 0)).toBe(true);
    const newGenEnds = newGenAnims.map(
      (a) => (a.timing.delay || 0) + (a.timing.duration || 0),
    );
    expect(Math.max(...newGenEnds)).toBeCloseTo(5000, 5);

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState()}
        duration={5000}
        loop={false}
        version={0}
        paused={true}
      />,
    );
    expect(controllerRecords).toHaveLength(2);
    expect(controllerRecords[1].pause).toHaveBeenCalledTimes(1);
    expect(newGenAnims.every((a) => a.pause.mock.calls.length > 0)).toBe(true);
    expect(newGenAnims.every((a) => a.playState === "paused")).toBe(true);

    const countBeforeThirdGen = createdAnimations.length;
    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState()}
        duration={15000}
        loop={false}
        version={0}
        paused={false}
      />,
    );
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    expect(controllerRecords).toHaveLength(3);
    expect(controllerRecords[2].opts).toMatchObject({
      duration: 15000,
      initialPaused: false,
    });
    const thirdGenAnims = createdAnimations.slice(countBeforeThirdGen);
    expect(thirdGenAnims.length).toBeGreaterThan(0);
    expect(thirdGenAnims.every((a) => a.playState === "running")).toBe(true);
  });

  it("changing only loop calls setLoop on current controller without rebuilding or re-exporting", async () => {
    const elements = [makeRect()];
    const { rerender } = renderViewer({ elements, loop: false });
    await waitFor(() => expect(controllerRecords).toHaveLength(1));
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    const waaapiCount = createdAnimations.length;
    expect(waaapiCount).toBeGreaterThan(0);

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState()}
        duration={10000}
        loop={true}
        version={0}
        paused={false}
      />,
    );
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    expect(controllerRecords).toHaveLength(1);
    expect(controllerRecords[0].setLoop).toHaveBeenCalledWith(true);
    expect(controllerRecords[0].cancel).not.toHaveBeenCalled();
    expect(createdAnimations.length).toBe(waaapiCount);
    expect(createdAnimations.some((a) => a.cancel.mock.calls.length > 0)).toBe(
      false,
    );

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState()}
        duration={10000}
        loop={false}
        version={0}
        paused={false}
      />,
    );
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    expect(controllerRecords).toHaveLength(1);
    expect(controllerRecords[0].setLoop).toHaveBeenLastCalledWith(false);
    expect(createdAnimations.length).toBe(waaapiCount);
    expect(createdAnimations.some((a) => a.cancel.mock.calls.length > 0)).toBe(
      false,
    );
  });

  it("version increment rebuilds from 0 on cached sourceSvg without re-export", async () => {
    const elements = [makeRect()];
    const { rerender } = renderViewer({ elements, version: 0, duration: 8000 });
    await waitFor(() => expect(controllerRecords).toHaveLength(1));

    rerender(
      <Viewer
        elements={elements}
        appState={makeAppState()}
        duration={8000}
        loop={false}
        version={1}
        paused={false}
      />,
    );
    expect(mockExportToSvg).toHaveBeenCalledTimes(1);
    expect(controllerRecords).toHaveLength(2);
    expect(controllerRecords[0].cancel).toHaveBeenCalledTimes(1);
    expect(controllerRecords[1].opts.duration).toBe(8000);
  });

  it("sets live svg sizing, backgroundColor and preserveAspectRatio without mutating source or objectFit", async () => {
    const fixture = createSvgFixture();
    mockExportToSvg.mockResolvedValueOnce(fixture);
    const { container } = renderViewer({
      appState: makeAppState({
        theme: THEME.DARK,
        viewBackgroundColor: "rgb(18, 18, 18)",
      }),
    });

    await waitFor(() =>
      expect(getHost(container).querySelector("svg")).toBeTruthy(),
    );
    const svg = getHost(container).querySelector("svg") as SVGSVGElement;
    expect(svg).not.toBe(fixture);
    expect(svg.style.width).toBe("100%");
    expect(svg.style.height).toBe("100%");
    expect(svg.style.maxWidth).toBe("100%");
    expect(svg.style.backgroundColor).toBe("rgb(18, 18, 18)");
    expect(svg.style.objectFit).toBe("");
    expect(svg.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    expect(fixture.isConnected).toBe(false);
    expect(fixture.style.width).toBe("");
    expect(fixture.getAttribute("preserveAspectRatio")).toBeNull();
  });

  it("renders full unhidden static SVG when Element.prototype.animate is unsupported", async () => {
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const fixture = createSvgFixture("no-waapi");
    mockExportToSvg.mockResolvedValueOnce(fixture);

    const { container } = renderViewer({ loop: true });

    await waitFor(() =>
      expect(
        getHost(container).querySelector('svg[data-source="no-waapi"]'),
      ).toBeTruthy(),
    );
    const svg = getHost(container).querySelector("svg") as SVGSVGElement;
    expect(svg.querySelectorAll("path").length).toBe(2);
    svg.querySelectorAll("*").forEach((el) => {
      expect((el as HTMLElement).style.opacity).not.toBe("0");
      expect((el as HTMLElement).style.strokeDasharray).not.toBe("100");
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(controllerRecords).toHaveLength(1);
  });

  it("falls back to complete static SVG when animation build throws midway", async () => {
    const consoleErrorSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const twoCallsFixture = document.createElementNS(
      SVG_NS,
      "svg",
    ) as SVGSVGElement;
    twoCallsFixture.innerHTML =
      '<g><path d="M0 0L10 10" stroke="#000" fill="#ff0000"/></g>';
    mockExportToSvg.mockResolvedValueOnce(twoCallsFixture);

    let waapiCalls = 0;
    const partialAnimations: MockAnimation[] = [];
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      writable: true,
      value: jest.fn(function (
        this: Element,
        keyframes: unknown,
        timing: unknown,
      ) {
        waapiCalls += 1;
        if (waapiCalls === 2) {
          throw new Error("mid-build WAAPI failure");
        }
        const anim: MockAnimation = {
          target: this,
          keyframes,
          timing: timing as MockAnimation["timing"],
          currentTime: 0,
          playState: "running",
          play: jest.fn(),
          pause: jest.fn(),
          cancel: jest.fn(),
        };
        partialAnimations.push(anim);
        return anim;
      }),
    });

    const { container } = renderViewer({ loop: true });

    await waitFor(() =>
      expect(getHost(container).querySelector("svg")).toBeTruthy(),
    );
    const path = getHost(container).querySelector("path") as SVGPathElement;
    expect(path).toBeTruthy();
    expect(path.style.fillOpacity).not.toBe("0");
    expect(path.style.opacity).not.toBe("0");
    expect(path.style.strokeDasharray).not.toBe("100");
    expect(waapiCalls).toBe(2);
    expect(partialAnimations).toHaveLength(1);
    expect(partialAnimations[0].cancel).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("shows localized alert and retry button after export failure and recovers on retry", async () => {
    const consoleErrorSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const recoveredSvg = createSvgFixture("recovered");
    mockExportToSvg
      .mockRejectedValueOnce(new Error("export failed"))
      .mockResolvedValueOnce(recoveredSvg);

    const { container } = renderViewer();

    const alertEl = await screen.findByRole("alert");
    expect(alertEl.textContent).toContain(t("other.animateError"));
    expect(alertEl.textContent).not.toContain("{defaultValue}");
    expect(getHost(container).querySelector("svg")).toBeNull();

    const retryButton = screen.getByRole("button", {
      name: t("other.animateRetry"),
    });
    expect(retryButton).toBeTruthy();
    expect(retryButton.textContent).toBe("Retry");

    fireEvent.click(retryButton);

    await waitFor(() =>
      expect(
        getHost(container).querySelector('svg[data-source="recovered"]'),
      ).toBeTruthy(),
    );
    expect(mockExportToSvg).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(animateMock.mock.calls.length).toBeGreaterThan(0);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("renders localized error text in zh-CN without hardcoded English", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await setLanguage({ code: "zh-CN", label: "简体中文" });
    mockExportToSvg.mockRejectedValueOnce(new Error("boom"));

    renderViewer();

    const alertEl = await screen.findByRole("alert");
    expect(alertEl.textContent).toContain("动画预览渲染失败，请重试。");
    const retryBtn = alertEl.querySelector("button") as HTMLButtonElement;
    expect(retryBtn).toBeTruthy();
    expect(retryBtn.textContent?.replace(/\s+/g, "")).toBe(
      t("other.animateRetry"),
    );
    expect(retryBtn.textContent?.replace(/\s+/g, "")).toBe("重试");
    expect(alertEl.textContent).not.toContain("export");
  });
});
