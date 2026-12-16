export const ROTATING_FIELDS = ["rotation", "scale"];
export const VISUAL_FIELDS = [...ROTATING_FIELDS, "offset", "opacity"];

export const isFreeLayout = (mode?: string) =>
  mode !== undefined && mode !== "grid";

export function boxlessReason(
  field: string,
  free: boolean,
  inGrid: boolean,
): string | undefined {
  if (free && inGrid && VISUAL_FIELDS.includes(field))
    return "a free group inside a grid has no box";
  if (free && ROTATING_FIELDS.includes(field))
    return "a free group has no box to rotate or scale";
}
