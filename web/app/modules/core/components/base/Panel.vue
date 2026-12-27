<template>
  <NodeComponent
    name="base"
    :icon="props.icon"
    :components="props.components"
    :summary="summary"
  >
    <NodeComponentRow v-if="!followsGroup" name="reference">
      <NodeComponentRowFieldText
        lazy
        :value="mergedReference"
        :disabled="allRoot"
        @update:value="commitReference"
      />
    </NodeComponentRow>
    <p v-if="rejection" class="rejection">{{ rejection }}</p>
    <Sync :nodes="props.nodes" />
    <NodeComponentRow name="states">
      <States :components="props.components" :nodes="props.nodes" />
    </NodeComponentRow>
    <NodeComponentRow name="variables">
      <Variables :components="props.components" />
    </NodeComponentRow>
  </NodeComponent>
  <LinkModal
    v-if="pending"
    ref="linkModal"
    :link-key="pending.key"
    :peer-count="pending.peers.length"
    @resolve="resolveLink"
  />
</template>

<style scoped lang="postcss">
.rejection {
  @apply mb-2 text-3 text-red-400;
}
</style>

<script setup lang="ts">
// Not auto-imported:
import LinkModal from "./LinkModal.vue";
import States from "./States.vue";
import Sync from "./Sync.vue";
import Variables from "./Variables.vue";

const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const deck = useDeckStore();
const { updateNode } = deck;

const { linkInside, unlinkInside } = useLinkedGroups();

// Linked by the group it is in, so that is where to change it.
const followsGroup = computed(() =>
  props.nodes.some(
    ({ reference, parent }) =>
      isAutoReference(reference) && parent?.reference && parent.parent,
  ),
);

const mergedReference = computed(() =>
  allEqual(
    props.nodes.map((n) => n.reference ?? ""),
    "",
  ),
);

const summary = computed(() => {
  const base = props.components.length === 1 && props.components[0]?.data;
  const states = base ? stateNames(base).map(stateLabel) : [];

  return [mergedReference.value && "linked", ...states]
    .filter(Boolean)
    .join(", ");
});

const allRoot = computed(() => props.nodes.every((n) => n.path === ROOT_PATH));

const targets = computed(() => props.nodes.filter((n) => n.path !== ROOT_PATH));

const linkModal = ref<{ open: () => void }>();
const rejection = ref<string | null>(null);
const pending = ref<{
  key: string;
  ids: string[];
  peers: LinkCandidate[];
} | null>(null);

watch(
  () => props.nodes,
  () => {
    rejection.value = null;
  },
);

function candidate(id: string): LinkCandidate | null {
  const node = deck.getNodeAsTree(id);

  if (!node) return null;

  return {
    id,
    type: node.type,
    name: node.name,
    slides: node.slides,
    data: Object.fromEntries(
      deck.componentsOf(id).map((c) => [c.type, c.data]),
    ),
  };
}

function peersFor(key: string, excluding: Set<string>): LinkCandidate[] {
  const out: LinkCandidate[] = [];

  for (const tree of deck.trees.values()) {
    if (!tree?.id) continue;
    for (const n of flattenTree(tree)) {
      if (excluding.has(n.id) || n.reference !== key) continue;

      const c = candidate(n.id);
      if (c) out.push(c);
    }
  }
  return out;
}

function applyKey(ids: string[], key: string, peers: LinkCandidate[]) {
  for (const id of ids) {
    const node = deck.getNodeAsTree(id);

    if (node?.reference && node.reference !== key) unlinkInside(node);

    updateNode(id, { reference: key || null });
  }

  if (!key) return;

  const [model, ...copies] = [...peers.map((p) => p.id), ...ids].flatMap(
    (id) => deck.getNodeAsTree(id) ?? [],
  );

  if (model) linkInside(model, copies);

  const group = [...ids.flatMap((id) => candidate(id) ?? []), ...peers];
  const apart = lockedApart(group);

  if (!apart.length) return;

  for (const { id } of group) {
    const node = deck.getNodeAsTree(id);

    if (node) updateNode(id, { unsynced: withUnsynced(node, apart) });
  }
}

function converge(sourceId: string) {
  const source = deck.getNodeAsTree(sourceId);
  if (!source) return;

  for (const c of deck.componentsOf(sourceId)) {
    deck.updateStored({ ...c, data: JSON.parse(JSON.stringify(c.data)) });
  }
  updateNode(sourceId, { name: source.name });
}

function commitReference(value: string) {
  if (!targets.value.length) return;

  const key = value.trim();
  const ids = targets.value.map((n) => n.id);
  rejection.value = null;

  if (key && !deck.allSlidesLoaded) {
    rejection.value = DECK_LOADING;
    return;
  }

  const selection = targets.value
    .map((n) => candidate(n.id))
    .filter((c): c is LinkCandidate => c !== null);
  const peers = key ? peersFor(key, new Set(ids)) : [];

  const plan = planLink(selection, peers, key);

  if (plan.kind === "reject") {
    rejection.value = plan.reason;

    return;
  }

  if (plan.kind === "clear" || plan.kind === "link") {
    applyKey(ids, key, peers);

    return;
  }

  pending.value = { key, ids, peers };
  nextTick(() => linkModal.value?.open());
}

function resolveLink(choice: "adopt" | "push" | "cancel") {
  const request = pending.value;
  pending.value = null;
  if (!request) return;

  if (choice === "cancel") return;

  applyKey(request.ids, request.key, request.peers);

  if (choice === "push") {
    const anchor = request.ids.find((id) => id === deck.anchorId);

    converge(anchor ?? request.ids[0]!);

    return;
  }

  const source = [...request.peers].sort(
    (a, b) => (deck.slideIndexOf(a.id) ?? 0) - (deck.slideIndexOf(b.id) ?? 0),
  )[0];

  if (source) converge(source.id);
}
</script>
