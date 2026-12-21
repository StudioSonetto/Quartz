export function usedAssets(
  names: string[],
  components: readonly { data: unknown }[],
): string[] {
  const used = JSON.stringify(components.map(({ data }) => data));

  return names.filter(
    (name) =>
      assetKind(name) === "font" ||
      used.includes(JSON.stringify(name).slice(1, -1)),
  );
}
