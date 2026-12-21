import type { H3Event } from "h3";

interface DiscordClaims {
  discordId: string;
  userId: string | null;
  instanceId: string;
  exp: number;
}

const TTL = 12 * 60 * 60 * 1000;

export const signDiscordToken = (
  claims: Omit<DiscordClaims, "exp">,
  secret: string,
) => signClaims(claims, secret, TTL);

export const readDiscordToken = (event: H3Event): DiscordClaims | null =>
  verifyClaims(bearerToken(event), useRuntimeConfig(event).discordClientSecret);

export function requireDiscordToken(event: H3Event) {
  const claims = readDiscordToken(event);

  if (!claims) throw createError({ statusCode: 401 });

  return claims;
}

// A pass whose Discord account is linked to a Quartz user.
export function requireDiscordOwner(event: H3Event) {
  const claims = requireDiscordToken(event);

  if (!claims.userId) throw createError({ statusCode: 403 });

  return claims as DiscordClaims & { userId: string };
}
