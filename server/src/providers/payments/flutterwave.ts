// Copied from rota: server/src/providers/payments/flutterwave.ts (9eb0544). Changes: Matinee tx_ref is the order UUID; Rota txRef prefix parsing removed and error codes added.
import { timingSafeEqual } from "node:crypto";

import { HttpError } from "../../lib/errors.js";
import type {
  CheckoutInput,
  CheckoutResult,
  IgnoredWebhookSummary,
  ParsedWebhook,
  PaymentProvider,
  RefundResult,
  VerifiedTransaction,
} from "./types.js";

export interface FlutterwaveConfig {
  secretKey: string;
  secretHash: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface FlutterwavePaymentResponse {
  status?: string;
  message?: string;
  data?: { link?: string };
}

interface FlutterwaveVerifyResponse {
  status?: string;
  message?: string;
  data?: {
    id?: number | string;
    tx_ref?: string;
    status?: string;
    amount?: number | string;
    currency?: string;
  };
}

interface FlutterwaveRefundResponse {
  status?: string;
  message?: string;
  data?: {
    id?: number | string;
    flw_ref?: string;
    status?: string;
    amount_refunded?: number | string;
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const SAFE_EVENT_NAME = /^[A-Za-z._]+$/;
const MAX_SAFE_EVENT_NAME_LENGTH = 64;
const MAX_LOGGED_KEYS = 50;
const MAX_DEDUPE_STATUS_LENGTH = 64;
const LETTERS_ONLY = /^[A-Za-z]+$/;
const TX_REF_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function safeEventName(value: unknown): string | undefined {
  const name = nonEmptyString(value);
  if (name === undefined || name.length > MAX_SAFE_EVENT_NAME_LENGTH) return undefined;
  return SAFE_EVENT_NAME.test(name) ? name : undefined;
}

function fieldNames(value: unknown): string[] {
  if (!isObject(value)) return [];
  return Object.keys(value).sort().slice(0, MAX_LOGGED_KEYS);
}

function dedupeStatus(value: unknown): string {
  if (typeof value !== "string") return "unknown";
  if (value.length === 0 || value.length > MAX_DEDUPE_STATUS_LENGTH) return "unknown";
  return LETTERS_ONLY.test(value) ? value : "unknown";
}

function positiveIntegerId(value: unknown): string | undefined {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value) || BigInt(value) <= 0n) {
    return undefined;
  }
  return value;
}

function isOrderTxRef(value: string): boolean {
  return TX_REF_UUID.test(value);
}

function isLegacyChargeEventName(value: string): boolean {
  const normalized = value.toUpperCase();
  return normalized.startsWith("CARD_TRANSACTION") || normalized.endsWith("_TRANSACTION");
}

export function parseFlutterwaveWebhook(payload: unknown): ParsedWebhook | undefined {
  const record = isObject(payload) ? payload : undefined;
  if (record === undefined) return undefined;

  const data = isObject(record.data) ? record.data : undefined;
  const modernEvent = nonEmptyString(record.event);
  if (modernEvent === "charge.completed" && data !== undefined) {
    const providerTxId = positiveIntegerId(data.id);
    const txRef = nonEmptyString(data.tx_ref);
    if (providerTxId !== undefined && txRef !== undefined && isOrderTxRef(txRef)) {
      return {
        providerTxId,
        txRef,
        eventName: modernEvent,
        dedupeStatus: dedupeStatus(data.status),
      };
    }
  }

  const legacyEvent = nonEmptyString(record["event.type"]);
  if (legacyEvent !== undefined && isLegacyChargeEventName(legacyEvent)) {
    const providerTxId = positiveIntegerId(record.id);
    const txRef = nonEmptyString(record.txRef);
    if (providerTxId !== undefined && txRef !== undefined && isOrderTxRef(txRef)) {
      return {
        providerTxId,
        txRef,
        eventName: legacyEvent,
        dedupeStatus: dedupeStatus(record.status),
      };
    }
  }

  return undefined;
}

export function describeFlutterwaveWebhook(payload: unknown): IgnoredWebhookSummary {
  const record = isObject(payload) ? payload : undefined;
  const eventName = safeEventName(record?.event) ?? safeEventName(record?.["event.type"]);
  return {
    topLevelKeys: fieldNames(record),
    dataKeys: fieldNames(record?.data),
    ...(eventName !== undefined ? { eventName } : {}),
  };
}

export function centsToMajorString(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("amount cents must be a non-negative safe integer");
  }
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

export function majorToCents(amount: number | string): number {
  const raw = typeof amount === "number" ? String(amount) : amount.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    throw new Error("invalid major amount");
  }
  const [wholePart, fractionPart = ""] = raw.split(".");
  const whole = Number.parseInt(wholePart, 10);
  const fraction = Number.parseInt(fractionPart.padEnd(2, "0").slice(0, 2), 10);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(fraction)) {
    throw new Error("invalid major amount");
  }
  const cents = whole * 100 + fraction;
  if (!Number.isSafeInteger(cents)) {
    throw new Error("invalid major amount");
  }
  return cents;
}

