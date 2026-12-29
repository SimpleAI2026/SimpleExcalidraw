import * as randomModule from "../random";
import * as restoreModule from "../data/restore";
import { createExcalidrawChatTools, withNewIds } from "./simpleChatTools";
import type { ExcalidrawElement } from "../element/types";
import type { ExcalidrawImperativeAPI } from "../types";
import type { SimpleChatTool } from "../components/SimpleChatSidebar";

const makeElement = (overrides: Record<string, any> = {}): ExcalidrawElement =>
  ({
    id: "el-1",
    type: "rectangle",
    x: 0,
    y: 0,
    width: 100,
    height: 80,
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "hachure",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    groupIds: [],
    roundness: null,
    seed: 1,
    version: 1,
    versionNonce: 1,
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    ...overrides,
  } as unknown as ExcalidrawElement);

type MockApiOptions = {
  sceneElements?: ExcalidrawElement[];
  appState?: Record<string, any>;
  updateSceneImpl?: (payload: any) => void;
  onCall?: (name: string) => void;
};

const createMockApi = (opts: MockApiOptions = {}) => {
  const scene = [...(opts.sceneElements ?? [])];
  const appState = {
    selectedElementIds: {},
    ...opts.appState,
  };
  const apiMock = {
    getSceneElements: jest.fn(() => {
      opts.onCall?.("getSceneElements");
      return scene;
    }),
    getAppState: jest.fn(() => appState),
    updateScene: jest.fn((payload: any) => {
      opts.onCall?.("updateScene");
      opts.updateSceneImpl?.(payload);
    }),
  };
  return {
    api: apiMock as unknown as ExcalidrawImperativeAPI,
    apiMock,
    scene,
  };
};

const getTool = (tools: SimpleChatTool[], name: string): SimpleChatTool => {
  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    throw new Error(`tool not found: ${name}`);
  }
  return tool;
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe("insert_elements schema", () => {
  it("declares elements as an array of objects with strict root contract", () => {
    const tools = createExcalidrawChatTools({ getExcalidrawAPI: () => null });
    const insert = getTool(tools, "insert_elements");
    const params = insert.parameters as any;
    expect(params.type).toBe("object");
    expect(params.properties.elements.type).toBe("array");
    expect(params.properties.elements.items.type).toBe("object");
    expect(typeof params.properties.elements.description).toBe("string");
    expect(params.required).toEqual(["elements"]);
    expect(params.additionalProperties).toBe(false);
  });
});

describe("get_selection", () => {
  it("only counts truthy selected non-deleted elements", async () => {
    const elements = [
      makeElement({ id: "a" }),
      makeElement({ id: "b" }),
      makeElement({ id: "c", isDeleted: true }),
    ];
    const { api } = createMockApi({
      sceneElements: elements,
      appState: { selectedElementIds: { a: true, b: false, c: true } },
    });
    const tools = createExcalidrawChatTools({ getExcalidrawAPI: () => api });
    const res = await getTool(tools, "get_selection").handler({});
    expect(res.ok).toBe(true);
    expect(res.count).toBe(1);
    expect(res.elements.map((e: any) => e.id)).toEqual(["a"]);
  });

  it("caps summaries at 80 elements and text at 120 chars", async () => {
    const selectedElementIds: Record<string, boolean> = {};
    const elements = Array.from({ length: 90 }, (_, i) => {
      const id = `sel-${i}`;
      selectedElementIds[id] = true;
      return makeElement({ id, type: "text", text: "x".repeat(200) });
    });
    const { api } = createMockApi({
      sceneElements: elements,
      appState: { selectedElementIds },
    });
    const tools = createExcalidrawChatTools({ getExcalidrawAPI: () => api });
    const res = await getTool(tools, "get_selection").handler();
    expect(res.count).toBe(90);
    expect(res.elements).toHaveLength(80);
    expect(res.elements[0].text).toHaveLength(120);
  });
});

