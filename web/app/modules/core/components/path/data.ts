export default {
  type: "core.path",
  optional: true,
  only: ["core.shape"],
  defaultData: () => ({
    contours: [],
    fillRule: "evenodd",
  }),
} satisfies ComponentTypeData;
