<template>
  <NodeComponent
    name="poll"
    :summary="field(['question'])"
    :icon="props.icon"
    :components="props.components"
  >
    <NodeComponentRow name="kind" path="quiz" v-slot="{ value, update }">
      <NodeComponentRowFieldRadio
        :options="[{ value: 'poll' }, { value: 'quiz' }]"
        :value="choice(value, 'poll', 'quiz')"
        @update:value="(v) => update(v === 'quiz')"
      />
    </NodeComponentRow>
    <NodeComponentRow
      name="question"
      path="question"
      kind="string"
      v-slot="{ bind }"
    >
      <NodeComponentRowFieldText grow :maxlength="300" v-bind="bind" />
    </NodeComponentRow>
    <NodeComponentRow v-if="component" name="options">
      <NodeComponentList
        :key="component.node"
        :count="options.length"
        :min="MIN_POLL_OPTIONS"
        :max="MAX_POLL_OPTIONS"
        movable
        @add="add"
        @remove="(index) => write(options.toSpliced(index, 1))"
        @move="move"
      >
        <TransitionGroup name="unfold">
          <div
            v-for="(option, index) in options"
            :key="option.id"
            class="poll-entry unfold"
          >
            <PollOptionRow
              :option="option"
              :index="index"
              :quiz="quiz"
              @patch="(changes) => patch(index, changes)"
            />
          </div>
        </TransitionGroup>
      </NodeComponentList>
    </NodeComponentRow>
    <PollHint :show="needsAnswer" issue>Correct option is missing.</PollHint>
    <NodeComponentRow name="choice" path="many" v-slot="{ value }">
      <NodeComponentRowFieldRadio
        :options="[{ value: 'single' }, { value: 'multiple' }]"
        :value="choice(value, 'single', 'multiple')"
        @update:value="(v) => setMany(v === 'multiple')"
      />
    </NodeComponentRow>
    <Transition name="unfold">
      <div v-if="voters" class="unfold">
        <div>
          <NodeComponentRow name="votes" class="poll-tally">
            <span class="poll-total">{{ voters }}</span>
            <UIButton
              variant="ghost"
              class="poll-reset"
              :disabled="resetting"
              @click="reset"
              @blur="confirming = false"
            >
              {{ confirming ? "Delete all votes?" : "Reset" }}
            </UIButton>
          </NodeComponentRow>
        </div>
      </div>
    </Transition>
    <PollHint :show="resetFailed">The votes weren't reset.</PollHint>
    <PollHint :show="!isDeckPublic">
      Make this deck public to collect votes on the web.
    </PollHint>
    <NodeComponentSection name="Results" :paths="['hold', 'share', 'total']">
      <NodeComponentRow name="reveal" path="hold" v-slot="{ value, update }">
        <NodeComponentRowFieldRadio
          :options="[{ value: 'after voting' }, { value: 'on click' }]"
          :value="choice(value, 'after voting', 'on click')"
          @update:value="(v) => update(v === 'on click')"
        />
      </NodeComponentRow>
      <NodeComponentRow name="numbers" path="share" v-slot="{ value, update }">
        <NodeComponentRowFieldRadio
          :options="POLL_SHARES.map((value) => ({ value }))"
          :value="value"
          @update:value="update"
        />
      </NodeComponentRow>
      <NodeComponentRow
        name="total votes"
        path="total"
        v-slot="{ value, update }"
      >
        <NodeComponentRowFieldRadio
          :options="[{ value: 'show' }, { value: 'hide' }]"
          :value="choice(value, 'hide', 'show')"
          @update:value="(v) => update(v === 'show')"
        />
      </NodeComponentRow>
    </NodeComponentSection>
    <NodeComponentSection
      name="Style"
      :paths="['font', 'size', 'colour', 'background', 'bar', 'radius']"
    >
      <NodeComponentRow
        name="font"
        path="font"
        kind="font"
        v-slot="{ value, update }"
      >
        <NodeComponentRowFieldDropdown
          :options="fontChoices"
          :value="value"
          @update:value="(font: string) => setFont(font, update)"
        />
      </NodeComponentRow>
      <NodeComponentRow name="size" path="size" kind="number" v-slot="{ bind }">
        <NodeComponentRowFieldNumber :min="1" v-bind="bind" />
      </NodeComponentRow>
      <NodeComponentRow
        name="text colour"
        path="colour"
        kind="colour"
        v-slot="{ bind }"
      >
        <NodeComponentRowFieldColour v-bind="bind" />
      </NodeComponentRow>
      <NodeComponentRow
        name="option colour"
        path="background"
        kind="colour"
        v-slot="{ bind }"
      >
        <NodeComponentRowFieldColour v-bind="bind" />
      </NodeComponentRow>
      <NodeComponentRow
        name="vote colour"
        path="bar"
        kind="colour"
        v-slot="{ bind }"
      >
        <NodeComponentRowFieldColour v-bind="bind" />
      </NodeComponentRow>
      <NodeComponentRow
        name="border radius"
        path="radius"
        kind="number"
        v-slot="{ bind }"
      >
        <NodeComponentRowFieldNumber :min="0" v-bind="bind" />
      </NodeComponentRow>
    </NodeComponentSection>
  </NodeComponent>
