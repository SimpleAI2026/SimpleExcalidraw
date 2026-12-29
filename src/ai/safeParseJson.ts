import { jsonrepair } from "jsonrepair";

export function safeParseJson(input: string): any {
  try {
    const repaired = jsonrepair(input);
    return JSON.parse(repaired);
  } catch {
    const fenced =
      input.match(/```json\s*([\s\S]*?)```/i) ||
      input.match(/```([\s\S]*?)```/);
    if (fenced) {
      try {
        const repaired = jsonrepair(fenced[1]);
        return JSON.parse(repaired);
      } catch {}
    }
    const startObj = input.indexOf("{");
    const endObj = input.lastIndexOf("}");
    if (startObj !== -1 && endObj !== -1 && endObj > startObj) {
      try {
        const repaired = jsonrepair(input.slice(startObj, endObj + 1));
        return JSON.parse(repaired);
      } catch {}
    }
    const startArr = input.indexOf("[");
    const endArr = input.lastIndexOf("]");
    if (startArr !== -1 && endArr !== -1 && endArr > startArr) {
      try {
        const repaired = jsonrepair(input.slice(startArr, endArr + 1));
        return JSON.parse(repaired);
      } catch {}
    }
    return null;
  }
}
