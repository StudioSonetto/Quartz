import { beforeAll, describe, expect, it } from "vitest";
import {
  componentPatches,
  creatableSentence,
  optionalSentence,
} from "~~/server/mcp/schemas";

const modules = import.meta.glob(
  "~/modules/core/{nodes,components}/*/data.ts",
  { eager: true, import: "default" },
) as Record<string, any>;

beforeAll(() => {
  const all = Object.entries(modules);

  resetTypeData();
  registerTypeData({
    nodeTypes: [
      ...all.filter(([p]) => p.includes("/nodes/")).map(([, m]) => m),
      {
        type: "test.box" as any,
        label: "Box",
        accepts: [],
        defaultComponents: [],
        ai: { describe: "a test box" },
      },
    ],
    componentTypes: [
      ...all.filter(([p]) => p.includes("/components/")).map(([, m]) => m),
      {
        type: "core.event" as any,
        optional: true,
        only: ["core.text"],
        defaultData: () => ({ on: "" }),
        ai: { schema: z.object({ on: z.string() }) },
      },
    ],
  });
});

describe("connector schemas", () => {
  it("offers every ai component type, keeping unlisted fields for refusal", () => {
    const patches = componentPatches();

    expect(Object.keys(patches.shape).sort()).toEqual([
      "core.animation",
      "core.event",
      "core.layout",
      "core.media",
      "core.shape",
      "core.syntax",
      "core.transform",
      "core.transition",
      "core.typography",
    ]);
    expect(patches.parse({ "core.typography": { $bind: "x" } })).toEqual({
      "core.typography": { $bind: "x" },
    });
  });

  it("rejects a malformed colour", () => {
    const parsed = componentPatches().safeParse({
      "core.typography": { colour: "red" },
    });

    expect(parsed.success).toBe(false);
  });

  it("names creatable types with their descriptions", () => {
    const sentence = creatableSentence();

    expect(sentence).toContain("core.text (a text box; set core.typography)");
    expect(sentence).toContain("test.box (a test box)");
    expect(sentence).not.toContain("core.transform");
  });

  it("names optional components and the nodes that take them", () => {
    expect(optionalSentence()).toContain("core.event (core.text)");
  });
});
