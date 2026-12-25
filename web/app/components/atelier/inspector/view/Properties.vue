<template>
  <AtelierInspectorView name="Properties" :actions="actions">
    <div v-if="proRequired" class="placeholder" @contextmenu.prevent>
      <div class="i-carbon-locked"></div>
      <p>This node requires Pro plan to access.</p>
    </div>
    <div
      v-else-if="selectedNodes.length"
      class="view"
      :class="{ disabled: lockedSelection }"
      tabindex="-1"
      @keydown="onKeydown"
      @contextmenu.prevent
    >
      <div ref="panels">
        <template v-for="{ type, def } in typePanels" :key="type">
          <Component
            v-if="def && isTypeUnlocked(type)"
            :is="def.inspector"
            :components="componentsByType.get(type) ?? []"
            :nodes="selectedNodes"
            :icon="def.icon"
          />
          <NodeComponent
            v-else-if="def"
            :name="type.split('.').at(-1)!"
            :icon="def.icon"
            :components="componentsByType.get(type) ?? []"
          >
            <p class="pro-locked">
              Part of Pro. Right-click the header to remove.
            </p>
          </NodeComponent>
          <div v-else class="unavailable">
            Unavailable component: {{ type }}
          </div>
        </template>
      </div>
      <AtelierInspectorButtonTooltip />
    </div>
    <div v-else class="placeholder" @contextmenu.prevent>
      <div class="i-carbon-error"></div>
      <p>Select a node to edit.</p>
    </div>
    <AtelierInspectorOptionalComponentsModal
      ref="addComponent"
      :available="addable"
    />
  </AtelierInspectorView>
</template>

<style scoped lang="postcss">
.view,
.placeholder {
  @apply w-full h-full border-rd;
  @apply bg-dark-800 text-light-200;
}

.view {
  @apply ui-scroll;

  &:deep(.ui-button:disabled) {
    @apply pointer-events-auto cursor-not-allowed;
  }

  .pro-locked {
    @apply ui-text-3 opacity-60;
  }

  .unavailable {
    @apply p-6 ui-text-3 opacity-60 italic;
  }
}

.placeholder {
  @apply flex flex-col justify-center items-center gap-6 text-center;
  @apply ui-text-3;

  .i-carbon-error,
  .i-carbon-locked {
    @apply ui-text-6;
  }
}
</style>

<script setup lang="ts">
const deck = useDeckStore();
const { selectedNodes, unlockedSelection } = storeToRefs(deck);
const { getNodeComponents, shownComponent } = useNodeComponents();

const { clear } = useNodeSelection();

const lockedSelection = computed(
  () => selectedNodes.value.length > 0 && !unlockedSelection.value.length,
);

const proRequired = computed(() =>
  selectedNodes.value.some((n) => !isTypeUnlocked(n.type)),
);

const sameType = computed(
  () => new Set(selectedNodes.value.map((n) => n.type)).size === 1,
);

const selectedComponents = computed(() =>
  selectedNodes.value.flatMap((node) => getNodeComponents(node.id)),
);

const same = (a: ShownComponent, b: ShownComponent) =>
  a.node === b.node && a.data === b.data && a.shown === b.shown;

const componentsByType = computed<Map<ComponentType, ShownComponent[]>>(
  (previous) => {
    const groups = Map.groupBy(
      selectedComponents.value.map(shownComponent),
      (c) => c.type,
    );

    for (const [type, list] of groups) {
      const old = previous?.get(type);

      if (old?.length === list.length && old.every((c, i) => same(c, list[i]!)))
        groups.set(type, old);
    }

    return groups;
  },
);

const typePanels = computed(() =>
  [...componentsByType.value]
    .filter(
      ([, shared]) =>
        sameType.value || shared.length === selectedNodes.value.length,
    )
    .map(([type]) => ({ type, def: getComponentType(type) }))
    .sort((a, b) => (a.def?.order ?? 0) - (b.def?.order ?? 0)),
);

const panels = useTemplateRef<HTMLElement>("panels");

watch(
  () => typePanels.value.map((p) => p.type).join(),
  () =>
    panels.value?.animate([{ opacity: 0 }, {}], {
      duration: 100,
      easing: "ease-out",
    }),
  { flush: "post" },
);

const addComponent = useTemplateRef<{ open: () => void }>("addComponent");

const addable = computed(() => {
  const anchor = selectedNodes.value[0];
  if (!anchor || !sameType.value) return [];

  return optionalComponentsFor(anchor.type).filter(
    (def) =>
      (componentsByType.value.get(def.type)?.length ?? 0) <
      selectedNodes.value.length,
  );
});

const actions = computed(() => [
  {
    icon: "i-carbon-add-large",
    tooltip: lockedSelection.value ? "Locked" : "Add component",
    disabled: !addable.value.length || lockedSelection.value,
    onClick: () => addComponent.value?.open(),
  },
]);

const FOCUSABLE = "button, input, select, textarea, [href], [tabindex]";

function getFocusables(view: HTMLElement): HTMLElement[] {
  return Array.from(view.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) =>
      !(el as HTMLButtonElement).disabled &&
      el.offsetParent !== null &&
      el.tabIndex >= 0,
  );
}

function moveFocus(els: HTMLElement[], delta: number) {
  const i = els.indexOf(document.activeElement as HTMLElement);

  els[wrapIndex(i, delta, els.length)]?.focus();
}

function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented) return;

  const view = e.currentTarget as HTMLElement;

  if (e.key === "Escape") {
    e.preventDefault();

    if (isEditableTarget(e.target)) (e.target as HTMLElement).blur();
    else clear();

    return;
  }

  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    if (isEditableTarget(e.target)) return;

    e.preventDefault();

    return;
  }

  const isArrow = e.key === "ArrowDown" || e.key === "ArrowUp";

  if (!isArrow && e.key !== "Tab") return;

  if (isArrow && isEditableTarget(e.target)) return;

  const els = getFocusables(view);

  if (!els.length) return;

  const dir = isArrow ? (e.key === "ArrowUp" ? -1 : 1) : e.shiftKey ? -1 : 1;

  if (!isArrow && document.activeElement !== (dir > 0 ? els.at(-1) : els[0])) {
    return;
  }

  e.preventDefault();
  moveFocus(els, dir);
}
</script>
