// Copied from rota: server/src/providers/payments/types.ts (9eb0544). Changes: removed Rota-only comments and kept shared payment types.
export interface CheckoutInput {
  txRef: string;
  amountCents: number;
  currency: string;
  redirectUrl: string;
  customerEmail: string;
  title: string;
  meta: Record<string, string>;
}

export interface CheckoutResult {
  checkoutUrl: string;
}

export interface VerifiedTransaction {
  providerTxId: string;
  txRef: string;
  status: string;
  amountCents: number;
  currency: string;
}

export interface RefundInput {
  providerTxId: string;
  amountCents: number;
  currency: string;
  reason: string;
}

export interface RefundResult {
  providerRef: string;
  status: string;
  message?: string;
}

export interface ParsedWebhook {
  providerTxId: string;
  txRef: string;
  eventName: string;
  dedupeStatus: string;
}

export interface IgnoredWebhookSummary {
  topLevelKeys: readonly string[];
  dataKeys: readonly string[];
  eventName?: string;
}

export interface PaymentProvider {
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  verifyTransaction(providerTxId: string): Promise<VerifiedTransaction>;
  verifyByReference(txRef: string): Promise<VerifiedTransaction>;
  refundTransaction(input: RefundInput): Promise<RefundResult>;
  verifyWebhookAuth(headers: Record<string, string | string[] | undefined>): boolean;
  parseWebhook(payload: unknown): ParsedWebhook | undefined;
  describeIgnoredWebhook(payload: unknown): IgnoredWebhookSummary;
}
