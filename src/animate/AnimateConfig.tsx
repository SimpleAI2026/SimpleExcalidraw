import React, { useCallback } from "react";
import { Button, Switch, Select } from "antd";
import { t } from "../i18n";
import { useExcalidrawContainer } from "../components/App";
import { ANIMATE_SELECT_DROPDOWN_CLASS } from "./constants";

interface AnimateConfigProps {
  duration: number;
  setDuration: (val: number) => void;
  loop: boolean;
  setLoop: (val: boolean) => void;
  onReplay: () => void;
  paused: boolean;
  setPaused: (val: boolean) => void;
}

const DURATION_OPTIONS = [
  { label: "5s", value: 5000 },
  { label: "10s", value: 10000 },
  { label: "15s", value: 15000 },
  { label: "30s", value: 30000 },
  { label: "60s", value: 60000 },
  { label: "90s", value: 90000 },
];

export const AnimateConfig: React.FC<AnimateConfigProps> = ({
  duration,
  setDuration,
  loop,
  setLoop,
  onReplay,
  paused,
  setPaused,
}) => {
  const { container } = useExcalidrawContainer();
  const getPopupContainer = useCallback(
    () => container || document.body,
    [container],
  );

  return (
    <div className="AnimateConfig">
      <div className="AnimateConfig__group">
        <span className="AnimateConfig__label">
          {t("other.animateDuration")}:
        </span>
        <Select<number>
          className="AnimateConfig__select"
          value={duration}
          onChange={(next) => setDuration(next)}
          options={DURATION_OPTIONS}
          getPopupContainer={getPopupContainer}
          classNames={{ popup: { root: ANIMATE_SELECT_DROPDOWN_CLASS } }}
          aria-label={t("other.animateDuration")}
        />
      </div>
      <div className="AnimateConfig__group">
        <span className="AnimateConfig__label">{t("other.animateLoop")}:</span>
        <Switch
          checked={loop}
          onChange={setLoop}
          aria-label={t("other.animateLoop")}
        />
      </div>
      <div className="AnimateConfig__actions">
        <Button
          className="AnimateConfig__pause"
          onClick={() => setPaused(!paused)}
        >
          {paused ? t("other.animateResume") : t("other.animatePause")}
        </Button>
        <Button
          className="AnimateConfig__replay"
          onClick={onReplay}
          type="primary"
        >
          {t("other.animateReplay")}
        </Button>
      </div>
    </div>
  );
};
