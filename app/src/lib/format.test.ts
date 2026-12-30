import { describe, expect, it } from "vitest";

import {
  formatDateChip,
  formatMoney,
  formatRating,
  formatRuntime,
  formatShowtimeDateLabel,
  formatTime,
  lagosDateKey,
} from "./format";

describe("format helpers", () => {
  it("formats money from integer cents without floats", () => {
    expect(formatMoney(900, "USD")).toBe("$9.00");
    expect(formatMoney(1250, "USD")).toBe("$12.50");
    expect(formatMoney(0, "USD")).toBe("$0.00");
    expect(formatMoney(605, "USD")).toBe("$6.05");
  });

  it("formats money with integer maths only for large, small and negative whole-cent values", () => {
    expect(formatMoney(1, "USD")).toBe("$0.01");
    expect(formatMoney(1605, "USD")).toBe("$16.05");
    expect(formatMoney(1999, "USD")).toBe("$19.99");
    expect(formatMoney(100000001, "USD")).toBe("$1000000.01");
    expect(formatMoney(123456789, "USD")).toBe("$1234567.89");
    expect(formatMoney(-5, "USD")).toBe("-$0.05");
    expect(formatMoney(1944, "USD")).toBe("$19.44");
  });

  it("formats showtime date labels relative to an injected clock", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    expect(formatShowtimeDateLabel("2026-12-27T16:30:00.000Z", now)).toBe("Today · 17:30");
    expect(formatShowtimeDateLabel("2026-12-28T16:30:00.000Z", now)).toBe("MON 28 · 17:30");
  });

  it("formats runtime", () => {
    expect(formatRuntime(159)).toBe("2h 39m");
    expect(formatRuntime(120)).toBe("2h");
    expect(formatRuntime(45)).toBe("45m");
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
  });

  it("formats rating to one decimal", () => {
    expect(formatRating(7.44)).toBe("7.4");
    expect(formatRating(8)).toBe("8.0");
    expect(formatRating(7.46)).toBe("7.5");
  });

  it("formats times in Africa/Lagos (22:30 UTC -> 23:30 Lagos)", () => {
    expect(formatTime("2026-12-18T22:30:00.000Z")).toBe("23:30");
    expect(formatTime("2026-12-18T16:30:00.000Z")).toBe("17:30");
  });

  it("handles Africa/Lagos day boundary (23:30 UTC -> next day 00:30)", () => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    expect(lagosDateKey("2026-12-18T23:30:00.000Z")).toBe("2026-12-19");
    expect(formatTime("2026-12-18T23:30:00.000Z")).toBe("00:30");
    expect(formatDateChip("2026-12-18T22:30:00.000Z", now)).toEqual({
      day: "TODAY",
      dateNumber: "18",
      isToday: true,
    });
    expect(formatDateChip("2026-12-18T23:30:00.000Z", now)).toEqual({
      day: "SAT",
      dateNumber: "19",
      isToday: false,
    });
  });

  it("formats YYYY-MM-DD date chips with TODAY and weekday", () => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    expect(formatDateChip("2026-12-18", now)).toEqual({
      day: "TODAY",
      dateNumber: "18",
      isToday: true,
    });
    expect(formatDateChip("2026-12-22", now)).toEqual({
      day: "TUE",
      dateNumber: "22",
      isToday: false,
    });
  });

  it("matches Intl Africa/Lagos output when using the UTC+1 fallback path", () => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    expect(lagosDateKey("2026-12-18T23:30:00.000Z", true)).toBe("2026-12-19");
    expect(formatTime("2026-12-18T22:30:00.000Z", true)).toBe("23:30");
    expect(formatTime("2026-12-18T23:30:00.000Z", true)).toBe("00:30");
    expect(formatDateChip("2026-12-18T22:30:00.000Z", now, true)).toEqual({
      day: "TODAY",
      dateNumber: "18",
      isToday: true,
    });
    expect(formatDateChip("2026-12-18T23:30:00.000Z", now, true)).toEqual({
      day: "SAT",
      dateNumber: "19",
      isToday: false,
    });
  });
});
