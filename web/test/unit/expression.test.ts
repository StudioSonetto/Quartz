import { describe, expect, it, vi } from "vitest";

describe("parse", () => {
  it("reads a hex colour as a literal, not a comment or an error", () => {
    expect(parse("#151515")).toEqual({ kind: "colour", value: "#151515" });
  });

  it("treats dots as part of a name, not member access", () => {
    expect(parse("brand.primary")).toEqual({
      kind: "name",
      value: "brand.primary",
    });
  });

  it("gives multiplication tighter binding than addition", () => {
    expect(parse("1 + 2 * 3")).toEqual({
      kind: "binary",
      op: "+",
      left: { kind: "number", value: 1 },
      right: {
        kind: "binary",
        op: "*",
        left: { kind: "number", value: 2 },
        right: { kind: "number", value: 3 },
      },
    });
  });

  it("reports the position of an unexpected token so the popover can point at it", () => {
    const result = parse("1 + * 2");
    expect(result).toMatchObject({ error: expect.any(String), position: 4 });
  });

  it("rejects a trailing operator rather than silently succeeding", () => {
    expect(parse("1 +")).toMatchObject({ error: expect.any(String) });
  });
});

function scopeOf(
  vars: Record<string, string>,
  builtins: Record<string, string | number | boolean> = {},
): Scope {
  return {
    variable: (name) =>
      name in vars
        ? ({ name, kind: "number", expression: vars[name]! } as VariableDef)
        : undefined,
    builtin: (name) => builtins[name],
  };
}

const run = (source: string, scope: Scope) =>
  evaluate(parse(source) as never, scope);

describe("evaluate", () => {
  it("resolves a variable through its expression", () => {
    expect(run("brand.primary", scopeOf({ "brand.primary": "#151515" }))).toBe(
      "#151515",
    );
  });

  it("resolves a variable defined in terms of another", () => {
    expect(
      run(
        "type.h2",
        scopeOf({ "type.h1": "48", "type.h2": "{{ type.h1 * 0.75 }}" }),
      ),
    ).toBe(36);
  });

  it("does not let a variable shadow a built-in", () => {
    const scope = scopeOf({ "slides.count": "99" }, { "slides.count": 3 });
    expect(run("slides.count", scope)).toBe(3);
  });

  it("errors on a cycle instead of hanging the editor", () => {
    const scope = scopeOf({ a: "{{ b }}", b: "{{ a }}" });
    expect(run("a", scope)).toMatchObject({
      error: expect.stringContaining("Cycle"),
    });
  });

  it("errors on an unknown name so the row can show it", () => {
    expect(run("nope", scopeOf({}))).toMatchObject({
      error: expect.any(String),
    });
  });

  it("errors on division by zero rather than returning Infinity", () => {
    expect(run("1 / 0", scopeOf({}))).toMatchObject({
      error: expect.any(String),
    });
  });

  it("concatenates when either side of + is a string", () => {
    expect(run("'Slide ' + 2", scopeOf({}))).toBe("Slide 2");
  });
});

describe("dependencies", () => {
  it("lists every name an expression reads, deduplicated", () => {
    expect(dependencies(parse("a + b * a") as never).sort()).toEqual([
      "a",
      "b",
    ]);
  });
});

const colour = (name: string, expression: string): VariableDef => ({
  name,
  kind: "colour",
  expression,
});

const number = (name: string, expression: string): VariableDef => ({
  name,
  kind: "number",
  expression,
});

describe("resolveSource", () => {
  const scope = buildScope(
    [[colour("brand.primary", "#151515"), number("spacing", "24")]],
    { "slides.index": 2, "slides.count": 12 },
  );

  it("keeps the type of a lone hole", () => {
    expect(resolveSource("{{ spacing * 2 }}", scope)).toEqual({
      ok: true,
      value: 48,
    });
  });

  it("concatenates when a hole is mixed with text", () => {
    expect(
      resolveSource(
        "Slide {{ slides.index + 1 }} of {{ slides.count }}",
        scope,
      ),
    ).toEqual({ ok: true, value: "Slide 3 of 12" });
  });

  it("concatenates two adjacent holes rather than passing a value through", () => {
    expect(resolveSource("{{ spacing }}{{ spacing }}", scope)).toEqual({
      ok: true,
      value: "2424",
    });
  });

  it("resolves a variable whose own value is a hole", () => {
    const derived = buildScope(
      [[number("a", "2"), number("b", "{{ a * 3 }}")]],
      {},
    );

    expect(resolveSource("{{ b }}", derived)).toEqual({ ok: true, value: 6 });
  });

  it("stops on a cycle instead of recursing forever", () => {
    const cyclic = buildScope(
      [[number("a", "{{ b }}"), number("b", "{{ a }}")]],
      {},
    );

    expect(resolveSource("{{ a }}", cyclic)).toMatchObject({ ok: false });
  });

  it("fails on an unclosed hole rather than rendering the braces", () => {
    expect(resolveSource("Slide {{ slides.index", scope)).toMatchObject({
      ok: false,
    });
  });

  it("reports a parse error from inside a hole", () => {
    expect(resolveSource("{{ 1 + }}", scope)).toMatchObject({ ok: false });
  });

  // Each level uses the one below twice, so unshared work doubles per level.
  const doubling = (kind: VariableKind, first: string) =>
    buildScope(
      [
        Array.from({ length: 16 }, (_, i) => ({
          name: `v${i}`,
          kind,
          expression: i ? `{{ v${i - 1} + v${i - 1} }}` : first,
        })),
      ],
      {},
    );

  it("resolves each variable once", () => {
    const scope = doubling("number", "1");
    const lookups = vi.spyOn(scope, "variable");

    expect(resolveSource("{{ v15 }}", scope)).toEqual({
      ok: true,
      value: 2 ** 15,
    });
    expect(lookups.mock.calls.length).toBeLessThan(40);
  });

  it("refuses text that grows past any slide", () => {
    expect(resolveSource("{{ v15 }}", doubling("string", "ab"))).toEqual({
      ok: false,
      error: "Text is too long",
    });
  });
});
