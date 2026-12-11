import { describe, expect, it } from "vitest";

import {
  addDays,
  formatLagosDate,
  formatLagosTime,
  groupByLagosDate,
  isRealDateString,
  lagosDateRangeUtc,
  lagosLocalToUtc,
} from "./dates.js";

describe("formatLagosDate", () => {
  it("keeps a 23:30 Lagos showtime on the same Lagos day (22:30 UTC)", () => {
    expect(formatLagosDate("2026-12-11T22:30:00.000Z")).toBe("2026-12-11");
  });

  it("crosses to the next Lagos day at midnight (23:30 UTC)", () => {
    expect(formatLagosDate("2026-12-11T23:30:00.000Z")).toBe("2026-12-12");
  });
});

describe("lagosLocalToUtc", () => {
  it("converts 23:30 Lagos to 22:30 UTC the same day", () => {
    expect(lagosLocalToUtc("2026-12-11", 23, 30).toISOString()).toBe("2026-12-11T22:30:00.000Z");
  });

  it("converts midnight Lagos to 23:00 UTC the previous day", () => {
    expect(lagosLocalToUtc("2026-12-11", 0, 0).toISOString()).toBe("2026-12-10T23:00:00.000Z");
  });
});

describe("lagosDateRangeUtc", () => {
  it("ends at the start of the next Lagos day", () => {
    const range = lagosDateRangeUtc("2026-12-11", 1);
    expect(range.start.toISOString()).toBe("2026-12-10T23:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-12-11T23:00:00.000Z");
  });

  it("spans seven Lagos days", () => {
    const range = lagosDateRangeUtc("2026-12-11", 7);
    expect(range.end.toISOString()).toBe("2026-12-17T23:00:00.000Z");
  });
});

describe("addDays and isRealDateString", () => {
  it("rolls over month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("rejects impossible calendar dates", () => {
    expect(isRealDateString("2026-02-28")).toBe(true);
    expect(isRealDateString("2026-02-30")).toBe(false);
    expect(isRealDateString("2026-13-01")).toBe(false);
    expect(isRealDateString("11-12-2026")).toBe(false);
  });
});

describe("formatLagosTime", () => {
  it("shows the Lagos wall-clock time", () => {
    expect(formatLagosTime("2026-12-11T10:00:00.000Z")).toBe("11:00");
    expect(formatLagosTime("2026-12-11T19:45:00.000Z")).toBe("20:45");
  });
});

describe("groupByLagosDate", () => {
  it("splits showtimes across the Lagos day boundary", () => {
    const grouped = groupByLagosDate([
      { id: "late", startsAt: "2026-12-11T22:30:00.000Z" },
      { id: "next", startsAt: "2026-12-11T23:30:00.000Z" },
      { id: "early", startsAt: "2026-12-11T09:00:00.000Z" },
    ]);

    expect(grouped.map((group) => group.date)).toEqual(["2026-12-11", "2026-12-12"]);
    expect(grouped[0]?.items.map((item) => item.id)).toEqual(["late", "early"]);
    expect(grouped[1]?.items.map((item) => item.id)).toEqual(["next"]);
  });
});
