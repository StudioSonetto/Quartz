import { afterEach, describe, expect, it } from "vitest";

const fade = {
  tracks: [
    {
      type: "core.transform",
      path: ["opacity"],
      keys: [
        { t: 0, value: 0 },
        { t: 400, value: 1 },
      ],
    },
  ],
};

const sample = () =>
  usePlayhead().sampleAt(fade, "core.transform", { opacity: 1 });

describe("resting at Default", () => {
  afterEach(() => {
    const { restByDefault, setLength, reset } = usePlayhead();

    restByDefault(false);
    setLength(0, false);
    reset();
  });

  it("shows stored data at rest and the first frame once seeked to 0", () => {
    const { restByDefault, setLength, seek } = usePlayhead();

    restByDefault(true);
    setLength(400, true);
    expect(sample()).toEqual({ opacity: 1 });

    seek(0);
    expect(sample()).toEqual({ opacity: 0 });
  });

  it("resets to the first frame where Default isn't turned on", () => {
    const { setLength, reset, resting } = usePlayhead();

    setLength(400, true);
    reset();

    expect(resting.value).toBe(false);
    expect(sample()).toEqual({ opacity: 0 });
  });

  it("stays on when one editor opens before the last one closes", () => {
    const { restByDefault, reset, resting } = usePlayhead();

    restByDefault(true);
    restByDefault(true);
    restByDefault(false);
    reset();

    expect(resting.value).toBe(true);
  });

  it("goes back to rest when the last animation is removed", () => {
    const { restByDefault, setLength, seek, resting, time } = usePlayhead();

    restByDefault(true);
    setLength(400, true);
    seek(200);
    setLength(0, false);

    expect(resting.value).toBe(true);
    expect(time.value).toBe(0);
  });
});
