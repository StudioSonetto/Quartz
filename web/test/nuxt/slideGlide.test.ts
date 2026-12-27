import { beforeEach, expect, it, vi } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { initModules } from "~/modules";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));

const discord = vi.hoisted(() => ({ on: false }));

mockNuxtImport("inDiscordActivity", () => () => discord.on);

const at = (x: number, bind?: string) => ({
  position: { x, y: 0, z: 0 },
  ...(bind && { [BIND_KEY]: { "position.x": bind } }),
});

beforeEach(() => {
  setActivePinia(createPinia());
  initModules();
  useSlideGlide().end();

  const deck = useDeckStore();

  deck.slides = [{ id: "s" }] as any;
  deck.currentSlideId = "s";
  deck.trees.set(
    "s",
    buildTree([
      { id: "root", path: ROOT_PATH, type: "core.group", slides: "s" },
      { id: "a", path: "root.a", type: "core.shape", slides: "s" },
    ] as any),
  );
  deck.components.set("s", [
    { node: "a", type: "core.transform", data: at(10) },
  ] as any);
});

it("starts from the old look, keeps new binds, and restarts from the screen", () => {
  const { hold, glide, end } = useSlideGlide();
  const deck = useDeckStore();
  const holdA = (to: string) =>
    hold(new Map([["a", to]]), deck.currentTree!, deck.currentComponents!);
  const next = at(50, "{{ gap }}");

  holdA("b");

  const shown = glide("b", "core.transform", next);

  expect(shown.position.x).toBe(10);
  expect(shown[BIND_KEY]).toEqual(next[BIND_KEY]);
  expect(glide("other", "core.transform", next)).toBe(next);

  // A look that stays put must not redraw every frame.
  const same = at(10);

  expect(glide("b", "core.transform", same)).toBe(same);

  // Mid-glide, `a` itself is still showing 90.
  deck.components.set("s", [
    { node: "z", type: "core.transform", data: at(90) },
    { node: "a", type: "core.transform", data: at(10) },
  ] as any);
  const { a, z } = { a: deck.currentTree!.children[0]!, z: { id: "z" } };

  hold(new Map([["z", "a"]]), { ...a, ...z }, deck.currentComponents!);
  holdA("c");

  expect(glide("c", "core.transform", next).position.x).toBe(90);

  end();

  expect(glide("c", "core.transform", next)).toBe(next);
});

it("lets a carried video play on when the slide's clock restarts", async () => {
  const deck = useDeckStore();
  const { time, playing, reset } = usePlayhead();
  const video: any = Object.assign(new EventTarget(), {
    currentTime: 2,
    duration: 9,
    paused: true,
    ended: false,
    readyState: 4,
    play: () => ((video.paused = false), Promise.resolve()),
    pause: () => (video.paused = true),
  });
  const node = ref("a");
  let shown = true;
  const start = (at: number) => {
    playing.value = true;
    time.value = at;
  };

  start(2000);

  const stop = useMediaClock(video, {
    timing: () => ({ start: 0, duration: 9000, loop: false }) as MediaTiming,
    audible: () => false,
    node: () => node.value,
    shown: () => shown,
  });

  const carry = () =>
    useSlideGlide().hold(
      new Map([["a", "b"]]),
      deck.currentTree!,
      deck.currentComponents!,
    );

  await nextTick();
  carry();
  reset();
  await nextTick();
  node.value = "b";
  await nextTick();
  useSlideGlide().end();
  start(100);
  await nextTick();

  expect([video.paused, video.currentTime]).toEqual([false, 2]);

  // Its slide was left and is shown again.
  shown = false;
  start(200);
  await nextTick();
  shown = true;
  start(300);
  await nextTick();

  expect(video.currentTime).toBe(0.3);

  carry();
  await nextTick();
  useSlideGlide().end();
  video.currentTime = 5;
  await nextTick();

  expect(video.currentTime).toBe(5);

  followClock();
  await nextTick();

  expect(video.currentTime).toBe(0.3);

  stop();
  reset();
});

it("keeps videos on the shared clock in Discord", () => {
  const deck = useDeckStore();

  discord.on = true;
  useSlideGlide().hold(
    new Map([["a", "b"]]),
    deck.currentTree!,
    deck.currentComponents!,
  );

  expect(useSlideGlide().carries("b")).toBe(false);

  discord.on = false;
});

it("skips a shared node's Enter when the slide before showed it", () => {
  const deck = useDeckStore();
  const enter = { overrides: { "core.transform": at(90) } };

  deck.slides = ["s", "t"].map((id) => ({ id })) as any;

  for (const s of ["s", "t"]) {
    const id = `${s}-logo`;

    deck.trees.set(
      s,
      buildTree([
        { id: `${s}-root`, path: ROOT_PATH, type: "core.group", slides: s },
        {
          id,
          path: `root.${id.replace("-", "_")}`,
          type: "core.shape",
          slides: s,
          reference: "logo",
        },
      ] as any),
    );
    deck.components.set(s, [
      {
        node: id,
        type: "core.base",
        data: { shared: "front", states: { enter } },
      },
      { node: id, type: "core.transform", data: at(10) },
      {
        node: id,
        type: "core.animation",
        data: {
          tracks: [],
          stateKeys: writeMoves({
            enter: { delay: 0, length: 400 },
            start: BASE_STATE,
            moves: [],
          }),
        },
      },
    ] as any);
  }

  const x = () => {
    const logo = deck.currentTree!.children[0]!;

    return useNodeComponents().renderData(logo, "core.transform").position.x;
  };

  deck.slideTransitions = true;
  deck.currentSlideId = "t";
  expect(x()).toBe(90);

  deck.currentSlideId = "s";
  deck.goToSlide(1);
  expect(x()).toBe(10);
});
