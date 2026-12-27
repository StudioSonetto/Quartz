export type SlideSide = { tree?: Tree; components?: ComponentModel[] };
type IndexedSide = { tree?: Tree; rows: Map<string, ComponentModel[]> };

export const indexSide = ({ tree, components }: SlideSide): IndexedSide => ({
  tree,
  rows: Map.groupBy(components ?? [], (c) => c.node),
});

// Shared nodes, with what's inside, that the slide before showed too.
export function sharedStays(before: SlideSide, after: SlideSide) {
  const insideShared = ({ tree, components }: SlideSide) => {
    const marked = new Set(
      components?.flatMap((c) =>
        c.type === "core.base" && sharedSide(c.data) ? [c.node] : [],
      ),
    );

    return (tree?.children ?? [])
      .filter((n) => marked.has(n.id))
      .flatMap((n) => flattenTree(n));
  };
  const shown = new Set(insideShared(before).map(linkKey));

  return new Set(
    insideShared(after)
      .filter((n) => shown.has(linkKey(n)))
      .map((n) => n.id),
  );
}

// How a node looks is what glides; these say when and why it changes.
const TIMING_TYPES = ["core.base", "core.animation", "core.event"];

const dataOf = (
  { rows }: IndexedSide,
  node: Tree | undefined,
  type: ComponentType,
) => rows.get(node?.id ?? "")?.find((c) => c.type === type)?.data;

export const inLive = (node: Tree) =>
  [...ancestors(node.parent)].some((n) => getNodeType(n.type)?.live);

function canBlend(a: any, b: any): boolean {
  if (isPlainObject(a) && isPlainObject(b))
    return Object.keys(b).every((key) => canBlend(a[key], b[key]));

  return (
    deepEqual(a, b) ||
    (isBlendable(a) && isBlendable(b) && typeof a === typeof b)
  );
}

export const backgroundsBlend = (before: IndexedSide, after: IndexedSide) =>
  canBlend(
    dataOf(before, before.tree, "core.layout")?.background,
    dataOf(after, after.tree, "core.layout")?.background,
  );

function byLink(nodes: Tree[]) {
  const linked = Map.groupBy(
    nodes.filter((n) => n.reference),
    (n) => `glide/${linkKey(n)}`,
  );

  return new Map(
    [...linked].flatMap(([key, [node, twin]]) =>
      twin ? [] : [[key, node!] as const],
    ),
  );
}

export function linkedPairs(
  before: IndexedSide,
  after: IndexedSide,
  leaving: Tree[],
  arriving: Tree[],
) {
  const looks = ({ rows }: IndexedSide, { id }: Tree) =>
    Object.fromEntries(
      (rows.get(id) ?? [])
        .filter((c) => !TIMING_TYPES.includes(c.type))
        .map((c) => [c.type, c.data]),
    );
  const inGrid = (side: IndexedSide, node: Tree) =>
    dataOf(side, node.parent, "core.layout")?.mode === "grid" &&
    !sharedSide(dataOf(side, node, "core.base"));
  const targets = byLink(arriving);

  return [...byLink(leaving)].flatMap(([key, old]) => {
    const node = targets.get(key);

    if (!node) return [];

    const boxed = inGrid(before, old) || inGrid(after, node);
    const glides =
      getNodeType(node.type)?.live ||
      inLive(node) ||
      (!boxed && canBlend(looks(before, old), looks(after, node)));

    return glides ? [{ key, old, node, boxed }] : [];
  });
}

export function paintOrder(side: IndexedSide): Tree[] {
  const depth = (node: Tree) =>
    dataOf(side, node, "core.transform")?.position?.z ?? 0;
  const walk = (node: Tree): Tree[] => [
    node,
    ...[...node.children].sort((a, b) => depth(a) - depth(b)).flatMap(walk),
  ];

  return side.tree ? walk(side.tree) : [];
}
