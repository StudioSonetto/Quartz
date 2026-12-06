type Point2 = { x: number; y: number };
type Size = { width: number; height: number };

export type ImportChoice = "shapes" | "image" | "cancelled";

export type ImportResult = ImportChoice | "empty" | "failed";

export const svgImportPrompt = shallowRef<{
  count: number;
  answer: (choice: ImportChoice) => void;
} | null>(null);

const ask = (count: number) =>
  new Promise<ImportChoice>((resolve) => {
    svgImportPrompt.value = {
      count,
      answer: (choice) => {
        svgImportPrompt.value = null;
        resolve(choice);
      },
    };
  });

export function useSvgImport() {
  const deck = useDeckStore();
  const assets = useAssetsStore();
  const atelier = useAtelierStore();
  const history = useHistoryStore();

  async function useAsImage(
    text: string,
    name: string,
    at: Point2,
    size: Size,
    replace?: string,
  ): Promise<boolean> {
    const deckId = deck.currentSlides?.deck;
    const root = deck.currentTree?.id;

    if (!deckId || !root) return false;

    const fileName = name.endsWith(".svg") ? name : `${name}.svg`;
    const file = new File([text], fileName, { type: "image/svg+xml" });
    const end = history.begin("Use as image");

    try {
      const stored = (await assets.uploadAssets(deckId, [file])).get(file);

      if (!stored) return false;

      const media = getNodeType("core.media");
      const id = deck.createNode(media?.label ?? "Media", "core.media", {
        parentId: root,
        position: at,
        seed: true,
      });

      if (!id) return false;

      await media?.asset?.apply(id, stored);

      const placed = deck.getComponent(id, "core.transform");

      if (placed && size.width > 0 && size.height > 0)
        deck.updateComponent(
          withData(placed, {
            position: { ...placed.data.position, ...at },
            size,
          }),
        );

      const old = replace && deck.getNodeAsTree(replace);

      if (old) deck.deleteNodes([old]);

      deck.selectNodes([id]);

      return true;
    } finally {
      end();
    }
  }

  async function importSvg(
    text: string,
    name: string,
    at: Point2 | "centre",
    opts: { parentId?: string; emptyAsImage?: boolean } = {},
  ): Promise<ImportResult> {
    const doc = parseSvg(text);

    if (!doc) return "failed";

    const plan = svgToPlan(doc, name);
    const spot =
      at === "centre"
        ? {
            x: Math.round((atelier.canvasSize.width - plan.size.width) / 2),
            y: Math.round((atelier.canvasSize.height - plan.size.height) / 2),
          }
        : {
            x: Math.round(at.x - plan.size.width / 2),
            y: Math.round(at.y - plan.size.height / 2),
          };
    const asImage = async () =>
      (await useAsImage(text, name, spot, plan.size)) ? "image" : "cancelled";

    if (!plan.converted) return opts.emptyAsImage ? asImage() : "empty";

    if (plan.converted > IMPORT_PROMPT_AT) {
      const choice = await ask(plan.converted);

      if (choice === "cancelled") return choice;
      if (choice === "image") return asImage();
    }

    const id = deck.importPlan(plan, spot, opts.parentId);

    if (!id) return "failed";

    const summary = importSummary(plan);

    if (Object.keys(plan.skipped).length)
      atelier.showNotice(summary, {
        label: "Use as image",
        run: () => void useAsImage(text, name, spot, plan.size, id),
      });
    else atelier.showNotice(summary);

    return "shapes";
  }

  return { importSvg, useAsImage };
}
