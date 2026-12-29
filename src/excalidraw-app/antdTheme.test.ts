import fs from "fs";
import path from "path";
import * as sass from "sass";
import type { ThemeConfig } from "antd";
import getDesignToken from "antd/lib/theme/getDesignToken";
import { createAntdThemeConfig } from "./antdTheme";

type RGBA = { r: number; g: number; b: number; a: number };

const resolveGetDesignToken = (): ((
  config?: ThemeConfig,
) => Record<string, unknown>) => {
  const candidate = getDesignToken as unknown;
  if (typeof candidate === "function") {
    return candidate as (config?: ThemeConfig) => Record<string, unknown>;
  }
  const fallback = (candidate as { default?: unknown })?.default;
  if (typeof fallback === "function") {
    return fallback as (config?: ThemeConfig) => Record<string, unknown>;
  }
  throw new Error("getDesignToken is not a function");
};

const computeDesignToken = (config: ThemeConfig): Record<string, unknown> =>
  resolveGetDesignToken()(config);

const parseColor = (input: string): RGBA => {
  const value = input.trim().toLowerCase();
  if (value.startsWith("#")) {
    let hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }
    if (hex.length !== 6 && hex.length !== 8) {
      throw new Error(`Invalid hex color: ${input}`);
    }
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
    };
  }

  if (value.startsWith("rgb(") || value.startsWith("rgba(")) {
    const inner = value.slice(value.indexOf("(") + 1, value.lastIndexOf(")"));
    const parts = inner.split(",").map((part) => parseFloat(part.trim()));
    if (parts.length < 3 || parts.some((num) => Number.isNaN(num))) {
      throw new Error(`Invalid rgb/rgba color: ${input}`);
    }
    return {
      r: parts[0],
      g: parts[1],
      b: parts[2],
      a: parts.length >= 4 ? parts[3] : 1,
    };
  }

  throw new Error(`Unsupported color format: ${input}`);
};

const compositeOver = (fg: RGBA, bg: RGBA): RGBA => {
  const alpha = fg.a + bg.a * (1 - fg.a);
  if (alpha === 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  return {
    r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / alpha),
    g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / alpha),
    b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / alpha),
    a: alpha,
  };
};

const channelToLinear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

const relativeLuminance = (color: RGBA): number =>
  0.2126 * channelToLinear(color.r) +
  0.7152 * channelToLinear(color.g) +
  0.0722 * channelToLinear(color.b);

