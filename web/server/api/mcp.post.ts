import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { requireBearerUser } from "~~/server/mcp/requireBearerUser";
import { buildServer } from "~~/server/mcp/server";

export default defineEventHandler(async (event) => {
  const user = await requireBearerUser(event);
  const body = await readBody(event);

  for (const message of [body].flat())
    console.info(
      "mcp",
      message?.method,
      message?.params?.name ?? message?.params?.uri ?? "",
      message?.method === "initialize"
        ? JSON.stringify(message.params?.capabilities)
        : "",
    );
  const server = buildServer(event, user.id);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  event.node.res.on("close", () => {
    transport.close();
    server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(event.node.req, event.node.res, body);
});
