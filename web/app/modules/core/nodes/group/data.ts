export default {
  type: "core.group",
  label: "Group",
  accepts: ["core.group", "core.text"],
  defaultComponents: ["core.base", "core.transform", "core.layout"],
  creatable: false,
  sizing: "derived",
  ai: { describe: "a container; its core.layout lays out its children" },
  createdWith: { "core.layout": { fill: true } },
} satisfies NodeTypeData;
