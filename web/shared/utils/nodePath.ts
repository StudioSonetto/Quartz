export const ROOT_PATH = "root";

export function nodeLabel(id: string): string {
  return `n${id.replaceAll("-", "")}`;
}

export function childPath(parentPath: string, id: string): string {
  return `${parentPath}.${nodeLabel(id)}`;
}

export function parentPath(path: string): string {
  return path.split(".").slice(0, -1).join(".");
}

export function isDescendantPath(path: string, ancestor: string): boolean {
  return path.startsWith(`${ancestor}.`);
}

export function isSelfOrDescendantPath(
  path: string,
  ancestor: string,
): boolean {
  return path === ancestor || isDescendantPath(path, ancestor);
}

export function remapPath(path: string, labels: Map<string, string>): string {
  return path
    .split(".")
    .map((seg) => labels.get(seg) ?? seg)
    .join(".");
}

export const reroot = <T extends { path: string }>(
  flat: T[],
  oldRoot: string,
  newRoot: string,
): T[] =>
  flat.map((node) =>
    isSelfOrDescendantPath(node.path, oldRoot)
      ? { ...node, path: newRoot + node.path.slice(oldRoot.length) }
      : node,
  );
