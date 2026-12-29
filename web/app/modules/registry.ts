export function defineModule(m: ModuleDefinition): ModuleDefinition {
  return m;
}

const nodeTypes = new Map<NodeType, NodeTypeDef>();
const componentTypes = new Map<ComponentType, ComponentTypeDef>();
const commands = new Map<string, Command>();
const apis = new Map<string, unknown>();
let shaderPreview: ShaderPreview | undefined;
const unlockedModules = shallowRef<string[] | "all">("all");

const createCommand = (def: NodeTypeDef): Command => ({
  id: `${def.type}.create`,
  title: `Add ${def.label}`,
  category: "Node",
  paid: def.paid,
  icon: def.icon,
  when: (ctx) => canCreate(def.type, ctx.soleSelected),
  undoable: false,
  run: (ctx) => ctx.deck.addNode(def.type),
});

export const canCreate = (type: NodeType, selected: Tree | null): boolean =>
  !!nearestAccepting(selected, type) || canContain("core.group", type);

export function registerModule(m: ModuleDefinition) {
  for (const n of m.nodeTypes) {
    nodeTypes.set(n.type, n);

    if (isCreatable(n)) {
      const cmd = createCommand(n);

      commands.set(cmd.id, cmd);
    }
  }

  for (const c of m.componentTypes) componentTypes.set(c.type, c);

  registerTypeData(m);

  for (const cmd of m.commands ?? []) commands.set(cmd.id, cmd);

  if (m.api !== undefined) apis.set(m.id, m.api);
  if (m.shaderPreview) shaderPreview = m.shaderPreview;
}

export const getNodeType = (t: NodeType) => nodeTypes.get(t);
export const getComponentType = (t: ComponentType) => componentTypes.get(t);
export const allNodeTypes = () => [...nodeTypes.values()];
export const allComponentTypes = () => [...componentTypes.values()];
export const isCreatable = (t: NodeTypeDef): boolean => t.creatable !== false;

export const optionalComponentsFor = (nodeType: NodeType): ComponentTypeDef[] =>
  allComponentTypes().filter(
    (c) =>
      c.optional &&
      !isGuaranteed(nodeType, c.type) &&
      canAttach(nodeType, c.type),
  );

export const getCommand = (id: string) => commands.get(id);
export const allCommands = (): Command[] => [...commands.values()];

export const commandsForKey = (combo: string) =>
  allCommands()
    .filter((command) => command.keys?.includes(combo))
    .sort((a, b) => Number(!!a.fallback) - Number(!!b.fallback));

export const setUnlockedModules = (names: string[] | "all") => {
  unlockedModules.value = names;
};

export const getUnlockedModules = () => unlockedModules.value;

const hasModuleOf = (id: string) =>
  unlockedModules.value === "all" ||
  unlockedModules.value.includes(moduleOf(id));

export const isTypeUnlocked = (type: string) =>
  !isPaid(type) || hasModuleOf(type);

export const isCommandUnlocked = (command: Command) =>
  !command.paid || hasModuleOf(command.id);

export const commandHint = (command: Command) =>
  isCommandUnlocked(command) ? formatShortcut(command.keys?.[0]) : "Pro";

export const getModuleApi = <T>(moduleId: string) =>
  apis.get(moduleId) as T | undefined;

export const getShaderPreview = () => shaderPreview;

// Test-only: reset the singleton maps between cases.
export function __resetRegistry() {
  nodeTypes.clear();
  componentTypes.clear();
  commands.clear();
  apis.clear();
  shaderPreview = undefined;
  resetTypeData();
  unlockedModules.value = "all";
}
