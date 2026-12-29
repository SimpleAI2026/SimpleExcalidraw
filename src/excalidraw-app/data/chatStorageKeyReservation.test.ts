import { validateContainerName } from "./localStorage";
import {
  CONTAINER_CHANGE_EVENT,
  requestContainerChange,
} from "./containerLifecycle";
import { RESERVED_LOCALSTORAGE_KEYS } from "../app_constants";

describe("validateContainerName chat storage key reservation", () => {
  it.each([
    "simpleexcalidraw-chat:ai-settings",
    "simpleexcalidraw-chat:settings",
    "simplechat:sidebar-width",
    "simplechat:global-ai-settings",
  ])("rejects %s as reserved", (name) => {
    expect(validateContainerName(name, { existingNames: [] })).toEqual({
      ok: false,
      reason: "reserved",
    });
  });

  it.each(["团队架构:A", "chat:demo", "a:simplechat"])(
    "allows ordinary name %s even when it contains a colon",
    (name) => {
      expect(validateContainerName(name, { existingNames: [] })).toEqual({
        ok: true,
        name,
      });
    },
  );

  it("keeps legacy reserved prefixes and RESERVED_LOCALSTORAGE_KEYS protected", () => {
    expect(
      validateContainerName("simpleexcalidraw_custom", { existingNames: [] }),
    ).toEqual({ ok: false, reason: "reserved" });
    expect(
      validateContainerName("excalidraw_theme", { existingNames: [] }),
    ).toEqual({ ok: false, reason: "reserved" });
    for (const key of RESERVED_LOCALSTORAGE_KEYS) {
      expect(validateContainerName(key, { existingNames: [] })).toEqual({
        ok: false,
        reason: "reserved",
      });
    }
  });
});

describe("requestContainerChange", () => {
  let listener: jest.Mock;

  beforeEach(() => {
    listener = jest.fn();
    window.addEventListener(CONTAINER_CHANGE_EVENT, listener);
  });

  afterEach(() => {
    window.removeEventListener(CONTAINER_CHANGE_EVENT, listener);
  });

  it("dispatches container change events for new, switch, delete and rename", () => {
    const details = [
      { type: "new" as const, name: "画布A" },
      { type: "switch" as const, name: "画布B" },
      { type: "delete" as const, name: "画布A" },
      { type: "rename" as const, oldName: "画布B", newName: "画布C" },
    ];

    for (const detail of details) {
      requestContainerChange(detail);
    }

    expect(listener).toHaveBeenCalledTimes(details.length);
    details.forEach((detail, index) => {
      const event = listener.mock.calls[index][0] as CustomEvent;
      expect(event.type).toBe("simpleexcalidraw:container-change");
      expect(event.detail).toEqual(detail);
    });
  });

  it("no longer accepts newWithElements in ContainerChangeDetail", () => {
    // @ts-expect-error newWithElements has been removed
    requestContainerChange({ type: "newWithElements", name: "x" });
  });
});
