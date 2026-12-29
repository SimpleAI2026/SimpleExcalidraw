import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "antd";
import {
  useExcalidrawAppState,
  useExcalidrawContainer,
  useExcalidrawElements,
} from "../components/App";
import { Viewer } from "./Viewer";
import { AnimateConfig } from "./AnimateConfig";
import { ANIMATE_MODAL_ROOT_CLASS } from "./constants";
import { t } from "../i18n";
import "./AnimateDialog.scss";

interface AnimateAppProps {
  open: boolean;
  onCancel: () => void;
}

export const AnimateApp: React.FC<AnimateAppProps> = ({ open, onCancel }) => {
  const elements = useExcalidrawElements();
  const appState = useExcalidrawAppState();
  const { container } = useExcalidrawContainer();
  const [duration, setDuration] = useState(10000);
  const [loop, setLoop] = useState(false);
  const [version, setVersion] = useState(0);
  const [paused, setPaused] = useState(false);
  const prevOpenRef = useRef(open);

  const canvasWidth =
    container?.clientWidth ||
    appState.width ||
    (typeof window !== "undefined" ? window.innerWidth : 1024);
  const isCompact = canvasWidth < 640;
  const rootClassName = isCompact
    ? `${ANIMATE_MODAL_ROOT_CLASS} ${ANIMATE_MODAL_ROOT_CLASS}--compact`
    : ANIMATE_MODAL_ROOT_CLASS;

  const getModalContainer = useCallback(
    () => container || document.body,
    [container],
  );

  const handleAfterClose = useCallback(() => {
    setPaused(false);
  }, []);

  const handleDurationChange = useCallback((next: number) => {
    setDuration(next);
    setPaused(false);
  }, []);

  const handleReplay = useCallback(() => {
    setPaused(false);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !prev) {
      setPaused(false);
      setVersion((v) => v + 1);
    }
  }, [open]);

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      footer={null}
      width={
        isCompact ? "calc(100vw - 16px)" : "min(1200px, calc(100vw - 32px))"
      }
      title={t("other.animateTitle")}
      centered
      rootClassName={rootClassName}
      maskClosable={false}
      destroyOnHidden
      afterClose={handleAfterClose}
      getContainer={getModalContainer}
    >
      <div className="AnimateModal__body">
        <div className="AnimateModal__viewer">
          <Viewer
            elements={elements}
            appState={appState}
            duration={duration}
            loop={loop}
            version={version}
            paused={paused}
          />
        </div>
        <div className="AnimateModal__config">
          <AnimateConfig
            duration={duration}
            setDuration={handleDurationChange}
            loop={loop}
            setLoop={setLoop}
            onReplay={handleReplay}
            paused={paused}
            setPaused={setPaused}
          />
        </div>
      </div>
    </Modal>
  );
};
