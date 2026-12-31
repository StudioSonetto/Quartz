<template>
  <div
    class="poll"
    :class="{
      'poll-presenting': props.presenting,
      'poll-many': props.poll.many,
    }"
    :style="style"
  >
    <p class="poll-question">{{ props.poll.question }}</p>
    <div
      class="poll-options"
      @click.stop
      @keydown.enter.stop
      @keydown.space.stop
    >
      <button
        v-for="(option, index) in props.poll.options"
        :key="option.id"
        type="button"
        class="poll-option"
        :class="{
          'poll-option-picked': picked.includes(option.id),
          'poll-option-open': open,
          'poll-option-faded': answers?.length && !answers.includes(option.id),
        }"
        :aria-pressed="picked.includes(option.id)"
        :aria-disabled="!open"
        :tabindex="props.presenting ? 0 : -1"
        @click="choose(option.id)"
      >
        <Transition name="poll-pop">
          <span
            v-if="mark(option.id)"
            class="poll-mark"
            role="img"
            :aria-label="mark(option.id)"
          >
            <span
              :class="
                mark(option.id) === 'wrong'
                  ? 'i-carbon-close-filled'
                  : 'i-carbon-checkmark-filled'
              "
            ></span>
          </span>
          <span v-else class="poll-marker"></span>
        </Transition>
        <span class="poll-option-text">{{ option.text }}</span>
        <span v-if="props.poll.share !== 'none'" class="poll-share">
          <Transition name="fade-fast" :css="!still">
            <span v-if="showsResults" data-snapshot-ignore>
              {{ shareLabel(index) }}
            </span>
          </Transition>
        </span>
        <Transition name="poll-grow">
          <span
            v-if="showsResults"
            data-snapshot-ignore
            class="poll-votes"
            :style="blocks(option.id)"
          ></span>
        </Transition>
      </button>
      <Transition name="unfold">
        <div v-if="props.poll.many && open" class="poll-action-row unfold">
          <div>
            <button
              type="button"
              class="poll-action"
              :disabled="!draft?.length"
              @click="draft && send(draft)"
            >
              {{ mine ? "Change vote" : "Vote" }}
            </button>
          </div>
        </div>
      </Transition>
      <Transition name="unfold">
        <div v-if="presenter && held && voters" class="poll-action-row unfold">
          <div>
            <button
              type="button"
              class="poll-action"
              :disabled="revealing"
              @click="showResults"
            >
              Show results
            </button>
          </div>
        </div>
      </Transition>
      <button
        v-if="props.poll.quiz && presenter"
        type="button"
        class="poll-action poll-action-row"
        @click="revealed = !revealed"
      >
        {{ revealed ? "Hide answer" : "Show answer" }}
      </button>
    </div>
    <Transition name="fade-fast" :css="!still" mode="out-in">
      <p v-if="failed" key="failed" class="poll-note" role="alert">
        {{ failed }}
      </p>
      <p
        v-else-if="note"
        :key="note.kind"
        data-snapshot-ignore
        class="poll-note"
      >
        {{ note.text }}
      </p>
    </Transition>
  </div>
</template>

