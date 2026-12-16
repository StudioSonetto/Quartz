import { describe, expect, it } from "vitest";
import { typographyStyle } from "~/modules/core/components/typography/style";

describe("typographyStyle", () => {
  it("never renders a box opacity", () => {
    const style = typographyStyle({ colour: "#000000", opacity: 0 });

    expect(style).not.toHaveProperty("opacity");
    expect(style.color).toBe("#000000");
  });
});
