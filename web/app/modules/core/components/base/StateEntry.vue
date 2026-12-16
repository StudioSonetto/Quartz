<template>
  <NodeComponentListEntry
    :index="props.index"
    :name="props.name"
    :active="props.active"
    :preview="usesOf(props.node, props.name).join(', ') || 'not used yet'"
    movable
    @drag="startDrag"
  >
    <NodeComponentRow name="name">
      <NodeComponentRowFieldText
        lazy
        :value="props.name"
        :maxlength="32"
        @update:value="(v: string) => emit('rename', v.trim())"
      />
    </NodeComponentRow>
    <NodeComponentRow name="easing">
      <NodeComponentRowFieldSelect
        :options="EASING_NAMES"
        :value="state?.easing ?? DEFAULT_STATE_EASING"
        @update:value="(easing: string) => emit('patch', { easing })"
      />
    </NodeComponentRow>
    <div>
      <NodeComponentRow name="timeline">
        <div class="state-entry-timeline">
          <UIButton
            variant="ghost"
            title="Add to the timeline"
            :disabled="!canPlace(props.node, props.name)"
            @click.stop="place(props.node, props.name)"
          >
            Place
          </UIButton>
          <UIButton
            variant="ghost"
            :title="starts ? 'Start at Default' : 'Start in this state'"
            @click.stop="
              startWith(props.node, starts ? BASE_STATE : props.name)
            "
          >
            {{ starts ? "Don't start" : "Start" }}
          </UIButton>
        </div>
      </NodeComponentRow>
    </div>
    <TransitionGroup name="unfold">
      <div
        v-for="{ type, field } in changes"
        :key="`${type}:${field}`"
        class="state-entry-change unfold"
      >
        <NodeComponentRow :name="field">
          <UIButton
            variant="icon"
            class="state-entry-reset"
            title="Reset to Default"
            @click.stop="emit('reset', type, field)"
          >
            <div class="i-carbon-reset"></div>
          </UIButton>
        </NodeComponentRow>
      </div>
    </TransitionGroup>
  </NodeComponentListEntry>
</template>

<style scoped lang="postcss">
.state-entry-timeline {
  @apply flex gap-2 flex-1;
}

.state-entry-change {
  @apply mt-6;
}

.state-entry-reset {
  @apply ml-auto;
}
</style>

<script setup lang="ts">
const props = defineProps<{
  node: string;
  index: number;
  name: string;
  active?: boolean;
}>();

const emit = defineEmits<{
  rename: [value: string];
  patch: [changes: Record<string, any>];
  reset: [type: ComponentType, field: string];
}>();

const { getStoredComponent } = useNodeComponents();
const { canPlace, place, startWith, planOf, usesOf } = useStatePlan();

const starts = computed(() => planOf(props.node).start === props.name);

const state = computed(
  () => getStoredComponent(props.node, "core.base")?.data.states?.[props.name],
);

const changes = useStableList(() =>
  Object.entries(state.value?.overrides ?? {}).flatMap(([key, override]) => {
    const type = key as ComponentType;

    return changedFields(type, override as Record<string, any>).map(
      (field) => ({ type, field }),
    );
  }),
);

function startDrag(event: DragEvent) {
  event.dataTransfer?.setData(
    STATE_DRAG,
    JSON.stringify({ node: props.node, name: props.name }),
  );
}
</script>
