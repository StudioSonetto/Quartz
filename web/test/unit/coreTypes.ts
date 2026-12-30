import type { ComponentRow } from "~~/server/utils/peers";

const modules = import.meta.glob(
  "~/modules/core/{nodes,components}/*/data.ts",
  { eager: true, import: "default" },
) as Record<string, any>;

export function registerCore() {
  const all = Object.entries(modules);

  registerTypeData({
    nodeTypes: all.filter(([p]) => p.includes("/nodes/")).map(([, m]) => m),
    componentTypes: all
      .filter(([p]) => p.includes("/components/"))
      .map(([, m]) => m),
  });
}

export const node = (id: string, over: Partial<NodeModel> = {}): NodeModel => ({
  id,
  slides: "s1",
  name: id,
  type: "core.text",
  path: `root.${id}`,
  sort_order: 0,
  reference: null,
  unsynced: null,
  locked: false,
  ...over,
});

export const row = (
  id: string,
  type: ComponentRow["type"],
  data: Record<string, any>,
): ComponentRow => ({ node: id, type, data });

export const blankDeck = { title: "", last_modified: new Date(0) };
