export default {
  type: "core.poll",
  label: "Poll",
  accepts: [],
  parents: ["core.group"],
  defaultComponents: [
    "core.base",
    { type: "core.transform", data: { size: { width: 960, height: "auto" } } },
    "core.poll",
  ],
  ai: { describe: "a poll or quiz the audience votes on; set core.poll" },
} satisfies NodeTypeData;
