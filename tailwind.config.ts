import type { Config } from "tailwindcss";
import defaultTheme from "tailwindcss/defaultTheme";

/**
 * Design tokens of §9. Names are frozen: the UI uses them everywhere.
 * Fonts are injected by `next/font` (self-hosted at build time).
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bgMain: "#0B0D12",
        surface: "#141821",
        surfaceAlt: "#1C2230",
        borderSubtle: "#232A3B",
        racingRed: "#E10600",
        /** Accessible text tint of racingRed (contrast ≥ 4.5:1 on dark surfaces). */
        racingRedLight: "#FF4438",
        telemetry: "#00D2BE",
        textMain: "#F4F6FA",
        textMuted: "#94A3B8",
      },
      fontFamily: {
        sans: ["var(--font-inter)", ...defaultTheme.fontFamily.sans],
        mono: ["var(--font-jetbrains-mono)", ...defaultTheme.fontFamily.mono],
      },
      minHeight: {
        touch: "44px",
      },
      minWidth: {
        touch: "44px",
      },
    },
  },
  plugins: [],
};

export default config;
