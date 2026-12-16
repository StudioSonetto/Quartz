export type DopesheetRow = {
  node: string;
  type: NodeType;
  name: string;
  tracks: Track[];
  stateKeys: StateKey[];
  loop?: string;
  base?: Record<string, any>;
};

export function useDopesheetRows() {
  const { animatedComponents, baseData, clockSpans, unlockedSelection } =
    storeToRefs(useDeckStore());

  return computed<DopesheetRow[]>(() =>
    unlockedSelection.value.flatMap((node) => {
      const component = animatedComponents.value.find(
        (c) => c.node === node.id,
      );

      if (!component && !clockSpans.value.some((s) => s.node === node.id))
        return [];

      return {
        node: node.id,
        type: node.type,
        name: node.name ?? "Node",
        tracks: (component?.data.tracks ?? []) as Track[],
        stateKeys: (component?.data.stateKeys ?? []) as StateKey[],
        loop: component?.data.loop,
        base: baseData.value.get(node.id),
      };
    }),
  );
}
