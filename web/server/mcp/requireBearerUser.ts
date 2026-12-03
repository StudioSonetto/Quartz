import { serverSupabaseClient } from "#supabase/server";
import type { H3Event } from "h3";

export async function requireBearerUser(
  event: H3Event,
): Promise<{ id: string }> {
  const token = getHeader(event, "authorization")?.match(/^Bearer (.+)$/i)?.[1];

  if (token) {
    const client = await serverSupabaseClient(event);
    const { data, error } = await client.auth.getUser(token);
    if (data.user) return { id: data.user.id };
    console.info("mcp auth refused", error?.status, error?.message);
  } else {
    console.info("mcp auth missing", getHeader(event, "authorization")?.slice(0, 12));
  }

  const { url } = getSiteConfig(event);
  setResponseHeader(
    event,
    "WWW-Authenticate",
    `Bearer resource_metadata="${url}/.well-known/oauth-protected-resource"`,
  );
  throw createError({ statusCode: 401 });
}
