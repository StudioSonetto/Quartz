<template>
  <p v-if="node" class="shared-place">
    <template v-if="everywhere">Changes every slide.</template>
    <template v-else>
      This slide only.
      <button @click="shared.applyPose(node.id, props.type)">
        Apply to all
      </button>
    </template>
    <template v-if="jumps">
      Jumps here.
      <button @click="shared.makeGlide">Make it glide</button>
    </template>
  </p>
</template>

<style scoped lang="postcss">
.shared-place {
  @apply mb-3 text-3 text-neutral-400;

  button {
    @apply text-accent-light underline cursor-pointer;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ type: ComponentType }>();

const deck = useDeckStore();
const shared = useSharedStore();
const { activeState } = useAnimationState();
const { keyTime } = usePlayhead();

const node = computed(() => {
  const sole = deck.soleSelected;

  return sole && componentData(props.type)?.pose && shared.isShared(sole)
    ? sole
    : undefined;
});

// States and keys are shared, so a move made in one reaches every slide.
const everywhere = computed(() => {
  const { id } = node.value!;
  const anim = deck.getComponent(id, "core.animation")?.data;

  return !!activeState(id) || (!!anim && keyTime(anim) !== undefined);
});

const jumps = computed(() => shared.jumps(node.value!, props.type));
</script>
