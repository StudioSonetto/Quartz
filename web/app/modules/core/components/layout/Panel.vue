<template>
  <NodeComponent
    name="layout"
    :icon="props.icon"
    :components="props.components"
  >
    <NodeComponentRow name="mode">
      <NodeComponentRowFieldRadio
        :options="[
          { value: 'free', icon: 'i-carbon-move' },
          { value: 'grid', icon: 'i-carbon-grid' },
        ]"
        :value="field(['mode'])"
        @update:value="(v) => setMode(v)"
      />
    </NodeComponentRow>
    <NodeComponentRow v-if="grid" name="direction">
      <NodeComponentRowFieldRadio
        :options="[
          { value: 'vertical', icon: 'i-carbon-arrow-down' },
          { value: 'horizontal', icon: 'i-carbon-arrow-right' },
        ]"
        :value="field(['direction'])"
        @update:value="(v) => set(['direction'], v)"
      />
    </NodeComponentRow>
    <NodeComponentRow name="background">
      <NodeComponentRowFieldRadio
        :options="backgroundOptions"
        :value="mixed ? undefined : background.type"
        @update:value="(v) => setBackgroundType(v)"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="!mixed && background.type === 'colour'"
      name="colour"
      path="background.value"
      kind="colour"
    >
      <NodeComponentRowFieldColour
        :value="background.value"
        @update:value="(v) => set(['background'], { type: 'colour', value: v })"
      />
    </NodeComponentRow>
    <NodeComponentRow v-if="!mixed && background.type === 'image'" name="image">
      <NodeComponentRowFieldSelect
        :options="imageOptions"
        :value="background.value"
        @update:value="(v) => set(['background'], { ...background, value: v })"
      />
    </NodeComponentRow>
    <NodeComponentRow v-if="!mixed && background.type === 'image'" name="fit">
      <NodeComponentRowFieldRadio
        :options="[
          { value: 'cover', icon: 'i-carbon-fit-to-screen' },
          { value: 'contain', icon: 'i-carbon-center-square' },
          { value: 'tile', icon: 'i-carbon-grid' },
        ]"
        :value="background.fit"
        @update:value="(v) => setFit(v)"
      />
    </NodeComponentRow>
    <template v-if="hasRoot">
      <NodeComponentRow name="guides">
        <NodeComponentRowFieldRadio
          :options="[
            { value: 'off', icon: 'i-carbon-view-off', label: 'hide' },
            { value: 'on', icon: 'i-carbon-view', label: 'show' },
          ]"
          :value="margins.show ? 'on' : 'off'"
          @update:value="(v) => setGuides({ show: one(v) === 'on' })"
        />
      </NodeComponentRow>
      <template v-if="margins.show">
        <NodeComponentRow name="linked">
          <NodeComponentRowFieldRadio
            :options="[
              { value: 'off', icon: 'i-carbon-unlink', label: 'each side' },
              { value: 'on', icon: 'i-carbon-link', label: 'all sides' },
            ]"
            :value="margins.linked ? 'on' : 'off'"
            @update:value="(v) => setGuides({ linked: one(v) === 'on' })"
          />
        </NodeComponentRow>
        <NodeComponentRow v-for="side in MARGIN_SIDES" :key="side" :name="side">
          <NodeComponentRowFieldNumber
            :min="0"
            :max="maxMargin(side, canvasSize)"
            :value="margins[side]"
            @update:value="(v) => setMargin(side, v)"
          />
        </NodeComponentRow>
      </template>
    </template>
    <template v-if="grid">
      <NodeComponentRow name="padding">
        <NodeComponentRowFieldNumber
          :min="0"
          :value="field(['padding'])"
          @update:value="(v) => set(['padding'], v)"
        />
      </NodeComponentRow>
      <NodeComponentRow name="widths">
        <NodeComponentRowFieldText
          :value="widthsText"
          @update:value="setWidths"
        />
      </NodeComponentRow>
      <NodeComponentRow
        v-if="field(['direction']) !== 'horizontal' && !widthsText"
        name="columns"
      >
        <NodeComponentRowFieldNumber
          :min="1"
          :value="field(['columns'])"
          @update:value="(v) => set(['columns'], v)"
        />
      </NodeComponentRow>
      <NodeComponentRow name="stretch">
        <NodeComponentRowFieldRadio
          :options="[
            {
              value: 'off',
              icon: 'i-carbon-fit-to-width',
              label: 'fit content',
            },
            {
              value: 'on',
              icon: 'i-carbon-fit-to-screen',
              label: 'fill width',
            },
          ]"
          :value="
            field(['fill']) === undefined
              ? undefined
              : field(['fill'])
                ? 'on'
                : 'off'
          "
          @update:value="(v) => set(['fill'], one(v) === 'on')"
        />
      </NodeComponentRow>
      <NodeComponentRow name="gap">
        <NodeComponentRowFieldNumber
          :min="0"
          :value="field(['gap'])"
          @update:value="(v) => set(['gap'], v)"
        />
      </NodeComponentRow>
      <NodeComponentRow name="align">
        <NodeComponentRowFieldRadio
          :options="[
            { value: 'start', icon: 'i-carbon-align-vertical-top' },
            { value: 'center', icon: 'i-carbon-align-vertical-center' },
            { value: 'end', icon: 'i-carbon-align-vertical-bottom' },
          ]"
          :value="field(['align'])"
          @update:value="(v) => set(['align'], v)"
        />
      </NodeComponentRow>
      <NodeComponentRow name="justify">
        <NodeComponentRowFieldRadio
          :options="[
            { value: 'start', icon: 'i-carbon-align-horizontal-left' },
            { value: 'center', icon: 'i-carbon-align-horizontal-center' },
            { value: 'end', icon: 'i-carbon-align-horizontal-right' },
          ]"
          :value="field(['justify'])"
          @update:value="(v) => set(['justify'], v)"
        />
      </NodeComponentRow>
    </template>
  </NodeComponent>
