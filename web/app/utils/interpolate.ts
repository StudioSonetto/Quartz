import { toBytes, toHex, type Channels } from "./colour";

const HEX = /^#[0-9a-f]{6}$/i;

function blendHex(from: string, to: string, t: number): string {
  const end = toBytes(to);

  // Spring and back easings overshoots.
  return toHex(toBytes(from).map((a, i) => a + (end[i]! - a) * t) as Channels);
}

export const isBlendable = (value: unknown) =>
  typeof value === "number" || (typeof value === "string" && HEX.test(value));

export function blendValue(a: any, b: any, t: number): any {
  if (typeof a === "number" && typeof b === "number") return a + (b - a) * t;
  if (typeof a === "string" && HEX.test(a) && HEX.test(b ?? ""))
    return blendHex(a, b, t);
  if (isPlainObject(a) && isPlainObject(b)) return blendData(a, b, t);

  return t < 0.5 ? a : b;
}

export function blendData(
  from: Record<string, any>,
  to: Record<string, any>,
  t: number,
): Record<string, any> {
  const out: Record<string, any> = { ...from };

  for (const key of Object.keys(to))
    out[key] = blendValue(from?.[key], to[key], t);

  return out;
}
