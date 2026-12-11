import { describe, expect, it } from "vitest";

import {
  generateSeatLayout,
  LARGE_SCREEN_LAYOUT,
  rowLabelFor,
  SMALL_SCREEN_LAYOUT,
  type GeneratedLayout,
} from "./layout.js";

function occupiedColumns(layout: GeneratedLayout): Set<number> {
  return new Set(layout.seats.map((seat) => seat.gridCol));
}

function wheelchairSeats(layout: GeneratedLayout) {
  return layout.seats
    .filter((seat) => seat.type === "wheelchair")
    .map((seat) => `${seat.rowLabel}${seat.seatNumber}`)
    .sort();
}

describe("rowLabelFor", () => {
  it("counts A through P, then AA", () => {
    expect(rowLabelFor(0)).toBe("A");
    expect(rowLabelFor(15)).toBe("P");
    expect(rowLabelFor(25)).toBe("Z");
    expect(rowLabelFor(26)).toBe("AA");
  });
});

describe("large screen layout", () => {
  const layout = generateSeatLayout(LARGE_SCREEN_LAYOUT);

  it("has 16 rows, 24 grid columns, and 352 seats", () => {
    expect(layout.rows).toBe(16);
    expect(layout.cols).toBe(24);
    expect(layout.seats).toHaveLength(352);
  });

  it("uses unique labels and unique grid positions", () => {
    const labels = layout.seats.map((seat) => `${seat.rowLabel}:${seat.seatNumber}`);
    expect(new Set(labels).size).toBe(labels.length);

    const positions = layout.seats.map((seat) => `${seat.gridRow}:${seat.gridCol}`);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("leaves grid columns 4 and 19 empty for the two aisles", () => {
    const columns = occupiedColumns(layout);
    expect(columns.has(4)).toBe(false);
    expect(columns.has(19)).toBe(false);
    expect(columns.size).toBe(22);
  });

  it("has 6 wheelchair spaces in row A beside the aisles", () => {
    expect(wheelchairSeats(layout)).toEqual(["A17", "A18", "A19", "A3", "A4", "A5"]);
    expect(layout.seats.filter((seat) => seat.type === "wheelchair")).toHaveLength(6);
    expect(
      layout.seats.filter((seat) => seat.type === "wheelchair").every((seat) => seat.rowLabel === "A"),
    ).toBe(true);
  });
});

describe("small screen layout", () => {
  const layout = generateSeatLayout(SMALL_SCREEN_LAYOUT);

  it("has 10 rows, 15 grid columns, and 140 seats", () => {
    expect(layout.rows).toBe(10);
    expect(layout.cols).toBe(15);
    expect(layout.seats).toHaveLength(140);
  });

  it("uses unique labels and unique grid positions", () => {
    const labels = layout.seats.map((seat) => `${seat.rowLabel}:${seat.seatNumber}`);
    expect(new Set(labels).size).toBe(labels.length);

    const positions = layout.seats.map((seat) => `${seat.gridRow}:${seat.gridCol}`);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("leaves grid column 7 empty for the centre aisle", () => {
    const columns = occupiedColumns(layout);
    expect(columns.has(7)).toBe(false);
    expect(columns.size).toBe(14);
  });

  it("has 2 wheelchair spaces beside the centre aisle in row A", () => {
    expect(wheelchairSeats(layout)).toEqual(["A7", "A8"]);
    expect(layout.seats.filter((seat) => seat.type === "wheelchair")).toHaveLength(2);
  });
});
