import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { createFakePaymentProvider } from "./fake.js";

describe("fake payment provider", () => {
  it("records checkout and verification calls", async () => {
    const txRef = randomUUID();
    const provider = createFakePaymentProvider();
    const checkout = await provider.createCheckout({
      txRef,
      amountCents: 1080,
      currency: "USD",
      redirectUrl: "https://example.com/return",
      customerEmail: "buyer@example.invalid",
      title: "Matinee",
      meta: {},
    });
    const verified = await provider.verifyTransaction("123456");

    expect(checkout.checkoutUrl).toBe("https://checkout.test/matinee");
    expect(provider.checkoutCalls[0]?.txRef).toBe(txRef);
    expect(provider.verifyTransactionCalls).toEqual(["123456"]);
    expect(verified).toMatchObject({ txRef: "123456", amountCents: 0, status: "successful" });
  });

  it("can inject a verification result", async () => {
    const verifiedTransaction = {
      providerTxId: "999",
      txRef: randomUUID(),
      status: "successful",
      amountCents: 500,
      currency: "USD",
    };
    const provider = createFakePaymentProvider({ verifiedTransaction });
    expect(await provider.verifyByReference(verifiedTransaction.txRef)).toEqual(verifiedTransaction);
  });
});
