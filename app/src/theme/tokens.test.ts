import { describe, expect, it } from "vitest";

import { tokens } from "./tokens";
import { contrastRatio, formatRatio } from "./contrast";

describe("tokens", () => {
  it("dark and light have identical keys", () => {
    expect(Object.keys(tokens.color.dark).sort()).toEqual(
      Object.keys(tokens.color.light).sort(),
    );
  });
});

function ratio(fg: string, bg: string) {
  return { value: contrastRatio(fg, bg), text: formatRatio(contrastRatio(fg, bg)) };
}

describe("contrast", () => {
  const themes = ["dark", "light"] as const;

  it("meets required text contrast in both themes", () => {
    const failures: string[] = [];
    for (const name of themes) {
      const c = tokens.color[name];
      const checks: [string, string, string, number][] = [
        ["textPrimary on surface", c.textPrimary, c.surface, 4.5],
        ["textPrimary on bg", c.textPrimary, c.bg, 4.5],
        ["textSecondary on surface", c.textSecondary, c.surface, 4.5],
        ["textSecondary on bg", c.textSecondary, c.bg, 4.5],
        ["statusError on surface", c.statusError, c.surface, 4.5],
        ["statusError on bg", c.statusError, c.bg, 4.5],
        ["statusSuccess on surface", c.statusSuccess, c.surface, 4.5],
        ["statusSuccess on bg", c.statusSuccess, c.bg, 4.5],
        ["statusInfo on surface", c.statusInfo, c.surface, 4.5],
        ["statusInfo on bg", c.statusInfo, c.bg, 4.5],
        ["textOnAccent on accentDefault", c.textOnAccent, c.accentDefault, 4.5],
        ["textAccent on surface", c.textAccent, c.surface, 4.5],
      ];
      for (const [label, fg, bg, min] of checks) {
        const r = ratio(fg, bg);
        if (r.value < min) failures.push(`${name} ${label}: ${r.text} < ${min}`);
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("meets required seat outline contrast in both themes", () => {
    const failures: string[] = [];
    for (const name of themes) {
      const c = tokens.color[name];
      const checks: [string, string, string, number][] = [
        ["seatAvailable vs surface", c.seatAvailable, c.surface, 3],
        ["seatSelectedBorder vs surface", c.seatSelectedBorder, c.surface, 3],
        ["seatHeld vs surface", c.seatHeld, c.surface, 3],
        ["seatWheelchair vs surface", c.seatWheelchair, c.surface, 3],
      ];
      for (const [label, fg, bg, min] of checks) {
        const r = ratio(fg, bg);
        if (r.value < min) failures.push(`${name} ${label}: ${r.text} < ${min}`);
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });
});
