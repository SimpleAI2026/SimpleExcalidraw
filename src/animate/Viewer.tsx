import React, { useEffect, useRef, useState } from "react";
import { Button } from "antd";
import { NonDeletedExcalidrawElement } from "../element/types";
import { AppState } from "../types";
import { THEME } from "../constants";
import { t } from "../i18n";
import { exportToSvg } from "../scene/export";
import { useExcalidrawActionManager } from "../components/App";
import { animateSvg } from "./animate";

export interface ViewerProps {
  elements: readonly NonDeletedExcalidrawElement[];
  appState: AppState;
  duration: number;
  loop: boolean;
  version: number;
  paused: boolean;
}

export const Viewer: React.FC<ViewerProps> = ({
  elements,
  appState,
  duration,
  loop,
  version,
  paused,
}) => {
  const actionManager = useExcalidrawActionManager();
  const files = actionManager?.app?.files;
  const isDark = appState.theme === THEME.DARK;
  const viewBackgroundColor = appState.viewBackgroundColor;

  const svgHostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ReturnType<typeof animateSvg> | null>(null);
  const pausedRef = useRef(paused);
  const loopRef = useRef(loop);
  const viewBackgroundColorRef = useRef(viewBackgroundColor);

  pausedRef.current = paused;
  loopRef.current = loop;
  viewBackgroundColorRef.current = viewBackgroundColor;

  const [sourceSvg, setSourceSvg] = useState<SVGSVGElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (controllerRef.current) {
      if (paused) {
        controllerRef.current.pause();
      } else {
        controllerRef.current.play();
      }
    }
  }, [paused]);

  useEffect(() => {
    let cancelled = false;

    if (controllerRef.current) {
      controllerRef.current.cancel();
      controllerRef.current = null;
    }
    if (svgHostRef.current) {
      svgHostRef.current.textContent = "";
    }
    setSourceSvg(null);
    setFailed(false);

    if (elements.length > 0) {
      exportToSvg(
        elements,
        {
          exportBackground: true,
          viewBackgroundColor,
          exportWithDarkMode: isDark,
        },
        files ?? {},
      )
        .then((svg) => {
          if (cancelled || !svgHostRef.current) {
            return;
          }
          setSourceSvg(svg);
        })
        .catch((err) => {
          if (cancelled) {
            return;
          }
          if (process.env.NODE_ENV !== "production") {
            console.error("Failed to export animation SVG", err);
          }
          setSourceSvg(null);
          setFailed(true);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [elements, files, viewBackgroundColor, isDark, retryNonce]);

  useEffect(() => {
    if (controllerRef.current) {
      controllerRef.current.cancel();
      controllerRef.current = null;
    }
    if (svgHostRef.current) {
      svgHostRef.current.textContent = "";
    }
    if (!sourceSvg || !svgHostRef.current) {
      return;
    }

    let localController: ReturnType<typeof animateSvg> | null = null;
    try {
      const liveSvg = sourceSvg.cloneNode(true) as SVGSVGElement;
      liveSvg.style.width = "100%";
      liveSvg.style.height = "100%";
      liveSvg.style.maxWidth = "100%";
      liveSvg.style.backgroundColor = viewBackgroundColorRef.current;
      liveSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      svgHostRef.current.textContent = "";
      svgHostRef.current.appendChild(liveSvg);

      localController = animateSvg(liveSvg, {
        duration,
        loop: loopRef.current,
        initialPaused: pausedRef.current,
      });
      controllerRef.current = localController;
    } catch (err) {
      localController?.cancel();
      if (controllerRef.current === localController) {
        controllerRef.current = null;
      }
      if (svgHostRef.current) {
        svgHostRef.current.textContent = "";
      }
      if (process.env.NODE_ENV !== "production") {
        console.error("Failed to build animation timeline", err);
      }
      setFailed(true);
    }

    return () => {
      localController?.cancel();
      if (controllerRef.current === localController) {
        controllerRef.current = null;
      }
    };
  }, [sourceSvg, duration, version]);

  useEffect(() => {
    controllerRef.current?.setLoop(loop);
  }, [loop]);

  return (
    <div className="AnimateModal__viewerInner">
      <div ref={svgHostRef} className="AnimateModal__svgHost" />
      {failed && (
        <div className="AnimateModal__error" role="alert">
          <div>{t("other.animateError")}</div>
          <Button
            size="small"
            type="primary"
            onClick={() => setRetryNonce((n) => n + 1)}
          >
            {t("other.animateRetry")}
          </Button>
        </div>
      )}
    </div>
  );
};
