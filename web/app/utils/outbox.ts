export type UpsertNode = NodeModel;

export type SavePayload = {
  nodesToUpsert: UpsertNode[];
  nodesToDelete: DeleteNode[];
  componentsToUpsert: ComponentModel[];
  componentsToDelete: DeleteComponent[];
};

export type OutboxSnapshot = {
  dirtyNodes: string[];
  deletedNodes: DeleteNode[];
  dirtyComponents: string[];
  deletedComponents: string[];
};

export function isEmptyPayload(payload: SavePayload): boolean {
  return (
    !payload.nodesToUpsert.length &&
    !payload.nodesToDelete.length &&
    !payload.componentsToUpsert.length &&
    !payload.componentsToDelete.length
  );
}

// Vercel refuses bodies over 4.5 MB; a character is at most 3 bytes.
const MAX_CHARS = 1_000_000;

const noChanges = (): SavePayload => ({
  nodesToUpsert: [],
  nodesToDelete: [],
  componentsToUpsert: [],
  componentsToDelete: [],
});

export function splitPayload(
  payload: SavePayload,
  isLinked: (node: string) => boolean,
): SavePayload[] {
  if (JSON.stringify(payload).length <= MAX_CHARS) return [payload];

  const groups = new Map<string, ComponentModel[]>();

  for (const component of payload.componentsToUpsert) {
    const group = groups.get(component.node);

    if (group) group.push(component);
    else groups.set(component.node, [component]);
  }

  const hasDeletes = payload.nodesToDelete.length > 0;
  const together = hasDeletes ? [...groups.keys()].filter(isLinked) : [];
  const travels = (node: string) => !hasDeletes && groups.has(node);
  const rows = new Map(payload.nodesToUpsert.map((n) => [n.id, n]));

  const first = {
    ...payload,
    nodesToUpsert: payload.nodesToUpsert.filter((n) => !travels(n.id)),
    componentsToUpsert: together.flatMap((node) => groups.get(node)!),
    componentsToDelete: payload.componentsToDelete.filter(
      (c) => !travels(c.node),
    ),
  };

  for (const node of together) groups.delete(node);

  const parts = [first];
  let size = JSON.stringify(first).length;

  for (const [node, components] of groups) {
    const row = travels(node) && rows.get(node);
    const group = {
      nodesToUpsert: row ? [row] : [],
      componentsToUpsert: components,
      componentsToDelete: travels(node)
        ? payload.componentsToDelete.filter((c) => c.node === node)
        : [],
    };
    const length = JSON.stringify(group).length;

    if (size + length > MAX_CHARS && !isEmptyPayload(parts.at(-1)!)) {
      parts.push(noChanges());
      size = 0;
    }

    const part = parts.at(-1)!;

    part.nodesToUpsert.push(...group.nodesToUpsert);
    part.componentsToUpsert.push(...group.componentsToUpsert);
    part.componentsToDelete.push(...group.componentsToDelete);
    size += length;
  }

  return parts;
}

export function payloadKeys(payloads: SavePayload[]): OutboxSnapshot {
  const keys = (list: DeleteComponent[]) =>
    list.map(({ node, type }) => componentKey(node, type));

  return {
    dirtyNodes: payloads.flatMap((p) => p.nodesToUpsert.map(({ id }) => id)),
    deletedNodes: payloads.flatMap((p) => p.nodesToDelete),
    dirtyComponents: payloads.flatMap((p) => keys(p.componentsToUpsert)),
    deletedComponents: payloads.flatMap((p) => keys(p.componentsToDelete)),
  };
}

export function indexComponents(components: ComponentModel[]) {
  const index = new Map<string, ComponentModel>();

  for (const component of components) {
    const key = componentKey(component.node, component.type);

    if (!index.has(key)) index.set(key, component);
  }

  return index;
}

export function buildSavePayload(
  snapshot: OutboxSnapshot,
  resolveNode: (id: string) => NodeModel | undefined,
  resolveComponent: (key: string) => ComponentModel | undefined,
): SavePayload {
  const nodesToUpsert: UpsertNode[] = [];
  for (const id of snapshot.dirtyNodes) {
    const n = resolveNode(id);
    if (n) nodesToUpsert.push(n);
  }

  const componentsToUpsert: ComponentModel[] = [];
  for (const key of snapshot.dirtyComponents) {
    const c = resolveComponent(key);
    if (c) componentsToUpsert.push(c);
  }

  return {
    nodesToUpsert,
    nodesToDelete: snapshot.deletedNodes,
    componentsToUpsert,
    componentsToDelete: snapshot.deletedComponents.map(parseComponentKey),
  };
}
