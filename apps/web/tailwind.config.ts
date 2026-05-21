import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17201b",
        panel: "#f7f9f6",
        line: "#dce5dc"
      }
    }
  },
  plugins: []
} satisfies Config;
