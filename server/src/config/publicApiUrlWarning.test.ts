import { describe, expect, it, vi } from "vitest";

import {
  PUBLIC_API_URL_INCOMPLETE_WARNING,
  warnIfPublicApiUrlIncomplete,
} from "./publicApiUrlWarning.js";

describe("warnIfPublicApiUrlIncomplete", () => {
  it("warns in non-production when PUBLIC_API_URL lacks a port or http(s) scheme, without logging the URL", () => {
    const warn = vi.fn();
    warnIfPublicApiUrlIncomplete("development", "http://192.168.1.5", warn);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(PUBLIC_API_URL_INCOMPLETE_WARNING);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("192.168.1.5");

    const warnNoScheme = vi.fn();
    warnIfPublicApiUrlIncomplete("development", "localhost:3100", warnNoScheme);
    expect(warnNoScheme).toHaveBeenCalledWith(PUBLIC_API_URL_INCOMPLETE_WARNING);
    expect(JSON.stringify(warnNoScheme.mock.calls)).not.toContain("localhost:3100");
  });

  it("does not warn when complete, unset, or in production", () => {
    const warn = vi.fn();
    warnIfPublicApiUrlIncomplete("development", "http://192.168.1.5:3100", warn);
    warnIfPublicApiUrlIncomplete("development", undefined, warn);
    warnIfPublicApiUrlIncomplete("production", "http://192.168.1.5", warn);
    expect(warn).not.toHaveBeenCalled();
  });
});