describe("get_scene_summary", () => {
  it("returns getLanguage language, name and truthy selectedCount", async () => {
    const elements = [
      makeElement({ id: "a", type: "rectangle" }),
      makeElement({ id: "b", type: "ellipse" }),
      makeElement({ id: "c", type: "rectangle" }),
    ];
    const { api } = createMockApi({
      sceneElements: elements,
      appState: {
        name: "架构画布A",
        selectedElementIds: { a: true, b: false, missing: false },
      },
    });
    const tools = createExcalidrawChatTools({
      getExcalidrawAPI: () => api,
      getLanguage: () => "en-US",
    });
    const res = await getTool(tools, "get_scene_summary").handler();
    expect(res).toMatchObject({
      ok: true,
      name: "架构画布A",
      language: "en-US",
      total: 3,
      selectedCount: 1,
      byType: { rectangle: 2, ellipse: 1 },
    });
    expect(res.sample).toHaveLength(3);
  });

  it("defaults language to zh-CN and falls back for name", async () => {
    const prevTitle = document.title;
    document.title = "";
    try {
      const { api } = createMockApi({
        sceneElements: Array.from({ length: 45 }, (_, i) =>
          makeElement({ id: `e${i}` }),
        ),
        appState: { name: "", selectedElementIds: { a: false } },
      });
      const tools = createExcalidrawChatTools({ getExcalidrawAPI: () => api });
      const res = await getTool(tools, "get_scene_summary").handler();
      expect(res.language).toBe("zh-CN");
      expect(res.name).toBe("canvas");
      expect(res.sample).toHaveLength(40);
      expect(res.selectedCount).toBe(0);
    } finally {
      document.title = prevTitle;
    }
  });
});

describe("API unavailable", () => {
  it.each([null, undefined])(
    "all tools resolve {ok:false, error} without throwing when api is %p",
    async (apiValue) => {
      const tools = createExcalidrawChatTools({
        getExcalidrawAPI: () => apiValue,
      });
      for (const tool of tools) {
        const args =
          tool.name === "insert_elements"
            ? { elements: [{ type: "rectangle", x: 0, y: 0 }] }
            : {};
        await expect(tool.handler(args)).resolves.toMatchObject({
          ok: false,
        });
        const result = await tool.handler(args);
        expect(result.ok).toBe(false);
        expect(typeof result.error).toBe("string");
        expect(result.error.length).toBeGreaterThan(0);
      }
    },
  );
});

