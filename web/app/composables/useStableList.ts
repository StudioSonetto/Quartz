// Keeps the same array while its contents match, so lists don't re-render.
export const useStableList = <T>(read: () => T[]) =>
  computed<T[]>((old) => {
    const next = read();

    return old && deepEqual(next, old) ? old : next;
  });
