/**
 * SimpleChat 宿主工具：读取选区 / 场景摘要，并插入元素（绝不静默整页替换）。
 */
import { randomId } from "../random";
import { restoreElements } from "../data/restore";
import { getCommonBounds } from "../element/bounds";
import { safeParseJson } from "./safeParseJson";
import { DEFAULT_CHAT_SYSTEM_PROMPT } from "./chatPrompt";
import type { ExcalidrawElement } from "../element/types";
import type { ExcalidrawImperativeAPI } from "../types";
import type { SimpleChatTool } from "../components/SimpleChatSidebar";

export { DEFAULT_CHAT_SYSTEM_PROMPT };

export type ChatToolsDeps = {
  getExcalidrawAPI: () => ExcalidrawImperativeAPI | null | undefined;
  getLanguage?: () => string;
};

const INSERT_GAP_PX = 48;
const MAX_RANDOM_ID_ATTEMPTS = 10;

const createIdAllocator = () => {
  const used = new Set<string>();
  let serial = 0;

  const allocate = (): string => {
    for (let attempt = 0; attempt < MAX_RANDOM_ID_ATTEMPTS; attempt++) {
      const candidate = randomId();
      if (
        typeof candidate === "string" &&
        candidate.length > 0 &&
        !used.has(candidate)
      ) {
        used.add(candidate);
        return candidate;
      }
    }
    let candidate = `id-${++serial}`;
    while (used.has(candidate)) {
      candidate = `id-${++serial}`;
    }
    used.add(candidate);
    return candidate;
  };

  return { allocate };
};

/** 为插入元素分配全新 id，只重映射本次插入内部的绑定 / 分组 / 容器 / frame 引用。 */
export const withNewIds = (
  elements: readonly ExcalidrawElement[],
): ExcalidrawElement[] => {
  const allocator = createIdAllocator();
  const idMap = new Map<string, string>();
  const groupIdMap = new Map<string, string>();

  const newIds = elements.map(() => allocator.allocate());
  elements.forEach((el, index) => {
    if (typeof el.id === "string" && !idMap.has(el.id)) {
      idMap.set(el.id, newIds[index]);
    }
    if (Array.isArray(el.groupIds)) {
      for (const gid of el.groupIds) {
        if (typeof gid === "string" && !groupIdMap.has(gid)) {
          groupIdMap.set(gid, allocator.allocate());
        }
      }
    }
  });

  return elements.map((el, index) => {
    const next: Record<string, any> = { ...el, id: newIds[index] };

    next.groupIds = Array.isArray(el.groupIds)
      ? el.groupIds
          .filter(
            (gid): gid is string =>
              typeof gid === "string" && groupIdMap.has(gid),
          )
          .map((gid) => groupIdMap.get(gid)!)
      : [];

    const containerId = (el as any).containerId;
    next.containerId =
      typeof containerId === "string" &&
      containerId.length > 0 &&
      idMap.has(containerId)
        ? idMap.get(containerId)!
        : null;

    const frameId = (el as any).frameId;
    next.frameId =
      typeof frameId === "string" && frameId.length > 0 && idMap.has(frameId)
        ? idMap.get(frameId)!
        : null;

    if (Array.isArray(el.boundElements)) {
      next.boundElements = el.boundElements
        .filter((b: any) => b && typeof b.id === "string" && idMap.has(b.id))
        .map((b: any) => ({ ...b, id: idMap.get(b.id)! }));
    }

    const startBinding = (el as any).startBinding;
    next.startBinding =
      startBinding &&
      typeof startBinding.elementId === "string" &&
      idMap.has(startBinding.elementId)
        ? { ...startBinding, elementId: idMap.get(startBinding.elementId)! }
        : null;

    const endBinding = (el as any).endBinding;
    next.endBinding =
      endBinding &&
      typeof endBinding.elementId === "string" &&
      idMap.has(endBinding.elementId)
        ? { ...endBinding, elementId: idMap.get(endBinding.elementId)! }
        : null;

    return next as ExcalidrawElement;
  });
};

const shiftElementsWithoutOverlap = (
  inserted: ExcalidrawElement[],
  existing: readonly ExcalidrawElement[],
): ExcalidrawElement[] => {
  if (!inserted.length || !existing.length) {
    return inserted;
  }
  const [curMinX, curMinY, curMaxX, curMaxY] = getCommonBounds(existing);
  const [insMinX, insMinY, insMaxX, insMaxY] = getCommonBounds(inserted);
  const hasFiniteBounds = [
    curMinX,
    curMinY,
    curMaxX,
    curMaxY,
    insMinX,
    insMinY,
    insMaxX,
    insMaxY,
  ].every((n) => Number.isFinite(n));
  if (!hasFiniteBounds) {
    return inserted;
  }

  const overlaps =
    insMinX < curMaxX + INSERT_GAP_PX &&
    insMaxX > curMinX - INSERT_GAP_PX &&
    insMinY < curMaxY + INSERT_GAP_PX &&
    insMaxY > curMinY - INSERT_GAP_PX;
  if (!overlaps) {
    return inserted;
  }

  const dx = curMaxX + INSERT_GAP_PX - insMinX;
  const dy = curMinY - insMinY;
  return inserted.map((el) => ({
    ...el,
    x: el.x + dx,
    y: el.y + dy,
  }));
};

