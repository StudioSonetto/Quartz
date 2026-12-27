export type SyncChannel =
  | "name"
  | "locked"
  | ComponentType
  | `${ComponentType}.${string}`;

export interface SyncTarget {
  path: string;
  unsynced?: string[] | null;
}

// Linked copies have the same one.
export const linkKey = ({
  type,
  reference,
}: Pick<NodeModel, "type" | "reference">) =>
  reference ? `${type}/${reference}` : undefined;

export const isTwin = (
  a: Pick<NodeModel, "type" | "reference">,
  b: Pick<NodeModel, "type" | "reference">,
) => !!a.reference && linkKey(a) === linkKey(b);

const ROOT_UNSYNCED = ["name", "core.animation", "core.event"];

export function unsyncedOf(node: SyncTarget): string[] {
  return node.unsynced ?? (node.path === ROOT_PATH ? ROOT_UNSYNCED : []);
}

export const withUnsynced = (node: SyncTarget, channels: string[]) => [
  ...new Set([...unsyncedOf(node), ...channels]),
];

export function syncs(node: SyncTarget, channel: SyncChannel): boolean {
  return !unsyncedOf(node).includes(channel);
}

// JSON.parse throws on undefined, which a field can hold.
const copy = <T>(value: T): T =>
  value === undefined ? value : JSON.parse(JSON.stringify(value));

export const fieldChannelsOf = (type: ComponentType) =>
  componentData(type)?.syncFields ?? [];

export const channelOf = (type: ComponentType, field: string): SyncChannel =>
  fieldChannelsOf(type).includes(field) ? `${type}.${field}` : type;

const boundPaths = (data: Record<string, any> | undefined, field: string) =>
  Object.keys(bindsOf(data)).filter((path) =>
    isSelfOrDescendantPath(path, field),
  );

// A slide links or unlinks its own fields; other toggles reach every copy.
export function perSlideType(node: SyncTarget, channel: string) {
  const [module, name, field] = channel.split(".");

  return node.path === ROOT_PATH && field
    ? (`${module}.${name}` as ComponentType)
    : undefined;
}

// What `to` takes from its peers, in order: each field from the first that
// shares it, the rest from the first that shares the whole type; undefined
// when they share nothing.
export function adoptedData(
  type: ComponentType,
  to: SyncTarget,
  peers: (SyncTarget & { data: Record<string, any> })[],
  own: Record<string, any> = {},
): Record<string, any> | undefined {
  const sharing = (channel: SyncChannel) =>
    peers.filter((peer) => syncs(peer, channel) && syncs(to, channel));
  const [whole] = sharing(type);
  const fields = fieldChannelsOf(type).map(
    (field) => [field, sharing(`${type}.${field}`)] as const,
  );

  if (!whole && !fields.some(([, linked]) => linked.length)) return undefined;

  let out: Record<string, any> = whole ? copy(whole.data) : { ...own };
  let shared = !!whole;

  for (const [field, linked] of fields) {
    const holder = linked.find(({ data }) => Object.hasOwn(data, field));
    const source = linked.length ? holder?.data : own;

    if (source && Object.hasOwn(source, field))
      out[field] = copy(source[field]);
    else delete out[field];

    for (const path of boundPaths(out, field)) out = writeBind(out, path, "");
    for (const path of boundPaths(source, field))
      out = writeBind(out, path, bindsOf(source)[path]!);

    shared ||= !!linked.length && (!!holder || Object.hasOwn(own, field));
  }

  return shared ? out : undefined;
}

export const linkedData = (
  type: ComponentType,
  { path, unsynced }: SyncTarget,
  to: SyncTarget,
  data: Record<string, any>,
  own?: Record<string, any>,
) => adoptedData(type, to, [{ path, unsynced, data }], own);

const channelsOf = (type: ComponentType): SyncChannel[] => [
  type,
  ...fieldChannelsOf(type).map((field) => `${type}.${field}` as const),
];

export const sharesAny = (type: ComponentType, node: SyncTarget) =>
  channelsOf(type).some((channel) => syncs(node, channel));

export const sharesWhole = (
  type: ComponentType,
  from: SyncTarget,
  to: SyncTarget,
) =>
  channelsOf(type).every(
    (channel) => syncs(from, channel) && syncs(to, channel),
  );
