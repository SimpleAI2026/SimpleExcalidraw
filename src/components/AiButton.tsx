import React from "react";
import { ToolButton } from "./ToolButton";
import { AIIcon } from "./icons";
import { t } from "../i18n";

export type AIButtonProps = {
  title?: string;
  className?: string;
};

export const AIButton: React.FC<AIButtonProps> = ({ title, className }) => {
  const handleClick = () => {
    window.dispatchEvent(
      new CustomEvent("simpleexcalidraw:open-chat", {
        cancelable: true,
        detail: { focus: true },
      }),
    );
  };

  const label = title ?? t("toolBar.aiAssistant");
  return (
    <ToolButton
      type="icon"
      data-testid="toolbar-ai"
      title={label}
      aria-label={label}
      icon={AIIcon}
      className={className}
      onClick={handleClick}
    />
  );
};
