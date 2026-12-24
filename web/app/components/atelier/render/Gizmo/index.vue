<template>
  <div
    data-snapshot-ignore
    class="gizmo-frame"
    :class="{ 'gizmo-frame-moving': gesture === 'move' }"
  >
    <AtelierRenderGizmoOutlines />
    <AtelierRenderGizmoHandles />
    <AtelierRenderGizmoSelection />
  </div>
  <AtelierRenderGizmoPathOverlay />
  <AtelierRenderGizmoMarquee />
  <AtelierRenderGizmoMarginGuides />
  <AtelierRenderGizmoGuides />
  <AtelierRenderGizmoGhost />
  <AtelierRenderGizmoPlacement />
</template>

<style scoped lang="postcss">
.gizmo-frame {
  @apply absolute inset-0 z-50 pointer-events-none transition-opacity;

  &.gizmo-frame-moving {
    @apply opacity-0;
  }
}
</style>

<script setup lang="ts">
const renderRoot = inject(renderRootKey)!;
const { gesture } = inject(snappingKey)!;

provide(nodeRectsKey, useNodeRects(renderRoot));
</script>
