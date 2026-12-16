type KeyMenu = {
  easings: readonly { value: string; label: string }[];
  easing: string;
  onEase: (easing: string) => void;
  onJump: () => void;
  onRemove: () => void;
};

export const STATE_EASINGS = [
  { value: "", label: "State's easing" },
  ...EASING_NAMES.map((name) => ({ value: name, label: name })),
];

export const TRACK_EASINGS = STATE_EASINGS.slice(1);

export function useKeyMenu() {
  const { open } = useContextMenu();

  return (event: MouseEvent, menu: KeyMenu) =>
    open(event, [
      {
        label: "Easing",
        icon: "i-carbon-chart-line-smooth",
        children: menu.easings.map(({ value, label }) => ({
          label,
          icon: value === menu.easing ? "i-carbon-checkmark" : undefined,
          action: () => menu.onEase(value),
        })),
      },
      {
        label: "Jump Here",
        icon: "i-carbon-skip-forward",
        action: menu.onJump,
      },
      {
        label: "Delete",
        icon: "i-carbon-trash-can",
        danger: true,
        action: menu.onRemove,
      },
    ]);
}
