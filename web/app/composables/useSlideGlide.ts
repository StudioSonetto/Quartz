import { animate } from "motion";
import type { AnimationPlaybackControls } from "motion";

type Look = Map<string, Record<string, any>>;

// What each arriving node's linked copy looked like on the slide just left.
const from = shallowRef<Map<string, Look>>();
const progress = ref(0);
const carried = shallowRef(new Set<string>());
const stayed = shallowRef(new Set<string>());

let running: AnimationPlaybackControls | undefined;

function end() {
  running?.stop();
  running = undefined;
  from.value = undefined;
  carried.value = new Set();
}

export function useSlideGlide() {
  function hold(
    glides: Map<string, string>,
    tree: Tree,
    components: ComponentModel[],
  ) {
    const { renderData } = useNodeComponents();
    const nodes = new Map(flattenTree(tree).map((n) => [n.id, n]));
    const types = Map.groupBy(components, (c) => c.node);

    const lookOf = (node: Tree): Look => {
      if (node.path === ROOT_PATH) {
        const { background } = renderData(node, "core.layout");

        return new Map([["core.layout", { background }]]);
      }

      const look: Look = new Map(
        (types.get(node.id) ?? []).map(({ type }) => [
          type,
          renderData(node, type),
        ]),
      );
      const shown = getNodeType(node.type)?.shown?.(node) ?? {};

      for (const [type, data] of Object.entries(shown))
        look.set(type, { ...look.get(type), ...data });

      return look;
    };
    const looks = new Map(
      [...glides].map(([old, id]) => [id, lookOf(nodes.get(old)!)]),
    );

    end();
    progress.value = 0;
    from.value = looks;
    carried.value = new Set([...glides].flat());
  }

  function run({ duration, easing }: { duration: number; easing: string }) {
    running = animate(0, 1, {
      duration: duration / 1000,
      ease: (p: number) => ease(easing, p, duration),
      onUpdate: (t) => (progress.value = t),
      onComplete: end,
    });
  }

  function glide(node: string, type: ComponentType, data: Record<string, any>) {
    const before = from.value?.get(node)?.get(type);

    if (!before) return data;

    const moving = Object.keys(before).filter(
      (key) =>
        key !== BIND_KEY && key in data && !deepEqual(before[key], data[key]),
    );

    // Reading progress would redraw a still node on every frame.
    if (!moving.length) return data;

    const blended = { ...data };

    for (const key of moving)
      blended[key] = blendValue(before[key], data[key], progress.value);

    return blended;
  }

  // Discord viewers only share the slide's clock, so videos stay on it there.
  const carries = (node: string) =>
    !inDiscordActivity() && carried.value.has(node);

  // Shared nodes the slide before showed: they are here already, so their
  // Enter doesn't play again.
  const stay = (nodes = new Set<string>()) => (stayed.value = nodes);
  const stays = (node: string) => stayed.value.has(node);

  return { hold, run, end, glide, carries, stay, stays };
}