</template>

<script setup lang="ts">
const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const DEFAULT_COLOUR = "#FAFAFA";

const { getNodeComponent } = useNodeComponents();
const { updateComponent, updateWithContent } = useDeckStore();
const { field, set } = useMergedFields(() => props.components);

const { margins, set: setGuides, setMargin } = useMarginGuides();
const { canvasSize } = storeToRefs(useAtelierStore());

const grid = computed(() => field(["mode"]) === "grid");

const widthsText = computed(() => {
  const widths = field(["widths"]);

  return Array.isArray(widths) ? widths.join(" ") : undefined;
});

function setWidths(text: string) {
  const widths = text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

  if (widths.every((w) => Number.isFinite(w) && w > 0)) set(["widths"], widths);
}
const { imageNames: imageOptions } = storeToRefs(useAssetsStore());

const hasRoot = computed(() => props.nodes.some((n) => n.path === ROOT_PATH));

const backgroundOptions = computed(() => [
  ...(hasRoot.value ? [] : [{ value: "none", icon: "i-carbon-error-outline" }]),
  { value: "colour", icon: "i-carbon-color-palette" },
  { value: "image", icon: "i-carbon-image" },
]);

const { mixed, paint: background } = usePaintField(
  () => props.components,
  field,
  "background",
);

const lastColour = ref(DEFAULT_COLOUR);
const lastImage = ref<{ value: string; fit: BackgroundFit }>({
  value: "",
  fit: "cover",
});

watch(
  () => props.nodes.map((n) => n.id).join(),
  () => {
    lastColour.value = DEFAULT_COLOUR;
    lastImage.value = { value: "", fit: "cover" };
  },
);

watch(
  background,
  (bg) => {
    if (bg.type === "colour") lastColour.value = bg.value;
    if (bg.type === "image") lastImage.value = { value: bg.value, fit: bg.fit };
  },
  { immediate: true },
);

function clearColourBinding() {
  for (const c of props.components) {
    if (!c.data?.[BIND_KEY]?.["background.value"]) continue;

    updateComponent({
      ...c,
      data: writeBind(c.data, "background.value", ""),
    });
  }
}

function setBackgroundType(next: string | string[]) {
  const type = one(next);

  if (type !== "colour") clearColourBinding();

  if (type === "colour") {
    set(["background"], { type: "colour", value: lastColour.value });
  } else if (type === "image") {
    const value = lastImage.value.value || imageOptions.value[0] || "";

    set(["background"], { type: "image", ...lastImage.value, value });
  } else {
    set(["background"], { type: "none" });
  }
}

function setFit(next: string | string[]) {
  set(["background"], { ...background.value, fit: one(next) });
}

function anchorGroupToChildren(group: Tree) {
  const transform = getNodeComponent(group.id, "core.transform");

  if (!transform) return;

  let minX = Infinity;
  let minY = Infinity;

  for (const child of group.children) {
    const ct = getNodeComponent(child.id, "core.transform");

    if (!ct) continue;

    minX = Math.min(minX, ct.data.position.x);
    minY = Math.min(minY, ct.data.position.y);
  }
  if (minX === Infinity) return;

  const data = setNested(
    setNested(transform.data, ["position", "x"], Math.round(minX)),
    ["position", "y"],

    Math.round(minY),
  );

  updateWithContent({ ...transform, data });
}

function setMode(mode: string | string[]) {
  const next = one(mode);

  if (next === "grid" && useSharedStore().loading(props.nodes)) return;

  set(["mode"], next);

  if (next === "grid") {
    for (const n of props.nodes) {
      if (n.path === ROOT_PATH) continue;

      anchorGroupToChildren(n);
    }
  }
}
</script>
