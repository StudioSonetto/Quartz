import { createHmac, timingSafeEqual } from "node:crypto";
import type { H3Event } from "h3";

const mac = (body: string, secret: string) =>
  createHmac("sha256", secret).update(body).digest("base64url");

export function signClaims(
  claims: object,
  secret: string,
  ttl: number,
  now = Date.now(),
) {
  if (!secret) throw new Error("No secret to sign with");

  const body = Buffer.from(
    JSON.stringify({ ...claims, exp: now + ttl }),
  ).toString("base64url");

  return `${body}.${mac(body, secret)}`;
}

export function verifyClaims(token: string, secret: string, now = Date.now()) {
  const [body, given] = token.split(".");

  if (!secret || !body || !given) return null;

  const a = Buffer.from(mac(body, secret));
  const b = Buffer.from(given);

  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());

    return claims.exp > now ? claims : null;
  } catch {
    return null;
  }
}

export function bearerToken(event: H3Event) {
  const header = getHeader(event, "authorization");

  return header?.startsWith("Bearer ") ? header.slice(7) : "";
}
