export default {
  type: "core.path",
  fitsBox: true,
  optional: true,
  only: ["core.shape"],
  defaultData: () => ({
    contours: [],
    fillRule: "evenodd",
  }),
} satisfies ComponentTypeData;
