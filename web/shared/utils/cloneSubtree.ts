export function cloneSubtree(
  flat: NodeModel[],
  components: ComponentModel[],
  rootId: string,
  opts: { newSlides?: string; offset?: { x: number; y: number } } = {},
): { nodes: NodeModel[]; components: ComponentModel[]; rootId: string } {
  const root = flat.find((n) => n.id === rootId);

  if (!root) return { nodes: [], components: [], rootId: "" };

  const subtree = flat.filter((n) => isSelfOrDescendantPath(n.path, root.path));
  const idMap = new Map<string, string>();

  for (const n of subtree) idMap.set(n.id, crypto.randomUUID());

  const labels = new Map(
    subtree.map((n) => [nodeLabel(n.id), nodeLabel(idMap.get(n.id)!)]),
  );

  const nodes: NodeModel[] = subtree.map((n) => ({
    ...n,
    id: idMap.get(n.id)!,
    slides: opts.newSlides ?? n.slides,
    path: remapPath(n.path, labels),
  }));

  const newComponents: ComponentModel[] = [];
  for (const c of components) {
    if (!idMap.has(c.node)) continue;

    const data = JSON.parse(JSON.stringify(c.data));

    if (c.node === rootId && opts.offset) {
      const { offset } = opts;

      if (c.type === "core.transform" && data.position) {
        data.position.x = (data.position.x ?? 0) + offset.x;
        data.position.y = (data.position.y ?? 0) + offset.y;
      }

      if (c.type === "core.animation") {
        for (const track of (data.tracks ?? []) as Track[]) {
          const [field, axis] = track.path;

          if (track.type !== "core.transform" || field !== "position") continue;
          if (axis !== "x" && axis !== "y") continue;

          for (const key of track.keys) {
            if (typeof key.value === "number") key.value += offset[axis];
          }
        }
      }
    }
    newComponents.push({
      ...c,
      node: idMap.get(c.node)!,
      data,
    } as ComponentModel);
  }

  return { nodes, components: newComponents, rootId: idMap.get(rootId)! };
}
