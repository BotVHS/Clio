import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#FAFAFA",
        surface: "#FFFFFF",
        border: "#F0F0F0",
        "text-primary": "#111111",
        "text-secondary": "#888888",
        "text-tertiary": "#AAAAAA",
      },
      fontFamily: {
        sans: ["var(--font-geist)", "system-ui", "sans-serif"],
      },
      fontSize: {
        "page-title": [
          "28px",
          { fontWeight: "700", letterSpacing: "-0.5px", lineHeight: "1.2" },
        ],
        "section-label": [
          "11px",
          {
            fontWeight: "600",
            letterSpacing: "1px",
            lineHeight: "1.4",
          },
        ],
      },
      borderRadius: {
        card: "12px",
        small: "8px",
        pill: "20px",
      },
      spacing: {
        "4": "4px",
        "8": "8px",
        "12": "12px",
        "16": "16px",
        "20": "20px",
        "24": "24px",
        "32": "32px",
        "40": "40px",
        "48": "48px",
      },
    },
  },
  plugins: [],
};
export default config;
