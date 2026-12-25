export type Hsv = { h: number; s: number; v: number };

export function parseHex(text: string): string | undefined {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim())?.[1];

  if (!digits) return undefined;

  const full = digits.length === 3 ? digits.replace(/./g, "$&$&") : digits;

  return `#${full.toLowerCase()}`;
}

export function hexToHsv(hex: string, previous: Hsv): Hsv {
  const [r, g, b] = toBytes(hex).map((byte) => byte / 255) as Channels;
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);

  if (!v) return { ...previous, v };
  if (!range) return { h: previous.h, s: 0, v };

  const sextant =
    v === r
      ? (g - b) / range
      : v === g
        ? (b - r) / range + 2
        : (r - g) / range + 4;

  return { h: (sextant * 60 + 360) % 360, s: range / v, v };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (offset: number) => {
    const k = (offset + h / 60) % 6;

    return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  };

  return toHex([channel(5), channel(3), channel(1)]);
}

export type Channels = [number, number, number];

export const toBytes = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Channels;

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");

export const toHex = (bytes: Channels) => `#${bytes.map(hex2).join("")}`;

export function blendHex(from: string, to: string, t: number): string {
  const end = toBytes(to);

  // Spring and back easings overshoots.
  return toHex(toBytes(from).map((a, i) => a + (end[i]! - a) * t) as Channels);
}

export const COLOUR_MODELS = {
  rgb: {
    labels: ["R", "G", "B"],
    max: [255, 255, 255],
    read: (hsv: Hsv) => toBytes(hsvToHex(hsv)),
    write: (rgb: Channels, previous: Hsv) => hexToHsv(toHex(rgb), previous),
  },
  hsb: {
    labels: ["H", "S", "B"],
    max: [360, 100, 100],
    read: ({ h, s, v }: Hsv): Channels => [h, s * 100, v * 100],
    write: ([h, s, b]: Channels): Hsv => ({ h, s: s / 100, v: b / 100 }),
  },
  hsl: {
    labels: ["H", "S", "L"],
    max: [360, 100, 100],
    read: ({ h, s, v }: Hsv): Channels => {
      const l = v * (1 - s / 2);
      const room = Math.min(l, 1 - l);

      return [h, room ? ((v - l) / room) * 100 : 0, l * 100];
    },
    write: ([h, s, l]: Channels): Hsv => {
      const light = l / 100;
      const v = light + (s / 100) * Math.min(light, 1 - light);

      return { h, s: v ? 2 * (1 - light / v) : 0, v };
    },
  },
};

type Coloured = { data: unknown; defaults: unknown };

// Most used first, without colours that still match the default. A paint set
// to "none" keeps an unseen colour, so skip it.
export function coloursIn(list: Coloured[]): string[] {
  const counts = new Map<string, number>();

  const visit = (value: unknown, normal: unknown) => {
    if (typeof value === "string") {
      const hex = value[0] === "#" ? parseHex(value) : undefined;

      if (hex && value !== normal) counts.set(hex, (counts.get(hex) ?? 0) + 1);
    } else if (
      value &&
      typeof value === "object" &&
      (value as { type?: unknown }).type !== "none"
    )
      for (const [key, child] of Object.entries(value))
        visit(child, (normal as Record<string, unknown> | undefined)?.[key]);
  };

  for (const { data, defaults } of list) visit(data, defaults);

  return [...counts].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
}
