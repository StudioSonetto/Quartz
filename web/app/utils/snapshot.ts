export const SNAPSHOT_WIDTH = 768;

export type Size = { width: number; height: number };

export function snapshotScale(rect: Size, width: number) {
  if (rect.width <= 0 || rect.height <= 0) return null;

  return width / rect.width;
}
