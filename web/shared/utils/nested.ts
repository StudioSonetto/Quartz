export function setNested(data: any, path: string[], value: unknown): any {
  const [head, ...rest] = path;
  return {
    ...data,
    [head!]: rest.length ? setNested(data?.[head!], rest, value) : value,
  };
}
