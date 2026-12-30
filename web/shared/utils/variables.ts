export const BIND_KEY = "$bind";

export const bindsOf = (data?: Record<string, any>): Record<string, string> =>
  data?.[BIND_KEY] ?? {};

const BUILTIN_NAMES = [
  "slides.index",
  "slides.count",
  "deck.title",
  "deck.last_modified",
  "date",
] as const;

export type BuiltinName = (typeof BUILTIN_NAMES)[number];

const BUILTINS = new Set<string>(BUILTIN_NAMES);

export const isoDay = (date: Date | string = new Date()) =>
  new Date(date).toLocaleDateString("sv-SE");

export function buildScope(
  chain: VariableDef[][],
  builtins: Record<string, Value>,
  random: Pick<Scope, "draw" | "place"> = {},
): Scope {
  return {
    ...random,
    resolved: new Map(),
    variable(name) {
      for (const level of chain) {
        const found = level.find((entry) => entry.name === name);
        if (found) return found;
      }

      return undefined;
    },
    builtin: (name) =>
      Object.hasOwn(builtins, name) ? builtins[name] : undefined,
  };
}

export function literalSource(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;

  return [String(value), hole(JSON.stringify(value))].find((source) => {
    const result = resolveSource(source, buildScope([], {}));

    return result.ok && result.value === value;
  });
}

export function writeBind(
  data: Record<string, any>,
  path: string,
  expression: string,
): Record<string, any> {
  const next = { ...bindsOf(data) };

  if (expression) next[path] = expression;
  else delete next[path];

  return Object.keys(next).length
    ? setNested(data, [BIND_KEY], next)
    : Object.fromEntries(Object.entries(data).filter(([k]) => k !== BIND_KEY));
}

export const fieldScope = (scope: Scope, type: string, path: string) =>
  within(within(scope, type), path);

export function applyBindings(
  data: Record<string, any>,
  bind: Record<string, string>,
  type: ComponentType,
  scope: Scope,
): Record<string, any> {
  let out = data;

  for (const [path, source] of Object.entries(bind)) {
    const result = resolveSource(source, fieldScope(scope, type, path));

    if (!result.ok) continue;

    out = setNested(out, path.split("."), result.value);
  }

  return Object.fromEntries(
    Object.entries(out).filter(([key]) => !key.startsWith("$")),
  );
}

export function resolveData(
  data: Record<string, any>,
  type: ComponentType,
  scope: () => Scope,
): Record<string, any> {
  const bind = data?.[BIND_KEY];

  return bind ? applyBindings(data, bind, type, scope()) : data;
}

export function isBound(
  data: Record<string, any> | undefined,
  path: string,
): boolean {
  return !!bindsOf(data)[path];
}

export function anyBound(
  data: Record<string, any> | undefined,
  paths: readonly string[],
): boolean {
  return paths.some((path) => isBound(data, path));
}

const unusable = (name: string) =>
  `"${name}" can't be a name; use letters, digits, _ and dots`;

const isUsableName = (name: string) => variablesIn(`{{ ${name} }}`)[0] === name;

function reaches(
  from: string,
  target: string,
  graph: Map<string, string[]>,
  seen = new Set<string>(),
): boolean {
  if (seen.has(from)) return false;

  seen.add(from);

  for (const next of graph.get(from) ?? []) {
    if (next === target || reaches(next, target, graph, seen)) return true;
  }

  return false;
}

export function variableProblems(
  list: VariableDef[],
  inherited: ReadonlySet<string> = new Set(),
): Map<number, string> {
  const problems = new Map<number, string>();
  const graph = new Map<string, string[]>();
  const declared = new Set(list.map((entry) => entry.name).filter(Boolean));
  const seenNames = new Set<string>();

  list.forEach((entry, index) => {
    if (!entry.name && !entry.expression) return;

    if (!entry.name) {
      problems.set(index, "Needs a name");

      return;
    }

    if (seenNames.has(entry.name)) {
      problems.set(index, `Duplicate name "${entry.name}"`);

      return;
    }

    seenNames.add(entry.name);

    if (BUILTINS.has(entry.name)) {
      problems.set(index, `"${entry.name}" is a built-in`);

      return;
    }

    if (!isUsableName(entry.name)) {
      problems.set(index, unusable(entry.name));

      return;
    }

    const sources = holeSources(entry.expression);

    if (entry.expression.replace(HOLE, "").includes("{{")) {
      problems.set(index, "Unclosed {{");

      return;
    }

    if (!sources.length) {
      const mismatch = kindProblem(literalValue(entry.expression), entry.kind);

      if (mismatch) problems.set(index, mismatch);

      return;
    }

    const uses: string[] = [];

    for (const source of sources) {
      const ast = parse(source);

      if (isParseError(ast)) {
        problems.set(index, ast.error);
        return;
      }

      uses.push(...dependencies(ast));
    }

    const unknown = uses.find(
      (name) =>
        !declared.has(name) && !inherited.has(name) && !BUILTINS.has(name),
    );

    if (unknown) {
      problems.set(index, `Unknown variable "${unknown}"`);
      return;
    }

    graph.set(entry.name, uses);
  });

  list.forEach((entry, index) => {
    if (problems.has(index) || !entry.name) return;

    if (reaches(entry.name, entry.name, graph)) {
      problems.set(index, `Cycle through "${entry.name}"`);
    }
  });

  return problems;
}

