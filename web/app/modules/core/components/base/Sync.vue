<template>
  <NodeComponentRow v-if="channels.length" name="sync">
    <NodeComponentRowFieldRadio
      toggle-mode
      :value="synced"
      :options="channels"
      @update:value="commit"
    />
  </NodeComponentRow>
</template>

<script setup lang="ts">
const props = defineProps<{
  nodes: Tree[];
}>();

const deck = useDeckStore();
const shared = useSharedStore();

const anyShared = computed(() => props.nodes.some(shared.isShared));

const channels = computed(() => {
  if (!props.nodes.length || props.nodes.some((n) => !n.reference)) return [];

  const ids = new Set(props.nodes.map((n) => n.id));
  const onlyRoots = props.nodes.every((n) => n.path === ROOT_PATH);
  const types = new Set<ComponentType>();

  for (const c of deck.currentComponents ?? [])
    if (ids.has(c.node)) types.add(c.type);

  // It also says the node is on every slide, so it can't differ.
  if (anyShared.value) types.delete("core.base");

  return [
    { value: "name" as SyncChannel, label: "name", icon: "i-carbon-tag" },
    { value: "locked" as SyncChannel, label: "lock", icon: "i-carbon-locked" },
    ...[...types].flatMap((type) => {
      const { icon = "i-carbon-help", rootFields = [] } =
        getComponentType(type) ?? {};

      return [
        {
          value: type as SyncChannel,
          label: type.split(".").at(-1) ?? type,
          icon,
        },
        ...fieldChannelsOf(type)
          .filter((field) => onlyRoots || !rootFields.includes(field))
          .map((field) => ({
            value: `${type}.${field}` as SyncChannel,
            label: field,
            icon,
          })),
      ];
    }),
  ];
});

const synced = computed(() =>
  channels.value
    .map((c) => c.value)
    .filter((key) => props.nodes.every((n) => syncs(n, key))),
);

function commit(next: string | string[]) {
  if (shared.loading(props.nodes)) return;

  const on = new Set(Array.isArray(next) ? next : [next]);
  const shown = new Set<string>(channels.value.map((c) => c.value));
  const off = [...shown].filter((key) => !on.has(key));

  for (const node of props.nodes) {
    const hidden = unsyncedOf(node).filter((key) => !shown.has(key));

    deck.updateNode(node.id, { unsynced: [...hidden, ...off] });
  }

  // What was just linked again takes this slide's version.
  if (anyShared.value) shared.settle();
}
</script>
