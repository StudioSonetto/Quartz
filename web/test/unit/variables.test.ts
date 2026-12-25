import { describe, expect, it } from "vitest";

const v = (name: string, expression: string): VariableDef => ({
  name,
  kind: "colour",
  expression,
});

describe("renameAcross", () => {
  it("renames a variable used inside a state", () => {
    const base = (name: string) => ({
      node: "n",
      type: "core.base",
      data: {
        states: {
          big: {
            overrides: {
              "core.shape": { $bind: { "fill.value": `{{ ${name} }}` } },
            },
          },
        },
      },
    });

    expect(renameAcross([base("old")] as any, "old", "new")).toEqual([
      base("new"),
    ]);
  });
});

describe("literalSource", () => {
  it.each([48, 0.5, "#5b8cff", "Satoshi", "048", 'say "hi"', "{{ size }}"])(
    "reads back as the same value: %s",
    (value) => {
      const scope = buildScope([], {});
      const source = literalSource(value);

      if (source === undefined) expect(value).toContain("}");
      else expect(resolveSource(source, scope)).toEqual({ ok: true, value });
    },
  );
});

describe("typedSource", () => {
  it.each([
    ["10 * slides.index", "number", "{{ 10 * slides.index }}"],
    ["pick(#FFF, #000)", "colour", "{{ pick(#FFF, #000) }}"],
    ["-5", "number", "-5"],
    ["#FFF", "colour", "#FFF"],
    ["{{ a }}", "colour", "{{ a }}"],
    ["10 *", "number", "10 *"],
    ["accent", "font", "accent"],
  ] as const)("reads %s in a %s field as %s", (text, kind, source) => {
    expect(typedSource(text, kind)).toBe(source);
  });
});

describe("applyBindings", () => {
  const scope = buildScope([[v("brand.primary", "#151515")]], {});

  it("leaves the raw value in place when the binding fails", () => {
    const out = applyBindings(
      { colour: "#FFF" },
      { colour: "{{ missing }}" },
      "core.shape",
      scope,
    );
    expect(out.colour).toBe("#FFF");
  });

  it("does not mutate the stored data", () => {
    const data = { colour: "#FFF" };
    applyBindings(data, { colour: "{{ brand.primary }}" }, "core.shape", scope);
    expect(data.colour).toBe("#FFF");
  });
});

const num = (name: string, expression: string): VariableDef => ({
  name,
  kind: "number",
  expression,
});

describe("variableProblems", () => {
  it("flags a name that a built-in already owns, which silently wins", () => {
    expect(variableProblems([num("slides.index", "1")]).get(0)).toContain(
      "built-in",
    );
  });

  it("flags an old bare reference, which now reads as text", () => {
    expect(variableProblems([v("a", "theme.primary")]).get(0)).toContain(
      "Expected a colour",
    );
  });
});

describe("renameInSource", () => {
  it("renames variables inside a call, but not the function", () => {
    expect(renameInSource("{{ round(round * 2, a) }}", "round", "size")).toBe(
      "{{ round((size * 2), a) }}",
    );
  });

  it("leaves a longer name that merely starts the same alone", () => {
    expect(
      renameInSource(
        "{{ brand.primaryDark + brand.primary }}",
        "brand.primary",
        "x",
      ),
    ).toBe("{{ (brand.primaryDark + x) }}");
  });

  it("renames inside every hole of a template", () => {
    expect(renameInSource("{{ a }} of {{ a }}", "a", "b")).toBe(
      "{{ b }} of {{ b }}",
    );
  });

  it("leaves a matching string literal alone", () => {
    expect(renameInSource("{{ 'a' + a }}", "a", "b")).toBe("{{ ('a' + b) }}");
  });

  it("returns the source unchanged when it does not parse", () => {
    expect(renameInSource("{{ 1 + }}", "a", "b")).toBe("{{ 1 + }}");
  });

  it("preserves precedence when reprinting", () => {
    expect(renameInSource("{{ 1 + 2 * 3 }}", "a", "b")).toBe(
      "{{ (1 + (2 * 3)) }}",
    );
  });

  it("leaves a literal alone even when it reads like a reference", () => {
    expect(renameInSource("brand.primary", "brand.primary", "x")).toBe(
      "brand.primary",
    );
  });
});

describe("usesVariable", () => {
  it("is false for a longer name that merely starts the same", () => {
    expect(usesVariable("{{ brand.primaryDark }}", "brand.primary")).toBe(
      false,
    );
  });
});
