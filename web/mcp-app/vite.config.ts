import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { presetWind3 } from "unocss";
import UnoCSS from "unocss/vite";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import quartz from "../uno.config.ts";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [
    vue(),
    // Claude's sandbox can't fetch icons or Fontshare so the font is bundled from @fontsource.
    UnoCSS({
      ...quartz,
      configFile: false,
      presets: [presetWind3()],
      theme: {
        ...quartz.theme,
        fontFamily: { "azeret-mono": '"Azeret Mono", ui-monospace, monospace' },
      },
    }),
    viteSingleFile(),
  ],
  build: { outDir: "dist", emptyOutDir: true },
});
