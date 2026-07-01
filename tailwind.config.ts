import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#101214",
        panel: "#17191d",
        rail: "#202329",
        line: "#30343b",
        mist: "#f4f0e8",
        accent: "#2f6df6",
        mint: "#5fd7aa"
      },
      boxShadow: {
        frame: "0 20px 60px rgba(0, 0, 0, 0.35)"
      }
    }
  },
  plugins: []
} satisfies Config;
