import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  importSummary,
  parseSvg,
  svgToPlan,
  type ImportPlan,
  type PlanGroup,
  type PlanShape,
} from "~/utils/svgImport";

const { DOMParser } = new JSDOM("").window;
const parser = new DOMParser();
const NS = 'xmlns="http://www.w3.org/2000/svg"';

function planOf(markup: string, name = "Logo") {
  const doc = parseSvg(markup, parser);

  if (!doc) throw new Error("did not parse");

  return svgToPlan(doc, name);
}

const svg = (attrs: string, body: string) =>
  `<svg ${NS} ${attrs}>${body}</svg>`;

describe("svgToPlan", () => {
  it("mirrors groups and names the root after the file", () => {
    const plan = planOf(
      svg(
        'viewBox="0 0 20 20"',
        `<g id="Icon"><path d="M0 0H10V10Z"/><path d="M10 10H20V20Z"/></g>`,
      ),
    );

    expect(plan.root.name).toBe("Logo");
    expect((plan.root.children[0] as PlanGroup).name).toBe("Icon");
    expect(plan.converted).toBe(2);
  });

  it("scales by width over viewBox", () => {
    const plan = planOf(
      svg(
        'width="48" height="48" viewBox="0 0 24 24"',
        `<path d="M0 0H24V24H0Z"/>`,
      ),
    );

    expect(plan.size).toEqual({ width: 48, height: 48 });
    expect((plan.root.children[0] as PlanShape).box).toEqual({
      x: 0,
      y: 0,
      width: 48,
      height: 48,
    });
  });

  it("composes nested transforms parent first", () => {
    const plan = planOf(
      svg(
        "",
        `<g transform="translate(10 0)">` +
          `<path transform="scale(2)" d="M0 0H5V5H0Z"/></g>`,
      ),
    );
    const group = plan.root.children[0] as PlanGroup;

    expect((group.children[0] as PlanShape).box).toEqual({
      x: 10,
      y: 0,
      width: 10,
      height: 10,
    });
  });

  it("keeps an unrotated rounded rect as a rect", () => {
    const plan = planOf(
      svg("", `<rect x="1" y="2" width="10" height="5" rx="2"/>`),
    );
    const s = plan.root.children[0] as PlanShape;

    expect(s.shape).toMatchObject({ kind: "rect", radius: 2 });
    expect(s.box).toEqual({ x: 1, y: 2, width: 10, height: 5 });
  });

  it("turns a rotated rect into a path", () => {
    const plan = planOf(
      svg("", `<rect width="10" height="5" transform="rotate(30)"/>`),
    );

    expect((plan.root.children[0] as PlanShape).shape.kind).toBe("path");
  });

  it("carries styles and fill rule onto shapes", () => {
    const plan = planOf(
      svg(
        "",
        `<path fill="#ff0000" fill-rule="evenodd" stroke="#000" ` +
          `stroke-width="2" d="M0 0H10V10H0Z M2 2H8V8H2Z"/>`,
      ),
    );
    const s = plan.root.children[0] as PlanShape;

    expect(s.shape).toMatchObject({
      fill: { type: "colour", value: "#ff0000" },
      strokeWidth: 2,
    });
    expect(s.path).toMatchObject({ fillRule: "evenodd" });
    expect(s.path!.contours).toHaveLength(2);
  });

  it("counts skips and converts nothing from an image-only file", () => {
    const plan = planOf(
      svg("", `<image href="data:image/png;base64,AA=="/><text>Hi</text>`),
    );

    expect(plan.converted).toBe(0);
    expect(plan.skipped).toEqual({ image: 1, text: 1 });
  });

  it("expands use and survives a missing or cyclic reference", () => {
    const plan = planOf(
      svg(
        "",
        `<defs><path id="a" d="M0 0H5V5Z"/></defs>` +
          `<use href="#a" x="10"/><use href="#nope"/>` +
          `<g id="b"><use href="#b"/></g>`,
      ),
    );

    expect(plan.converted).toBe(1);
    expect(plan.skipped.other).toBe(2);
    expect((plan.root.children[0] as PlanShape).box.x).toBe(10);
  });

  it("ignores elements from other namespaces", () => {
    const plan = planOf(
      `<svg ${NS} xmlns:i="urn:x"><i:meta/><path d="M0 0H5V5Z"/></svg>`,
    );

    expect(plan.skipped).toEqual({});
  });
});

