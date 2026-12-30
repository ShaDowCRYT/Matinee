import { beforeEach, describe, expect, it } from "vitest";

import {
  forgetCheckoutUrl,
  getCheckoutUrl,
  rememberCheckoutUrl,
  useCheckoutUrlStore,
} from "./checkoutUrlStore";

describe("in-memory checkout URL store", () => {
  beforeEach(() => {
    useCheckoutUrlStore.getState().clear();
  });

  it("keeps checkout URLs keyed by order id in memory", () => {
    rememberCheckoutUrl("order-1", "https://checkout.example.test/1");
    rememberCheckoutUrl("order-2", "https://checkout.example.test/2");
    expect(getCheckoutUrl("order-1")).toBe("https://checkout.example.test/1");
    expect(getCheckoutUrl("order-2")).toBe("https://checkout.example.test/2");
    expect(getCheckoutUrl("order-3")).toBeUndefined();
  });

  it("forgets a single order URL and clears all", () => {
    rememberCheckoutUrl("order-1", "https://checkout.example.test/1");
    rememberCheckoutUrl("order-2", "https://checkout.example.test/2");
    forgetCheckoutUrl("order-1");
    expect(getCheckoutUrl("order-1")).toBeUndefined();
    expect(getCheckoutUrl("order-2")).toBe("https://checkout.example.test/2");
    useCheckoutUrlStore.getState().clear();
    expect(getCheckoutUrl("order-2")).toBeUndefined();
  });
});
