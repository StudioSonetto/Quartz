const next: Command = {
  id: "core.slide.next",
  keys: ["arrowright"],
  fallback: true,
  title: "Next Slide",
  category: "Slide",
  icon: "i-carbon-chevron-right",
  when: (ctx) => ctx.deck.currentSlidesIndex < ctx.deck.slides.length - 1,
  undoable: false,
  run: (ctx) => ctx.deck.nextSlides(),
};

const prev: Command = {
  id: "core.slide.prev",
  keys: ["arrowleft"],
  fallback: true,
  title: "Previous Slide",
  category: "Slide",
  icon: "i-carbon-chevron-left",
  when: (ctx) => ctx.deck.currentSlidesIndex > 0,
  undoable: false,
  run: (ctx) => ctx.deck.prevSlides(),
};

const add: Command = {
  id: "core.slide.add",
  keys: ["mod+m"],
  title: "Add Slide",
  category: "Slide",
  icon: "i-carbon-add",
  when: (ctx) => !!ctx.deckId,
  run: async (ctx) => {
    if (!ctx.deckId) return;

    await ctx.deck.insertNewSlides(ctx.deckId);
  },
};

const duplicate: Command = {
  id: "core.slide.duplicate",
  keys: ["mod+d"],
  fallback: true,
  title: "Duplicate Slide",
  category: "Slide",
  icon: "i-carbon-replicate",
  when: (ctx) => !!ctx.deck.currentTree?.id,
  undoable: false,
  run: (ctx) => useClipboardStore().duplicateSlide(ctx.deck.currentTree.slides),
};

export default [next, prev, add, duplicate];
