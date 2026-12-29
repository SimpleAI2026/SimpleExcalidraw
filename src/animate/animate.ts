export interface AnimateSvgOptions {
  duration: number;
  loop: boolean;
  initialPaused?: boolean;
}

export interface AnimateSvgController {
  cancel(): void;
  pause(): void;
  play(): void;
  seek(time: number): void;
  setLoop(loop: boolean): void;
}

export const normalizeAnimationDuration = (value: number): number =>
  Number.isFinite(value) && value > 0 ? value : 10000;

export const computeTimeline = (
  metrics: number[],
  duration: number,
): { delays: number[]; durations: number[]; totalDuration: number } => {
  const D = normalizeAnimationDuration(duration);
  if (!metrics.length) {
    return { delays: [], durations: [], totalDuration: D };
  }
  const cleanMetrics = metrics.map((m) =>
    Number.isFinite(m) && m > 0 ? Math.max(m, 50) : 50,
  );
  const sumMetric = cleanMetrics.reduce((a, b) => a + b, 0);
  const delays: number[] = [];
  const durations: number[] = [];
  let cursor = 0;
  cleanMetrics.forEach((m, i) => {
    delays.push(cursor);
    const d = i === cleanMetrics.length - 1 ? D - cursor : (m / sumMetric) * D;
    durations.push(Math.max(0, d));
    cursor += Math.max(0, d);
  });
  if (durations.length) {
    durations[durations.length - 1] = Math.max(
      0,
      D - delays[delays.length - 1],
    );
  }
  return { delays, durations, totalDuration: D };
};

const EXCLUDED_TOP_LEVEL_TAGS = new Set([
  "defs",
  "style",
  "metadata",
  "mask",
  "symbol",
  "title",
  "desc",
]);

interface DrawableItem {
  el: SVGElement;
  paths: SVGPathElement[];
  baseElOpacity: number;
  metric: number;
}

interface PathMeta {
  baseFillOpacity: number;
  basePathOpacity: number;
  hasFill: boolean;
  hasStroke: boolean;
  isDashed: boolean;
}

const createStaticController = (): AnimateSvgController => ({
  cancel() {},
  pause() {},
  play() {},
  seek() {},
  setLoop() {},
});

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const parseOpacity = (raw: string | null | undefined): number | null => {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? clamp01(n) : null;
};

const isPathInExcludedContainer = (el: Element): boolean =>
  !!(el.closest("mask") || el.closest("defs") || el.closest("symbol"));

const pathsOf = (el: SVGElement): SVGPathElement[] => {
  const descendants = Array.from(el.querySelectorAll("path")).filter(
    (p) => !isPathInExcludedContainer(p),
  );
  if (el.tagName.toLowerCase() === "path" && !isPathInExcludedContainer(el)) {
    return [el as SVGPathElement, ...descendants];
  }
  return descendants;
};

