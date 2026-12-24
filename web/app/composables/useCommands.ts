export function useCommands() {
  const atelier = useAtelierStore();
  const history = useHistoryStore();

  const enabledCommands = computed(() => {
    const ctx = buildCommandContext();
    return allCommands()
      .filter((command) => isModuleUnlocked(command.id))
      .map((command) => ({
        command,
        enabled: command.when ? command.when(ctx) : true,
      }));
  });

  async function run(id: string) {
    const command = getCommand(id);

    if (!command) return;

    const ctx = buildCommandContext();

    if (command.when && !command.when(ctx)) return;

    if (command.palette !== false) atelier.pushRecentCommand(id);

    try {
      if (command.undoable === false) await command.run(ctx);
      else await history.transact(command.title, () => command.run(ctx));
    } catch (e) {
      console.error(`Command "${id}" failed:`, e);
    }
  }

  return { enabledCommands, run };
}
