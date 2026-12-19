import { describe, it, expect } from "vitest";

const node = (id: string, type: string, name: string) =>
  ({ id, type, name }) as Pick<Tree, "id" | "type" | "name">;

describe("magicNames", () => {
  it("skips a type + name that appears twice, since duplicate names abort the transition", () => {
    const names = magicNames([
      node("a", "core.text", "Card"),
      node("b", "core.text", "Card"),
      node("c", "core.text", "Other"),
    ]);

    expect([...names.keys()]).toEqual(["c"]);
  });

  it("produces valid CSS idents for any name", () => {
    const names = magicNames([node("a", "core.text", "Héllo wörld! 2/3")]);

    expect(names.get("a")).toMatch(/^[a-zA-Z_][a-zA-Z0-9_-]*$/);
  });
});