export function kindProblem(
  value: Value,
  kind: VariableKind | undefined,
): string | null {
  if (!kind) return null;

  if (kind === "number") {
    return typeof value === "number" ? null : "Expected a number";
  }

  if (kind === "colour") {
    return typeof value === "string" && value.startsWith("#")
      ? null
      : "Expected a colour";
  }

  return typeof value === "string" || typeof value === "number"
    ? null
    : "Expected text";
}

export const takesBare = (kind?: VariableKind) =>
  kind === "number" || kind === "colour";

export function typedSource(text: string, kind?: VariableKind): string {
  const bare = text.trim();

  return takesBare(kind) &&
    isLiteral(bare) &&
    kindProblem(literalValue(bare), kind) &&
    !isParseError(parse(bare))
    ? hole(bare)
    : text;
}

const TRIES = 64;

// `pick` and `random` show one result at a time, so try others too.
export function formulaProblem(
  source: string,
  scope: Scope,
  check: (value: Value) => string | null | undefined,
): string | undefined {
  const shown = resolveSource(source, scope);
  const problem = shown.ok ? check(shown.value) : shown.error;

  if (problem) return problem;

  let draws = false;

  for (let i = 0; i < TRIES && (draws || !i); i++) {
    const result = resolveSource(source, {
      ...scope,
      resolved: new Map(),
      draw(place) {
        draws = true;

        if (!i) return 0;
        if (i === TRIES - 1) return 1 - Number.EPSILON;

        return place === undefined ? i / TRIES : drawFrom(i, place);
      },
    });

    if (!result.ok) return result.error;

    const problem = check(result.value);

    if (problem) return `${problem} (it can also give ${result.value})`;
  }
}

function printAst(ast: Ast, rename: (name: string) => string): string {
  switch (ast.kind) {
    case "number":
      return String(ast.value);
    case "string":
      return ast.value.includes("'") ? `"${ast.value}"` : `'${ast.value}'`;
    case "colour":
      return ast.value;
    case "name":
      return rename(ast.value);
    case "unary":
      return `-${printAst(ast.operand, rename)}`;
    case "binary":
      return `(${printAst(ast.left, rename)} ${ast.op} ${printAst(ast.right, rename)})`;
    case "ternary":
      return `(${printAst(ast.test, rename)} ? ${printAst(ast.then, rename)} : ${printAst(ast.otherwise, rename)})`;
    case "call":
      return `${ast.name}(${ast.args.map((arg) => printAst(arg, rename)).join(", ")})`;
  }
}

function overHoles(
  source: string,
  transform: (inner: string) => string,
): string {
  if (isLiteral(source)) return source;

  return source.replace(
    HOLE,
    (_match, inner: string) => `{{ ${transform(inner.trim())} }}`,
  );
}

function holeSources(source: string): string[] {
  if (isLiteral(source)) return [];

  return [...source.matchAll(HOLE)].map((match) => match[1]!.trim());
}

export function renameInSource(
  source: string,
  from: string,
  to: string,
): string {
  return overHoles(source, (inner) => {
    const ast = parse(inner);

    if (isParseError(ast)) return inner;

    return printAst(ast, (name) => (name === from ? to : name));
  });
}

function renameBinds<D extends Record<string, any>>(
  data: D,
  from: string,
  to: string,
): D {
  const binds = bindsOf(data);
  const uses = (source: string) => usesVariable(source, from);

  if (!Object.values(binds).some(uses)) return data;

  const next = mapValues(binds, (source) =>
    uses(source) ? renameInSource(source, from, to) : source,
  );

  return { ...data, [BIND_KEY]: next };
}

const mapValues = <V>(
  data: Record<string, V> | undefined,
  map: (value: V) => V,
): Record<string, V> =>
  Object.fromEntries(
    Object.entries(data ?? {}).map(([key, value]) => [key, map(value)]),
  );

const renameInStates = (
  states: Record<string, any>,
  from: string,
  to: string,
) =>
  mapValues(states, (state) => ({
    ...state,
    overrides: mapValues<Record<string, any>>(state.overrides, (data) =>
      renameBinds(data, from, to),
    ),
  }));

