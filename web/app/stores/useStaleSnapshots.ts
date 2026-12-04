// Slides whose thumbnail is behind the slide; only a shown slide can be captured.
export const useStaleSnapshots = defineStore("stale-snapshots", () => {
  const slides = reactive(new Set<string>());

  return { slides };
});
