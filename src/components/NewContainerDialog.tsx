import React, { useState } from "react";
import { t } from "../i18n";
import { AppState } from "../types";
import { Dialog } from "./Dialog";
import "./ExportDialog.scss";
import { ActionManager } from "../actions/manager";
import { Button } from "./Button";
import { message } from "antd";
import {
  getContainerListFromStorage,
  setContainerListToStorage,
  validateContainerName,
} from "../excalidraw-app/data/localStorage";
import { requestContainerChange } from "../excalidraw-app/data/containerLifecycle";

export const NewSceneDialog = ({
  appState,
  setAppState,
}: {
  appState: AppState;
  setAppState: React.Component<any, AppState>["setState"];
  actionManager: ActionManager;
}) => {
  const handleClose = React.useCallback(() => {
    setAppState({ openDialog: null });
  }, [setAppState]);

  const [newContainerName, setNewContainerName] = useState(
    `canvas-${Date.now()}`,
  );

  const showValidationError = (reason: string) => {
    if (reason === "empty") {
      message.error(t("canvasError.canvasNameEmpty"));
    } else if (reason === "duplicate") {
      message.error(
        `${newContainerName.trim()} ${t("canvasError.canvasRepeat")}`,
      );
    } else {
      message.error(t("canvasError.canvasNameInvalid"));
    }
  };

  const handleConfirm = () => {
    const containerList: string[] = getContainerListFromStorage();
    const validation = validateContainerName(newContainerName, {
      existingNames: containerList,
    });
    if (!validation.ok) {
      showValidationError(validation.reason);
      return;
    }

    // Write empty elements first, then append the name.
    // If either fails, roll back so the list never keeps a hollow name.
    try {
      localStorage.setItem(validation.name, JSON.stringify([]));
    } catch (error) {
      console.error(error);
      message.error(t("other.storageQuotaExceeded"));
      return;
    }
    try {
      setContainerListToStorage([...containerList, validation.name]);
    } catch (error) {
      console.error(error);
      try {
        localStorage.removeItem(validation.name);
      } catch {
        // ignore
      }
      message.error(t("other.storageQuotaExceeded"));
      return;
    }

    requestContainerChange({ type: "new", name: validation.name });
  };

  return (
    <>
      {appState.openDialog === "newScene" && (
        <Dialog onCloseRequest={handleClose} title={t("buttons.newScene")}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <input
              type="text"
              placeholder={t("labels.inputNewContainerName")}
              value={newContainerName}
              onChange={(e) => {
                setNewContainerName(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleConfirm();
                }
              }}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px 12px",
                fontSize: "0.875rem",
                lineHeight: 1.5,
                color: "var(--text-primary-color)",
                backgroundColor: "var(--input-bg-color)",
                border: "1px solid var(--input-border-color)",
                borderRadius: "var(--border-radius-md)",
                outline: "none",
              }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                style={{
                  whiteSpace: "nowrap",
                  padding: "0 20px",
                  minWidth: 100,
                  maxWidth: 200,
                  backgroundColor: "var(--color-primary)",
                  color: "#fff",
                  borderColor: "var(--color-primary)",
                }}
                onSelect={handleConfirm}
              >
                {t("buttons.confirm")}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
};
