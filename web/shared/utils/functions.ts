import type { EvalError } from "./expression";

type Result = Value | EvalError;

export interface FormulaFunction {
  args: string;
  min: number;
  max: number;
  draw?: { own: boolean; rest: number };
  run: (...args: any[]) => Result;
}

export function drawFrom(seed: number, place = ""): number {
  let hash = seed;

  for (let i = 0; i < place.length; i++)
    hash = Math.imul(hash ^ place.charCodeAt(i), 0x5bd1e995) ^ (hash >>> 13);

  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);

  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}

const numeric =
  (run: (...args: number[]) => Result) =>
  (...args: Value[]): Result =>
    args.every(Number.isFinite)
      ? run(...(args as number[]))
      : { error: "Expected numbers" };

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

export const FUNCTIONS: Record<string, FormulaFunction> = {
  round: {
    args: "value, places",
    min: 1,
    max: 2,
    run: numeric(
      (value, places = 0) => +value.toFixed(clamp(Math.trunc(places), 0, 10)),
    ),
  },
  min: { args: "a, b, …", min: 1, max: Infinity, run: numeric(Math.min) },
  max: { args: "a, b, …", min: 1, max: Infinity, run: numeric(Math.max) },
  clamp: {
    args: "value, low, high",
    min: 3,
    max: 3,
    run: numeric(clamp),
  },
  rgb: {
    args: "red, green, blue",
    min: 3,
    max: 3,
    run: numeric((...channels) => toHex(channels as Channels)),
  },
  hsl: {
    args: "hue, saturation, lightness",
    min: 3,
    max: 3,
    run: numeric((hue, saturation, lightness) =>
      hsvToHex(
        COLOUR_MODELS.hsl.write([
          ((hue % 360) + 360) % 360,
          clamp(saturation, 0, 100),
          clamp(lightness, 0, 100),
        ]),
      ),
    ),
  },
  mix: {
    args: "from, to, amount",
    min: 3,
    max: 3,
    run: (from: Value, to: Value, amount: Value) => {
      const [start, end] = [from, to].map((value) => parseHex(String(value)));

      if (!start || !end) return { error: "Expected colours like #1A2338" };
      if (!Number.isFinite(amount))
        return { error: "Expected an amount from 0 to 1" };

      return blendHex(start, end, clamp(Number(amount), 0, 1));
    },
  },
  at: {
    args: "position, first, second, …",
    min: 2,
    max: Infinity,
    run: (position: Value, ...items: Value[]) => {
      if (!Number.isFinite(position))
        return { error: "Expected a position from 1" };

      return items.at((Math.floor(Number(position)) - 1) % items.length)!;
    },
  },
  pick: {
    args: "first, second, …",
    min: 1,
    max: Infinity,
    draw: { own: false, rest: 0 },
    run: (share: number, ...items: Value[]) =>
      items[Math.floor(share * items.length)]!,
  },
  random: {
    args: "low, high",
    min: 2,
    max: 2,
    draw: { own: true, rest: 0.5 },
    run: numeric((share, from, to) => {
      const low = Math.ceil(Math.min(from, to));
      const high = Math.floor(Math.max(from, to));

      return low > high
        ? { error: `No whole number between ${from} and ${to}` }
        : low + Math.floor(share * (high - low + 1));
    }),
  },
};

export const functionUsage = (name: string) =>
  `${name}(${FUNCTIONS[name]!.args})`;
