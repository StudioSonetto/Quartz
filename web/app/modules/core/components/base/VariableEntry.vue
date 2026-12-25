<template>
  <NodeComponentListEntry
    :index="props.index"
    :name="props.entry.name"
    :issue="issue"
    :preview="preview"
    :swatch="swatch"
  >
    <div class="variable-fields">
      <div class="variable-line">
        <NodeComponentRowFieldText
          lazy
          :value="props.entry.name"
          :input-attrs="{ 'aria-label': 'Name', placeholder: 'Name' }"
          @update:value="(v: string) => emit('rename', v.trim())"
        />
        <NodeComponentRowFieldSelect
          role="group"
          aria-label="Kind"
          :options="KINDS"
          :value="props.entry.kind"
          @update:value="(v: string) => setKind(v as VariableKind)"
        />
      </div>
      <div class="variable-line">
        <NodeComponentRowFieldColour
          v-if="literalColour"
          class="variable-swatch-field"
          :value="props.entry.expression"
          @update:value="(expression: string) => patch({ expression })"
        />
        <NodeComponentRowFieldFormula
          label="Value"
          :maxlength="120"
          :kind="props.entry.kind"
          :suggestions="props.entry.kind === 'font' ? fontChoices : undefined"
          :value="props.entry.expression"
          @update:value="write"
        />
      </div>
    </div>
  </NodeComponentListEntry>
</template>

<style scoped lang="postcss">
.variable-fields {
  @apply flex flex-col gap-3;

  .variable-line {
    @apply flex items-start gap-2;

    .variable-swatch-field {
      @apply flex-none w-8!;
    }
  }
}
</style>

<script setup lang="ts">
const KINDS = VARIABLE_KINDS.map((kind) => ({
  value: kind,
  label: kind === "string" ? "text" : kind,
}));

const props = defineProps<{
  index: number;
  entry: VariableDef;
  problem?: string;
  scope?: Scope;
}>();

const emit = defineEmits<{
  rename: [value: string];
  patch: [changes: Partial<VariableDef>];
}>();

const { fontChoices } = storeToRefs(useAssetsStore());

const resolved = computed(() =>
  props.scope ? resolveSource(props.entry.expression, props.scope) : undefined,
);

function problemAs(kind: VariableKind) {
  return (
    props.scope &&
    formulaProblem(props.entry.expression, props.scope, (value) =>
      kind === "font" && !fontChoices.value.includes(String(value))
        ? `No font called "${value}"`
        : kindProblem(value, kind),
    )
  );
}

const issue = computed(() => props.problem ?? problemAs(props.entry.kind));

function setKind(kind: VariableKind) {
  const misfit = resolved.value?.ok && problemAs(kind);

  patch({
    kind,
    ...(misfit && { expression: VARIABLE_STARTERS[kind] }),
  });
}

const write = (text: string) =>
  patch({ expression: typedSource(text, props.entry.kind) });

function patch(changes: Partial<VariableDef>) {
  const { kind, expression } = { ...props.entry, ...changes };

  if (kind === "font") ensureFonts([expression, ...fontsInFormula(expression)]);

  emit("patch", changes);
}

const preview = computed(() =>
  resolved.value?.ok ? String(resolved.value.value) : "",
);

const swatch = computed(() =>
  props.entry.kind === "colour" && !kindProblem(preview.value, "colour")
    ? preview.value
    : undefined,
);

const literalColour = computed(
  () => props.entry.kind === "colour" && isLiteral(props.entry.expression),
);
</script>
