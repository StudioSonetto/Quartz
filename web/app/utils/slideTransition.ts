export type TransitionData = {
  kind: (typeof SLIDE_TRANSITION_KINDS)[number];
  duration: number;
  easing: string;
};

const ident = (text: string) =>
  "m-" +
  [...text]
    .map((c) =>
      /[a-zA-Z0-9-]/.test(c) ? c : `_${c.codePointAt(0)!.toString(36)}_`,
    )
    .join("");

export function magicNames(nodes: Pick<Tree, "id" | "type" | "name">[]) {
  const pairs = nodes.map((n) => [n.id, ident(`${n.type}/${n.name}`)] as const);
  const count = new Map<string, number>();

  for (const [, name] of pairs) count.set(name, (count.get(name) ?? 0) + 1);

  return new Map(pairs.filter(([, name]) => count.get(name) === 1));
}

type SlideSide = { tree?: Tree; components?: ComponentModel[] };

export function slidePlan(before: SlideSide, after: SlideSide) {
  const transition = after.components?.find(
    ({ node, type }) => node === after.tree?.id && type === "core.transition",
  )?.data as TransitionData | undefined;

  if (!transition || transition.kind === "none") return;

  const names = new Map<string, string>();

  if (transition.kind === "magic") {
    const entering = new Set(
      after.components
        ?.filter(
          ({ type, data }) =>
            type === "core.animation" && readMoves(data.stateKeys).enter,
        )
        .map(({ node }) => node),
    );
    const nodesOf = ({ tree }: SlideSide) =>
      (tree ? flattenTree(tree) : []).filter(({ path }) => path !== ROOT_PATH);
    // An entrance starts hidden, so morphing into it would show nothing.
    const arriving = nodesOf(after).filter(({ id }) => !entering.has(id));

    for (const nodes of [nodesOf(before), arriving])
      for (const [id, name] of magicNames(nodes)) names.set(id, name);
  }

  return { names, transition };
}

type SlidePlan = NonNullable<ReturnType<typeof slidePlan>>;

let named: HTMLElement[] = [];
let playing = 0;

function nameElements(names: Map<string, string> = new Map()) {
  for (const el of named) el.style.viewTransitionName = "";

  named = [];

  for (const [id, name] of names) {
    const el = document.querySelector<HTMLElement>(
      `.render [data-node="${id}"]`,
    );

    if (!el) continue;

    el.style.viewTransitionName = name;
    named.push(el);
  }
}

const PSEUDO = /^::view-transition-(group|old|new)\((.+)\)$/;

function retime({ names, transition }: SlidePlan, back: boolean) {
  const root = document.documentElement;
  const { kind, duration, easing } = transition;
  const timing = { duration, easing: cssEasing(easing, duration) };
  const moving = new Set(["slide", ...names.values()]);
  const replaced = new Set<string>();

  for (const animation of root.getAnimations({ subtree: true })) {
    const effect = animation.effect as KeyframeEffect | null;
    const pseudoElement = effect?.pseudoElement ?? "";
    const [, part, name] = pseudoElement.match(PSEUDO) ?? [];

    if (!name || !moving.has(name)) continue;

    if (kind !== "push" || part === "group") {
      effect!.updateTiming(timing);
      continue;
    }

    animation.cancel();

    // Each layer runs two built-in animations; one replacement is enough.
    if (replaced.has(pseudoElement)) continue;

    replaced.add(pseudoElement);

    const x = `translateX(${(part === "old") === back ? "" : "-"}100%)`;

    root.animate(
      { transform: part === "old" ? ["none", x] : [x, "none"] },
      { ...timing, fill: "both", pseudoElement },
    );
  }
}

export async function playSlideTransition(
  plan: SlidePlan,
  back: boolean,
  change: () => void,
) {
  const turn = ++playing;

  nameElements(plan.names);

  const transition = document.startViewTransition(async () => {
    change();
    await nextTick();

    if (turn === playing) nameElements(plan.names);
  });

  try {
    await transition.ready;
    retime(plan, back);
    await transition.finished;
  } finally {
    if (turn === playing) nameElements();
  }
}
