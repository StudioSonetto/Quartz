import { afterEach, describe, expect, it } from "vitest";

describe("resting at Default", () => {
  afterEach(() => {
    const { restByDefault, setLength, reset } = usePlayhead();

    restByDefault(false);
    setLength(0, false);
    reset();
  });

  it("stays on when one editor opens before the last one closes", () => {
    const { restByDefault, reset, resting } = usePlayhead();

    restByDefault(true);
    restByDefault(true);
    restByDefault(false);
    reset();

    expect(resting.value).toBe(true);
  });
});
