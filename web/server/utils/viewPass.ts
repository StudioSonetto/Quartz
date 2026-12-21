import type { H3Event } from "h3";
import { bearerToken, signClaims, verifyClaims } from "./signedClaims";

const TTL = 60 * 60 * 1000;

export const signViewPass = (deck: string, secret: string, now?: number) =>
  signClaims({ kind: "view", deck }, secret, TTL, now);

export function verifyViewPass(
  token: string,
  secret: string,
  now?: number,
): { deck: string } | null {
  const claims = verifyClaims(token, secret, now);

  return claims?.kind === "view" ? { deck: claims.deck } : null;
}

export const readViewPass = (event: H3Event) =>
  verifyViewPass(bearerToken(event), useRuntimeConfig(event).viewPassSecret);
