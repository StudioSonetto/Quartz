export type SyncChannel =
  | "name"
  | "locked"
  | ComponentType
  | `${ComponentType}.${string}`;

export interface SyncTarget {
  path: string;
  unsynced?: string[] | null;
}

const ROOT_UNSYNCED = ["name", "core.animation", "core.event"];

export function unsyncedOf(node: SyncTarget): string[] {
  return node.unsynced ?? (node.path === ROOT_PATH ? ROOT_UNSYNCED : []);
}

export function syncs(node: SyncTarget, channel: SyncChannel): boolean {
  return !unsyncedOf(node).includes(channel);
}

// JSON.parse throws on undefined, which a field can hold.
const copy = <T>(value: T): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));

export const fieldChannelsOf = (type: ComponentType) =>
  componentData(type)?.syncFields ?? [];

// What `to` takes from `from`'s data: undefined when they share nothing.
export function linkedData(
  type: ComponentType,
  from: SyncTarget,
  to: SyncTarget,
  data: Record<string, any>,
  own?: Record<string, any>,
): Record<string, any> | undefined {
  const both = (channel: SyncChannel) =>
    syncs(from, channel) && syncs(to, channel);
  const fields = fieldChannelsOf(type);
  const whole = both(type);
  const shared = fields.filter((field) => both(`${type}.${field}`));

  if (whole && shared.length === fields.length) return copy(data);
  if (!whole && !shared.length) return undefined;

  const out: Record<string, any> = whole ? copy(data) : { ...own };

  for (const field of fields) {
    const source = shared.includes(field) ? data : whole ? own : out;

    if (source && Object.hasOwn(source, field))
      out[field] = copy(source[field]);
    else delete out[field];
  }

  return out;
}

export const sharesWhole = (
  type: ComponentType,
  from: SyncTarget,
  to: SyncTarget,
) =>
  [
    type,
    ...fieldChannelsOf(type).map((field) => `${type}.${field}` as const),
  ].every((channel) => syncs(from, channel) && syncs(to, channel));
