import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
} from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export const APP_URI = "ui://quartz/deck.html";

export function registerDeckApp(server: McpServer, site: string) {
  registerAppResource(server, "Quartz deck", APP_URI, {}, async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: (await useStorage("assets:mcp-app").getItem<string>(
          "index.html",
        ))!,
        _meta: {
          ui: {
            csp: { frameDomains: [site] },
            prefersBorder: false,
            preferredDisplayMode: "fullscreen",
          },
        },
      },
    ],
  }));
}
