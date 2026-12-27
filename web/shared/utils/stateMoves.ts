export interface StateKey {
  t: number;
  name: string;
  easing?: string;
}

export type StateMove = {
  from: number;
  to: number;
  name: string;
  easing?: string;
};

export type StatePlan = {
  enter?: Entrance;
  start: string;
  moves: StateMove[];
  lead?: number;
  end?: number;
};

export function readMoves(keys: StateKey[] = []): StatePlan {
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  const moves = sorted.flatMap(({ t, name, easing }, i) => {
    const before = sorted[i - 1];

    return before && before.name !== name
      ? [{ from: before.t, to: t, name, easing }]
      : [];
  });
  const [first] = sorted;
  const last = sorted.at(-1);
  const leads = first && moves[0] && first.t < moves[0].from;
  const holds = last && last.t > (moves.at(-1)?.to ?? 0);

  return splitEnter({
    start: first?.name ?? BASE_STATE,
    moves,
    ...(leads && { lead: first.t }),
    ...(holds && { end: last.t }),
  });
}

const effective = ({ start, moves }: StatePlan) =>
  moves.filter(({ name }, i) => name !== (moves[i - 1]?.name ?? start));

export function writeMoves(given: StatePlan): StateKey[] {
  const plan = joinEnter(given);
  const { start, lead, end } = plan;
  const moves = effective(plan);
  const keys: StateKey[] = [];
  let held = start;

  const add = (t: number, name: string, easing?: string) => {
    if (keys.at(-1)?.t !== t) keys.push({ t, name, ...(easing && { easing }) });
  };

  if (start && !moves.length) add(0, start);
  if (lead !== undefined && moves[0] && lead < moves[0].from) add(lead, start);

  for (const { from, to, name, easing } of moves) {
    add(from, held);
    add(to, name, easing);
    held = name;
  }

  if (end !== undefined && end > (keys.at(-1)?.t ?? 0) && keys.length)
    add(end, held);

  return keys;
}

export function withoutEnter(keys?: StateKey[]) {
  const { enter, ...rest } = readMoves(keys);

  return enter ? writeMoves(rest) : keys;
}

const replan = (plan: StatePlan, moves: StateMove[]): StatePlan => ({
  ...plan,
  moves: effective({ ...plan, moves }),
});

export function poseAt({ start, moves }: StatePlan, t: number) {
  return moves.findLast((move) => move.from <= t)?.name ?? start;
}

export function placeMove(plan: StatePlan, name: string, t: number): StatePlan {
  const { moves, enter } = plan;
  const at = Math.max(t, arrivalOf(enter));

  if (poseAt(plan, at) === name) return plan;

  let from = roundTime(at);
  let index = 0;

  for (; index < moves.length; index++) {
    const move = moves[index]!;

    if (from + TIME_STEP <= move.from) break;

    from = Math.max(from, move.to);
  }

  if (poseAt(plan, from) === name) return plan;

  const to = Math.min(
    from + DEFAULT_HANDLER_DURATION,
    moves[index]?.from ?? Infinity,
  );

  return replan(plan, moves.toSpliced(index, 0, { from, to, name }));
}

export function dragMove(
  plan: StatePlan,
  index: number,
  by: number,
  edge?: "from" | "to",
): StatePlan {
  const { moves } = plan;
  const move = moves[index]!;
  const first = moves[index - 1]?.to ?? 0;
  const last = moves[index + 1]?.from ?? Infinity;
  const within = (t: number, min: number, max: number) =>
    Math.max(Math.min(t, max), min);

  let { from, to } = move;

  if (edge === "to") to = within(to + by, from + TIME_STEP, last);
  else if (edge) from = within(from + by, first, to - TIME_STEP);
  else {
    const length = to - from;

    from = within(from + by, first, last - length);
    to = from + length;
  }

  return { ...plan, moves: moves.with(index, { ...move, from, to }) };
}

export const removeMove = (plan: StatePlan, index: number): StatePlan =>
  replan(plan, plan.moves.toSpliced(index, 1));
