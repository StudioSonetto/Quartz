import type { ComponentRow } from "../utils/peers";
import { lockReason } from "./lock";

export interface LoadedDeck {
  deck: { title: string };
  slides: { id: string; index: number }[];
  nodes: NodeModel[];
  rows: ComponentRow[];
}

export interface DeckScope {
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
  const at = (slide: string, path: string) => `${slide}:${path}`;
  const byPath = new Map(
    nodes.map((node) => [at(node.slides, node.path), node]),
  );
  const index = new Map(slides.map((slide) => [slide.id, slide.index]));
  const declared = new Map<string, VariableDef[]>();

  for (const row of rows)
    if (row.type === "core.base" && Array.isArray(row.data.variables))
      declared.set(row.node, row.data.variables);

  function lineage(node: NodeModel) {
    const line: NodeModel[] = [];

    for (
      let current: NodeModel | undefined = node;
      current;
      current = byPath.get(at(current.slides, parentPath(current.path)))
    )
      line.push(current);

    return line;
  }

  const chain = (node: NodeModel) =>
    lineage(node).map(({ id }) => declared.get(id) ?? []);

  const builtins = (slide: string) => ({
    "slides.index": index.get(slide) ?? 0,
    "slides.count": slides.length,
    "deck.title": deck.title,
    date: new Date().toISOString().slice(0, 10),
  });

  return {
    builtins,
    chain,
    scope: (node) => buildScope(chain(node), builtins(node.slides)),
    declaring: (node, name) =>
      lineage(node).find(({ id }) =>
        declared.get(id)?.some((entry) => entry.name === name),
      ),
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

type VariableEdit = { node: string; name: string; value: string | number };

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
    const result = resolveSource(
      expression,
      buildScope([list, ...above], scope.builtins(node.slides)),
    );

    if (!result.ok) return result.error;

    const { value } = result;

    if (kind === "colour" && !colourSchema.safeParse(value).success)
      return "Expected a colour like #1A1A1A";

    return kind === "font"
      ? fontProblem(String(value), fonts)
      : kindProblem(value, kind);
  }

  function apply({ node: id, name, value }: VariableEdit) {
    const node = byId.get(id);

    if (!node) return "not in this deck";

    const locked = lockReason(node, paid);

    if (locked) return locked;
    if (Object.hasOwn(scope.builtins(node.slides), name))
      return `${name} is a built-in, so it can't be set`;

    const base = write.get(id) ?? bases.get(id);
    const list: VariableDef[] = base?.data.variables ?? [];
    const index = list.findIndex((entry) => entry.name === name);

    if (!base || index < 0) {
      const home = scope.declaring(node, name);

      return home
        ? `${name} is declared on node ${home.id}; set it there`
        : `no variable ${name} here`;
    }

    const next = list.with(index, {
      ...list[index]!,
      expression: String(value),
    });
    const problem = valueProblem(node, next, index);

    if (problem) return `${name}: ${problem}`;

    write.set(id, { ...base, data: { ...base.data, variables: next } });
  }

  for (const edit of edits) {
    const reason = apply(edit);

    if (reason) skipped.push({ node: edit.node, reason });
  }

  return { write: [...write.values()], skipped };
}
