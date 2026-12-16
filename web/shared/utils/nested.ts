// Read a nested key path out of a component's data, tolerant of nulls.
export function at(data: any, path: string[]): any {
  return path.reduce((v, k) => (v == null ? v : v[k]), data);
}

export function setNested(data: any, path: string[], value: unknown): any {
  const [head, ...rest] = path;
  return {
    ...data,
    [head!]: rest.length ? setNested(data?.[head!], rest, value) : value,
  };
}
