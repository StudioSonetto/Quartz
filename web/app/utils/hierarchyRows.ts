// The hierarchy top to bottom: the Shared section, then the slide's own nodes.
export function hierarchyRows(root: Tree, collapsed?: ReadonlySet<string>) {
  const { sideOf } = useSharedStore();
  const shared = root.children.filter((n) => sideOf(n));
  const own = { ...root, children: root.children.filter((n) => !sideOf(n)) };
  const [, ...rows] = flattenTree(own, collapsed);

  return [...shared.flatMap((n) => flattenTree(n, collapsed)), root, ...rows];
}
