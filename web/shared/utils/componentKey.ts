export function componentKey(node: string, type: string): string {
  return `${node}:${type}`;
}

export function parseComponentKey(key: string): {
  node: string;
  type: ComponentType;
} {
  const [node, type] = key.split(":");

  return { node: node!, type: type as ComponentType };
}
