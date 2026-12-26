import {
  defineConfig,
  presetIcons,
  presetWind3,
  presetWebFonts,
  transformerDirectives,
} from "unocss";
import { createLocalFontProcessor } from "@unocss/preset-web-fonts/local";

export default defineConfig({
  presets: [
    presetIcons(),
    presetWind3(),
    presetWebFonts({
      provider: "fontshare",
      fonts: { "azeret-mono": "Azeret Mono" },
      processors: createLocalFontProcessor(),
    }),
  ],
  transformers: [transformerDirectives()],
  content: {
    pipeline: {
      include: [/\.vue($|\?)/, /[\\/]modules[\\/].*\.ts($|\?)/],
    },
  },
  theme: {
    colors: {
      accent: { DEFAULT: "#4a6578", light: "#8fb0c7" },
    },
    breakpoints: {
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
      "3xl": "1920px",
      "4xl": "2560px",
    },
  },
  shortcuts: {
    "ui-gutter": "px-6 sm:px-10 lg:px-[max(5rem,50%_-_37.5rem)]",
    "ui-section": "ui-gutter py-16 lg:py-30",
    "ui-text-3": "text-2.5 3xl:text-3",
    "ui-text-4": "text-3.5 3xl:text-4",
    "ui-text-5": "text-4.5 3xl:text-5",
    "ui-text-6": "text-5.5 3xl:text-6",
    "ui-text-7": "text-6.5 3xl:text-7",
    "ui-text-8": "text-4xl lg:text-5xl",
    "ui-well":
      "flex items-center min-h-7 text-3 transition-colors " +
      "bg-dark-900 border-solid border-1 border-dark-200 border-rd " +
      "hover:border-neutral-500 has-[:focus-visible]:border-accent-light " +
      "has-[:disabled]:opacity-40",
    "ui-scroll":
      "overflow-y-auto [scrollbar-width:thin] " +
      "[scrollbar-color:#4a4a4a_transparent]",
    "ui-tooltip":
      "p-2 bg-dark-200 border-rd ui-text-3 whitespace-nowrap " +
      "pointer-events-none [font-variant-ligatures:none]",
    "ui-muted": "ui-text-3 text-light-200/60",
    "ui-link":
      "underline underline-offset-4 transition-colors hover:text-light-200/80",
  },
});