export const animateSvg = (
  svg: SVGSVGElement,
  opts: AnimateSvgOptions,
): AnimateSvgController => {
  const supportsWaapi =
    typeof Element !== "undefined" &&
    typeof (Element.prototype as any).animate === "function";
  if (!supportsWaapi) {
    return createStaticController();
  }

  const candidates = Array.from(svg.children).filter((child) => {
    const tag = child.tagName.toLowerCase();
    return !EXCLUDED_TOP_LEVEL_TAGS.has(tag) && tag !== "rect";
  }) as SVGElement[];

  const items: DrawableItem[] = [];
  const pathMeta = new Map<SVGPathElement, PathMeta>();
  const originalInlineStyles = new Map<SVGElement, string | null>();

  for (const el of candidates) {
    const paths = pathsOf(el);
    const hasNonPathDrawable =
      el.matches("text, image") || !!el.querySelector("text, image, use");
    if (paths.length === 0 && !hasNonPathDrawable) {
      continue;
    }

    originalInlineStyles.set(el, el.getAttribute("style"));
    const baseElOpacity =
      parseOpacity(el.style.opacity) ??
      parseOpacity(el.getAttribute("opacity")) ??
      1;

    for (const path of paths) {
      if (!originalInlineStyles.has(path)) {
        originalInlineStyles.set(path, path.getAttribute("style"));
      }
      const baseFillOpacity =
        parseOpacity(path.style.fillOpacity) ??
        parseOpacity(path.getAttribute("fill-opacity")) ??
        1;
      const basePathOpacity = parseOpacity(path.style.opacity) ?? 1;
      const fill = (path.getAttribute("fill") || path.style.fill || "").trim();
      const hasFill = !!fill && fill !== "none" && fill !== "transparent";
      const strokeAttr = (path.getAttribute("stroke") || "").trim();
      const hasStroke = strokeAttr !== "none" && path.style.stroke !== "none";
      const dash = (
        path.getAttribute("stroke-dasharray") ||
        path.style.strokeDasharray ||
        ""
      ).trim();
      const isDashed = dash !== "" && dash !== "none";

      pathMeta.set(path, {
        baseFillOpacity,
        basePathOpacity,
        hasFill,
        hasStroke,
        isDashed,
      });
    }

    items.push({ el, paths, baseElOpacity, metric: 100 });
  }

  if (items.length === 0) {
    return createStaticController();
  }

  const restoreOriginalInlineStyles = () => {
    originalInlineStyles.forEach((value, target) => {
      if (value === null) {
        target.removeAttribute("style");
      } else {
        target.setAttribute("style", value);
      }
    });
  };

  const readPathLength = (path: SVGPathElement): number => {
    try {
      const v = path.getTotalLength();
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  };

  const D = normalizeAnimationDuration(opts.duration);
  let activeAnimations: Animation[] = [];
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;
  let paused = !!opts.initialPaused;
  let loopEnabled = !!opts.loop;
  let staticFallback = false;
  let cycleDuration = D;
  let remainingMs = cycleDuration;
  let cycleElapsedMs = 0;
  let cycleRunningSince: number | null = null;

  const now = (): number =>
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();

  const getElapsedInCycle = (): number =>
    cycleElapsedMs +
    (cycleRunningSince !== null && !paused && !cancelled && !staticFallback
      ? Math.max(0, now() - cycleRunningSince)
      : 0);

  function clearTimer(): void {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function cancelAnimations(list: Animation[]): void {
    list.forEach((anim) => {
      try {
        anim.cancel();
      } catch {
        // ignore individual animation errors
      }
    });
  }

  function buildGeneration(nextAnimations: Animation[]): number {
    const lengths = new Map<SVGPathElement, number>();
    for (const item of items) {
      for (const path of item.paths) {
        if (!lengths.has(path)) {
          lengths.set(path, readPathLength(path));
        }
      }
    }

    const metrics = items.map((item) => {
      if (item.paths.length === 0) {
        return item.metric;
      }
      return item.paths.reduce(
        (sum, path) => sum + (lengths.get(path) || 0),
        0,
      );
    });
    const timeline = computeTimeline(metrics, D);

    const track = (anim: Animation): Animation => {
      nextAnimations.push(anim);
      return anim;
    };

    items.forEach((item, i) => {
      const start = timeline.delays[i];
      const d = timeline.durations[i];

      if (item.paths.length > 0) {
        for (const path of item.paths) {
          const meta = pathMeta.get(path)!;
          const len = lengths.get(path) || 0;

          if (meta.isDashed) {
            path.style.opacity = "0";
            track(
              path.animate(
                [{ opacity: "0" }, { opacity: String(meta.basePathOpacity) }],
                {
                  duration: d,
                  delay: start,
                  fill: "forwards",
                  easing: "ease-in",
                },
              ),
            );
          } else if (meta.hasStroke) {
            path.style.strokeDasharray = String(len);
            path.style.strokeDashoffset = String(len);
            track(
              path.animate(
                [{ strokeDashoffset: String(len) }, { strokeDashoffset: "0" }],
                {
                  duration: d,
                  delay: start,
                  fill: "forwards",
                  easing: "ease-out",
                },
              ),
            );
            if (meta.hasFill) {
              path.style.fillOpacity = "0";
              track(
                path.animate(
                  [
                    { fillOpacity: "0" },
                    { fillOpacity: String(meta.baseFillOpacity) },
                  ],
                  {
                    duration: d * 0.3,
                    delay: start + d * 0.7,
                    fill: "forwards",
                    easing: "ease-in",
                  },
                ),
              );
            }
          } else {
            path.style.fillOpacity = "0";
            track(
              path.animate(
                [
                  { fillOpacity: "0" },
                  { fillOpacity: String(meta.baseFillOpacity) },
                ],
                {
                  duration: d,
                  delay: start,
                  fill: "forwards",
                  easing: "ease-out",
                },
              ),
            );
          }
        }
      } else {
        item.el.style.opacity = "0";
        track(
          item.el.animate(
            [{ opacity: "0" }, { opacity: String(item.baseElOpacity) }],
            {
              duration: d,
              delay: start,
              fill: "forwards",
              easing: "ease-in",
            },
          ),
        );
      }
    });

    return timeline.totalDuration;
  }

  function scheduleTimer(ms: number): void {
    clearTimer();
    remainingMs = Math.max(0, ms);
    if (
      cancelled ||
      paused ||
      !loopEnabled ||
      staticFallback ||
      activeAnimations.length === 0
    ) {
      timerId = null;
      return;
    }
    timerId = setTimeout(onLoopTimer, remainingMs);
  }

  function onLoopTimer(): void {
    timerId = null;
    if (cancelled || paused || !loopEnabled || staticFallback) {
      return;
    }
    buildAndStartGeneration();
  }

  function buildAndStartGeneration(): void {
    clearTimer();
    cancelAnimations(activeAnimations);
    activeAnimations = [];

    const nextAnimations: Animation[] = [];
    try {
      restoreOriginalInlineStyles();
      cycleDuration = buildGeneration(nextAnimations);
      activeAnimations = nextAnimations;
      cycleElapsedMs = 0;
      remainingMs = cycleDuration;
      if (paused) {
        cycleRunningSince = null;
        activeAnimations.forEach((anim) => {
          anim.pause();
        });
      } else {
        cycleRunningSince = now();
        if (loopEnabled) {
          scheduleTimer(remainingMs);
        }
      }
    } catch (error) {
      const created = new Set<Animation>([
        ...activeAnimations,
        ...nextAnimations,
      ]);
      activeAnimations = [];
      cancelAnimations(Array.from(created));
      clearTimer();
      restoreOriginalInlineStyles();
      staticFallback = true;
      cycleRunningSince = null;
      paused = false;
      if (process.env.NODE_ENV !== "production") {
        console.error("Failed to build SVG animation generation", error);
      }
    }
  }

  const controller: AnimateSvgController = {
    cancel() {
      if (cancelled) {
        return;
      }
      cancelled = true;
      paused = false;
      cycleRunningSince = null;
      clearTimer();
      cancelAnimations(activeAnimations);
      activeAnimations = [];
      restoreOriginalInlineStyles();
    },
    pause() {
      if (paused || cancelled || staticFallback) {
        return;
      }
      cycleElapsedMs = getElapsedInCycle();
      cycleRunningSince = null;
      remainingMs = Math.max(0, cycleDuration - cycleElapsedMs);
      clearTimer();
      paused = true;
      activeAnimations.forEach((anim) => {
        try {
          anim.pause();
        } catch {
          // ignore individual animation errors
        }
      });
    },
    play() {
      if (cancelled || !paused || staticFallback) {
        return;
      }
      paused = false;
      cycleRunningSince = now();
      activeAnimations.forEach((anim) => {
        try {
          anim.play();
        } catch {
          // ignore individual animation errors
        }
      });
      if (loopEnabled) {
        scheduleTimer(Math.max(0, cycleDuration - cycleElapsedMs));
      }
    },
    seek(time: number) {
      if (cancelled || staticFallback) {
        return;
      }
      const n = Number(time);
      const t = Number.isFinite(n) ? Math.max(0, n) : 0;
      activeAnimations.forEach((anim) => {
        try {
          anim.currentTime = t;
        } catch {
          // ignore individual animation errors
        }
      });
      cycleElapsedMs = t;
      remainingMs = Math.max(0, cycleDuration - t);
      if (!paused) {
        cycleRunningSince = now();
      }
      if (loopEnabled && !paused) {
        scheduleTimer(remainingMs);
      } else {
        clearTimer();
      }
    },
    setLoop(next: boolean) {
      const nextEnabled = !!next;
      if (nextEnabled === loopEnabled) {
        return;
      }
      loopEnabled = nextEnabled;
      if (cancelled || staticFallback) {
        return;
      }
      if (!nextEnabled) {
        clearTimer();
        return;
      }
      if (!paused) {
        const elapsed = getElapsedInCycle();
        scheduleTimer(Math.max(0, cycleDuration - elapsed));
      }
    },
  };

  buildAndStartGeneration();

  return controller;
};
