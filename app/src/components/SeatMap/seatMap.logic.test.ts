import { describe, expect, it } from "vitest";

import { buildSeatGrid, makeLargeSeatFixture, nextSelection, seatLabel } from "./seatMap.logic";

describe("seatMap.logic", () => {
  it("builds a 352-seat large screen fixture with 6 wheelchair seats", () => {
    const seats = makeLargeSeatFixture();
    expect(seats).toHaveLength(352);
    expect(seats.filter((s) => s.type === "wheelchair")).toHaveLength(6);
    expect(seats.every((s) => s.rowLabel === "A" ? s.type === (s.seatNumber <= 6 ? "wheelchair" : "standard") : s.type === "standard")).toBe(true);
  });

  it("buildSeatGrid yields rows, cols, aisle detection, and seat placement", () => {
    const seats = makeLargeSeatFixture();
    const grid = buildSeatGrid(seats);
    expect(grid.rows).toHaveLength(16);
    expect(grid.rows[0]).toBe("A");
    expect(grid.rows[15]).toBe("P");
    expect(grid.cols).toBe(24);
    expect(grid.aisleAfterCols).toEqual([3, 18]);
    // row A seat 1 is at col 0
    expect(grid.cellsByRow["A"][0]?.id).toBe("A-1");
    // aisle columns are empty
    expect(grid.cellsByRow["A"][4]).toBeNull();
    expect(grid.cellsByRow["A"][19]).toBeNull();
    // last real seat in row A is seat 22 at col 23
    expect(grid.cellsByRow["A"][23]?.id).toBe("A-22");
  });

  it("seatLabel includes row, seat, wheelchair, and state", () => {
    const seat = { id: "F-7", rowLabel: "F", seatNumber: 7, gridRow: 5, gridCol: 8, type: "wheelchair" as const };
    expect(seatLabel(seat, "available")).toBe("Row F, seat 7, wheelchair space, available");
    expect(seatLabel({ ...seat, type: "standard" }, "sold")).toBe("Row F, seat 7, sold");
    expect(seatLabel({ ...seat, type: "standard" }, "heldByMe")).toBe("Row F, seat 7, selected");
  });

  it("nextSelection toggles, adds, and respects max", () => {
    expect(nextSelection([], "A-1", 8)).toEqual(["A-1"]);
    expect(nextSelection(["A-1"], "A-1", 8)).toEqual([]);
    expect(nextSelection(["A-1", "A-2"], "A-3", 2)).toEqual(["A-1", "A-2"]);
    expect(nextSelection(["A-1", "A-2"], "A-3", 8)).toEqual(["A-1", "A-2", "A-3"]);
  });
});
