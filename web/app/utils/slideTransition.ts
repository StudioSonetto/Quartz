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

export function slidePlan(before: SlideSide, after: SlideSide) {
  const transition = after.components?.find(
    ({ node, type }) => node === after.tree?.id && type === "core.transition",
  )?.data as TransitionData | undefined;

  if (!transition || transition.kind === "none") return;

  const plan = {
    transition,
    names: new Map<string, string>(),
    glides: new Map<string, string>(),
    // Names whose picture is the gliding node itself.
    own: new Set<string>(),
    // Of those, the ones a grid places: their box still needs moving.
    boxed: new Set<string>(),
    order: new Map<string, number>(),
    still: false,
  };

  if (transition.kind !== "magic") return plan;

  const stays = sharedStays(before, after);
  const entering = new Set(
    after.components
      ?.filter(
        ({ node, type, data }) =>
          type === "core.animation" &&
          !stays.has(node) &&
          readMoves(data.stateKeys).enter,
      )
      .map(({ node }) => node),
  );
  const [from, to] = [indexSide(before), indexSide(after)];
  const nodesOf = (side: typeof from) =>
    paintOrder(side).filter(({ path }) => path !== ROOT_PATH);
  const leaving = nodesOf(from);
  // An entrance starts hidden, so morphing into it would show nothing.
  const arriving = nodesOf(to).filter(({ id }) => !entering.has(id));
  const pairs = linkedPairs(from, to, leaving, arriving);

  for (const nodes of [leaving, arriving])
    for (const [id, name] of magicNames(nodes)) plan.names.set(id, name);

  if (!pairs.length) return plan;

  plan.still = backgroundsBlend(from, to);

  for (const { old, node } of pairs) plan.glides.set(old.id, node.id);

  if (plan.still && before.tree && after.tree)
    plan.glides.set(before.tree.id, after.tree.id);

  nameForGlide(plan, leaving, arriving, pairs);

  return plan;
}

type SlidePlan = NonNullable<ReturnType<typeof slidePlan>>;

// The slide's own picture is live and shows the gliders. One needs a picture
// only to stay in front of a node that fades.
function nameForGlide(
  { names, own, boxed, order, still }: SlidePlan,
  leaving: Tree[],
  arriving: Tree[],
  pairs: ReturnType<typeof linkedPairs>,
) {
  const gliding = new Map(pairs.map((p) => [p.node.id, p]));
  const left = new Map(pairs.map((p) => [p.old.id, p]));
  const lifted = new Set<string>();
  const rank = new Map<string, number>();
  const named = (id: string) => names.get(id) ?? ident(id);

  arriving.forEach((node, i) => {
    rank.set(node.id, 2 * i + 2);

    if (!gliding.has(node.id) && !inLive(node))
      order.set(named(node.id), 2 * i + 2);
  });

  let last = 0;

  for (const node of leaving) {
    const pair = left.get(node.id);

    if (pair) last = rank.get(pair.node.id)!;
    else if (!inLive(node) && !order.has(named(node.id)))
      order.set(named(node.id), last + 1);
  }

  const lowest = Math.min(...order.values());
  const isLifted = (node: Tree) =>
    [...ancestors(node.parent)].some(
      (n) =>
        n.path !== ROOT_PATH &&
        (lifted.has(n.id) || (!gliding.has(n.id) && !left.has(n.id))),
    );

  for (const node of [...leaving, ...arriving]) {
    const pair = gliding.get(node.id) ?? left.get(node.id);

    if (inLive(node)) names.delete(node.id);
    else if (!pair) names.set(node.id, named(node.id));
    else if (
      !still ||
      pair.boxed ||
      rank.get(pair.node.id)! > lowest ||
      isLifted(pair.old) ||
      isLifted(pair.node)
    ) {
      const name = ident(pair.key);

      lifted.add(pair.old.id).add(pair.node.id);
      names.set(pair.old.id, name).set(pair.node.id, name);
      own.add(name);
      if (pair.boxed) boxed.add(name);
      order.set(name, rank.get(pair.node.id)!);
    } else for (const { id } of [pair.old, pair.node]) names.delete(id);
  }
}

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

function retime(plan: SlidePlan, back: boolean) {
  const { names, own, boxed, order, still, transition } = plan;
  const root = document.documentElement;
  const { kind, duration, easing } = transition;
  const timing = { duration, easing: cssEasing(easing, duration) };
  const moving = new Set(["slide", ...names.values()]);
  const replaced = new Set<string>();
  const hold = (pseudoElement: string, frames: PropertyIndexedKeyframes) =>
    root.animate(frames, { duration, fill: "both", pseudoElement });

  for (const animation of root.getAnimations({ subtree: true })) {
    const effect = animation.effect as KeyframeEffect | null;
    const pseudoElement = effect?.pseudoElement ?? "";
    const [, part, name] = pseudoElement.match(PSEUDO) ?? [];

    if (!name || !moving.has(name)) continue;

    const placed = part === "group" && boxed.has(name);

    if (!placed && (own.has(name) || (still && name === "slide"))) {
      animation.cancel();

      if (part === "old") hold(pseudoElement, { opacity: [0, 0] });

      continue;
    }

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

  for (const [name, z] of order)
    if (moving.has(name))
      hold(`::view-transition-group(${name})`, { zIndex: [z, z] });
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
    useSlideGlide().run(plan.transition);
    retime(plan, back);
    await transition.finished;
  } finally {
    if (turn === playing) nameElements();
  }
}
