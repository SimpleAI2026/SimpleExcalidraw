import type { CSSProperties } from "react";

declare global {
  namespace JSX {
    interface IntrinsicElements {
      "simple-chat": React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          open?: boolean;
          layout?: string;
          position?: string;
          "storage-key"?: string;
          "api-base-url"?: string;
          model?: string;
          "theme-id"?: string;
          "theme-css"?: string;
          "system-prompt"?: string;
          "settings-storage-key"?: string;
          "width-storage-key"?: string;
          provider?: string;
          // Not an observedAttribute: read only on first connection; the host does not use it by default.
          backend?: string;
          style?: CSSProperties;
        },
        HTMLElement
      >;
    }
  }
}

export {};
