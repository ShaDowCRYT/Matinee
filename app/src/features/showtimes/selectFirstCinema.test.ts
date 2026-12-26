import { describe, expect, it } from "vitest";

import type { ShowtimeDateGroup } from "../../api/types";
import { selectFirstCinemaForDate } from "./selectFirstCinema";

const dates: ShowtimeDateGroup[] = [
  {
    date: "2026-12-18",
    cinemas: [
      {
        cinema: { id: "c1", name: "Marigold Screenhouse", area: "Lekki" },
        showtimes: [
          {
            id: "s1",
            startsAt: "2026-12-18T10:00:00.000Z",
            screen: "Screen 1",
            priceCents: 600,
            currency: "USD",
            status: "scheduled",
          },
        ],
      },
      {
        cinema: { id: "c2", name: "Cobalt Cinema Hall", area: "Ikeja" },
        showtimes: [],
      },
    ],
  },
  {
    date: "2026-12-19",
    cinemas: [
      {
        cinema: { id: "c3", name: "Palmline Picture House", area: "VI" },
        showtimes: [
          {
            id: "s2",
            startsAt: "2026-12-19T14:00:00.000Z",
            screen: "Screen 2",
            priceCents: 900,
            currency: "USD",
            status: "scheduled",
          },
        ],
      },
    ],
  },
];

describe("selectFirstCinemaForDate", () => {
  it("picks the first cinema for the selected date", () => {
    const result = selectFirstCinemaForDate(dates, "2026-12-19");
    expect(result?.date).toBe("2026-12-19");
    expect(result?.cinemaGroup.cinema.id).toBe("c3");
    expect(result?.cinemaGroup.showtimes).toHaveLength(1);
  });

  it("falls back to the first date when selectedDate is missing or not found", () => {
    expect(selectFirstCinemaForDate(dates, null)?.cinemaGroup.cinema.id).toBe("c1");
    expect(selectFirstCinemaForDate(dates, "2026-12-25")?.cinemaGroup.cinema.id).toBe("c1");
  });

  it("returns null for empty dates or dates with no cinemas", () => {
    expect(selectFirstCinemaForDate([], null)).toBeNull();
    expect(selectFirstCinemaForDate([{ date: "2026-12-18", cinemas: [] }], "2026-12-18")).toBeNull();
  });
});