export function renameAcross<R extends DataRow>(
  components: R[],
  from: string,
  to: string,
): R[] {
  const changed: R[] = [];

  for (const component of components) {
    let data = renameBinds(component.data, from, to);

    if (component.type === "core.base" && data.states) {
      const states = renameInStates(data.states, from, to);

      if (!deepEqual(states, data.states)) data = { ...data, states };
    }

    if (component.type === "core.base" && Array.isArray(data.variables)) {
      const current = data.variables as VariableDef[];
      const renamed = current.map((entry) =>
        entry.name !== to && usesVariable(entry.expression, from)
          ? { ...entry, expression: renameInSource(entry.expression, from, to) }
          : entry,
      );

      if (renamed.some((entry, i) => entry !== current[i]))
        data = { ...data, variables: renamed };
    }

    if (data !== component.data) changed.push({ ...component, data });
  }

  return changed;
}

export function variablesIn(source: string): string[] {
  return holeSources(source).flatMap((inner) => {
    const ast = parse(inner);

    return isParseError(ast) ? [] : dependencies(ast);
  });
}

export function usesVariable(source: string, name: string): boolean {
  return variablesIn(source).includes(name);
}

type DataRow = Pick<ComponentModel, "node" | "type" | "data">;

export function declarationsIn(nodes: NodeModel[], rows: DataRow[]) {
  const at = (slide: string, path: string) => `${slide}:${path}`;
  const byPath = new Map(
    nodes.map((node) => [at(node.slides, node.path), node]),
  );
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

  return {
    // Variables by level: the node's own, then each ancestor's.
    chain: (node: NodeModel) =>
      lineage(node).map(({ id }) => declared.get(id) ?? []),
    declaring: (node: NodeModel, name: string) =>
      lineage(node).find(({ id }) =>
        declared.get(id)?.some((entry) => entry.name === name),
      ),
  };
}

const copiesOf = (nodes: NodeModel[], node: NodeModel) =>
  nodes.filter((other) => other.slides !== node.slides && isTwin(other, node));

export const baseCopies = (nodes: NodeModel[], node: NodeModel) =>
  syncs(node, "core.base")
    ? copiesOf(nodes, node).filter((other) => syncs(other, "core.base"))
    : [];

// Renames a variable declared on `node` and everything that follows it; with
// no `to`, deletes it. Returns the changed rows, or why it can't.
export function planName<R extends DataRow>(
  nodes: NodeModel[],
  rows: R[],
  node: NodeModel,
  name: string,
  to: string | undefined,
  label: (node: NodeModel) => string,
): string | R[] {
  const { declaring } = declarationsIn(nodes, rows);
  const byId = new Map(nodes.map((entry) => [entry.id, entry]));
  const homes = new Set(
    [node, ...baseCopies(nodes, node)].map((entry) => entry.id),
  );
  const inside = nodes.filter((entry) =>
    homes.has(declaring(entry, name)?.id ?? ""),
  );
  const ids = new Set(inside.map((entry) => entry.id));

  if (to !== undefined) {
    if (!isUsableName(to)) return unusable(to);
    if (BUILTINS.has(to)) return `"${to}" is a built-in`;

    const taken = inside
      .map((entry) => declaring(entry, to))
      .find((entry) => !!entry);

    if (taken) return `${to} is already declared on ${label(taken)}`;
  }

  const edited = (list: VariableDef[] = []) =>
    to === undefined
      ? list.filter((entry) => entry.name !== name)
      : list.map((entry) =>
          entry.name === name ? { ...entry, name: to } : entry,
        );
  const own = rows.filter((row) => ids.has(row.node));
  const next = own.map((row) =>
    row.type === "core.base" && homes.has(row.node)
      ? {
          ...row,
          data: { ...row.data, variables: edited(row.data.variables) },
        }
      : row,
  );
  const users = renameAcross(next, name, to ?? "");

  if (to === undefined && users.length) {
    const on = [...new Set(users.map((row) => row.node))];
    const more = on.length > 10 ? ` and ${on.length - 10} more` : "";

    return `${name} is still used on ${on.slice(0, 10).join(", ")}${more}; unbind those fields first`;
  }

  // A linked copy takes the new `{{ }}`, so it can't follow another variable.
  const stray = users
    .flatMap(({ node: user, type, data }) => {
      const from = byId.get(user)!;

      return copiesOf(nodes, from).filter(
        (copy) => !ids.has(copy.id) && linkedData(type, from, copy, data),
      );
    })
    .find((copy) => declaring(copy, name));

  if (stray)
    return `${label(stray)} is a linked copy that follows a different ${name}, so renaming this one would break it`;

  const changed = new Map(
    [...next.filter((row, i) => row !== own[i]), ...users].map((row) => [
      componentKey(row.node, row.type),
      row,
    ]),
  );

  return [...changed.values()];
}
