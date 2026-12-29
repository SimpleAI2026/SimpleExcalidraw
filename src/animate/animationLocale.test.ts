import { setLanguage, t } from "../i18n";
import en from "../locales/en.json";
import zhCN from "../locales/zh-CN.json";
import zhTW from "../locales/zh-TW.json";
import zhHK from "../locales/zh-HK.json";
import jaJP from "../locales/ja-JP.json";
import esES from "../locales/es-ES.json";
import euES from "../locales/eu-ES.json";

const EN = { code: "en", label: "English" };

const ALL_ANIMATION_KEYS = [
  "animateTitle",
  "animatePlay",
  "animatePause",
  "animateResume",
  "animateReplay",
  "animateDuration",
  "animateLoop",
  "animateEmptyDisabled",
  "animateError",
  "animateRetry",
] as const;

const locales = {
  en,
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  "zh-HK": zhHK,
  "ja-JP": jaJP,
  "es-ES": esES,
  "eu-ES": euES,
};

describe("animation locales", () => {
  afterEach(async () => {
    await setLanguage(EN);
  });

  it("all 7 locale objects are present and no animation value contains {defaultValue}", () => {
    for (const [code, data] of Object.entries(locales)) {
      expect(data).toBeTruthy();
      expect(typeof data.other).toBe("object");
      const other = data.other as Record<string, unknown>;
      for (const key of Object.keys(other)) {
        if (key.startsWith("animate")) {
          expect(typeof other[key]).toBe("string");
          expect(String(other[key]).length).toBeGreaterThan(0);
          expect(other[key]).not.toContain("{defaultValue}");
        }
      }
      expect(code.length).toBeGreaterThan(0);
    }
  });

  it("en and zh-CN contain all 10 animation keys with non-empty strings", () => {
    for (const data of [en, zhCN]) {
      const other = data.other as Record<string, unknown>;
      for (const key of ALL_ANIMATION_KEYS) {
        expect(typeof other[key]).toBe("string");
        expect((other[key] as string).trim().length).toBeGreaterThan(0);
        expect(other[key]).not.toContain("{defaultValue}");
      }
    }
  });

  it("zh-TW and zh-HK have Traditional Chinese values and omit animateResume", () => {
    for (const data of [zhTW, zhHK]) {
      const other = data.other as Record<string, unknown>;
      expect(other.animateTitle).toBe("Excalidraw 動畫");
      expect(other.animatePause).toBe("暫停");
      expect(other.animateEmptyDisabled).toBe("空白畫布無法播放動畫");
      expect("animateResume" in other).toBe(false);
      expect(other.animateTitle).not.toBe(en.other.animateTitle);
    }
  });

  it("ja-JP, es-ES and eu-ES omit new keys so fallback handles them", () => {
    for (const data of [jaJP, esES, euES]) {
      const other = data.other as Record<string, unknown>;
      expect("animateResume" in other).toBe(false);
      expect("animateError" in other).toBe(false);
      expect("animateRetry" in other).toBe(false);
      expect(other.animatePlay).toBeTruthy();
      expect(other.animatePause).toBeTruthy();
    }
  });

  it("setLanguage ja-JP falls back animateResume/animateError/animateRetry to English via t()", async () => {
    await setLanguage({ code: "ja-JP", label: "日本語" });
    expect(t("other.animateResume")).toBe("Play");
    expect(t("other.animateError")).toBe(en.other.animateError);
    expect(t("other.animateRetry")).toBe(en.other.animateRetry);
    expect(t("other.animatePause")).toBe(jaJP.other.animatePause);
    expect(t("other.animateResume")).not.toBe("{defaultValue}");
  });

  it("setLanguage zh-TW and zh-HK expose Traditional Chinese strings via t()", async () => {
    for (const lang of [
      { code: "zh-TW", label: "繁體中文" },
      { code: "zh-HK", label: "香港繁體中文" },
    ]) {
      await setLanguage(lang);
      expect(t("other.animateTitle")).toBe("Excalidraw 動畫");
      expect(t("other.animatePause")).toBe("暫停");
      expect(t("other.animateEmptyDisabled")).toBe("空白畫布無法播放動畫");
      expect(t("other.animateResume")).toBe("Play");
    }
  });

  it("setLanguage zh-CN and en expose exact animation strings", async () => {
    await setLanguage({ code: "zh-CN", label: "简体中文" });
    expect(t("other.animateResume")).toBe("播放");
    expect(t("other.animateRetry")).toBe("重试");
    expect(t("other.animatePause")).toBe("暂停");
    expect(t("other.animatePlay")).toBe("播放动画");
    expect(t("other.animateReplay")).toBe("重播");

    await setLanguage(EN);
    expect(t("other.animateResume")).toBe("Play");
    expect(t("other.animateRetry")).toBe("Retry");
    expect(t("other.animatePause")).toBe("Pause");
    expect(t("other.animatePlay")).toBe("Play Animation");
    expect(t("other.animateReplay")).toBe("Replay");
  });
});
