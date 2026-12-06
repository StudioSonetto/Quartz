export default {
  type: "core.path",
  optional: true,
  only: ["core.shape"],
  defaultData: () => ({
    contours: [],
    fillRule: "evenodd",
  }),
  migrate: (data: Record<string, any>) => {
    const { points, closed, ...rest } = data;

    if ("contours" in rest) return rest;

    return {
      ...rest,
      contours: points?.length ? [{ points, closed: !!closed }] : [],
      fillRule: "nonzero",
    };
  },
} satisfies ComponentTypeData;
