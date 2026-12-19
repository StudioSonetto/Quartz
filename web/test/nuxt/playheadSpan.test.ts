import { describe, it, expect, afterEach } from "vitest";

describe("a slide that never ends", () => {
  afterEach(() => {
    usePlayhead().reset();
  });

  it("can be joined past its last key", () => {
    const { time, setLength, seek, play, reset } = usePlayhead();

    reset();
    setLength(8000, true, true);
    seek(60000);

    expect(time.value).toBe(60000);

    play();

    expect(time.value).toBe(60000);
  });

  it("pauses past the end where it is, but keys at the end", () => {
    const { time, playing, setLength, keyTime, reset } = usePlayhead();
    const { shownTime } = usePlayheadDisplay(() => []);

    reset();
    setLength(2000, true, true);
    playing.value = true;
    time.value = 60000;
    usePlayhead().pause();

    expect(time.value).toBe(60000);
    expect(shownTime.value).toBe(2000);
    expect(keyTime()).toBe(2000);
  });
});