</template>

<style scoped lang="postcss">
.poll-entry {
  &.unfold-move {
    @apply transition-transform duration-200 motion-reduce:transition-none;
  }
}

.poll-tally {
  @apply pb-3;

  .poll-total {
    @apply flex-1 text-3;
  }

  .poll-reset {
    @apply px-2 py-1 text-3;
  }
}
</style>

<script setup lang="ts">
import PollHint from "./Hint.vue";
import PollOptionRow from "./Option.vue";

const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const { set, field } = useMergedFields(() => props.components);
const { fontChoices } = storeToRefs(useAssetsStore());
const deck = useDeckStore();
const { isDeckPublic } = storeToRefs(deck);
const votes = useVotesStore();

onScopeDispose(votes.follow());

const component = computed(() =>
  props.components.length === 1 ? props.components[0] : undefined,
);

const options = computed<PollOption[]>(
  () => component.value?.data.options ?? [],
);

const quiz = computed(() => field(["quiz"]) === true);

const needsAnswer = computed(
  () =>
    !!component.value &&
    quiz.value &&
    !options.value.some((option) => option.correct),
);

const choice = (value: unknown, off: string, on: string) =>
  value === undefined ? undefined : value ? on : off;

const write = (next: PollOption[]) => set(["options"], next);

function patch(index: number, changes: Partial<PollOption>) {
  const next = options.value.map((entry, i) =>
    i === index ? { ...entry, ...changes } : entry,
  );
  const single = changes.correct && !component.value?.data.many;

  write(single ? oneCorrect(next, next[index]!.id) : next);
}

function setMany(many: boolean) {
  for (const c of props.components) {
    const options = many ? c.data.options : oneCorrect(c.data.options);

    deck.updateComponent(withData(c, { many, options }));
  }
}

function add() {
  write([
    ...options.value,
    {
      id: crypto.randomUUID().slice(0, 8),
      text: `Option ${options.value.length + 1}`,
    },
  ]);
}

function move(from: number, to: number) {
  const entry = options.value[from];

  if (entry) write(options.value.toSpliced(from, 1).toSpliced(to, 0, entry));
}

function setFont(font: string, update: (next: unknown) => void) {
  ensureFonts([font]);
  update(font);
}

const poll = computed(() =>
  props.nodes.length === 1 ? pollKey(props.nodes[0]!) : undefined,
);

const voters = computed(() =>
  poll.value ? (votes.tallies[poll.value]?.voters ?? 0) : 0,
);

const confirming = ref(false);
const resetting = ref(false);
const resetFailed = ref(false);

watch(poll, () => {
  confirming.value = false;
  resetFailed.value = false;
});

async function reset() {
  if (!poll.value) return;
  if (!confirming.value) return (confirming.value = true);

  confirming.value = false;
  resetting.value = true;

  resetFailed.value = await votes.reset(poll.value).then(
    () => false,
    () => true,
  );

  resetting.value = false;
}
</script>