describe("real-world files", () => {
  const fills = (plan: ImportPlan) =>
    plan.root.children.map((c) => (c as PlanShape).shape.fill);

  it("imports markup without xmlns", () => {
    const doc = parseSvg(
      `<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z"/></svg>`,
      parser,
    );

    expect(svgToPlan(doc!, "x").converted).toBe(1);
  });

  it("lets used content inherit from the use", () => {
    const plan = planOf(
      svg(
        "",
        `<defs><path id="a" d="M0 0H5V5Z"/></defs>` +
          `<use href="#a" fill="#ff0000"/><use href="#a" fill="#0000ff"/>`,
      ),
    );

    expect(fills(plan)).toEqual([
      { type: "colour", value: "#ff0000" },
      { type: "colour", value: "#0000ff" },
    ]);
  });

  it("maps a symbol's viewBox onto the use's box", () => {
    const plan = planOf(
      svg(
        "",
        `<symbol id="s" viewBox="-5 -5 10 10">` +
          `<path d="M-5 -5H5V5H-5Z"/></symbol>` +
          `<use href="#s" width="20" height="20"/>`,
      ),
    );

    expect((plan.root.children[0] as PlanShape).box).toEqual({
      x: 0,
      y: 0,
      width: 20,
      height: 20,
    });
  });

  it("skips hidden elements silently", () => {
    const plan = planOf(
      svg(
        "",
        `<g display="none"><path d="M0 0H5V5Z"/></g>` +
          `<path style="display:none" d="M0 0H5V5Z"/>` +
          `<path visibility="hidden" d="M0 0H5V5Z"/>` +
          `<path d="M0 0H5V5Z"/>`,
      ),
    );

    expect(plan.converted).toBe(1);
    expect(plan.skipped).toEqual({});
  });
});

describe("review fixes", () => {
  const only = (plan: ImportPlan) => plan.root.children[0] as PlanShape;

  it("drops invisible shapes and reads hsl", () => {
    const plan = planOf(
      svg(
        "",
        `<rect width="5" height="5" fill="rgba(0,0,0,0)"/>` +
          `<g opacity="0"><path d="M0 0H5V5Z"/></g>` +
          `<path fill-opacity="0" stroke="red" d="M0 0H5V5Z"/>` +
          `<path fill="hsl(0, 100%, 50%)" d="M0 0H5V5Z"/>`,
      ),
    );

    const fills = plan.root.children.map((c) => (c as PlanShape).shape.fill);

    expect(fills).toEqual([
      { type: "none" },
      { type: "none" },
      { type: "colour", value: "#ff0000" },
    ]);
  });

  it("scales the missing side by the viewBox's aspect", () => {
    const doc = parseSvg(
      `<svg ${NS} width="24" viewBox="0 0 48 48">` +
        `<rect width="48" height="48"/></svg>`,
      parser,
    );
    const plan = svgToPlan(doc!, "x");

    expect(plan.size).toEqual({ width: 24, height: 24 });
    expect(only(plan).box).toEqual({ x: 0, y: 0, width: 24, height: 24 });
  });

  it("fits a nested svg's viewBox into its box", () => {
    const plan = planOf(
      svg(
        `width="100" height="100"`,
        `<svg x="10" y="10" width="20" height="20" viewBox="0 0 200 200">` +
          `<rect width="200" height="200"/></svg>`,
      ),
    );
    const inner = plan.root.children[0] as PlanGroup;

    expect((inner.children[0] as PlanShape).box).toEqual({
      x: 10,
      y: 10,
      width: 20,
      height: 20,
    });
  });
});

describe("parseSvg", () => {
  it("returns null for broken markup or a non-svg root", () => {
    expect(parseSvg("<svg><path", parser)).toBeNull();
    expect(parseSvg("<html/>", parser)).toBeNull();
  });
});

describe("importSummary", () => {
  const plan = (converted: number, skipped: ImportPlan["skipped"]) =>
    ({ converted, skipped }) as ImportPlan;

  it("summarises what converted and what didn't", () => {
    expect(importSummary(plan(14, { gradient: 2, text: 1 }))).toBe(
      "Imported 14 shapes · 2 gradients became flat colour · 1 text skipped",
    );
  });

  it("uses singulars and plurals", () => {
    expect(importSummary(plan(1, {}))).toBe("Imported 1 shape");
    expect(importSummary(plan(3, { image: 2, clip: 1 }))).toBe(
      "Imported 3 shapes · 2 images skipped · 1 clip path skipped",
    );
  });
});

describe("svg opacity", () => {
  it("carries element and group opacity onto the shape", () => {
    const plan = planOf(
      svg(
        "",
        `<g opacity="0.5"><rect opacity="0.5" width="4" height="4"/></g>`,
      ),
    );
    const group = plan.root.children[0] as PlanGroup;

    expect((group.children[0] as PlanShape).opacity).toBe(0.25);
    expect(plan.skipped.opacity).toBeUndefined();
  });

  it("still skips fill-opacity", () => {
    const plan = planOf(
      svg("", `<rect fill-opacity="0.5" width="4" height="4"/>`),
    );

    expect((plan.root.children[0] as PlanShape).opacity).toBe(1);
    expect(plan.skipped.opacity).toBe(1);
  });
});
