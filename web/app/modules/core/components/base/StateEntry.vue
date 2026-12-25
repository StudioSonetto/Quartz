<template>
  <NodeComponentListEntry
    :index="props.index"
    :name="stateLabel(props.name)"
    :active="props.active"
    :preview="usesOf(props.node, props.name).join(', ') || 'not used yet'"
    :movable="!builtIn"
    @drag="startDrag"
  >
    <template v-if="props.name === ENTER_STATE">
      <NodeComponentRow name="delay">
        <NodeComponentRowFieldNumber
          :min="0"
          :step="TIME_STEP"
          :value="enter?.delay"
          @update:value="(delay: number) => setEnter(props.node, { delay })"
        />
      </NodeComponentRow>
      <NodeComponentRow name="length">
        <NodeComponentRowFieldNumber
          :min="TIME_STEP"
          :step="TIME_STEP"
          :value="enter?.length"
          @update:value="(length: number) => setEnter(props.node, { length })"
        />
      </NodeComponentRow>
    </template>
    <NodeComponentRow v-else-if="props.name === HOVER_STATE" name="length">
      <NodeComponentRowFieldNumber
        :min="0"
        :step="TIME_STEP"
        :value="state?.length ?? DEFAULT_HOVER_LENGTH"
        @update:value="(length: number) => emit('patch', { length })"
      />
    </NodeComponentRow>
    <NodeComponentRow v-else name="name">
      <NodeComponentRowFieldText
        lazy
        :value="props.name"
        :maxlength="32"
        @update:value="(v: string) => emit('rename', v.trim())"
      />
    </NodeComponentRow>
    <div>
      <NodeComponentRow name="easing">
        <NodeComponentRowFieldSelect
          :options="EASING_NAMES"
          :value="enter?.easing ?? state?.easing ?? DEFAULT_STATE_EASING"
          @update:value="setEasing"
        />
      </NodeComponentRow>
      <NodeComponentRow v-if="!builtIn" name="timeline">
        <div class="state-entry-timeline">
          <UIButton
            variant="ghost"
            class="state-entry-timeline-button"
            data-tooltip="Add to the timeline"
            :disabled="!canPlace(props.node, props.name)"
            @click.stop="place(props.node, props.name)"
          >
            Place
          </UIButton>
          <UIButton
            variant="ghost"
            class="state-entry-timeline-button"
            :data-tooltip="starts ? 'Start at Default' : 'Start in this state'"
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
            aria-label="Reset to Default"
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

  .state-entry-timeline-button {
    @apply h-7 px-2 py-0 text-3;
  }
}

.state-entry-change {
  @apply mt-3;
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
const { enterOf, setEnter } = useEntrances();

const builtIn = computed(() => isBuiltIn(props.name));
const starts = computed(() => planOf(props.node).start === props.name);
const enter = computed(() =>
  props.name === ENTER_STATE ? enterOf(props.node) : undefined,
);

function setEasing(easing: string) {
  if (enter.value) setEnter(props.node, { easing });
  else emit("patch", { easing });
}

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
