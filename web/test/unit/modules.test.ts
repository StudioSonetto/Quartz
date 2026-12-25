import { expect, it } from "vitest";

it("refuses only a rise above what the deck had and may have", () => {
  const fx = "paid.shader";

  expect(overAllowance({ [fx]: 3 }, { [fx]: 3 }, {})).toBe(false);
  expect(overAllowance({ [fx]: 3 }, { [fx]: 2 }, {})).toBe(false);
  expect(overAllowance({ [fx]: 1 }, { [fx]: 2 }, { [fx]: 2 })).toBe(false);
  expect(overAllowance({ [fx]: 2 }, { [fx]: 3 }, { [fx]: 2 })).toBe(true);
  expect(overAllowance({}, { [fx]: 1 }, {})).toBe(true);
  expect(overAllowance({}, { [fx]: 2 }, { paid: 2 })).toBe(false);
  expect(overAllowance({}, { [fx]: 1 }, { [fx]: 0, paid: 2 })).toBe(true);
});

it("lets a removed paid item come back", () => {
  const fx = "paid.shader";

  expect(keptAllowance({ [fx]: 3 }, { [fx]: 2 }, {})).toEqual({ [fx]: 3 });
  expect(keptAllowance({ [fx]: 1 }, {}, { paid: 2 })).toEqual({
    paid: 2,
    [fx]: 2,
  });
  expect(keptAllowance({ [fx]: 2 }, { [fx]: 2 }, {})).toBeUndefined();
});
