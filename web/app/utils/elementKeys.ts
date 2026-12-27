export const linkKey = ({ type, reference }: Tree) =>
  reference ? `${type}/${reference}` : undefined;

// Presenting, a linked node keeps its element from slide to slide.
export function elementKeys(siblings: Tree[], presenting: boolean) {
  const link = (node: Tree) => (presenting ? linkKey(node) : undefined);
  const copies = Map.groupBy(siblings, link);

  return new Map(
    siblings.map((node) => {
      const key = link(node);

      return [node.id, key && copies.get(key)!.length === 1 ? key : node.id];
    }),
  );
}
