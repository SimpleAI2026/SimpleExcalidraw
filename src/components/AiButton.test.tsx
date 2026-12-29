import React from "react";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { AIButton } from "./AiButton";
import { ExcalidrawContainerContext } from "./App";

const renderButton = (props: React.ComponentProps<typeof AIButton> = {}) => {
  const container = document.createElement("div");
  return render(
    <ExcalidrawContainerContext.Provider
      value={{ container, id: "test-container" }}
    >
      <AIButton {...props} />
    </ExcalidrawContainerContext.Provider>,
  );
};

describe("AIButton", () => {
  let openChatListener: jest.Mock;
  let setItemSpy: jest.SpyInstance;
  let removeItemSpy: jest.SpyInstance;
  let clearSpy: jest.SpyInstance;

  const snapshotStorage = (storage: Storage) => {
    const entries: Record<string, string> = {};
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null) {
        entries[key] = storage.getItem(key) ?? "";
      }
    }
    return entries;
  };

  beforeEach(() => {
    openChatListener = jest.fn();
    window.addEventListener("simpleexcalidraw:open-chat", openChatListener);
    setItemSpy = jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {});
    removeItemSpy = jest
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(() => {});
    clearSpy = jest
      .spyOn(Storage.prototype, "clear")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    window.removeEventListener("simpleexcalidraw:open-chat", openChatListener);
    setItemSpy.mockRestore();
    removeItemSpy.mockRestore();
    clearSpy.mockRestore();
    document.querySelectorAll(".ant-modal, .AiModal").forEach((el) => {
      el.remove();
    });
  });

  it("dispatches open-chat exactly once on normal click with focus detail and cancelable flag", () => {
    const localBefore = snapshotStorage(localStorage);
    const sessionBefore = snapshotStorage(sessionStorage);
    const { getByTestId, container } = renderButton({
      title: "AI Assistant",
    });

    const button = getByTestId("toolbar-ai");
    expect(button.getAttribute("aria-label")).toBe("AI Assistant");
    fireEvent.click(button);

    expect(openChatListener).toHaveBeenCalledTimes(1);
    const event = openChatListener.mock.calls[0][0] as CustomEvent;
    expect(event.cancelable).toBe(true);
    expect(event.detail).toEqual({ focus: true });
    expect(container.querySelector(".ant-modal")).toBeNull();
    expect(container.querySelector(".AiModal")).toBeNull();
    expect(document.querySelector(".ant-modal")).toBeNull();
    expect(document.querySelector(".AiModal")).toBeNull();

    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
    expect(clearSpy).not.toHaveBeenCalled();
    expect(snapshotStorage(localStorage)).toEqual(localBefore);
    expect(snapshotStorage(sessionStorage)).toEqual(sessionBefore);
  });

  it("dispatches open-chat exactly once on Shift+click with identical behavior", () => {
    const { getByTestId } = renderButton();
    const button = getByTestId("toolbar-ai");

    fireEvent.click(button, { shiftKey: true });

    expect(openChatListener).toHaveBeenCalledTimes(1);
    const event = openChatListener.mock.calls[0][0] as CustomEvent;
    expect(event.cancelable).toBe(true);
    expect(event.detail).toEqual({ focus: true });
    expect(document.querySelector(".ant-modal")).toBeNull();
    expect(document.querySelector(".AiModal")).toBeNull();
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
  });

  it("ignores legacy open-ai-modal events and renders no modal dialog", () => {
    const { container } = renderButton();

    window.dispatchEvent(
      new CustomEvent("simpleexcalidraw:open-ai-modal", {
        cancelable: true,
      }),
    );

    expect(openChatListener).not.toHaveBeenCalled();
    expect(container.querySelector(".ant-modal")).toBeNull();
    expect(container.querySelector(".AiModal")).toBeNull();
    expect(document.querySelector(".ant-modal")).toBeNull();
    expect(document.querySelector(".AiModal")).toBeNull();
  });
});