describe("withNewIds and ID allocator", () => {
  it("terminates with unique element and group ids when randomId always collides", () => {
    jest.spyOn(randomModule, "randomId").mockReturnValue("collision");
    const input = Array.from({ length: 25 }, (_, i) =>
      makeElement({
        id: `src-${i}`,
        groupIds: ["shared-group", `group-${i}`],
      }),
    );
    const out = withNewIds(input);
    const elementIds = out.map((el) => el.id);
    const groupIds = out.flatMap((el) => el.groupIds);

    const uniqueGroupIds = [...new Set(groupIds)];
    expect(uniqueGroupIds).toHaveLength(26);
    expect(new Set(elementIds).size).toBe(25);
    expect(new Set([...elementIds, ...uniqueGroupIds]).size).toBe(
      elementIds.length + uniqueGroupIds.length,
    );
    expect(elementIds[0]).toBe("collision");
    for (const el of out) {
      expect(el.groupIds).not.toContain("shared-group");
      expect(el.groupIds).toHaveLength(2);
    }
    expect(out[0].groupIds[0]).toBe(out[1].groupIds[0]);
  });

  it("keeps output ids unique for duplicate input ids and maps references to first occurrence", () => {
    const input = [
      makeElement({ id: "dup", x: 10 }),
      makeElement({ id: "dup", x: 200 }),
      makeElement({
        id: "arrow-1",
        type: "arrow",
        points: [
          [0, 0],
          [100, 0],
        ],
        startBinding: { elementId: "dup", focus: 0, gap: 2 },
        endBinding: { elementId: "dup", focus: 0, gap: 2 },
      }),
    ];
    const out = withNewIds(input);
    expect(out[0].id).not.toBe(out[1].id);
    expect(new Set(out.map((el) => el.id)).size).toBe(3);
    expect((out[2] as any).startBinding?.elementId).toBe(out[0].id);
    expect((out[2] as any).endBinding?.elementId).toBe(out[0].id);
  });

  it("handles non-string old ids safely without throwing", () => {
    const input = [
      makeElement({ id: 123 as any, groupIds: [null, "g-ok"] }),
      makeElement({ id: undefined as any }),
    ];
    const out = withNewIds(input);
    expect(out[0].id).toBeTruthy();
    expect(out[1].id).toBeTruthy();
    expect(out[0].id).not.toBe(out[1].id);
    expect(out[0].groupIds).toHaveLength(1);
    expect(out[0].groupIds[0]).not.toBe("g-ok");
  });

  it("remaps internal references and nulls/filters external references", () => {
    const input = [
      makeElement({
        id: "c1",
        boundElements: [
          { type: "text", id: "t1" },
          { type: "arrow", id: "ext-arrow" },
        ],
        groupIds: ["g-shared"],
      }),
      makeElement({
        id: "t1",
        type: "text",
        text: "hi",
        containerId: "c1",
        groupIds: ["g-shared", "g2"],
      }),
      makeElement({ id: "g-member", groupIds: ["g2"] }),
      makeElement({ id: "f1", type: "frame" as any }),
      makeElement({ id: "r-in", frameId: "f1", groupIds: [] }),
      makeElement({
        id: "r-out",
        containerId: "ext-container",
        frameId: "ext-frame",
        groupIds: [],
      }),
      makeElement({
        id: "r-null",
        containerId: "",
        frameId: "",
        boundElements: undefined,
      }),
      makeElement({
        id: "ar-1",
        type: "arrow",
        points: [
          [0, 0],
          [50, 50],
        ],
        startBinding: { elementId: "r-in", focus: 0.25, gap: 8 },
        endBinding: { elementId: "ext-node", focus: 0, gap: 4 },
      }),
    ];

    const out = withNewIds(input);
    const byOldIndex = (i: number) => out[i] as any;

    const newC1 = byOldIndex(0).id;
    const newT1 = byOldIndex(1).id;
    const newF1 = byOldIndex(3).id;
    const newRIn = byOldIndex(4).id;

    expect(byOldIndex(0).groupIds[0]).toBe(byOldIndex(1).groupIds[0]);
    expect(byOldIndex(1).groupIds[1]).toBe(byOldIndex(2).groupIds[0]);
    for (const el of out) {
      expect(el.groupIds).not.toContain("g-shared");
      expect(el.groupIds).not.toContain("g2");
      expect(el.id).not.toBe("g-shared");
    }

    expect(byOldIndex(1).containerId).toBe(newC1);
    expect(byOldIndex(5).containerId).toBeNull();
    expect(byOldIndex(6).containerId).toBeNull();

    expect(byOldIndex(4).frameId).toBe(newF1);
    expect(byOldIndex(5).frameId).toBeNull();
    expect(byOldIndex(6).frameId).toBeNull();

    expect(byOldIndex(0).boundElements).toEqual([{ type: "text", id: newT1 }]);
    expect(byOldIndex(6).boundElements).toBeUndefined();

    expect(byOldIndex(7).startBinding).toEqual({
      elementId: newRIn,
      focus: 0.25,
      gap: 8,
    });
    expect(byOldIndex(7).endBinding).toBeNull();
  });
});

