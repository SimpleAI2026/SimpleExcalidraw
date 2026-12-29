import { safeParseJson } from "./safeParseJson";
import { DEFAULT_CHAT_SYSTEM_PROMPT } from "./chatPrompt";

describe("safeParseJson", () => {
  it("parses plain JSON arrays and objects", () => {
    expect(safeParseJson('[{"type":"rectangle","x":0,"y":0}]')).toEqual([
      { type: "rectangle", x: 0, y: 0 },
    ]);
    expect(safeParseJson('{"a":1,"b":"text"}')).toEqual({ a: 1, b: "text" });
  });

  it("parses markdown code fences with or without json tag", () => {
    expect(safeParseJson("```json\n[1, 2,]\n```")).toEqual([1, 2]);
    expect(safeParseJson('```\n{"b": 2}\n```')).toEqual({ b: 2 });
  });

  it("extracts JSON embedded in surrounding explanatory text", () => {
    expect(safeParseJson('Result: {"a": 1,} and [unclosed')).toEqual({ a: 1 });
    expect(safeParseJson("Result: [1, 2, 3] end")).toEqual([1, 2, 3]);
  });

  it("returns {elements} wrapper objects unchanged", () => {
    const input = '{"elements": [{"type": "rectangle", "x": 1, "y": 2,}],}';
    expect(safeParseJson(input)).toEqual({
      elements: [{ type: "rectangle", x: 1, y: 2 }],
    });
  });

  it("repairs trailing commas", () => {
    expect(
      safeParseJson('[{"type":"rectangle",},{"type":"ellipse",},]'),
    ).toEqual([{ type: "rectangle" }, { type: "ellipse" }]);
    expect(safeParseJson('{"type":"rectangle","x":1,}')).toEqual({
      type: "rectangle",
      x: 1,
    });
  });

  it("returns null for completely invalid or empty input", () => {
    expect(safeParseJson("")).toBeNull();
    expect(safeParseJson("   ")).toBeNull();
    expect(safeParseJson("function evil() { alert(1); }")).toBeNull();
    expect(safeParseJson('{"fn": function(){ alert(1); }}')).toBeNull();
    expect(safeParseJson("```json\n\n```")).toBeNull();
  });

  it("never executes code embedded in alert or function strings", () => {
    const globalFlag = "__safeParseJsonPwned";
    const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});
    try {
      (globalThis as any)[globalFlag] = false;
      const payloads = [
        `alert("xss"); globalThis.${globalFlag} = true;`,
        `(function(){ globalThis.${globalFlag} = true; alert(1); return [1, 2]; })()`,
        `{"fn": function(){ globalThis.${globalFlag} = true; alert(1); }}`,
        `(() => { globalThis.${globalFlag} = true; })()`,
      ];
      for (const payload of payloads) {
        expect(() => safeParseJson(payload)).not.toThrow();
      }
      expect((globalThis as any)[globalFlag]).toBe(false);
      expect(alertSpy).not.toHaveBeenCalled();
    } finally {
      alertSpy.mockRestore();
      delete (globalThis as any)[globalFlag];
    }
  });
});

describe("DEFAULT_CHAT_SYSTEM_PROMPT", () => {
  it("describes tool-driven append-only behavior without canvas or language snapshots", () => {
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("SimpleExcalidraw");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("get_selection");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("get_scene_summary");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("insert_elements");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).not.toContain("zh-CN");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).not.toContain("{defaultValue}");
  });
});
