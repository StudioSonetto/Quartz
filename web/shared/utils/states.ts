type Data = Record<string, any>;

export const BASE_STATE = "";
export const DEFAULT_NAME = "Default";

export function stateLabel(name: string) {
  if (name === ENTER_STATE) return "Enter";
  if (name === HOVER_STATE) return "Hover";

  return name || DEFAULT_NAME;
}

const STATELESS: ComponentType[] = [
  "core.animation",
  "core.base",
  "core.event",
  "core.path",
  "core.poll",
  "core.transition",
];

export const isStateless = (type: ComponentType) => STATELESS.includes(type);

export function overridesFor(
  baseData: any,
  state: string,
  type: ComponentType,
): Data | undefined {
  if (!state) return undefined;

  return baseData?.states?.[state]?.overrides?.[type];
}

export const isStateAction = (action: string) =>
  action === "setState" || action === "toggleState";

export const namesState = (
  { action, state }: { action: string; state?: string },
  name: string,
) => isStateAction(action) && state === name;

export const stateNames = (baseData: any): string[] =>
  Object.keys(baseData?.states ?? {});

function isUnit(type: ComponentType, value: unknown) {
  const kinds = componentData(type)?.kinds ?? [];

  return (
    !isPlainObject(value) || kinds.some((kind) => Object.hasOwn(value, kind))
  );
}

const valuesOf = ({ [BIND_KEY]: _bind, ...values }: Data): Data => values;

const withBinds = (values: Data, binds: Record<string, string>): Data =>
  Object.keys(binds).length ? { ...values, [BIND_KEY]: binds } : values;

function unitPath(type: ComponentType, data: Data, path: string[]) {
  let value: any = data;

  for (const [i, key] of path.entries()) {
    value = value[key];

    if (value === undefined) return undefined;
    if (isUnit(type, value)) return path.slice(0, i + 1);
  }

  return path;
}

function mergeUnits(type: ComponentType, data: Data, over: Data): Data {
  const out = { ...data };

  for (const [key, value] of Object.entries(over))
    out[key] =
      isUnit(type, value) || isUnit(type, data[key])
        ? value
        : mergeUnits(type, data[key], value);

  return out;
}

export function stateLook(
  type: ComponentType,
  data: Data,
  override?: Data,
): Data {
  if (!override || !Object.keys(override).length) return data;

  const values = valuesOf(override);
  const followed = Object.entries(bindsOf(data)).filter(
    ([path]) => !unitPath(type, values, path.split(".")),
  );

  return withBinds(mergeUnits(type, valuesOf(data), values), {
    ...Object.fromEntries(followed),
    ...bindsOf(override),
  });
}

function changedUnits(type: ComponentType, data: Data, look: Data): Data {
  const out: Data = {};

  for (const [key, value] of Object.entries(look)) {
    if (deepEqual(data[key], value)) continue;

    if (isUnit(type, value) || isUnit(type, data[key])) {
      out[key] = value;

      continue;
    }

    const inner = changedUnits(type, data[key], value);

    if (Object.keys(inner).length) out[key] = inner;
  }

  return out;
}

export function stateChanges(
  type: ComponentType,
  data: Data,
  look: Data,
): Data | undefined {
  const values = valuesOf(look);
  const binds = bindsOf(look);
  let out = changedUnits(type, valuesOf(data), values);

  for (const path of Object.keys(bindsOf(data))) {
    if (Object.hasOwn(binds, path)) continue;

    const unit = unitPath(type, values, path.split("."));

    if (unit) out = setNested(out, unit, at(values, unit));
  }

  const own = Object.fromEntries(
    Object.entries(binds).filter(
      ([path, source]) =>
        bindsOf(data)[path] !== source ||
        at(out, path.split(".")) !== undefined,
    ),
  );
  const changes = withBinds(out, own);

  return Object.keys(changes).length ? changes : undefined;
}

function unitPaths(
  type: ComponentType,
  data: Data,
  above: string[] = [],
): string[] {
  return Object.entries(data).flatMap(([key, value]) => {
    const path = [...above, key];

    return isUnit(type, value)
      ? [path.join(".")]
      : unitPaths(type, value, path);
  });
}

