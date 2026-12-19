import type {
  CheckoutInput,
  CheckoutResult,
  IgnoredWebhookSummary,
  ParsedWebhook,
  PaymentProvider,
  RefundResult,
  VerifiedTransaction,
} from "./types.js";
import { describeFlutterwaveWebhook, parseFlutterwaveWebhook } from "./flutterwave.js";

export interface FakePaymentProviderOptions {
  checkoutUrl?: string;
  checkoutError?: Error;
  verifyError?: Error;
  verifiedTransaction?: VerifiedTransaction;
  refundResult?: RefundResult;
  refundError?: Error;
}

export interface FakePaymentProvider extends PaymentProvider {
  checkoutCalls: CheckoutInput[];
  verifyTransactionCalls: string[];
  verifyByReferenceCalls: string[];
  refundCalls: string[];
  verifiedTransaction?: VerifiedTransaction;
}

export function createFakePaymentProvider(
  options: FakePaymentProviderOptions = {},
): FakePaymentProvider {
  const checkoutCalls: CheckoutInput[] = [];
  const verifyTransactionCalls: string[] = [];
  const verifyByReferenceCalls: string[] = [];
  const refundCalls: string[] = [];

  function verified(input: CheckoutInput | string): VerifiedTransaction {
    if (options.verifiedTransaction !== undefined) {
      return options.verifiedTransaction;
    }
    const txRef = typeof input === "string" ? input : input.txRef;
    return {
      providerTxId: "123456",
      txRef,
      status: "successful",
      amountCents: typeof input === "string" ? 0 : input.amountCents,
      currency: typeof input === "string" ? "USD" : input.currency,
    };
  }

  return {
    checkoutCalls,
    verifyTransactionCalls,
    verifyByReferenceCalls,
    refundCalls,
    verifiedTransaction: options.verifiedTransaction,

    async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
      checkoutCalls.push(input);
      if (options.checkoutError) throw options.checkoutError;
      return { checkoutUrl: options.checkoutUrl ?? "https://checkout.test/matinee" };
    },

    async verifyTransaction(providerTxId: string): Promise<VerifiedTransaction> {
      verifyTransactionCalls.push(providerTxId);
      if (options.verifyError) throw options.verifyError;
      return verified(providerTxId);
    },

    async verifyByReference(txRef: string): Promise<VerifiedTransaction> {
      verifyByReferenceCalls.push(txRef);
      if (options.verifyError) throw options.verifyError;
      return verified(txRef);
    },

    async refundTransaction(input) {
      refundCalls.push(input.providerTxId);
      if (options.refundError) throw options.refundError;
      return options.refundResult ?? { providerRef: "refund-test", status: "success" };
    },

    verifyWebhookAuth(headers: Record<string, string | string[] | undefined>): boolean {
      const raw = headers["verif-hash"];
      return (Array.isArray(raw) ? raw[0] : raw) === "test-hash";
    },

    parseWebhook(payload: unknown): ParsedWebhook | undefined {
      return parseFlutterwaveWebhook(payload);
    },

    describeIgnoredWebhook(payload: unknown): IgnoredWebhookSummary {
      return describeFlutterwaveWebhook(payload);
    },
  };
}
