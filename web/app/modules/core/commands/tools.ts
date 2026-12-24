const tools = [
  { id: "select", title: "Select", icon: "i-carbon-cursor-1" },
  { id: "pen", title: "Pen", icon: "i-carbon-pen", keys: ["p"] },
  { id: "point", title: "Point", icon: "i-carbon-checkbox", keys: ["a"] },
  { id: "core.text", title: "Text", icon: "i-carbon-text-font", keys: ["t"] },
  { id: "core.shape", title: "Shape", icon: "i-carbon-diamond-outline" },
  { id: "core.media", title: "Media", icon: "i-carbon-media-library" },
] as const;

export default tools.map(({ id, ...tool }) => ({
  ...tool,
  id: `core.tool.${id}`,
  tool: id,
  category: "Tools",
  run: (ctx) => ctx.atelier.setActiveTool(id),
})) satisfies Command[];
