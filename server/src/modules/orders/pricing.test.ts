import { describe, expect, it } from "vitest";

import { calculateOrderPricing } from "./pricing.js";

const settings = { serviceFeePercent: 8, serviceFeeMinCents: 50 };

describe("calculateOrderPricing", () => {
  it("uses the minimum fee for 1 seat of 600 cents", () => {
    expect(calculateOrderPricing([600], settings)).toEqual({
      subtotalCents: 600,
      serviceFeeCents: 50,
      totalCents: 650,
    });
  });

  it("prices 8 seats of 1200 cents", () => {
    expect(calculateOrderPricing([1200, 1200, 1200, 1200, 1200, 1200, 1200, 1200], settings)).toEqual({
      subtotalCents: 9600,
      serviceFeeCents: 768,
      totalCents: 10368,
    });
  });

  it("uses the minimum at subtotal 625 and percentage at subtotal 700", () => {
    expect(calculateOrderPricing([625], settings)).toEqual({
      subtotalCents: 625,
      serviceFeeCents: 50,
      totalCents: 675,
    });
    expect(calculateOrderPricing([700], settings)).toEqual({
      subtotalCents: 700,
      serviceFeeCents: 56,
      totalCents: 756,
    });
  });

  it("handles a large subtotal as integers", () => {
    expect(calculateOrderPricing([250000, 250000, 250000, 250000], settings)).toEqual({
      subtotalCents: 1000000,
      serviceFeeCents: 80000,
      totalCents: 1080000,
    });
  });

  it("rounds down when subtotal*percent has a fraction (1234 cents)", () => {
    expect(calculateOrderPricing([1234], settings)).toEqual({
      subtotalCents: 1234,
      serviceFeeCents: 98,
      totalCents: 1332,
    });
  });
});
