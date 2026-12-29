import type { NonDeletedExcalidrawElement } from "../element/types";
import { exportToSvg } from "../scene/export";
import { rectangleFixture } from "../tests/fixtures/elementFixture";
import {
  AnimateSvgController,
  animateSvg,
  computeTimeline,
  normalizeAnimationDuration,
} from "./animate";

interface MockAnimation {
  target: Element;
  keyframes: any;
  timing: any;
  currentTime: number;
  playState: string;
  play: jest.Mock;
  pause: jest.Mock;
  cancel: jest.Mock;
}

const SVG_NS = "http://www.w3.org/2000/svg";

const createSvg = (inner: string): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.innerHTML = inner;
  return svg as SVGSVGElement;
};

const byId = (root: ParentNode, id: string): SVGElement => {
  const el = root.querySelector(`#${id}`);
  if (!el) {
    throw new Error(`Element #${id} not found`);
  }
  return el as SVGElement;
};

const createMockAnimation = (
  target: Element,
  keyframes: unknown,
  timing: unknown,
): MockAnimation => {
  const anim: MockAnimation = {
    target,
    keyframes,
    timing,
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
  return anim;
};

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
let getTotalLengthMock: jest.Mock;

describe("computeTimeline and normalizeAnimationDuration", () => {
  it("normalizes duration to finite positive value or 10000", () => {
    expect(normalizeAnimationDuration(5000)).toBe(5000);
    expect(normalizeAnimationDuration(123.4)).toBe(123.4);
    expect(normalizeAnimationDuration(0)).toBe(10000);
    expect(normalizeAnimationDuration(-5)).toBe(10000);
    expect(normalizeAnimationDuration(NaN)).toBe(10000);
    expect(normalizeAnimationDuration(Infinity)).toBe(10000);
    expect(normalizeAnimationDuration(-Infinity)).toBe(10000);
  });

  it("allocates 10 equal metrics across exactly 5000ms", () => {
    const timeline = computeTimeline(new Array(10).fill(100), 5000);
    expect(timeline.totalDuration).toBe(5000);
    expect(timeline.delays).toHaveLength(10);
    expect(timeline.durations).toHaveLength(10);
    expect(timeline.delays[0]).toBe(0);
    for (let i = 0; i < 10; i++) {
      expect(timeline.durations[i]).toBeCloseTo(500, 6);
      expect(timeline.delays[i]).toBeCloseTo(i * 500, 6);
    }
    expect(
      Math.abs(timeline.delays[9] + timeline.durations[9] - 5000),
    ).toBeLessThan(1e-6);
  });

  it("allocates 200 equal metrics without min-100ms inflation", () => {
    const timeline = computeTimeline(new Array(200).fill(100), 5000);
    expect(timeline.totalDuration).toBe(5000);
    expect(timeline.durations[0]).toBeCloseTo(25, 6);
    expect(timeline.durations[0]).toBeLessThan(100);
    expect(timeline.delays[199]).toBeCloseTo(4975, 6);
    expect(
      Math.abs(timeline.delays[199] + timeline.durations[199] - 5000),
    ).toBeLessThan(1e-6);
  });

  it("handles empty metrics, metric floor 50, non-finite metrics and invalid duration", () => {
    expect(computeTimeline([], 5000)).toEqual({
      delays: [],
      durations: [],
      totalDuration: 5000,
    });
    expect(computeTimeline([], 0)).toEqual({
      delays: [],
      durations: [],
      totalDuration: 10000,
    });
    const cleaned = computeTimeline([NaN, 0, -10, 50, 50], 500);
    expect(cleaned.durations).toHaveLength(5);
    cleaned.durations.forEach((d) => expect(d).toBeCloseTo(100, 6));
    cleaned.delays.forEach((start, i) => expect(start).toBeCloseTo(i * 100, 6));
    expect(cleaned.delays[4] + cleaned.durations[4]).toBeCloseTo(500, 6);

    const invalidDuration = computeTimeline([100, 100], -20);
    expect(invalidDuration.totalDuration).toBe(10000);
    expect(invalidDuration.durations[0]).toBeCloseTo(5000, 6);
    expect(invalidDuration.durations[1]).toBeCloseTo(5000, 6);
  });
});

describe("animateSvg", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(performance, "now").mockImplementation(() => Date.now());

    createdAnimations = [];
    animateMock = jest.fn(function (
      this: Element,
      keyframes: any,
      timing: any,
    ) {
      const anim = createMockAnimation(this, keyframes, timing);
      createdAnimations.push(anim);
      return anim;
    });
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      writable: true,
      value: animateMock,
    });

    getTotalLengthMock = jest.fn(function (this: Element) {
      if (this.getAttribute("data-throw") === "1") {
        throw new Error("getTotalLength failed");
      }
      const raw = this.getAttribute("data-len");
      return raw !== null ? Number(raw) : 100;
    });
    Object.defineProperty(Element.prototype, "getTotalLength", {
      configurable: true,
      writable: true,
      value: getTotalLengthMock,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllTimers();
    if (originalAnimateDescriptor) {
      Object.defineProperty(
        Element.prototype,
        "animate",
        originalAnimateDescriptor,
      );
    } else {
      delete (Element.prototype as any).animate;
    }
    if (originalGetTotalLengthDescriptor) {
      Object.defineProperty(
        Element.prototype,
        "getTotalLength",
        originalGetTotalLengthDescriptor,
      );
    } else {
      delete (Element.prototype as any).getTotalLength;
    }
    jest.useRealTimers();
  });

  it("builds a timeline whose last item animations end at D for 10 and 200 items", () => {
    const tenItems = Array.from(
      { length: 10 },
      (_, i) =>
        `<g id="g${i}"><path data-len="100" stroke="#000" fill="none" d="M0 0L1 1"/></g>`,
    ).join("");
    const svg10 = createSvg(tenItems);
    const controller10 = animateSvg(svg10, {
      duration: 5000,
      loop: false,
    });
    expect(animateMock).toHaveBeenCalledTimes(10);
    createdAnimations.forEach((anim) => {
      expect(anim.timing.duration).toBeCloseTo(500, 6);
    });
    const last10 = createdAnimations[9];
    expect(last10.timing.delay + last10.timing.duration).toBeCloseTo(5000, 3);
    controller10.cancel();

    createdAnimations = [];
    animateMock.mockClear();
    const twoHundredTexts = Array.from(
      { length: 200 },
      (_, i) => `<text id="t${i}">t</text>`,
    ).join("");
    const svg200 = createSvg(twoHundredTexts);
    const controller200 = animateSvg(svg200, {
      duration: 5000,
      loop: false,
    });
    expect(animateMock).toHaveBeenCalledTimes(200);
    createdAnimations.forEach((anim) => {
      expect(anim.timing.duration).toBeCloseTo(25, 6);
    });
    const last200 = createdAnimations[199];
    expect(last200.timing.delay + last200.timing.duration).toBeCloseTo(5000, 3);
    controller200.cancel();
  });

  it("excludes non-drawable nodes and masks from slots, styles and path metrics", () => {
    const svg = createSvg(`
      <rect id="bg" width="100" height="100" fill="#fff"/>
      <g id="g1"><path id="p1" data-len="200" stroke="#111" fill="none" d="M0 0L1 1"/></g>
      <g id="g2"><path id="p2" data-len="300" stroke="#111" fill="none" d="M0 0L2 2"/></g>
      <mask id="empty-mask"></mask>
      <g id="arrow-g" mask="url(#arrow-mask)"><path id="arrow-p" data-len="150" stroke="#111" fill="none" d="M0 0L3 0"/></g>
      <mask id="arrow-mask"><path id="mask-p" data-len="9999" d="M0 0L50 50"/><rect width="10" height="10"/></mask>
      <symbol id="sym"><path id="sym-p" data-len="8888" stroke="#000"/></symbol>
      <defs id="defs"><path id="defs-p" data-len="7777" stroke="#000"/></defs>
      <style id="st">.x { fill: red; }</style>
      <title id="title">title</title>
      <desc id="desc">desc</desc>
      <metadata id="meta">meta</metadata>
      <g id="air-g"><rect id="air-rect" width="5" height="5"/><mask><path id="air-mask-p" d="M0 0L9 9"/></mask></g>
    `);
    const maskPath = byId(svg, "mask-p") as SVGPathElement;
    const maskLengthSpy = jest.fn(() => 9999);
    (maskPath as any).getTotalLength = maskLengthSpy;

    const nonDrawableIds = [
      "bg",
      "empty-mask",
      "arrow-mask",
      "mask-p",
      "sym",
      "sym-p",
      "defs",
      "st",
      "title",
      "desc",
      "meta",
      "air-g",
      "air-rect",
      "air-mask-p",
    ];
    const nonDrawableEls = nonDrawableIds.map((id) => byId(svg, id));

    const controller = animateSvg(svg, { duration: 5000, loop: false });

    expect(animateMock).toHaveBeenCalledTimes(3);
    expect(createdAnimations.map((a) => a.target.id)).toEqual([
      "p1",
      "p2",
      "arrow-p",
    ]);
    nonDrawableEls.forEach((el) => {
      expect(el.getAttribute("style")).toBeNull();
      expect(createdAnimations.some((a) => a.target === el)).toBe(false);
    });
    nonDrawableIds.forEach((id) => {
      const pathInExcluded = byId(svg, id).querySelectorAll("path");
      pathInExcluded.forEach((p) => {
        expect(p.getAttribute("style")).toBeNull();
        expect(createdAnimations.some((a) => a.target === p)).toBe(false);
      });
    });

    expect(maskLengthSpy).not.toHaveBeenCalled();
    expect(getTotalLengthMock).toHaveBeenCalledTimes(3);
    const arrowP = byId(svg, "arrow-p") as SVGPathElement;
    expect(arrowP.style.strokeDasharray).toBe("150");
    expect(createdAnimations[2].keyframes[0].strokeDashoffset).toBe("150");
    expect(byId(svg, "arrow-g").getAttribute("mask")).toBe("url(#arrow-mask)");
    expect(byId(svg, "arrow-g").getAttribute("style")).toBeNull();
    expect(byId(svg, "g1").getAttribute("style")).toBeNull();

    controller.cancel();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("also animates a top-level drawable path itself while excluding nested masked paths", () => {
    const svg = createSvg(`
      <path id="top-path" data-len="120" stroke="#000" fill="none" d="M0 0L5 5"/>
      <g id="wrapped"><g><path id="inner" data-len="80" stroke="#000" fill="none" d="M0 0L4 4"/></g><mask><path id="in-mask" data-len="500" d="M0 0L50 0"/></mask></g>
    `);
    animateMock.mockClear();
    const controller = animateSvg(svg, { duration: 1000, loop: false });
    expect(animateMock).toHaveBeenCalledTimes(2);
    expect(createdAnimations.map((a) => a.target.id)).toEqual([
      "top-path",
      "inner",
    ]);
    expect(byId(svg, "in-mask").getAttribute("style")).toBeNull();
    controller.cancel();
  });

  it("tolerates getTotalLength throw/NaN/Infinity with min-50 metric floor and reads each path length once per build", () => {
    const svg = createSvg(`
      <g id="g0"><path id="p-throw" data-throw="1" stroke="#000" fill="none"/></g>
      <g id="g1"><path id="p-nan" data-len="NaN" stroke="#000" fill="none"/></g>
      <g id="g2"><path id="p-inf" data-len="Infinity" stroke="#000" fill="none"/></g>
      <g id="g3"><path id="p-zero" data-len="0" stroke="#000" fill="none"/><path id="p-norm" data-len="250" stroke="#000" fill="none"/></g>
      <g id="g4"><text>ok</text></g>
    `);

    const controller = animateSvg(svg, { duration: 1000, loop: true });

    expect(animateMock).toHaveBeenCalledTimes(6);
    expect(createdAnimations.map((a) => a.timing.delay)).toEqual([
      0, 100, 200, 300, 300, 800,
    ]);
    expect(createdAnimations.map((a) => a.timing.duration)).toEqual([
      100, 100, 100, 500, 500, 200,
    ]);
    const lastAnim = createdAnimations[5];
    expect(lastAnim.timing.delay + lastAnim.timing.duration).toBeCloseTo(
      1000,
      6,
    );
    expect((byId(svg, "p-throw") as SVGPathElement).style.strokeDasharray).toBe(
      "0",
    );
    expect((byId(svg, "p-nan") as SVGPathElement).style.strokeDasharray).toBe(
      "0",
    );
    expect((byId(svg, "p-inf") as SVGPathElement).style.strokeDasharray).toBe(
      "0",
    );
    expect((byId(svg, "p-norm") as SVGPathElement).style.strokeDasharray).toBe(
      "250",
    );

    expect(getTotalLengthMock).toHaveBeenCalledTimes(5);
    const calledTargets = getTotalLengthMock.mock.instances;
    expect(new Set(calledTargets).size).toBe(5);

    jest.advanceTimersByTime(1000);
    expect(animateMock.mock.calls.length).toBeGreaterThan(6);
    expect(getTotalLengthMock).toHaveBeenCalledTimes(10);

    controller.cancel();
  });

  it("keeps dashed stroke-dasharray untouched and fades opacity to base opacity", () => {
    const svg = createSvg(`
      <g>
        <path id="dash-p" data-len="200" stroke="#000" stroke-dasharray="8 8" fill="#abc" style="stroke-linecap: round"/>
        <path id="dash-inline" data-len="300" stroke="#000" fill="none" style="stroke-dasharray: 8 8; opacity: 0.7"/>
      </g>
    `);
    const path = byId(svg, "dash-p") as SVGPathElement;
    const inlinePath = byId(svg, "dash-inline") as SVGPathElement;
    const inlineOriginalStyle = inlinePath.getAttribute("style");

    const controller = animateSvg(svg, { duration: 1000, loop: true });

    expect(animateMock).toHaveBeenCalledTimes(2);
    const anim = createdAnimations[0];
    expect(anim.keyframes).toEqual([{ opacity: "0" }, { opacity: "1" }]);
    expect(anim.keyframes[0]).not.toHaveProperty("strokeDashoffset");
    expect(createdAnimations[1].keyframes).toEqual([
      { opacity: "0" },
      { opacity: "0.7" },
    ]);
    expect(path.getAttribute("stroke-dasharray")).toBe("8 8");
    expect(path.style.strokeDasharray).toBe("");
    expect(path.style.strokeDasharray).not.toBe("200");
    expect(path.style.strokeDashoffset).toBe("");
    expect(inlinePath.style.strokeDasharray).toContain("8 8");
    expect(inlinePath.style.strokeDasharray).not.toContain("300");

    jest.advanceTimersByTime(1500);
    expect(animateMock.mock.calls.length).toBeGreaterThan(2);
    expect(path.getAttribute("stroke-dasharray")).toBe("8 8");
    expect(path.style.strokeDasharray).toBe("");
    expect(inlinePath.style.strokeDasharray).toContain("8 8");

    controller.cancel();
    expect(path.getAttribute("stroke-dasharray")).toBe("8 8");
    expect(path.style.strokeDasharray).toBe("");
    expect(path.getAttribute("style")).toBe("stroke-linecap: round");
    expect(inlinePath.getAttribute("style")).toBe(inlineOriginalStyle);
    expect(inlinePath.style.strokeDasharray).toContain("8 8");
    expect(jest.getTimerCount()).toBe(0);
  });

  it("fades pure-fill paths without dash animations and preserves base fill and element opacities", () => {
    const pureFillSvg = createSvg(`
      <g><path id="fill-p" data-len="100" stroke="none" fill="#f00" fill-opacity="0.5"/></g>
    `);
    const pureFillController = animateSvg(pureFillSvg, {
      duration: 1000,
      loop: false,
    });
    expect(animateMock).toHaveBeenCalledTimes(1);
    const pureFillAnim = createdAnimations[0];
    expect(pureFillAnim.keyframes).toEqual([
      { fillOpacity: "0" },
      { fillOpacity: "0.5" },
    ]);
    expect(pureFillAnim.keyframes[0]).not.toHaveProperty("strokeDashoffset");
    const pureFillPath = byId(pureFillSvg, "fill-p") as SVGPathElement;
    expect(pureFillPath.style.strokeDasharray).toBe("");
    expect(pureFillPath.style.strokeDashoffset).toBe("");
    pureFillController.cancel();
    expect(pureFillPath.getAttribute("style")).toBeNull();
    expect(pureFillPath.getAttribute("fill-opacity")).toBe("0.5");

    animateMock.mockClear();
    createdAnimations = [];
    const mixedSvg = createSvg(`
      <g><path id="sf-p" data-len="200" stroke="#000" fill="#0f0" style="fill-opacity: 0.5"/></g>
      <g id="text-g" opacity="0.4"><text>label</text></g>
      <text id="direct-text" opacity="0.4">direct</text>
      <g id="use-g"><use href="#icon"/></g>
      <symbol id="icon"><rect width="5" height="5"/></symbol>
    `);
    const mixedController = animateSvg(mixedSvg, {
      duration: 1000,
      loop: false,
    });
    expect(animateMock).toHaveBeenCalledTimes(5);

    const strokeAnims = createdAnimations.filter(
      (a) => a.keyframes[0].strokeDashoffset !== undefined,
    );
    const fillAnims = createdAnimations.filter(
      (a) => a.keyframes[0].fillOpacity !== undefined,
    );
    const opacityAnims = createdAnimations.filter(
      (a) => a.keyframes[0].opacity !== undefined,
    );
    expect(strokeAnims).toHaveLength(1);
    expect(fillAnims).toHaveLength(1);
    expect(opacityAnims).toHaveLength(3);
    expect(strokeAnims[0].timing.duration).toBeCloseTo(400, 6);
    const d0 = strokeAnims[0].timing.duration;
    expect(fillAnims[0].keyframes[1].fillOpacity).toBe("0.5");
    expect(fillAnims[0].timing.delay).toBeCloseTo(
      strokeAnims[0].timing.delay + d0 * 0.7,
      6,
    );
    expect(fillAnims[0].timing.duration).toBeCloseTo(d0 * 0.3, 6);
    expect(
      fillAnims[0].timing.delay + fillAnims[0].timing.duration,
    ).toBeCloseTo(strokeAnims[0].timing.delay + d0, 6);
    expect(opacityAnims.map((a) => a.keyframes[1].opacity)).toEqual([
      "0.4",
      "0.4",
      "1",
    ]);
    expect(opacityAnims[0].target.id).toBe("text-g");
    expect(opacityAnims[1].target.id).toBe("direct-text");
    expect(opacityAnims[2].target.id).toBe("use-g");
    expect(byId(mixedSvg, "icon").getAttribute("style")).toBeNull();

    mixedController.cancel();
    expect(byId(mixedSvg, "text-g").getAttribute("opacity")).toBe("0.4");
    expect(byId(mixedSvg, "text-g").getAttribute("style")).toBeNull();
  });

  it("loops exactly on duration 5000ms with no extra 1000ms tail", () => {
    const svg = createSvg(`
      <g><path id="p" data-len="100" stroke="#000" fill="none"/></g>
    `);
    const controller = animateSvg(svg, { duration: 5000, loop: true });

    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);
    expect(createdAnimations[0].timing.duration).toBe(5000);
    expect(createdAnimations[0].timing.delay).toBe(0);

    jest.advanceTimersByTime(4999);
    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(createdAnimations[0].cancel).toHaveBeenCalledTimes(0);

    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(2);
    expect(createdAnimations[0].cancel).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);

    controller.cancel();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("only operates on current generation across >=3 cycles and after 50 cycles", () => {
    const svg = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/><path data-len="150" stroke="#000" fill="none"/></g>
    `);
    const duration = 5000;
    const genSize = 2;
    const controller = animateSvg(svg, { duration, loop: true });
    expect(animateMock).toHaveBeenCalledTimes(genSize);

    const generations: MockAnimation[][] = [];
    generations.push(createdAnimations.slice(0, genSize));

    for (let cycle = 0; cycle < 3; cycle++) {
      const prevCount = createdAnimations.length;
      jest.advanceTimersByTime(duration);
      expect(createdAnimations.length).toBe(prevCount + genSize);
      generations.push(createdAnimations.slice(prevCount, prevCount + genSize));
    }

    expect(generations).toHaveLength(4);
    expect(generations[3]).toHaveLength(genSize);

    const pauseBaseline = new Map<MockAnimation, number>();
    const playBaseline = new Map<MockAnimation, number>();
    const recordBaselines = (anims: MockAnimation[]) => {
      anims.forEach((a) => {
        pauseBaseline.set(a, a.pause.mock.calls.length);
        playBaseline.set(a, a.play.mock.calls.length);
      });
    };
    const allSoFar = generations.flat();
    recordBaselines(allSoFar);

    const historical = generations.slice(0, 3).flat();
    const currentGen = generations[3];
    historical.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(1);
    });
    currentGen.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(0);
    });

    controller.pause();
    currentGen.forEach((anim) => {
      expect(anim.pause.mock.calls.length).toBe(pauseBaseline.get(anim)! + 1);
    });
    historical.forEach((anim) => {
      expect(anim.pause.mock.calls.length).toBe(pauseBaseline.get(anim)!);
      expect(anim.pause).toHaveBeenCalledTimes(0);
    });

    controller.play();
    currentGen.forEach((anim) => {
      expect(anim.play.mock.calls.length).toBe(playBaseline.get(anim)! + 1);
    });
    historical.forEach((anim) => {
      expect(anim.play.mock.calls.length).toBe(playBaseline.get(anim)!);
      expect(anim.play).toHaveBeenCalledTimes(0);
    });

    const allBefore50 = createdAnimations.slice();
    const before50Snapshot = new Map<
      MockAnimation,
      { pause: number; play: number }
    >();
    allBefore50.forEach((a) => {
      before50Snapshot.set(a, {
        pause: a.pause.mock.calls.length,
        play: a.play.mock.calls.length,
      });
    });
    const countBefore50 = createdAnimations.length;

    for (let i = 0; i < 50; i++) {
      jest.advanceTimersByTime(duration);
    }

    expect(createdAnimations.length).toBe(countBefore50 + 50 * genSize);
    expect(jest.getTimerCount()).toBeLessThanOrEqual(1);
    expect(jest.getTimerCount()).toBe(1);

    const latestGen = createdAnimations.slice(-genSize);
    const allOlder = createdAnimations.slice(0, -genSize);

    latestGen.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(0);
    });
    allOlder.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(1);
      const snap = before50Snapshot.get(anim);
      if (snap) {
        expect(anim.play.mock.calls.length).toBe(snap.play);
        expect(anim.pause.mock.calls.length).toBe(snap.pause);
      } else {
        expect(anim.play).toHaveBeenCalledTimes(0);
        expect(anim.pause).toHaveBeenCalledTimes(0);
      }
    });

    const latestPauseBefore = latestGen.map((a) => a.pause.mock.calls.length);
    const olderPauseBefore = allOlder.map((a) => a.pause.mock.calls.length);

    controller.pause();

    latestGen.forEach((anim, i) => {
      expect(anim.pause.mock.calls.length).toBe(latestPauseBefore[i] + 1);
    });
    allOlder.forEach((anim, i) => {
      expect(anim.pause.mock.calls.length).toBe(olderPauseBefore[i]);
    });
    expect(jest.getTimerCount()).toBe(0);

    controller.cancel();
  });

  it("resumes after mid-cycle pause with exact remaining time and idempotent pause/play", () => {
    const svg = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/></g>
    `);
    const controller = animateSvg(svg, { duration: 5000, loop: true });
    const firstAnim = createdAnimations[0];
    expect(animateMock).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(400);
    controller.pause();
    expect(firstAnim.pause).toHaveBeenCalledTimes(1);
    expect(firstAnim.playState).toBe("paused");
    expect(jest.getTimerCount()).toBe(0);

    controller.pause();
    expect(firstAnim.pause).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(500);
    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    controller.play();
    expect(firstAnim.play).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);

    controller.play();
    expect(firstAnim.play).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(4599);
    expect(animateMock).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(2);
    expect(firstAnim.cancel).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);

    controller.cancel();
  });

  it("supports seek in playing and paused states on 3rd+ cycle and clamps invalid times to 0", () => {
    const svg = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/><path data-len="150" stroke="#000" fill="none"/></g>
    `);
    const controller = animateSvg(svg, { duration: 5000, loop: true });
    expect(animateMock).toHaveBeenCalledTimes(2);

    jest.advanceTimersByTime(2 * 5000 + 300);
    expect(animateMock).toHaveBeenCalledTimes(6);
    const cycle3Anims = createdAnimations.slice(4, 6);

    controller.seek(1200);
    cycle3Anims.forEach((anim) => {
      expect(anim.currentTime).toBe(1200);
    });
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(3799);
    expect(animateMock).toHaveBeenCalledTimes(6);
    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(8);
    const cycle4Anims = createdAnimations.slice(6, 8);

    controller.pause();
    expect(jest.getTimerCount()).toBe(0);
    controller.seek(500);
    cycle4Anims.forEach((anim) => {
      expect(anim.currentTime).toBe(500);
    });
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(10000);
    expect(animateMock).toHaveBeenCalledTimes(8);

    controller.play();
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(4499);
    expect(animateMock).toHaveBeenCalledTimes(8);
    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(10);
    const cycle5Anims = createdAnimations.slice(8, 10);

    for (const invalid of [-50, NaN, Infinity]) {
      controller.seek(invalid);
      cycle5Anims.forEach((anim) => {
        expect(anim.currentTime).toBe(0);
      });
      expect(jest.getTimerCount()).toBe(1);
      jest.advanceTimersByTime(4999);
      expect(animateMock).toHaveBeenCalledTimes(10);
    }
    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(12);

    controller.cancel();
  });

  it("initialPaused pauses first generation immediately without timer", () => {
    const svg = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/><path data-len="150" stroke="#000" fill="none"/></g>
    `);
    const controller = animateSvg(svg, {
      duration: 5000,
      loop: true,
      initialPaused: true,
    });

    expect(animateMock).toHaveBeenCalledTimes(2);
    createdAnimations.forEach((anim) => {
      expect(anim.pause).toHaveBeenCalledTimes(1);
      expect(anim.play).toHaveBeenCalledTimes(0);
      expect(anim.playState).toBe("paused");
      expect(anim.currentTime).toBe(0);
    });
    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(6000);
    expect(animateMock).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
    createdAnimations.forEach((anim) => {
      expect(anim.pause).toHaveBeenCalledTimes(1);
    });

    controller.cancel();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("setLoop(false) keeps current generation playing to its forwards end frame without timer", () => {
    const svg = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/></g>
    `);
    const controller = animateSvg(svg, { duration: 5000, loop: true });
    jest.advanceTimersByTime(2000);
    const firstAnim = createdAnimations[0];
    expect(animateMock).toHaveBeenCalledTimes(1);

    controller.setLoop(false);
    expect(firstAnim.cancel).toHaveBeenCalledTimes(0);
    expect(firstAnim.play).toHaveBeenCalledTimes(0);
    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    jest.advanceTimersByTime(5000);
    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(firstAnim.cancel).toHaveBeenCalledTimes(0);
    expect(jest.getTimerCount()).toBe(0);

    controller.cancel();
  });

  it("setLoop(true) while playing schedules remaining time without restarting, and while paused schedules no timer", () => {
    const svg = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/></g>
    `);
    const controller = animateSvg(svg, { duration: 5000, loop: true });
    jest.advanceTimersByTime(1500);
    const firstAnim = createdAnimations[0];

    controller.setLoop(false);
    jest.advanceTimersByTime(500);
    expect(animateMock).toHaveBeenCalledTimes(1);

    controller.setLoop(true);
    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(firstAnim.play).toHaveBeenCalledTimes(0);
    expect(firstAnim.cancel).toHaveBeenCalledTimes(0);
    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(2999);
    expect(animateMock).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(2);
    controller.cancel();

    animateMock.mockClear();
    createdAnimations = [];
    const svg2 = createSvg(`
      <g><path data-len="100" stroke="#000" fill="none"/></g>
    `);
    const controller2 = animateSvg(svg2, { duration: 5000, loop: false });
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(1000);
    controller2.pause();
    const currentAnim = createdAnimations[0];
    currentAnim.play.mockClear();

    controller2.setLoop(true);
    expect(jest.getTimerCount()).toBe(0);
    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(currentAnim.play).toHaveBeenCalledTimes(0);

    controller2.play();
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(3999);
    expect(animateMock).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(animateMock).toHaveBeenCalledTimes(2);

    controller2.cancel();
  });

  it("cancel is idempotent, restores exact style attributes and never revives", () => {
    const svg = createSvg(`
      <g id="g1" style="opacity: 0.8; transform: translate(1px, 2px)">
        <path id="p1" data-len="120" stroke="#000" fill="#f00" fill-opacity="0.5" style="stroke-width: 3px"/>
        <path id="p2" data-len="80" stroke="#000" fill="none"/>
      </g>
      <text id="t1" opacity="0.4" style="font-size: 12px">hi</text>
    `);
    const trackedIds = ["g1", "p1", "p2", "t1"];
    const originalStyles = new Map<string, string | null>();
    trackedIds.forEach((id) => {
      originalStyles.set(id, byId(svg, id).getAttribute("style"));
    });

    const controller = animateSvg(svg, { duration: 5000, loop: true });
    expect(animateMock).toHaveBeenCalledTimes(4);
    expect(byId(svg, "p1").getAttribute("style")).not.toBe(
      originalStyles.get("p1"),
    );
    expect(byId(svg, "g1").getAttribute("style")).toBe(
      originalStyles.get("g1"),
    );

    jest.advanceTimersByTime(500);
    const currentGen = createdAnimations.slice(0, 4);
    currentGen.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(0);
    });

    controller.cancel();
    currentGen.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(1);
    });
    expect(jest.getTimerCount()).toBe(0);
    trackedIds.forEach((id) => {
      expect(byId(svg, id).getAttribute("style")).toBe(originalStyles.get(id));
    });
    expect(byId(svg, "p2").getAttribute("style")).toBeNull();
    expect(byId(svg, "p1").getAttribute("fill-opacity")).toBe("0.5");
    expect(byId(svg, "t1").getAttribute("opacity")).toBe("0.4");

    controller.cancel();
    currentGen.forEach((anim) => {
      expect(anim.cancel).toHaveBeenCalledTimes(1);
    });

    const animateCallsAfterCancel = animateMock.mock.calls.length;
    controller.play();
    controller.pause();
    controller.seek(500);
    controller.setLoop(true);
    controller.setLoop(false);
    jest.advanceTimersByTime(60000);

    expect(animateMock.mock.calls.length).toBe(animateCallsAfterCancel);
    expect(jest.getTimerCount()).toBe(0);
    currentGen.forEach((anim) => {
      expect(anim.play).toHaveBeenCalledTimes(0);
      expect(anim.pause).toHaveBeenCalledTimes(0);
    });
    trackedIds.forEach((id) => {
      expect(byId(svg, id).getAttribute("style")).toBe(originalStyles.get(id));
    });
  });

  it("returns static no-op controller without touching styles or timers when WAAPI is missing", () => {
    const svg = createSvg(`
      <rect id="bg" width="100" height="100" fill="#fff"/>
      <g id="g1"><path id="p1" data-len="120" stroke="#000" stroke-dasharray="4 4" fill="#f00"/></g>
      <text id="t1" opacity="0.5">hello</text>
    `);
    const allEls = Array.from(svg.querySelectorAll("*")) as SVGElement[];
    const beforeStyles = allEls.map((el) => el.getAttribute("style"));

    const savedAnimate = Element.prototype.animate;
    (Element.prototype as any).animate = undefined;
    try {
      let controller: AnimateSvgController | undefined;
      expect(() => {
        controller = animateSvg(svg, { duration: 5000, loop: true });
      }).not.toThrow();
      if (!controller) {
        throw new Error("Expected static controller");
      }
      expect(animateMock).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
      allEls.forEach((el, i) => {
        expect(el.getAttribute("style")).toBe(beforeStyles[i]);
      });
      expect(byId(svg, "p1").getAttribute("stroke-dasharray")).toBe("4 4");

      for (const method of [
        "cancel",
        "pause",
        "play",
        "seek",
        "setLoop",
      ] as const) {
        expect(typeof controller[method]).toBe("function");
      }
      controller.pause();
      controller.seek(100);
      controller.setLoop(false);
      controller.setLoop(true);
      controller.play();
      controller.cancel();
      controller.cancel();
      jest.advanceTimersByTime(60000);

      expect(animateMock).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
      allEls.forEach((el, i) => {
        expect(el.getAttribute("style")).toBe(beforeStyles[i]);
      });
    } finally {
      (Element.prototype as any).animate = savedAnimate;
    }
  });

  it("returns static no-op controller when there are zero drawable items", () => {
    const svg = createSvg(`
      <rect id="bg" width="100" height="100" fill="#fff"/>
      <mask id="m"><path id="mp" data-len="50"/></mask>
      <defs><path id="dp" data-len="50"/></defs>
      <g id="wrap"><mask id="m2"><path id="mp2" data-len="50"/></mask><rect id="inner-rect" width="5" height="5"/></g>
    `);
    const controller = animateSvg(svg, { duration: 5000, loop: true });
    expect(animateMock).not.toHaveBeenCalled();
    expect(getTotalLengthMock).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);

    controller.play();
    controller.pause();
    controller.seek(200);
    controller.setLoop(true);
    controller.cancel();
    jest.advanceTimersByTime(10000);
    expect(animateMock).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
    (
      ["bg", "m", "mp", "dp", "wrap", "m2", "mp2", "inner-rect"] as const
    ).forEach((id) => {
      expect(byId(svg, id).getAttribute("style")).toBeNull();
    });
  });

  it("rolls back partially built generation on mid-build animate error and enters staticFallback", () => {
    const svg = createSvg(`
      <g id="g1"><path id="p1" data-len="100" stroke="#000" fill="none" style="stroke-width: 2px"/></g>
      <g id="g2"><path id="p2" data-len="200" stroke="#000" fill="#f00"/></g>
      <g id="g3"><text id="t3">never reached</text></g>
    `);
    const builtAnims: MockAnimation[] = [];
    const flakyAnimate = jest.fn();
    flakyAnimate
      .mockImplementationOnce(function (
        this: Element,
        keyframes: any,
        timing: any,
      ) {
        const anim = createMockAnimation(this, keyframes, timing);
        builtAnims.push(anim);
        return anim;
      })
      .mockImplementationOnce(() => {
        throw new Error("boom");
      });
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      writable: true,
      value: flakyAnimate,
    });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    let controller: AnimateSvgController | undefined;
    expect(() => {
      controller = animateSvg(svg, { duration: 5000, loop: true });
    }).not.toThrow();
    if (!controller) {
      throw new Error("Expected controller despite build failure");
    }

    expect(flakyAnimate).toHaveBeenCalledTimes(2);
    expect(builtAnims).toHaveLength(1);
    expect(builtAnims[0].cancel).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    expect(byId(svg, "p1").getAttribute("style")).toBe("stroke-width: 2px");
    expect(byId(svg, "p2").getAttribute("style")).toBeNull();
    expect(byId(svg, "g1").getAttribute("style")).toBeNull();
    expect(byId(svg, "g2").getAttribute("style")).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(1);

    controller.play();
    controller.pause();
    controller.seek(100);
    controller.setLoop(true);
    controller.setLoop(false);
    controller.setLoop(true);
    jest.advanceTimersByTime(60000);

    expect(flakyAnimate).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(builtAnims[0].play).toHaveBeenCalledTimes(0);
    expect(byId(svg, "p1").getAttribute("style")).toBe("stroke-width: 2px");
    expect(byId(svg, "p2").getAttribute("style")).toBeNull();

    controller.cancel();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("exportToSvg places business rectangle inside <g><path> with at most one top-level background <rect>", async () => {
    const elements = [
      {
        ...rectangleFixture,
        id: "rect-business-1",
        x: 10,
        y: 20,
        width: 120,
        height: 80,
      },
    ] as NonDeletedExcalidrawElement[];

    const svg = await exportToSvg(
      elements,
      {
        exportBackground: true,
        viewBackgroundColor: "#ffffff",
      },
      {},
    );

    const topLevelRects = Array.from(svg.children).filter(
      (el) => el.tagName.toLowerCase() === "rect",
    );
    expect(topLevelRects.length).toBeLessThanOrEqual(1);
    expect(topLevelRects).toHaveLength(1);
    const bgRect = topLevelRects[0];
    expect(bgRect.getAttribute("fill")).toBe("#ffffff");

    const topLevelGroupsWithPaths = Array.from(svg.children).filter(
      (el) => el.tagName.toLowerCase() === "g" && !!el.querySelector("path"),
    );
    expect(topLevelGroupsWithPaths.length).toBeGreaterThanOrEqual(1);

    const controller = animateSvg(svg, { duration: 5000, loop: false });
    expect(animateMock).toHaveBeenCalled();
    expect(animateMock.mock.calls.length).toBeGreaterThan(0);

    const animatedTargets = createdAnimations.map((a) => a.target);
    const businessPaths = new Set<Element>(
      topLevelGroupsWithPaths.flatMap((g) =>
        Array.from(g.querySelectorAll("path")),
      ),
    );
    expect(businessPaths.size).toBeGreaterThan(0);
    expect(animatedTargets).not.toContain(bgRect);
    expect(animatedTargets.some((target) => businessPaths.has(target))).toBe(
      true,
    );
    expect(bgRect.getAttribute("style")).toBeNull();

    controller.cancel();
    expect(jest.getTimerCount()).toBe(0);
  });
});
