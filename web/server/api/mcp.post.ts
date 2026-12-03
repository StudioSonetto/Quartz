import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { requireBearerUser } from "~~/server/mcp/requireBearerUser";
import { buildServer } from "~~/server/mcp/server";

export default defineEventHandler(async (event) => {
  const user = await requireBearerUser(event);
  const body = await readBody(event);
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