const contrastRatio = (foreground: string, background: string): number => {
  const bgColor = parseColor(background);
  const solidBg =
    bgColor.a < 1
      ? compositeOver(bgColor, { r: 255, g: 255, b: 255, a: 1 })
      : bgColor;
  const fgColor = compositeOver(parseColor(foreground), solidBg);
  const l1 = relativeLuminance(fgColor);
  const l2 = relativeLuminance(solidBg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

describe("createAntdThemeConfig", () => {
  it("exposes concrete hex primary/link/hover tokens and exact rgba placeholder", () => {
    const light = createAntdThemeConfig(false);
    const dark = createAntdThemeConfig(true);

    expect(light.token?.colorPrimary).toBe("#6965db");
    expect(light.token?.colorLink).toBe("#6965db");
    expect(light.token?.colorPrimaryHover).toBe("#5b57d1");
    expect(light.token?.colorTextPlaceholder).toBe("rgba(61, 61, 61, 0.72)");

    expect(dark.token?.colorPrimary).toBe("#a8a5ff");
    expect(dark.token?.colorLink).toBe("#a8a5ff");
    expect(dark.token?.colorPrimaryHover).toBe("#b2aeff");
    expect(dark.token?.colorTextPlaceholder).toBe("rgba(184, 184, 184, 0.72)");
  });

  it("derives a chromatic purple primary palette instead of #404040/#0e0e0e gray", () => {
    const lightToken = computeDesignToken(createAntdThemeConfig(false));
    const darkToken = computeDesignToken(createAntdThemeConfig(true));

    for (const token of [lightToken, darkToken]) {
      const bgHex = String(token.colorPrimaryBg).toLowerCase();
      expect(bgHex).not.toBe("#404040");
      expect(bgHex).not.toBe("#0e0e0e");
      const rgb = parseColor(bgHex);
      expect(rgb.r === rgb.g && rgb.g === rgb.b).toBe(false);
      expect(rgb.b).toBeGreaterThan(rgb.g);
    }
  });

  it("keeps explicit Select tokens and gives >=4.5 selected and active contrast", () => {
    const cases = [
      {
        isDark: false,
        expected: {
          optionSelectedBg: "#f3f0ff",
          optionSelectedColor: "#3d3d3d",
          optionActiveBg: "#eceafd",
          hoverBorderColor: "#5b57d1",
          activeBorderColor: "#6965db",
          activeOutlineColor: "rgba(105, 101, 219, 0.18)",
        },
        selectedContrast: 9.68,
        activeContrast: 9.18,
        bodyText: "#3d3d3d",
      },
      {
        isDark: true,
        expected: {
          optionSelectedBg: "#40405b",
          optionSelectedColor: "#b8b8b8",
          optionActiveBg: "#33324d",
          hoverBorderColor: "#b2aeff",
          activeBorderColor: "#a8a5ff",
          activeOutlineColor: "rgba(168, 165, 255, 0.25)",
        },
        selectedContrast: 5.04,
        activeContrast: 6.21,
        bodyText: "#b8b8b8",
      },
    ];

    for (const {
      isDark,
      expected,
      selectedContrast,
      activeContrast,
      bodyText,
    } of cases) {
      const config = createAntdThemeConfig(isDark);
      const select = config.components?.Select as unknown as Record<
        string,
        string
      >;
      expect(select).toMatchObject(expected);

      const selectedPair = contrastRatio(
        select.optionSelectedColor,
        select.optionSelectedBg,
      );
      expect(selectedPair).toBeGreaterThanOrEqual(4.5);
      expect(selectedPair).toBeCloseTo(selectedContrast, 1);

      const activeWithSelectedColor = contrastRatio(
        select.optionSelectedColor,
        select.optionActiveBg,
      );
      expect(activeWithSelectedColor).toBeGreaterThanOrEqual(4.5);
      expect(activeWithSelectedColor).toBeCloseTo(activeContrast, 1);

      const activeWithBodyText = contrastRatio(bodyText, select.optionActiveBg);
      expect(activeWithBodyText).toBeGreaterThanOrEqual(4.5);
      expect(activeWithBodyText).toBeCloseTo(activeContrast, 1);

      const resolved = computeDesignToken(config);
      const resolvedColorText = String(resolved.colorText);
      if (
        resolvedColorText.startsWith("#") ||
        resolvedColorText.startsWith("rgb")
      ) {
        const activeWithResolvedText = contrastRatio(
          resolvedColorText,
          select.optionActiveBg,
        );
        expect(activeWithResolvedText).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps original Modal component tokens intact", () => {
    for (const isDark of [false, true]) {
      const config = createAntdThemeConfig(isDark);
      const modal = config.components?.Modal as unknown as Record<
        string,
        unknown
      >;
      expect(modal).toMatchObject({
        contentBg: "var(--island-bg-color, #ffffff)",
        headerBg: "var(--island-bg-color, #ffffff)",
        footerBg: "var(--island-bg-color, #ffffff)",
        titleColor: "var(--text-primary-color, rgba(0, 0, 0, 0.88))",
        colorBgMask: "rgba(18, 18, 18, 0.2)",
        borderRadiusLG: 6,
        contentPadding: 0,
        headerPadding: "1.25rem 1.5rem 0.75rem",
        bodyPadding: "1rem 1.5rem 1.25rem",
        footerPadding: "0.75rem 1.5rem 1.25rem",
        headerMarginBottom: 0,
        footerMarginTop: 0,
        headerBorderBottom: "1px solid var(--dialog-border-color, #ebebeb)",
        footerBorderTop: "1px solid var(--dialog-border-color, #ebebeb)",
      });
    }
  });

  it("placeholder text composited on input background reaches >=4.5 contrast", () => {
    const lightPlaceholder = String(
      createAntdThemeConfig(false).token?.colorTextPlaceholder,
    );
    const darkPlaceholder = String(
      createAntdThemeConfig(true).token?.colorTextPlaceholder,
    );

    const lightContrast = contrastRatio(lightPlaceholder, "#ffffff");
    const darkContrast = contrastRatio(darkPlaceholder, "#121212");

    expect(lightContrast).toBeGreaterThanOrEqual(4.5);
    expect(lightContrast).toBeCloseTo(4.74, 1);
    expect(darkContrast).toBeGreaterThanOrEqual(4.5);
    expect(darkContrast).toBeCloseTo(5.43, 1);
  });

  it("primary button text contrasts >=4.5 on normal and hover primary backgrounds", () => {
    const light = createAntdThemeConfig(false);
    const lightPrimary = String(light.token?.colorPrimary);
    const lightHover = String(light.token?.colorPrimaryHover);

    const lightNormalContrast = contrastRatio("#ffffff", lightPrimary);
    const lightHoverContrast = contrastRatio("#ffffff", lightHover);
    expect(lightNormalContrast).toBeGreaterThanOrEqual(4.5);
    expect(lightNormalContrast).toBeCloseTo(4.68, 1);
    expect(lightHoverContrast).toBeGreaterThanOrEqual(4.5);
    expect(lightHoverContrast).toBeCloseTo(5.63, 1);

    const dark = createAntdThemeConfig(true);
    const darkPrimary = String(dark.token?.colorPrimary);
    const darkHover = String(dark.token?.colorPrimaryHover);

    const darkNormalContrast = contrastRatio("#121212", darkPrimary);
    const darkHoverContrast = contrastRatio("#121212", darkHover);
    expect(darkNormalContrast).toBeGreaterThanOrEqual(4.5);
    expect(darkNormalContrast).toBeCloseTo(8.47, 1);
    expect(darkHoverContrast).toBeGreaterThanOrEqual(4.5);
    expect(darkHoverContrast).toBeCloseTo(9.27, 1);
  });
});

describe("AnimateDialog.scss static contract", () => {
  const scssPath = path.resolve(__dirname, "../animate/AnimateDialog.scss");
  const scssSource = fs.readFileSync(scssPath, "utf8");

  it("uses antd v6 Select selectors and contains no legacy/dead rules or !important", () => {
    expect(scssSource).toContain(".ant-select-content-value");
    expect(scssSource).toContain(".ant-select-open");
    expect(scssSource).toContain(".ant-select-focused");
    expect(scssSource).toContain(".ant-select-suffix");
    expect(scssSource).toContain(".ant-select-input:focus-visible");
    expect(scssSource).toContain(".animate-select-dropdown");
    expect(scssSource).toContain(".ant-modal-container");
    expect(scssSource).toContain("min(80vh, 720px)");

    expect(scssSource).not.toContain(".ant-select-selector");
    expect(scssSource).not.toContain(".ant-modal-footer");
    expect(scssSource).not.toContain("!important");
    expect(scssSource).not.toContain("top:");
  });

  it("keeps dropdown rules outside .AnimateModalRoot and uses token-safe colors without primary-light backgrounds", () => {
    const dropdownStart = scssSource.indexOf("\n  .animate-select-dropdown {");
    expect(dropdownStart).toBeGreaterThan(0);
    expect(scssSource.indexOf(".AnimateModalRoot")).toBeLessThan(dropdownStart);
    expect(scssSource.indexOf("\n    .animate-select-dropdown")).toBe(-1);

    const dropdownSection = scssSource.slice(dropdownStart);
    expect(dropdownSection).toContain(
      ".animate-select-dropdown .ant-select-item",
    );
    expect(dropdownSection).toContain(
      ".animate-select-dropdown .ant-select-item-option-selected",
    );
    expect(dropdownSection).toContain(
      ".animate-select-dropdown .ant-select-item-option-active",
    );
    expect(dropdownSection).not.toContain("background");
    expect(dropdownSection).not.toContain("--color-primary-light");
  });

  it("defines compact mixin applied to both --compact class and max-width media query plus dark button rules", () => {
    expect(scssSource).toContain("@mixin animateCompactLayout");
    expect(scssSource).toContain("AnimateModalRoot--compact");
    expect(scssSource).toContain("(max-width: 640px)");
    expect(scssSource).toContain("min(72vh, 680px)");
    expect(scssSource).toContain("min(72dvh, 680px)");
    expect(scssSource).toContain("min-height: 300px");
    expect(scssSource).toContain("min-height: 140px");
    expect(scssSource).toContain("margin-left: auto");
    expect(scssSource).toContain("margin-left: 0");
    expect(scssSource).toContain("#121212");
    expect(scssSource).toContain("--color-primary-darker");
  });

  it("compiles cleanly with sass and emits selectors in compiled CSS", () => {
    const result = sass.compile(scssPath, {
      loadPaths: [
        path.resolve(__dirname, ".."),
        path.resolve(__dirname, "../../node_modules"),
      ],
      logger: sass.Logger.silent,
    });
    expect(result.css).toContain(".ant-select-content-value");
    expect(result.css).toContain(".excalidraw .animate-select-dropdown");
    expect(result.css).not.toContain(
      ".AnimateModalRoot .animate-select-dropdown",
    );
    expect(result.css).toContain("@media (max-width: 640px)");
    expect(result.css).not.toContain(".ant-select-selector");
    expect(result.css).not.toContain(".ant-modal-footer");
    expect(result.css).not.toContain("!important");
  });

  it("AnimateApp and AnimateButton sources avoid inline styles, deprecated props and global querySelector", () => {
    const animateAppSrc = fs.readFileSync(
      path.resolve(__dirname, "../animate/AnimateApp.tsx"),
      "utf8",
    );
    const animateButtonSrc = fs.readFileSync(
      path.resolve(__dirname, "../components/AnimateButton.tsx"),
      "utf8",
    );
    const configSrc = fs.readFileSync(
      path.resolve(__dirname, "../animate/AnimateConfig.tsx"),
      "utf8",
    );

    expect(animateAppSrc).not.toContain("animateModalStyles");
    expect(animateAppSrc).not.toContain("styles=");
    expect(animateAppSrc).not.toContain("style=");
    expect(animateAppSrc).not.toContain("top:");
    expect(animateAppSrc).not.toContain("document.querySelector");
    expect(animateAppSrc).toContain("min(1200px, calc(100vw - 32px))");
    expect(animateAppSrc).toContain("calc(100vw - 16px)");
    expect(animateAppSrc).toContain("rootClassName={rootClassName}");
    expect(animateAppSrc).toContain("getContainer={getModalContainer}");
    expect(animateAppSrc).toContain("afterClose={handleAfterClose}");

    expect(animateButtonSrc).toContain("aria-disabled={isEmpty || undefined}");
    expect(animateButtonSrc).toContain('data-testid="toolbar-animate"');
    expect(animateButtonSrc).not.toContain("{open &&");
    expect(animateButtonSrc).not.toContain('className={isEmpty ? "disabled"');

    expect(configSrc).not.toContain("popupClassName");
    expect(configSrc).not.toContain("dropdownClassName");
    expect(configSrc).toContain("classNames={{ popup: { root:");
    expect(configSrc).not.toContain("document.querySelector");
  });
});
