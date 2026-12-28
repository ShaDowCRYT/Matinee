import { describe, expect, it } from "vitest";

import { nextSelection } from "../../components/SeatMap/seatMap.logic";

describe("optimistic selection behavior", () => {
  it("adds a seat when under limit", () => {
    expect(nextSelection([], "s1", 8)).toEqual(["s1"]);
  });
  it("removes a seat when already selected", () => {
    expect(nextSelection(["s1", "s2"], "s1", 8)).toEqual(["s2"]);
  });
  it("does not add when at max (rollback case)", () => {
    const prev = ["1","2","3","4","5","6","7","8"];
    expect(nextSelection(prev, "9", 8)).toBe(prev);
  });
});
