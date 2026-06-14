import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: "#faf7f2",
        paper: "#f5f0e8",
        card: "#fffdf9",
        "text-primary": "#2d2420",
        "text-secondary": "#6b5e58",
        "text-muted": "#9c8e87",
        sidebar: {
          DEFAULT: "#25201c",
          surface: "#2f2924",
          hover: "#3a332d",
          border: "#3d3530",
          fg: "#e8e0d5",
          muted: "#a89888",
        },
        accent: {
          DEFAULT: "#c8703e",
          light: "#f0c4a0",
          bg: "#fdf3ea",
          dim: "#a05a2c",
        },
        success: {
          DEFAULT: "#5b8c5a",
          bg: "#edf5ec",
        },
        danger: {
          DEFAULT: "#c5554a",
          bg: "#fdf0ee",
        },
        border: {
          thin: "#e8e2d8",
          strong: "#d5cdc0",
          dark: "#4a3f38",
        },
      },
      fontSize: {
        "2xs": ["0.625rem", { lineHeight: "0.875rem" }],
        xs: ["0.75rem", { lineHeight: "1rem" }],
        sm: ["0.8125rem", { lineHeight: "1.25rem" }],
        base: ["0.875rem", { lineHeight: "1.5rem" }],
      },
      fontFamily: {
        sans: ['"DM Sans"', "-apple-system", '"PingFang SC"', '"Microsoft YaHei"', '"Noto Sans SC"', "sans-serif"],
        mono: ['"JetBrains Mono"', '"SF Mono"', '"Fira Code"', '"Cascadia Code"', "monospace"],
      },
      borderRadius: {
        sm: "6px",
        md: "10px",
        lg: "16px",
        xl: "20px",
      },
      boxShadow: {
        sm: "0 1px 2px rgba(45, 36, 32, 0.04)",
        md: "0 4px 12px rgba(45, 36, 32, 0.06)",
        lg: "0 8px 30px rgba(45, 36, 32, 0.10)",
        glow: "0 0 30px rgba(200, 112, 62, 0.12)",
      },
      animation: {
        "fade-in": "fadeIn 0.25s ease-out",
        "slide-up": "slideUp 0.35s ease-out",
        "pulse-dot": "pulseDot 1.4s infinite ease-in-out",
        shimmer: "shimmer 1.5s infinite",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        pulseDot: {
          "0%, 80%, 100%": { opacity: "0.2" },
          "40%": { opacity: "1" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
    },
  },
  plugins: [],
};
export default config;
