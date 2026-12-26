export default {
  type: "core.base",
  defaultData: () => ({ settled: true }),
  fonts: (data) =>
    ((data.variables ?? []) as VariableDef[])
      .filter(
        ({ kind, expression }) => kind === "font" && isLiteral(expression),
      )
      .map(({ expression }) => expression),
} satisfies ComponentTypeData;
