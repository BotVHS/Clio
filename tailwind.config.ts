import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    // Paletes de classes definides a lib (p. ex. lib/municipi-tauler.ts)
    "./lib/**/*.{ts,tsx}",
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
        // Editor d'Altaveu («estudi» v2, docs/altaveu/revisio-ui.md §2.2): grisos neutres + un sol accent
        studio: {
          0: "#141414",
          1: "#1B1B1B",
          2: "#232323",
          3: "#2B2B2B",
          4: "#343434",
          line: "#2E2E2E",
          "line-strong": "#3D3D3D",
          text: "#E6E6E6",
          "text-2": "#A3A3A3",
          "text-3": "#858585",
          mute: "#5C5C5C",
        },
        accent: {
          DEFAULT: "#4C8BD9",
          fill: "#2F6DB5",
          "fill-hover": "#3A7BC4",
        },
        trim: "#E2B93B",
        danger: "#E5484D",
        warn: "#D9A23A",
        // Consola i navegació dels usuaris MASTER (tema "control")
        master: {
          DEFAULT: "#0D1B2A",
          soft: "#17283C",
          accent: "#E0B450",
        },
      },
      fontFamily: {
        sans: ["var(--font-geist)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      fontSize: {
        "page-title": [
          "28px",
          { fontWeight: "700", letterSpacing: "-0.5px", lineHeight: "1.2" },
        ],
        "section-label": [
          "11px",
          { fontWeight: "600", letterSpacing: "1px", lineHeight: "1.4" },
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
      // All numeric spacing values map 1:1 to pixels for predictability
      spacing: {
        "1":  "1px",
        "2":  "2px",
        "3":  "3px",
        "4":  "4px",
        "5":  "5px",
        "6":  "6px",
        "7":  "7px",
        "8":  "8px",
        "9":  "9px",
        "10": "10px",
        "11": "11px",
        "12": "12px",
        "14": "14px",
        "16": "16px",
        "18": "18px",
        "20": "20px",
        "22": "22px",
        "24": "24px",
        "28": "28px",
        "32": "32px",
        "36": "36px",
        "40": "40px",
        "44": "44px",
        "48": "48px",
        "52": "52px",
        "56": "56px",
        "60": "60px",
        "64": "64px",
        "72": "72px",
        "80": "80px",
        "96": "96px",
      },
    },
  },
  plugins: [],
};
export default config;
