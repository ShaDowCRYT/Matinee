import { tokens } from "./tokens";
import { describe, expect, it } from "vitest";

import { contrastRatio } from "./contrast";

describe("contrast math", () => {
  it("computes known ratios", () => {
    expect(contrastRatio(tokens.color.dark.bg, tokens.color.light.surface)).toBeGreaterThan(10);
    expect(contrastRatio(tokens.color.light.surface, tokens.color.light.surface)).toBeCloseTo(1, 2);
  });
});
