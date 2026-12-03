import { defineNuxtModule } from "@nuxt/kit";
import { fileURLToPath } from "node:url";
import type { RolldownWatcher } from "rolldown";
import { build } from "vite";

const root = fileURLToPath(new URL("../mcp-app", import.meta.url));
const configFile = `${root}/vite.config.ts`;

export default defineNuxtModule({
  meta: { name: "quartz-mcp-app" },
  setup(_, nuxt) {
    nuxt.options.nitro.serverAssets ??= [];
    nuxt.options.nitro.serverAssets.push({
      baseName: "mcp-app",
      dir: `${root}/dist`,
    });

    nuxt.hook("build:before", async () => {
      if (!nuxt.options.dev) {
        await build({ configFile, logLevel: "warn" });

        return;
      }

      const watcher = (await build({
        configFile,
        logLevel: "warn",
        build: { watch: {} },
      })) as RolldownWatcher;

      nuxt.hook("close", () => watcher.close());

      await new Promise<void>((resolve) =>
        watcher.on("event", (event) => {
          if (event.code === "BUNDLE_END" || event.code === "ERROR") resolve();
        }),
      );
    });
  },
});
