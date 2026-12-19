import { beforeEach, describe, expect, it } from "vitest";

const node = (type: string, extra: object = {}) =>
  ({ type, label: type, accepts: [], defaultComponents: [], ...extra }) as any;

describe("typeData", () => {
  beforeEach(resetTypeData);

  it("effectiveDefaults merges the node's entry over the component", () => {
    registerTypeData({
      nodeTypes: [
        node("core.text", {
          defaultComponents: [
            { type: "core.layout", data: { gap: { value: 9 } } },
          ],
        }),
      ],
      componentTypes: [
        {
          type: "core.layout",
          defaultData: () => ({ gap: { value: 1, unit: "px" }, wrap: false }),
        } as any,
      ],
    });
    expect(effectiveDefaults("core.text", "core.layout")).toEqual({
      gap: { value: 9, unit: "px" },
      wrap: false,
    });
  });

  it("lists a component's writable fields from its ai schema", () => {
    registerTypeData({
      nodeTypes: [],
      componentTypes: [
        {
          type: "core.typography",
          defaultData: () => ({}),
          ai: { schema: z.object({ content: z.string(), size: z.number() }) },
        } as any,
        { type: "core.transform", defaultData: () => ({}) } as any,
      ],
    });
    expect(aiFields("core.typography")).toEqual(["content", "size"]);
    expect(aiFields("core.transform")).toEqual([]);
  });
});