export function verifyFlutterwaveHash(
  secretHash: string,
  receivedHash: string | undefined,
): boolean {
  if (typeof receivedHash !== "string" || receivedHash.length === 0) {
    return false;
  }
  const expected = Buffer.from(secretHash, "utf8");
  const received = Buffer.from(receivedHash, "utf8");
  if (expected.length !== received.length) {
    return false;
  }
  return timingSafeEqual(expected, received);
}

async function fetchJson<T>(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  acceptErrorBody = false,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let body: unknown;
    try {
      body = text.length === 0 ? undefined : JSON.parse(text);
    } catch {
      throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
    }
    if (!response.ok && !acceptErrorBody) {
      throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
    }
    return body as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
  }
}

function safeText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.replace(/[\r\n\t]/g, " ").trim();
  if (normalized.length === 0 || normalized.length > 200) return undefined;
  return normalized;
}

function toRefundResult(response: FlutterwaveRefundResponse): RefundResult {
  const data = isObject(response?.data) ? response.data : undefined;
  const providerRef =
    positiveIntegerId(data?.id) ??
    positiveIntegerId(response?.data) ??
    safeText(data?.flw_ref) ??
    "unknown";
  return {
    providerRef,
    status: (safeText(response?.status) ?? "unknown").toLowerCase(),
    ...(safeText(response?.message) !== undefined
      ? { message: safeText(response?.message) }
      : {}),
  };
}

function toVerifiedTransaction(
  response: FlutterwaveVerifyResponse,
  fallbackId: string,
): VerifiedTransaction {
  const data = response?.data;
  if (!isObject(data)) {
    throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
  }
  const txRef = data.tx_ref;
  const status = data.status;
  const amount = data.amount;
  const currency = data.currency;
  if (
    typeof txRef !== "string" ||
    typeof status !== "string" ||
    (typeof amount !== "number" && typeof amount !== "string") ||
    typeof currency !== "string"
  ) {
    throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
  }
  let amountCents: number;
  try {
    amountCents = majorToCents(amount);
  } catch {
    throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
  }
  return {
    providerTxId: String(data.id ?? fallbackId),
    txRef,
    status,
    amountCents,
    currency: currency.toUpperCase(),
  };
}

export function createFlutterwaveProvider(config: FlutterwaveConfig): PaymentProvider {
  const baseUrl = config.baseUrl ?? "https://api.flutterwave.com/v3";
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? 10_000;

  return {
    async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
      const body = {
        tx_ref: input.txRef,
        amount: centsToMajorString(input.amountCents),
        currency: input.currency,
        redirect_url: input.redirectUrl,
        customer: { email: input.customerEmail },
        customizations: { title: input.title },
        meta: input.meta,
      };
      const response = await fetchJson<FlutterwavePaymentResponse>(
        `${baseUrl}/payments`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
        fetchImpl,
        timeoutMs,
      );
      const link = response?.data?.link;
      if (typeof link !== "string" || link.length === 0) {
        throw new HttpError(503, "Payment provider unavailable", "PAYMENT_PROVIDER_UNAVAILABLE");
      }
      return { checkoutUrl: link };
    },

    async verifyTransaction(providerTxId: string): Promise<VerifiedTransaction> {
      const encoded = encodeURIComponent(providerTxId);
      const response = await fetchJson<FlutterwaveVerifyResponse>(
        `${baseUrl}/transactions/${encoded}/verify`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${config.secretKey}` },
        },
        fetchImpl,
        timeoutMs,
      );
      return toVerifiedTransaction(response, providerTxId);
    },

    async verifyByReference(txRef: string): Promise<VerifiedTransaction> {
      const encoded = encodeURIComponent(txRef);
      const response = await fetchJson<FlutterwaveVerifyResponse>(
        `${baseUrl}/transactions/verify_by_reference?tx_ref=${encoded}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${config.secretKey}` },
        },
        fetchImpl,
        timeoutMs,
      );
      return toVerifiedTransaction(response, txRef);
    },

    async refundTransaction(input) {
      const encoded = encodeURIComponent(input.providerTxId);
      const response = await fetchJson<FlutterwaveRefundResponse>(
        `${baseUrl}/transactions/${encoded}/refund`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: centsToMajorString(input.amountCents),
            comments: input.reason,
          }),
        },
        fetchImpl,
        timeoutMs,
        true,
      );
      return toRefundResult(response);
    },

    verifyWebhookAuth(headers: Record<string, string | string[] | undefined>): boolean {
      const raw = headers["verif-hash"];
      const received = Array.isArray(raw) ? raw[0] : raw;
      return verifyFlutterwaveHash(config.secretHash, received);
    },

    parseWebhook(payload): ParsedWebhook | undefined {
      return parseFlutterwaveWebhook(payload);
    },

    describeIgnoredWebhook(payload): IgnoredWebhookSummary {
      return describeFlutterwaveWebhook(payload);
    },
  };
}