export const changedFields = (
  type: ComponentType,
  override: Data = {},
): string[] => [
  ...new Set([
    ...unitPaths(type, valuesOf(override)),
    ...Object.keys(bindsOf(override)),
  ]),
];

function without(data: Data, [key, ...rest]: string[]): Data {
  if (!Object.hasOwn(data, key!)) return data;

  const { [key!]: value, ...others } = data;
  const inner =
    rest.length && isPlainObject(value) ? without(value, rest) : undefined;

  return inner && Object.keys(inner).length
    ? { ...others, [key!]: inner }
    : others;
}

export function withoutField(override: Data, field: string): Data | undefined {
  const { [field]: _bind, ...binds } = bindsOf(override);
  const rest = withBinds(without(valuesOf(override), field.split(".")), binds);

  return Object.keys(rest).length ? rest : undefined;
}

export function withFieldOf(data: Data, source: Data, field: string): Data {
  const path = field.split(".");
  const value = at(source, path);
  const next = value === undefined ? data : setNested(data, path, value);
  const from = bindsOf(source);

  return Object.keys({ ...bindsOf(next), ...from })
    .filter((bound) => isSelfOrDescendantPath(bound, field))
    .reduce((out, bound) => writeBind(out, bound, from[bound] ?? ""), next);
}

export const setsField = (field: string, path: string) =>
  isSelfOrDescendantPath(path, field) || isSelfOrDescendantPath(field, path);

export const anySets = (fields: Iterable<string>, path: string) =>
  [...fields].some((field) => setsField(field, path));

export function withOverride(
  baseData: Data,
  state: string,
  type: ComponentType,
  override: Data | undefined,
): Data {
  const { [type]: _old, ...others } = baseData.states[state].overrides ?? {};
  const overrides = override ? { ...others, [type]: override } : others;

  return setNested(baseData, ["states", state, "overrides"], overrides);
}

type Holder = { type: ComponentType; data: any };
type Handler = { action: string; state?: string };

type NameEdit = {
  states: (states: Data) => Data;
  handlers: (handlers: Handler[]) => Handler[];
  stateKeys: (keys: StateKey[]) => StateKey[];
};

function editName<C extends Holder>(
  components: C[],
  name: string,
  edit: NameEdit,
): C[] {
  return components.flatMap((component) => {
    const { type, data } = component;
    const withFields = (fields: Data) => [
      { ...component, data: { ...data, ...fields } },
    ];

    if (type === "core.base" && data?.states?.[name])
      return withFields({ states: edit.states(data.states) });

    if (
      type === "core.event" &&
      data?.handlers?.some((handler: Handler) => handler.state === name)
    )
      return withFields({ handlers: edit.handlers(data.handlers) });

    if (
      type === "core.animation" &&
      data?.stateKeys?.some((key: StateKey) => key.name === name)
    )
      return withFields({ stateKeys: edit.stateKeys(data.stateKeys) });

    return [];
  });
}

export const renameState = <C extends Holder>(
  components: C[],
  from: string,
  to: string,
) =>
  editName(components, from, {
    states: (states) =>
      Object.fromEntries(
        Object.entries(states).map(([name, state]) => [
          name === from ? to : name,
          state,
        ]),
      ),
    handlers: (handlers) =>
      handlers.map((handler) =>
        handler.state === from ? { ...handler, state: to } : handler,
      ),
    stateKeys: (keys) =>
      keys.map((key) => (key.name === from ? { ...key, name: to } : key)),
  });

export const removeState = <C extends Holder>(components: C[], name: string) =>
  editName(components, name, {
    states: ({ [name]: _removed, ...states }) => states,
    handlers: (handlers) =>
      handlers.filter((handler) => !namesState(handler, name)),
    stateKeys: (keys) => {
      const plan = readMoves(keys);

      return writeMoves({
        ...plan,
        enter: name === ENTER_STATE ? undefined : plan.enter,
        start: plan.start === name ? BASE_STATE : plan.start,
        moves: plan.moves.filter((move) => move.name !== name),
      });
    },
  });
