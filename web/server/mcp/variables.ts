import type { ComponentRow } from "../utils/peers";
import { lockReason } from "./lock";

export interface LoadedDeck {
  deck: { title: string; last_modified: Date };
  slides: { id: string; index: number }[];
  nodes: NodeModel[];
  rows: ComponentRow[];
}

export interface DeckScope {
  deckBuiltins: Record<string, Value>;
  builtins(slide: string): Record<BuiltinName, Value>;
  // Variables by level: the node's own, then each ancestor's.
  chain(node: NodeModel): VariableDef[][];
  scope(node: NodeModel): Scope;
  declaring(node: NodeModel, name: string): NodeModel | undefined;
}

export interface ConnectorDeck extends AiDeck {
  scope: DeckScope;
}

export function deckScope({
  deck,
  slides,
  nodes,
  rows,
}: LoadedDeck): DeckScope {
  const { chain, declaring } = declarationsIn(nodes, rows);
  const index = new Map(slides.map((slide) => [slide.id, slide.index]));
  const deckBuiltins = {
    "slides.count": slides.length,
    "deck.title": deck.title,
    "deck.last_modified": isoDay(deck.last_modified),
    date: isoDay(),
  };
  const builtins = (slide: string) => ({
    "slides.index": (index.get(slide) ?? 0) + 1,
    ...deckBuiltins,
  });

  return {
    deckBuiltins,
    builtins,
    chain,
    scope: (node) => buildScope(chain(node), builtins(node.slides)),
    declaring,
  };
}

export const variableNames = (rows: ComponentRow[]) => [
  ...new Set(
    rows
      .filter((row) => row.type === "core.base")
      .flatMap((row) => (row.data.variables ?? []) as VariableDef[])
      .flatMap(({ name }) => name || []),
  ),
];

export function variableReason(
  node: NodeModel,
  source: string,
  scope?: DeckScope,
) {
  for (const name of variablesIn(source)) {
    const home = scope?.declaring(node, name);

    if (home)
      return `bound to variable ${name} on node ${home.id}; use set_variables`;
  }

  return "bound to a variable";
}

type VariableEdit = {
  node: string;
  name: string;
  value: string | number;
  kind?: VariableKind;
};

type NameEdit = { node: string; name: string; to?: string };

export function planNames(
  loaded: LoadedDeck,
  edits: NameEdit[],
  paid: (type: NodeType) => boolean = () => false,
) {
  const { nodes } = loaded;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const rows = new Map(
    loaded.rows.map((row) => [componentKey(row.node, row.type), row]),
  );
  const write = new Map<string, ComponentRow>();
  const skipped: { node: string; reason: string }[] = [];

  function apply({ node: id, name, to }: NameEdit) {
    const node = byId.get(id);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;

    const current = [...rows.values()];
    const home = declarationsIn(nodes, current).declaring(node, name);

    if (!home) return `no variable ${name} here`;
    if (home.id !== id)
      return `${name} is declared on node ${home.id}; change it there`;

    const plan = planName(
      nodes,
      current,
      node,
      name,
      to,
      (entry) => `node ${entry.id}`,
    );

    if (typeof plan === "string") return plan;

    for (const row of plan) {
      const key = componentKey(row.node, row.type);

      rows.set(key, row);
      write.set(key, row);
    }
  }

  for (const edit of edits) {
    const reason = apply(edit);

    if (reason) skipped.push({ node: edit.node, reason });
  }

  return { rows: [...rows.values()], write: [...write.values()], skipped };
}

export function planVariables(
  nodes: NodeModel[],
  rows: ComponentRow[],
  edits: VariableEdit[],
  deck: ConnectorDeck,
  paid: (type: NodeType) => boolean = () => false,
) {
  const { fonts, scope } = deck;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const bases = new Map(
    rows
      .filter((row) => row.type === "core.base")
      .map((row) => [row.node, row]),
  );
  const write = new Map<string, ComponentRow>();
  const skipped: { node: string; reason: string }[] = [];

  function valueProblem(node: NodeModel, list: VariableDef[], index: number) {
    const above = scope.chain(node).slice(1);
    const inherited = new Set(above.flat().map(({ name }) => name));
    const problem = variableProblems(list, inherited).get(index);

    if (problem) return problem;

    const { kind, expression } = list[index]!;

    return formulaProblem(
      expression,
      buildScope([list, ...above], scope.builtins(node.slides)),
      (value) => {
        if (kind === "colour" && !colourSchema.safeParse(value).success)
          return "Expected a colour like #1A1A1A";

        return kind === "font"
          ? fontProblem(String(value), fonts)
          : kindProblem(value, kind);
      },
    );
  }

  function apply({ node: id, name, value, kind }: VariableEdit) {
    const node = byId.get(id);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;
    if (Object.hasOwn(scope.builtins(node.slides), name))
      return `${name} is a built-in, so it can't be set`;

    const base = write.get(id) ??
      bases.get(id) ?? {
        node: id,
        type: "core.base" as const,
        data: effectiveDefaults(node.type, "core.base"),
      };
    const list: VariableDef[] = base.data.variables ?? [];
    const found = list.findIndex((entry) => entry.name === name);
    const known = list[found];

    if (!known) {
      const home = scope.declaring(node, name);

      if (home) return `${name} is declared on node ${home.id}; set it there`;
      if (!kind) return `no variable ${name} here; give a kind to make it`;
    } else if (kind && kind !== known.kind)
      return `${name} is already a ${known.kind} variable`;

    const index = known ? found : list.length;
    const next = list.toSpliced(index, 1, {
      name,
      kind: known?.kind ?? kind!,
      expression: String(value),
    });
    const problem = valueProblem(node, next, index);

    if (problem) return `${name}: ${problem}`;

    const data = { ...base.data, variables: next };

    // Copies already in the save aren't filled in from this row.
    for (const { id: home } of [node, ...baseCopies(nodes, node)])
      write.set(home, { ...base, node: home, data });
  }

  for (const edit of edits) {
    const reason = apply(edit);

    if (reason) skipped.push({ node: edit.node, reason });
  }

  return { write: [...write.values()], skipped };
}
