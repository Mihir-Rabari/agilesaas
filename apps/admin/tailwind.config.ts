import type { Config } from "tailwindcss";
import uiPreset from "@agilesaas/ui/tailwind-preset";

export default {
  presets: [uiPreset],
  content: ["./src/**/*.{ts,tsx,mdx}", "../../packages/ui/src/**/*.{ts,tsx}"],
} satisfies Config;
