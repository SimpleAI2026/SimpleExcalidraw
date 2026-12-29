import React from "react";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { ToolButton } from "./ToolButton";
import { ExcalidrawContainerContext } from "./App";

const renderToolButton = (
  props: React.ComponentProps<typeof ToolButton> = {
    type: "icon",
    "aria-label": "Tool",
  },
) => {
  const container = document.createElement("div");
  return render(
    <ExcalidrawContainerContext.Provider
      value={{ container, id: "tool-test-container" }}
    >
      <ToolButton {...props} />
    </ExcalidrawContainerContext.Provider>,
  );
};

describe("ToolButton aria-disabled and icon onClick", () => {
  afterEach(() => {
    cleanup();
  });

  it('sets aria-disabled="true" on the button without setting HTML disabled', () => {
    const { getByTestId } = renderToolButton({
      type: "icon",
      "aria-label": "Play Animation",
      "aria-disabled": true,
      "data-testid": "anim-btn",
      icon: <span>icon</span>,
    });
    const button = getByTestId("anim-btn") as HTMLButtonElement;

    expect(button.tagName).toBe("BUTTON");
    expect(button.className).toContain("ToolIcon");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.disabled).toBe(false);
    expect(button.tabIndex).not.toBe(-1);
  });

  it("omits aria-disabled attribute when not passed and sets false when explicitly false", () => {
    const contextContainer = document.createElement("div");
    const { getByTestId, rerender } = render(
      <ExcalidrawContainerContext.Provider
        value={{ container: contextContainer, id: "tool-test-container" }}
      >
        <ToolButton type="icon" aria-label="Tool" data-testid="tool-btn" />
      </ExcalidrawContainerContext.Provider>,
    );
    const button = getByTestId("tool-btn") as HTMLButtonElement;
    expect(button.hasAttribute("aria-disabled")).toBe(false);

    rerender(
      <ExcalidrawContainerContext.Provider
        value={{ container: contextContainer, id: "tool-test-container" }}
      >
        <ToolButton
          type="icon"
          aria-label="Tool"
          aria-disabled={false}
          data-testid="tool-btn"
        />
      </ExcalidrawContainerContext.Provider>,
    );
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(button.disabled).toBe(false);
  });

  it("passes aria-disabled through on button and submit variants as well", () => {
    const { getByTestId } = renderToolButton({
      type: "button",
      "aria-label": "Action",
      "aria-disabled": true,
      "data-testid": "action-btn",
      children: "Action",
    });
    const button = getByTestId("action-btn") as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
  });

  it("icon onClick receives a React MouseEvent wrapping the native click MouseEvent", () => {
    const received: React.MouseEvent[] = [];
    const typedHandler = (event: React.MouseEvent): void => {
      received.push(event);
    };

    const { getByTestId } = renderToolButton({
      type: "icon",
      "aria-label": "Play Animation",
      "data-testid": "click-btn",
      onClick: typedHandler,
      icon: <span>icon</span>,
    });
    const button = getByTestId("click-btn") as HTMLButtonElement;

    const notPrevented = fireEvent.click(button, { bubbles: true });
    expect(notPrevented).toBe(true);
    expect(received).toHaveLength(1);

    const event = received[0];
    expect(event).toBeTruthy();
    expect(typeof event).toBe("object");
    expect(event.type).toBe("click");
    expect(event.nativeEvent).toBeInstanceOf(MouseEvent);
    expect(event.target).toBe(button);
  });

  it("remains clickable while aria-disabled is true so callers can show hints", () => {
    const onClick = jest.fn();
    const { getByTestId } = renderToolButton({
      type: "icon",
      "aria-label": "Play Animation",
      "aria-disabled": true,
      "data-testid": "disabled-visual-btn",
      onClick,
    });
    fireEvent.click(getByTestId("disabled-visual-btn"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].type).toBe("click");
  });
});
