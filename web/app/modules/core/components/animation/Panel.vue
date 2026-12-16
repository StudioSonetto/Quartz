<template>
  <NodeComponent
    name="animation"
    :icon="props.icon"
    :components="props.components"
  >
    <template v-if="component">
      <NodeComponentRow name="loop">
        <NodeComponentRowFieldSelect
          :options="[{ value: '', label: 'off' }, 'on', 'mirror']"
          :value="component.data.loop ?? ''"
          @update:value="setLoop"
        />
      </NodeComponentRow>
      <NodeComponentRow name="playhead">
        <div class="animation-at">
          <UIButton
            variant="icon"
            aria-label="Previous key"
            :disabled="prev === undefined"
            @click="seek(prev!)"
          >
            <div class="i-carbon-chevron-left"></div>
          </UIButton>
          <span class="animation-time">{{
            now === undefined ? "Default" : formatSeconds(now)
          }}</span>
          <UIButton
            variant="icon"
            aria-label="Next key"
            :disabled="next === undefined"
            @click="seek(next!)"
          >
            <div class="i-carbon-chevron-right"></div>
          </UIButton>
        </div>
      </NodeComponentRow>
      <NodeComponentRow v-if="names.length" name="state">
        <NodeComponentRowFieldSelect
          :options="stateOptions"
          :value="stateKeyValue"
          @update:value="setStateKey"
        />
      </NodeComponentRow>
      <NodeComponentRow v-for="row in rows" :key="row.id" :name="row.label">
        <p v-if="row.from === undefined" class="animation-muted">first key</p>
        <div v-else class="animation-key">
          <p class="animation-muted">from {{ formatSeconds(row.from) }}</p>
          <NodeComponentRowFieldSelect
            class="animation-easing"
            :options="row.options"
            :value="row.easing"
            @update:value="row.set"
          />
        </div>
      </NodeComponentRow>
      <NodeComponentRow v-if="!rows.length" name="keys">
        <p class="animation-muted">
          {{
            now === undefined
              ? "Scrub to edit keys."
              : `No key at ${formatSeconds(now)}.`
          }}
        </p>
      </NodeComponentRow>
    </template>
    <NodeComponentRow v-else name="keys">
      <p class="animation-muted">Select one node.</p>
    </NodeComponentRow>
  </NodeComponent>
</template>

<style scoped lang="postcss">
.animation-at {
  @apply flex items-center gap-2;
}

.animation-time {
  @apply tabular-nums;
}

.animation-key {
  @apply flex items-center gap-2 flex-1 min-w-0;
}

.animation-easing {
  @apply flex-1 min-w-0;
}

.animation-muted {
  @apply m-0 opacity-60 whitespace-nowrap;
}
</style>

<script setup lang="ts">
const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const { patchAnimation } = useDeckStore();
const { keyTime, seek } = usePlayhead();
const { getStoredComponent } = useNodeComponents();

const component = computed(() =>
  props.components.length === 1 ? props.components[0] : undefined,
);

const now = computed(() => keyTime(component.value?.data));

const names = computed(() => {
  const node = component.value?.node;

  return stateNames(node && getStoredComponent(node, "core.base")?.data);
});

const stateKey = computed(() =>
  (component.value?.data.stateKeys as StateKey[] | undefined)?.find(
    (k) => k.t === now.value,
  ),
);

const stateOptions = computed(() => [
  { value: "", label: "no key" },
  { value: "key:", label: "base" },
  ...names.value.map((name) => ({ value: `key:${name}`, label: name })),
]);

const stateKeyValue = computed(() =>
  stateKey.value ? `key:${stateKey.value.name}` : "",
);

function setStateKey(value: string) {
  const target = component.value;
  const t = now.value ?? 0;

  if (!target) return;
  if (now.value === undefined) seek(t);

  patchAnimation(target.node, (data) => ({
    stateKeys: value
      ? upsertStateKey(data.stateKeys, t, value.slice("key:".length))
      : removeStateKey(data.stateKeys, t),
  }));
}

function setLoop(loop: string) {
  const target = component.value;

  if (target) patchAnimation(target.node, () => ({ loop: loop || undefined }));
}

const STATE_EASING_NAMES = [
  { value: "", label: "state's easing" },
  ...EASING_NAMES,
];

const lastBefore = (times: number[], t: number) =>
  times.filter((time) => time < t).at(-1);

const times = computed(() => sortedKeyTimes(component.value?.data));

const prev = computed(() => lastBefore(times.value, now.value ?? 0));
const next = computed(() => times.value.find((t) => t > (now.value ?? -1)));

const rows = computed(() => {
  const target = component.value;
  const t = now.value;

  if (!target || t === undefined) return [];

  const stateKeys: StateKey[] = target.data.stateKeys ?? [];
  const state = stateKey.value;

  const stateRows = state
    ? [
        {
          id: "state",
          label: "state easing",
          from: lastBefore(
            stateKeys.map((k) => k.t),
            t,
          ),
          easing: state.easing ?? "",
          options: STATE_EASING_NAMES,
          set: (easing: string) =>
            patchAnimation(target.node, (data) => ({
              stateKeys: setEasingAt(data.stateKeys, t, easing || undefined),
            })),
        },
      ]
    : [];

  const trackRows = ((target.data.tracks ?? []) as Track[]).flatMap((track) => {
    const key = track.keys.find((k) => k.t === t);

    if (!key) return [];

    return {
      id: `${track.type}:${track.path.join(".")}`,
      label: track.path.join("."),
      from: lastBefore(
        track.keys.map((k) => k.t),
        t,
      ),
      easing: key.easing ?? "linear",
      options: EASING_NAMES,
      set: (easing: string) =>
        patchAnimation(target.node, (data) => ({
          tracks: setKeyEasing(
            data.tracks,
            track.type,
            track.path,
            t,
            easing === "linear" ? undefined : easing,
          ),
        })),
    };
  });

  return [...stateRows, ...trackRows];
});
</script>
