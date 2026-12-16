import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  idMap,
  resolveStyle,
  styleContext,
  styleSheet,
  toHex,
  type StyleContext,
} from "~/utils/svgStyle";

const { DOMParser } = new JSDOM("").window;
const NS = 'xmlns="http://www.w3.org/2000/svg"';

function styleOf(body: string, selector = "path") {
  const doc = new DOMParser().parseFromString(
    `<svg ${NS}>${body}</svg>`,
    "image/svg+xml",
  );

  const el = doc.querySelector(selector)!;
  const sheet = styleSheet(doc);
  const chain: Element[] = [];

  for (let at: Element | null = el; at; at = at.parentElement)
    chain.unshift(at);

  const ctx = chain.reduce<StyleContext | null>(
    (parent, at) => styleContext(at, sheet, parent),
    null,
  );

  return resolveStyle(el, sheet, idMap(doc), ctx!);
}

describe("resolveStyle", () => {
  it("reads Illustrator class styles", () => {
    const s = styleOf(
      `<style>.st0{fill:#E30613}</style><path class="st0" d="M0 0"/>`,
    );

    expect(s.fill).toEqual({ type: "colour", value: "#e30613" });
  });

  it("inherits from a group and lets style beat attributes", () => {
    const s = styleOf(
      `<g fill="red"><path fill="blue" style="fill:#00ff00"/></g>`,
    );

    expect(s.fill).toEqual({ type: "colour", value: "#00ff00" });
    expect(styleOf(`<g fill="red"><path/></g>`).fill).toEqual({
      type: "colour",
      value: "#ff0000",
    });
  });

  it("ranks id rules over class rules over element rules", () => {
    const s = styleOf(
      `<style>path{fill:#111} .a{fill:#222} #p{fill:#333}</style>` +
        `<path id="p" class="a"/>`,
    );

    expect(s.fill).toEqual({ type: "colour", value: "#333333" });
  });

  it("defaults to black fill, no stroke, non-zero", () => {
    expect(styleOf(`<path/>`)).toMatchObject({
      fill: { type: "colour", value: "#000000" },
      stroke: { type: "none" },
      strokeWidth: 1,
      fillRule: "nonzero",
      skipped: [],
    });
  });

  it("flattens a gradient to its first stop and reports it", () => {
    const s = styleOf(
      `<defs><linearGradient id="g">` +
        `<stop offset="0" stop-color="#123456"/>` +
        `</linearGradient></defs><path fill="url(#g)"/>`,
    );

    expect(s.fill).toEqual({ type: "colour", value: "#123456" });
    expect(s.skipped).toContain("gradient");
  });

  it("keeps opacity and reports dashes but keeps the style", () => {
    const s = styleOf(
      `<path opacity="0.5" stroke="#000" stroke-dasharray="2 2"/>`,
    );

    expect(s.stroke).toEqual({ type: "colour", value: "#000000" });
    expect(s.opacity).toBe(0.5);
    expect(s.skipped).toEqual(["dash"]);
  });

  it("reads percentage opacity and clamps to 0–1", () => {
    expect(styleOf(`<path style="opacity:50%"/>`).opacity).toBe(0.5);
    expect(styleOf(`<path opacity="1.5"/>`).opacity).toBe(1);
  });

  it("multiplies opacity set on an ancestor group", () => {
    const s = styleOf(`<g opacity="0.5"><path opacity="0.5"/></g>`);

    expect(s.opacity).toBe(0.25);
    expect(s.skipped).not.toContain("opacity");
  });

  it("reads fill-rule, stroke width and currentColor", () => {
    const s = styleOf(
      `<g color="#abcdef"><path fill-rule="evenodd" ` +
        `fill="currentColor" stroke="red" stroke-width="3"/></g>`,
    );

    expect(s).toMatchObject({
      fillRule: "evenodd",
      strokeWidth: 3,
      fill: { type: "colour", value: "#abcdef" },
    });
  });
});

describe("toHex", () => {
  it("normalises colour forms", () => {
    expect(toHex("#abc")).toBe("#aabbcc");
    expect(toHex("rgb(255, 0, 16)")).toBe("#ff0010");
    expect(toHex("White")).toBe("#ffffff");
    expect(toHex("not-a-colour")).toBeNull();
  });
});
