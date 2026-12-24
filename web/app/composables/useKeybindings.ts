const ALWAYS_ALLOWED = new Set(["mod+k", "escape"]);

const ALWAYS_CLAIMED = new Set(["core.edit.undo", "core.edit.redo"]);

export function useKeybindings() {
  const { run } = useCommands();

  onKeyStroke((e: KeyboardEvent) => {
    if (e.defaultPrevented) return;

    if (isInsideOpenDialog(e.target)) return;

    const combo = eventToCombo(e);

    if (isEditableTarget(e.target) && !ALWAYS_ALLOWED.has(combo)) return;

    const matches = commandsForKey(combo);

    if (!matches.length) return;

    if (matches.some((c) => ALWAYS_CLAIMED.has(c.id))) e.preventDefault();

    const ctx = buildCommandContext();
    const command = matches.find((c) => !c.when || c.when(ctx));

    if (!command || command.native) return;

    e.preventDefault();
    run(command.id);
  });
}