const summarizeElement = (el: ExcalidrawElement) => {
  const base: Record<string, unknown> = {
    id: el.id,
    type: el.type,
    x: Math.round(el.x),
    y: Math.round(el.y),
    width: Math.round((el as any).width || 0),
    height: Math.round((el as any).height || 0),
  };
  if ((el as any).text) {
    base.text = String((el as any).text).slice(0, 120);
  }
  if ((el as any).frameId) {
    base.frameId = (el as any).frameId;
  }
  return base;
};

const normalizeElementsArray = (parsed: any): any[] | null => {
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (parsed && typeof parsed === "object" && Array.isArray(parsed.elements)) {
    return parsed.elements;
  }
  return null;
};

export function createExcalidrawChatTools({
  getExcalidrawAPI,
  getLanguage,
}: ChatToolsDeps): SimpleChatTool[] {
  return [
    {
      name: "get_selection",
      description:
        "读取当前画布选中的元素摘要（类型、位置、文本等）。改图前先调用以了解选区。",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      handler: async () => {
        const api = getExcalidrawAPI?.();
        if (!api) {
          return { ok: false, error: "Excalidraw API 尚未就绪" };
        }
        const appState = api.getAppState();
        const selectedIds = appState?.selectedElementIds || {};
        const selected = api
          .getSceneElements()
          .filter((el) => selectedIds[el.id] && !el.isDeleted);
        return {
          ok: true,
          count: selected.length,
          elements: selected.slice(0, 80).map(summarizeElement),
        };
      },
    },
    {
      name: "get_scene_summary",
      description:
        "返回当前画布名、首选输出语言、元素类型统计与有效选中数，回答画布问题或改图前按需调用。",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      handler: async () => {
        const api = getExcalidrawAPI?.();
        if (!api) {
          return { ok: false, error: "Excalidraw API 尚未就绪" };
        }
        const elements = api.getSceneElements();
        const byType: Record<string, number> = {};
        for (const el of elements) {
          byType[el.type] = (byType[el.type] || 0) + 1;
        }
        const appState = api.getAppState();
        const selectedCount = Object.values(
          appState?.selectedElementIds || {},
        ).filter(Boolean).length;
        const name = (appState as any)?.name || document.title || "canvas";
        return {
          ok: true,
          name,
          language: getLanguage?.() || "zh-CN",
          total: elements.length,
          selectedCount,
          byType,
          sample: elements.slice(0, 40).map(summarizeElement),
        };
      },
    },
    {
      name: "insert_elements",
      description:
        "将 Excalidraw 元素 JSON 数组插入当前画布（追加，不会整页替换）。传入 elements 数组或 { elements: [...] }。会补全默认字段、重新分配 id 并自动避让已有内容。",
      parameters: {
        type: "object",
        properties: {
          elements: {
            type: "array",
            items: { type: "object" },
            description:
              "Excalidraw 元素对象数组（追加插入，自动补全默认字段、重映射内部 ID 并避让现有内容）",
          },
        },
        required: ["elements"],
        additionalProperties: false,
      },
      handler: async (args: any = {}) => {
        const api = getExcalidrawAPI?.();
        if (!api) {
          return { ok: false, error: "Excalidraw API 尚未就绪" };
        }

        let raw = args?.elements ?? args;
        if (typeof raw === "string") {
          raw = safeParseJson(raw);
          if (raw == null) {
            return { ok: false, error: "elements 不是合法 JSON" };
          }
        }

        const arr = normalizeElementsArray(raw);
        if (!arr || !arr.length) {
          return { ok: false, error: "未提供可插入的 elements 数组" };
        }

        const allValid = arr.every(
          (el) =>
            el &&
            typeof el === "object" &&
            !Array.isArray(el) &&
            typeof el.type === "string",
        );
        if (!allValid) {
          return {
            ok: false,
            error: "elements 中每项都必须是含 type 字段的 Excalidraw 元素对象",
          };
        }

        let remapped: ExcalidrawElement[];
        try {
          const restored = restoreElements(
            arr as ExcalidrawElement[],
            null,
            true,
          );
          if (!restored || !restored.length) {
            return {
              ok: false,
              error: "elements 中没有有效的 Excalidraw 元素",
            };
          }
          remapped = withNewIds(restored);
        } catch (error: any) {
          return {
            ok: false,
            error: `恢复元素失败: ${error?.message || String(error)}`,
          };
        }

        const current = api.getSceneElements();
        const placed = shiftElementsWithoutOverlap(remapped, current);
        try {
          api.updateScene({
            elements: [...current, ...placed],
          });
        } catch (error: any) {
          return {
            ok: false,
            error: `更新画布失败: ${error?.message || String(error)}`,
          };
        }

        return {
          ok: true,
          inserted: placed.length,
          ids: placed.map((el) => el.id),
        };
      },
    },
  ];
}
