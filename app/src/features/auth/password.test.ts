import { describe, expect, it } from "vitest";

import {
  isPasswordLengthValid,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  passwordHint,
  passwordTooShortError,
} from "./password";

describe("password rule shared by validation and copy", () => {
  it("matches the server schema minimum in server/src/modules/auth/schema.ts", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10);
    expect(MAX_PASSWORD_LENGTH).toBe(128);
  });

  it("derives both the hint and field error from the same minimum", () => {
    expect(passwordHint).toBe(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    expect(passwordTooShortError).toBe(passwordHint);
    expect(passwordHint).toBe("Use at least 10 characters.");
  });

  it("validates against the same minimum", () => {
    expect(isPasswordLengthValid("a".repeat(MIN_PASSWORD_LENGTH - 1))).toBe(false);
    expect(isPasswordLengthValid("a".repeat(MIN_PASSWORD_LENGTH))).toBe(true);
    expect(isPasswordLengthValid("a".repeat(MAX_PASSWORD_LENGTH))).toBe(true);
    expect(isPasswordLengthValid("a".repeat(MAX_PASSWORD_LENGTH + 1))).toBe(false);
  });
});