describe("insert_elements handler", () => {
  it("accepts fenced JSON with trailing commas wrapped in {elements}", async () => {
    const { api, apiMock } = createMockApi();
    const tools = createExcalidrawChatTools({ getExcalidrawAPI: () => api });
    const insert = getTool(tools, "insert_elements");
    const payload =
      '```json\n{"elements": [{"type":"rectangle","x":10,"y":20,"width":100,"height":50,},],}\n```';
    const res = await insert.handler({ elements: payload });
    expect(res.ok).toBe(true);
    expect(res.inserted).toBe(1);
    expect(res.ids).toHaveLength(1);
    expect(apiMock.updateScene).toHaveBeenCalledTimes(1);
    const sceneArg = apiMock.updateScene.mock.calls[0][0].elements;
    expect(sceneArg).toHaveLength(1);
    expect(sceneArg[0].type).toBe("rectangle");
  });

  it("accepts stringified array and bare args array", async () => {
    const { api, apiMock } = createMockApi();
    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const res1 = await insert.handler(
      JSON.stringify([{ type: "ellipse", x: 1, y: 2, width: 30, height: 40 }]),
    );
    expect(res1.ok).toBe(true);
    const res2 = await insert.handler([
      { type: "rectangle", x: 500, y: 500, width: 30, height: 40 },
    ]);
    expect(res2.ok).toBe(true);
    expect(apiMock.updateScene).toHaveBeenCalledTimes(2);
  });

  it("remaps duplicate input ids, internal bindings and drops external bindings end-to-end", async () => {
    const { api, apiMock } = createMockApi();
    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const res = await insert.handler({
      elements: [
        { id: "dup", type: "rectangle", x: 0, y: 0, width: 50, height: 50 },
        { id: "dup", type: "rectangle", x: 100, y: 0, width: 50, height: 50 },
        {
          id: "ar",
          type: "arrow",
          x: 0,
          y: 80,
          width: 80,
          height: 10,
          points: [
            [0, 0],
            [80, 0],
          ],
          startBinding: { elementId: "dup", focus: 0, gap: 1 },
          endBinding: { elementId: "outside", focus: 0, gap: 1 },
        },
      ],
    });
    expect(res.ok).toBe(true);
    expect(new Set(res.ids).size).toBe(3);
    const nextScene = apiMock.updateScene.mock.calls[0][0].elements;
    const [firstNew, , arrowNew] = nextScene;
    expect(arrowNew.startBinding.elementId).toBe(firstNew.id);
    expect(arrowNew.endBinding).toBeNull();
  });

  it("rejects bad JSON, non-array, empty array and objects without type without touching scene", async () => {
    const existing = [makeElement({ id: "keep" })];
    const { api, apiMock } = createMockApi({ sceneElements: existing });
    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const badInputs = [
      { elements: '{"fn": function(){ alert(1); }}' },
      { elements: "not a json structure" },
      { elements: [] },
      { elements: [{ x: 1, y: 2 }] },
      {
        elements: [
          { type: "rectangle", x: 0, y: 0, width: 10, height: 10 },
          { x: 5, y: 5 },
        ],
      },
      { elements: [123, null] },
      { elements: "12345" },
      {},
    ];
    for (const input of badInputs) {
      const res = await insert.handler(input);
      expect(res.ok).toBe(false);
      expect(typeof res.error).toBe("string");
    }
    expect(apiMock.updateScene).not.toHaveBeenCalled();
    expect(existing).toHaveLength(1);
  });

  it("does not update scene when restoreElements yields empty result or throws", async () => {
    const { api, apiMock } = createMockApi();
    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const tinyRes = await insert.handler({
      elements: [{ type: "rectangle", x: 0, y: 0, width: 0, height: 0 }],
    });
    expect(tinyRes.ok).toBe(false);

    jest.spyOn(restoreModule, "restoreElements").mockImplementationOnce(() => {
      throw new Error("restore exploded");
    });
    const throwRes = await insert.handler({
      elements: [{ type: "rectangle", x: 0, y: 0, width: 10, height: 10 }],
    });
    expect(throwRes.ok).toBe(false);
    expect(throwRes.error).toContain("restore exploded");
    expect(apiMock.updateScene).not.toHaveBeenCalled();
  });

  it("returns ok:false without fabricated success when updateScene throws", async () => {
    const { api, apiMock } = createMockApi({
      updateSceneImpl: () => {
        throw new Error("scene write failed");
      },
    });
    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const res = await insert.handler({
      elements: [{ type: "rectangle", x: 0, y: 0, width: 40, height: 40 }],
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("scene write failed");
    expect(res.inserted).toBeUndefined();
    expect(apiMock.updateScene).toHaveBeenCalledTimes(1);
  });

  it("only appends, preserves existing scene objects, shifts overlap by 48px, and reads scene right before updateScene", async () => {
    const existing = [
      makeElement({ id: "keep-1", x: 0, y: 0, width: 100, height: 100 }),
      makeElement({ id: "keep-2", x: 30, y: 20, width: 40, height: 40 }),
    ];
    const snapshotBefore = JSON.stringify(existing);
    const calls: string[] = [];
    let microtaskRan = false;
    let microtaskRanBeforeUpdate: boolean | null = null;

    const { api, apiMock } = createMockApi({
      sceneElements: existing,
      onCall: (name) => calls.push(name),
      updateSceneImpl: () => {
        microtaskRanBeforeUpdate = microtaskRan;
      },
    });
    apiMock.getSceneElements.mockImplementation(() => {
      calls.push("getSceneElements");
      queueMicrotask(() => {
        microtaskRan = true;
      });
      return existing;
    });

    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const res = await insert.handler({
      elements: [{ type: "rectangle", x: 10, y: 10, width: 50, height: 50 }],
    });

    expect(res.ok).toBe(true);
    expect(res.inserted).toBe(1);
    expect(apiMock.updateScene).toHaveBeenCalledTimes(1);

    expect(calls[calls.length - 2]).toBe("getSceneElements");
    expect(calls[calls.length - 1]).toBe("updateScene");
    expect(microtaskRanBeforeUpdate).toBe(false);

    const updatedElements = apiMock.updateScene.mock.calls[0][0].elements;
    expect(updatedElements).toHaveLength(3);
    expect(updatedElements[0]).toBe(existing[0]);
    expect(updatedElements[1]).toBe(existing[1]);

    const placed = updatedElements[2];
    expect(placed.id).toBe(res.ids[0]);
    expect(placed.x - 100).toBe(48);
    expect(placed.y).toBe(0);

    expect(existing[0].id).toBe("keep-1");
    expect(existing[0].x).toBe(0);
    expect(existing[0].y).toBe(0);
    expect(existing.length).toBe(2);
    expect(JSON.stringify(existing)).toBe(snapshotBefore);
  });

  it("does not shift non-overlapping insertions or introduce NaN for non-finite bounds", async () => {
    const farExisting = [
      makeElement({ id: "far", x: 1000, y: 1000, width: 100, height: 100 }),
    ];
    const { api, apiMock } = createMockApi({ sceneElements: farExisting });
    const insert = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => api }),
      "insert_elements",
    );
    const res1 = await insert.handler({
      elements: [{ type: "rectangle", x: 10, y: 10, width: 50, height: 50 }],
    });
    expect(res1.ok).toBe(true);
    expect(apiMock.updateScene.mock.calls[0][0].elements[1].x).toBe(10);
    expect(apiMock.updateScene.mock.calls[0][0].elements[1].y).toBe(10);

    const infiniteExisting = [
      makeElement({ id: "inf", x: 0, y: 0, width: Infinity, height: 100 }),
    ];
    const second = createMockApi({ sceneElements: infiniteExisting });
    const insert2 = getTool(
      createExcalidrawChatTools({ getExcalidrawAPI: () => second.api }),
      "insert_elements",
    );
    const res2 = await insert2.handler({
      elements: [{ type: "rectangle", x: 5, y: 7, width: 40, height: 40 }],
    });
    expect(res2.ok).toBe(true);
    const placed = second.apiMock.updateScene.mock.calls[0][0].elements[1];
    expect(placed.x).toBe(5);
    expect(placed.y).toBe(7);
    expect(Number.isFinite(placed.x)).toBe(true);
    expect(Number.isFinite(placed.y)).toBe(true);
  });
});