<style scoped lang="postcss">
.poll {
  @apply flex flex-col w-full gap-[0.9em] leading-[1.25] pointer-events-none;

  .poll-question {
    @apply text-[1.5em] font-700 leading-[1.15];
    @apply whitespace-pre-wrap [text-wrap:balance];
  }

  .poll-options {
    @apply flex flex-col items-start;
  }

  .poll-option {
    @apply relative isolate overflow-hidden font-500;
    @apply grid grid-cols-[0.8em_minmax(0,1fr)_auto] items-start gap-[0.6em];
    @apply w-full px-[0.8em] py-[0.6em] text-left text-inherit;
    @apply [background:var(--poll-background)];
    @apply rounded-[var(--poll-radius)];
    @apply focus-visible:[outline:0.08em_solid_currentColor];
    @apply focus-visible:[outline-offset:0.15em];

    & + .poll-option {
      @apply mt-[0.35em];
    }

    &.poll-option-open {
      @apply [--poll-tint:var(--poll-background)_92%,currentColor];
      @apply hover:[background:color-mix(in_srgb,var(--poll-tint))];
    }

    &.poll-option-faded {
      @apply opacity-55;
    }

    &.poll-option-picked .poll-marker {
      @apply bg-current;
    }
  }

  .poll-marker {
    @apply w-full aspect-square mt-[0.22em] p-[0.12em];
    @apply bg-clip-content rounded-full [border:0.08em_solid_currentColor];
  }

  .poll-mark {
    @apply flex justify-center mt-[0.12em];
  }

  .poll-option-text {
    @apply break-words;
  }

  .poll-share {
    @apply min-w-[2.8em] text-right tabular-nums;
  }

  .poll-votes {
    @apply absolute inset-y-0 left-0 -z-1 [background:var(--poll-bar)];
    @apply [--poll-block:calc(100%_/_var(--poll-count))];
    @apply [--poll-line:min(var(--poll-gap),20%_/_var(--poll-count))];
    @apply [--poll-fill:#000_0_calc(var(--poll-block)_-_var(--poll-line))];
    @apply [--poll-cut:rgb(0_0_0_/_55%)_0_var(--poll-block)];
    @apply [--poll-blocks:to_right,var(--poll-fill),var(--poll-cut)];
    @apply [mask-image:repeating-linear-gradient(var(--poll-blocks))];
  }

  .poll-action {
    @apply px-[0.9em] py-[0.4em] text-[0.8em] text-inherit;
    @apply rounded-[var(--poll-radius)] [border:0.08em_solid_currentColor];
    @apply disabled:opacity-40 disabled:cursor-default;
    @apply focus-visible:[outline:0.08em_solid_currentColor];
    @apply focus-visible:[outline-offset:0.15em];
  }

  .poll-action-row {
    @apply mt-[0.7em];
  }

  .poll-note {
    @apply text-[0.7em];
    @apply [color:color-mix(in_srgb,currentColor_70%,transparent)];
  }

  &.poll-many .poll-marker {
    @apply rounded-[0.12em];
  }

  &.poll-presenting {
    @apply pointer-events-auto;

    .poll-option,
    .poll-marker,
    .poll-action {
      @apply motion-safe:transition-[background-color,opacity];
      @apply motion-safe:duration-150;
    }

    .poll-votes {
      @apply motion-safe:transition-[width] motion-safe:duration-500;
      @apply motion-safe:ease-out;
    }

    .poll-pop-enter-active {
      @apply motion-safe:transition motion-safe:duration-200;
      @apply motion-safe:ease-out;
    }
  }

  .poll-grow-enter-from,
  .poll-grow-leave-to {
    @apply w-0!;
  }

  .poll-pop-enter-from {
    @apply opacity-0 scale-50;
  }

  .poll-pop-leave-active {
    @apply hidden;
  }
}
</style>

<script setup lang="ts">
import { TransitionPresets } from "@vueuse/core";
import { typographyStyle } from "../typography/style";

const MAX_BLOCKS = 30;

const props = defineProps<{
  node: Tree;
  poll: PollData;
  presenting: boolean;
}>();

const votes = useVotesStore();
const { visitor, isDeckPublic } = storeToRefs(useDeckStore());
const interactive = inject(interactiveKey, ref(true));

const inDiscord = inDiscordActivity();

const owner = computed(() => (inDiscord ? interactive.value : !visitor.value));

const presenter = computed(() => props.presenting && owner.value);

const key = computed(() => pollKey(props.node));
const mine = computed(() => votes.mineFor(key.value));
const early = ref<Tally>();
const tally = computed(() => early.value ?? votes.tallies[key.value]);
const voters = computed(() => tally.value?.voters ?? 0);

const total = computed(() => {
  if (!voters.value) return "No votes yet";

  return `${voters.value} ${voters.value === 1 ? "vote" : "votes"}`;
});

const draft = ref<string[] | null>(null);
const sending = ref<string[] | null>(null);
const failed = ref<string>();
const revealed = ref(false);

const picked = computed(() => {
  const ids = sending.value ?? draft.value ?? mine.value?.options ?? [];

  return ids.filter((id) => props.poll.options.some((o) => o.id === id));
});

const held = computed(() => tally.value?.held ?? props.poll.hold);

const seesResults = computed(
  () => !props.presenting || owner.value || !!mine.value,
);

const showsResults = computed(() => seesResults.value && !held.value);

const note = computed(() => {
  if (showsResults.value || (presenter.value && voters.value))
    return props.poll.total ? { kind: "total", text: total.value } : undefined;

  if (props.presenting && mine.value)
    return { kind: "held", text: "Vote saved. Results aren't out yet." };

  return undefined;
});

const open = computed(
  () =>
    props.presenting &&
    (inDiscord || isDeckPublic.value) &&
    !(props.poll.quiz && mine.value),
);

const answers = computed(() => {
  if (!props.poll.quiz) return undefined;
  if (!owner.value) return mine.value?.correct;

  return revealed.value ? correctOptions(props.poll) : undefined;
});

const style = computed(() => ({
  ...typographyStyle(props.poll),
  "--poll-background": props.poll.background,
  "--poll-bar": props.poll.bar,
  "--poll-radius": `${props.poll.radius}px`,
}));

const motion = usePreferredReducedMotion();
const still = computed(() => !props.presenting || motion.value === "reduce");

const shares = useTransition(
  () =>
    props.poll.options.map(({ id }) => {
      const count = tally.value?.counts[id] ?? 0;

      if (props.poll.share === "votes") return count;

      return voters.value ? (count / voters.value) * 100 : 0;
    }),
  {
    duration: 500,
    easing: TransitionPresets.easeOutCubic,
    disabled: still,
  },
);

function shareLabel(index: number) {
  const share = Math.round(shares.value[index] ?? 0);

  return props.poll.share === "percent" ? `${share}%` : share;
}

const solid = computed(
  () =>
    voters.value > MAX_BLOCKS ||
    (!props.poll.total && props.poll.share !== "votes"),
);

function blocks(id: string) {
  const count = tally.value?.counts[id] ?? 0;

  return {
    "--poll-count": Math.max(count, 1),
    "--poll-gap": solid.value ? "0px" : "0.06em",
    width: count ? `${(count / voters.value) * 100}%` : "0",
  };
}

function mark(id: string) {
  if (!answers.value?.length) return undefined;
  if (answers.value.includes(id)) return "correct";

  return mine.value?.options.includes(id) ? "wrong" : undefined;
}

function choose(id: string) {
  if (!open.value || sending.value) return;
  if (!props.poll.many) return send([id]);

  draft.value = picked.value.includes(id)
    ? picked.value.filter((entry) => entry !== id)
    : [...picked.value, id];
}

const revealing = ref(false);

async function showResults() {
  revealing.value = true;
  failed.value = undefined;

  try {
    await votes.reveal(key.value);
  } catch {
    failed.value = "The results weren't shown. Try again.";
  } finally {
    revealing.value = false;
  }
}

function withVote(options: string[]): Tally {
  const { voters = 0, counts = {}, since = 0 } = tally.value ?? {};
  const before = voters ? mine.value?.options : undefined;
  const next = { ...counts };

  for (const id of before ?? []) next[id] = (next[id] ?? 1) - 1;
  for (const id of options) next[id] = (next[id] ?? 0) + 1;

  return {
    voters: before ? voters : voters + 1,
    counts: next,
    since,
    held: false,
  };
}

async function send(options: string[]) {
  if (sending.value) return;

  if (showsResults.value) early.value = withVote(options);

  sending.value = options;
  failed.value = undefined;

  try {
    await votes.vote(props.node, options);

    draft.value = null;
  } catch {
    failed.value = "Your vote wasn't saved. Try again.";
  } finally {
    early.value = undefined;
    sending.value = null;
  }
}

if (!props.presenting) votes.load();
else
  watch(
    () => seesResults.value && (owner.value || inDiscord || isDeckPublic.value),
    (on, _, onCleanup) => {
      if (on) onCleanup(votes.follow());
    },
    { immediate: true },
  );

if (props.presenting && props.poll.quiz && !owner.value && mine.value)
  votes.vote(props.node).catch(() => {});
</script>
