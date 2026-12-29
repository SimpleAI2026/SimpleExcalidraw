import {
  ANIMATE_MODAL_EVENT_SELECTOR,
  getKeyboardEventPath,
  isEventInsideAnimateModal,
} from "./utils";
import {
  ANIMATE_MODAL_ROOT_CLASS,
  ANIMATE_SELECT_DROPDOWN_CLASS,
} from "./animate/constants";

describe("isEventInsideAnimateModal", () => {
  let fixture: HTMLDivElement;
  let modalRoot: HTMLDivElement;
  let modalWrap: HTMLDivElement;
  let modalButton: HTMLButtonElement;
  let modalButtonLabel: HTMLSpanElement;
  let modalInput: HTMLInputElement;
  let modalSearch: HTMLInputElement;
  let dropdown: HTMLDivElement;
  let dropdownOption: HTMLDivElement;
  let outsideDiv: HTMLDivElement;
  let outsideInput: HTMLInputElement;
  let outsideButton: HTMLButtonElement;

  beforeEach(() => {
    fixture = document.createElement("div");
    fixture.innerHTML = `
      <div class="${ANIMATE_MODAL_ROOT_CLASS}" id="modal-root">
        <div class="ant-modal-wrap" id="modal-wrap">
          <button type="button" id="modal-btn"><span id="modal-btn-label">ok</span></button>
          <input id="modal-select-input" class="ant-select-input" />
          <input id="modal-search" type="search" />
        </div>
      </div>
      <div class="${ANIMATE_SELECT_DROPDOWN_CLASS}" id="dropdown">
        <div class="ant-select-item-option" id="dropdown-option"><span id="opt-label">10s</span></div>
      </div>
      <div id="outside-div" class="outside">
        <input id="outside-input" type="text" />
        <button id="outside-btn" type="button">outside</button>
      </div>
    `;
    document.body.appendChild(fixture);

    modalRoot = fixture.querySelector("#modal-root")!;
    modalWrap = fixture.querySelector("#modal-wrap")!;
    modalButton = fixture.querySelector("#modal-btn")!;
    modalButtonLabel = fixture.querySelector("#modal-btn-label")!;
    modalInput = fixture.querySelector("#modal-select-input")!;
    modalSearch = fixture.querySelector("#modal-search")!;
    dropdown = fixture.querySelector("#dropdown")!;
    dropdownOption = fixture.querySelector("#dropdown-option")!;
    outsideDiv = fixture.querySelector("#outside-div")!;
    outsideInput = fixture.querySelector("#outside-input")!;
    outsideButton = fixture.querySelector("#outside-btn")!;
  });

  afterEach(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    fixture.remove();
  });

  it("exports constants and a combined selector covering modal root and dropdown", () => {
    expect(ANIMATE_MODAL_ROOT_CLASS).toBe("AnimateModalRoot");
    expect(ANIMATE_SELECT_DROPDOWN_CLASS).toBe("animate-select-dropdown");
    expect(ANIMATE_MODAL_EVENT_SELECTOR).toBe(
      `.${ANIMATE_MODAL_ROOT_CLASS}, .${ANIMATE_SELECT_DROPDOWN_CLASS}`,
    );
  });

  it("matches event targets inside the modal (nested, .ant-select-input, type=search)", () => {
    expect(isEventInsideAnimateModal(modalButton, null, undefined, false)).toBe(
      true,
    );
    expect(
      isEventInsideAnimateModal(modalButtonLabel, null, undefined, false),
    ).toBe(true);
    expect(isEventInsideAnimateModal(modalRoot, null, undefined, false)).toBe(
      true,
    );
    expect(isEventInsideAnimateModal(modalInput, null, undefined, false)).toBe(
      true,
    );
    expect(isEventInsideAnimateModal(modalSearch, null, undefined, false)).toBe(
      true,
    );
  });

  it("matches event targets inside the portal dropdown", () => {
    expect(isEventInsideAnimateModal(dropdown, null, undefined, false)).toBe(
      true,
    );
    expect(
      isEventInsideAnimateModal(dropdownOption, null, undefined, false),
    ).toBe(true);
    const optLabel = fixture.querySelector("#opt-label")!;
    expect(isEventInsideAnimateModal(optLabel, null, undefined, false)).toBe(
      true,
    );
  });

  it("matches composedPath entries inside modal or dropdown when target is retargeted outside", () => {
    const modalInnerPath = [
      modalButtonLabel,
      modalButton,
      modalWrap,
      modalRoot,
      document.body,
      document,
    ];
    expect(
      isEventInsideAnimateModal(
        outsideButton,
        outsideInput,
        modalInnerPath,
        false,
      ),
    ).toBe(true);

    const dropdownInnerPath = [
      dropdownOption,
      dropdown,
      document.body,
      document,
    ];
    expect(
      isEventInsideAnimateModal(outsideInput, null, dropdownInnerPath, false),
    ).toBe(true);
  });

  it("matches activeElement inside modal or dropdown even when target is null or outside", () => {
    modalButton.focus();
    expect(document.activeElement).toBe(modalButton);
    expect(
      isEventInsideAnimateModal(null, document.activeElement, undefined, false),
    ).toBe(true);
    expect(
      isEventInsideAnimateModal(
        outsideButton,
        document.activeElement,
        [outsideButton, outsideDiv],
        false,
      ),
    ).toBe(true);

    outsideButton.focus();
    expect(isEventInsideAnimateModal(null, modalInput, undefined, false)).toBe(
      true,
    );

    outsideInput.focus();
    expect(
      isEventInsideAnimateModal(
        outsideButton,
        document.activeElement,
        undefined,
        false,
      ),
    ).toBe(false);
  });

  it("matches target=document or document.body only when effective modalOpen is true", () => {
    for (const target of [document, document.body]) {
      expect(
        isEventInsideAnimateModal(
          target,
          outsideInput,
          [outsideInput, outsideDiv],
          true,
        ),
      ).toBe(true);
      expect(isEventInsideAnimateModal(target, null, undefined, true)).toBe(
        true,
      );
      expect(
        isEventInsideAnimateModal(target, outsideInput, [outsideInput], false),
      ).toBe(false);
    }

    expect(
      isEventInsideAnimateModal(window, outsideInput, undefined, true),
    ).toBe(false);
  });

  it("explicit modalOpen=false overrides a visible modal wrap in the DOM", () => {
    expect(modalWrap.isConnected).toBe(true);
    expect(modalWrap.style.display).not.toBe("none");

    expect(
      isEventInsideAnimateModal(
        document,
        outsideInput,
        [outsideInput, outsideDiv],
        false,
      ),
    ).toBe(false);
    expect(
      isEventInsideAnimateModal(document.body, null, [document.body], false),
    ).toBe(false);

    expect(isEventInsideAnimateModal(modalButton, null, undefined, false)).toBe(
      true,
    );
    expect(
      isEventInsideAnimateModal(
        outsideButton,
        null,
        [modalInput, modalWrap, modalRoot],
        false,
      ),
    ).toBe(true);
    expect(isEventInsideAnimateModal(null, modalSearch, undefined, false)).toBe(
      true,
    );
  });

  it("default modalOpen detection checks visible .ant-modal-wrap under modal root class", () => {
    modalWrap.remove();
    expect(isEventInsideAnimateModal(document, outsideInput, undefined)).toBe(
      false,
    );
    expect(
      isEventInsideAnimateModal(document.body, outsideInput, undefined),
    ).toBe(false);

    modalRoot.appendChild(modalWrap);
    modalWrap.style.display = "";
    expect(isEventInsideAnimateModal(document, outsideInput, undefined)).toBe(
      true,
    );
    expect(isEventInsideAnimateModal(document.body, null, undefined)).toBe(
      true,
    );

    modalWrap.style.display = "block";
    expect(isEventInsideAnimateModal(document, outsideInput, undefined)).toBe(
      true,
    );

    modalWrap.style.display = "none";
    expect(isEventInsideAnimateModal(document, outsideInput, undefined)).toBe(
      false,
    );
    expect(isEventInsideAnimateModal(document.body, null, undefined)).toBe(
      false,
    );
    expect(isEventInsideAnimateModal(modalButton, null, undefined)).toBe(true);

    modalWrap.style.display = "";
    const orphanRoot = document.createElement("div");
    const orphanWrap = document.createElement("div");
    orphanWrap.className = "ant-modal-wrap";
    orphanRoot.appendChild(orphanWrap);
    fixture.appendChild(orphanRoot);
    expect(isEventInsideAnimateModal(document, outsideInput, undefined)).toBe(
      true,
    );
    orphanWrap.remove();
    modalWrap.style.display = "none";
    expect(isEventInsideAnimateModal(document, outsideInput, undefined)).toBe(
      false,
    );
  });

  it("does not throw on null, window, document, or non-Element targets and paths", () => {
    expect(isEventInsideAnimateModal(null, null, undefined, false)).toBe(false);
    expect(isEventInsideAnimateModal(null, null, undefined, true)).toBe(false);
    expect(
      isEventInsideAnimateModal(window, null, [window, document], false),
    ).toBe(false);
    expect(isEventInsideAnimateModal(document, null, [window], false)).toBe(
      false,
    );

    const plainObject = {} as EventTarget;
    expect(
      isEventInsideAnimateModal(
        plainObject,
        plainObject as Element,
        [plainObject, window],
        false,
      ),
    ).toBe(false);

    const throwingClosest = {
      closest: () => {
        throw new Error("closest failed");
      },
    } as unknown as EventTarget;
    expect(
      isEventInsideAnimateModal(throwingClosest, null, undefined, false),
    ).toBe(false);
    expect(
      isEventInsideAnimateModal(throwingClosest, null, [modalButton], false),
    ).toBe(true);
  });

  it("works with getKeyboardEventPath on real events without mutating or preventing them", () => {
    modalInput.focus();
    const event = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    const preventDefaultSpy = jest.spyOn(event, "preventDefault");
    const stopPropagationSpy = jest.spyOn(event, "stopPropagation");

    let guardInsideModal: boolean | undefined;
    let guardOutside: boolean | undefined;
    let capturedPath: EventTarget[] = [];

    const listener = (e: Event) => {
      capturedPath = getKeyboardEventPath(e);
      guardInsideModal = isEventInsideAnimateModal(
        e.target,
        document.activeElement,
        capturedPath,
        false,
      );
      guardOutside = isEventInsideAnimateModal(
        outsideButton,
        outsideInput,
        capturedPath,
        false,
      );
    };
    document.addEventListener("keydown", listener);
    try {
      const dispatchResult = modalInput.dispatchEvent(event);
      expect(dispatchResult).toBe(true);
      expect(guardInsideModal).toBe(true);
      expect(guardOutside).toBe(true);
      expect(capturedPath).toContain(modalInput);
      expect(capturedPath).toContain(modalRoot);
      expect(event.defaultPrevented).toBe(false);
      expect(preventDefaultSpy).not.toHaveBeenCalled();
      expect(stopPropagationSpy).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", listener);
    }

    expect(event.defaultPrevented).toBe(false);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
  });
});
