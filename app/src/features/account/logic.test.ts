import { describe, expect, it } from "vitest";

import { accountFooterLabel, emailInitials, OMITTED_ACCOUNT_ROWS } from "./logic";

describe("account logic", () => {
  it("builds initials from the email local part", () => {
    expect(emailInitials("ada@example.com")).toBe("AD");
    expect(emailInitials("ada.okafor@example.com")).toBe("AO");
    expect(emailInitials("a@example.com")).toBe("A");
    expect(emailInitials("  @example.com")).toBe("?");
  });

  it("formats the footer with the app version and TMDB credit", () => {
    expect(accountFooterLabel("1.0.0")).toBe("Matinee 1.0.0 · Film data from TMDB");
  });

  it("records the omitted unsupported rows", () => {
    expect(OMITTED_ACCOUNT_ROWS).toEqual(["Payment history", "Region", "Help and terms"]);
  });
});
