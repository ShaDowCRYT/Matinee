import { describe, expect, it } from "vitest";

import { TMDB_NOTICE } from "./content";

describe("about content", () => {
  it("uses the current required TMDB notice word for word", () => {
    expect(TMDB_NOTICE).toBe(
      "This product uses the TMDB API but is not endorsed or certified by TMDB.",
    );
  });
});
