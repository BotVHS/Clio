import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#F5F7FA",
        surface: "#FFFFFF",
        border: "#E8EDF3",
        "text-primary": "#0D1B2A",
        "text-secondary": "#6B7A8D",
        "text-tertiary": "#9AAABB",
        brand: {
          DEFAULT: "#0f4c81",
          hover: "#0a3a63",
          light: "#e8f0f9",
          text: "#0f4c81",
        },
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
      boxShadow: {
        card: "0 1px 3px 0 rgba(13,27,42,0.07), 0 1px 2px -1px rgba(13,27,42,0.04)",
        "card-hover": "0 4px 14px 0 rgba(13,27,42,0.10), 0 2px 4px -1px rgba(13,27,42,0.05)",
        "card-md": "0 2px 8px 0 rgba(13,27,42,0.08), 0 1px 3px -1px rgba(13,27,42,0.04)",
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
