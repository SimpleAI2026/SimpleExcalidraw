import { theme as antdTheme } from "antd";
import type { ThemeConfig } from "antd";

export const createAntdThemeConfig = (isDark: boolean): ThemeConfig => {
  const modalToken = {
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
  };

  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      // colorPrimary/colorLink 必须传具体 hex 而非 CSS var()：@ant-design/fast-color
      // 无法解析 var() 会把色板种子当作 #000，派生出 #404040 灰底色板；换肤时需传入解析后的 hex。
      colorPrimary: isDark ? "#a8a5ff" : "#6965db",
      colorLink: isDark ? "#a8a5ff" : "#6965db",
      colorPrimaryHover: isDark ? "#b2aeff" : "#5b57d1",
      colorTextPlaceholder: isDark
        ? "rgba(184, 184, 184, 0.72)"
        : "rgba(61, 61, 61, 0.72)",
      colorBgContainer: "var(--input-bg-color, #ffffff)",
      colorBgElevated: "var(--island-bg-color, #ffffff)",
      colorBgLayout: "var(--default-bg-color, #ffffff)",
      colorText: "var(--text-primary-color, rgba(0, 0, 0, 0.88))",
      colorTextHeading: "var(--text-primary-color, rgba(0, 0, 0, 0.88))",
      colorTextSecondary: "var(--color-gray-50, rgba(0, 0, 0, 0.65))",
      colorBorder: "var(--dialog-border-color, #ebebeb)",
      colorBorderSecondary: "var(--dialog-border-color, #ebebeb)",
      colorFillSecondary: "var(--popup-secondary-bg-color, #f5f5f5)",
      borderRadius: 6,
      fontFamily: "var(--ui-font, Assistant, system-ui, sans-serif)",
    },
    components: {
      Modal: modalToken,
      Select: {
        optionSelectedBg: isDark ? "#40405b" : "#f3f0ff",
        optionSelectedColor: isDark ? "#b8b8b8" : "#3d3d3d",
        optionActiveBg: isDark ? "#33324d" : "#eceafd",
        hoverBorderColor: isDark ? "#b2aeff" : "#5b57d1",
        activeBorderColor: isDark ? "#a8a5ff" : "#6965db",
        activeOutlineColor: isDark
          ? "rgba(168, 165, 255, 0.25)"
          : "rgba(105, 101, 219, 0.18)",
      },
    },
  };
};
