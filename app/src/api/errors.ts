import type { FetchResponse } from "./types";
import { isRecord, parseRetryAfter } from "./responses";

export type ErrorKind = "field" | "toast" | "busy" | "offline" | "fatal";

export type ErrorMapping = {
  copy: string;
  kind: ErrorKind;
};

export type ApiErrorCode =
  | "INVALID_CREDENTIALS"
  | "EMAIL_TAKEN"
  | "RATE_LIMITED"
  | "RATE_LIMIT_UNAVAILABLE"
  | "INVALID_REQUEST"
  | "SEAT_TAKEN"
  | "SEAT_SOLD"
  | "HOLD_LIMIT"
  | "HOLD_EXPIRED"
  | "NOT_ADMITTED"
  | "HOLDS_UNAVAILABLE"
  | "WAITING_ROOM_UNAVAILABLE"
  | "SERVER_BUSY"
  | "SHOWTIME_NOT_FOUND"
  | "SHOWTIME_CANCELLED"
  | "SHOWTIME_CLOSED"
  | "SEAT_NOT_FOUND"
  | "MOVIE_NOT_FOUND"
  | "TMDB_UNAVAILABLE"
  | "ORDER_IN_PROGRESS"
  | "ORDER_NOT_CANCELLABLE"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "IDEMPOTENCY_KEY_REUSED"
  | "PAYMENT_PROVIDER_UNAVAILABLE"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INTERNAL_ERROR"
  | "INVALID_REFRESH_TOKEN"
  | "UNKNOWN_ERROR";

export const errorTable: Record<ApiErrorCode, ErrorMapping> = {
  INVALID_CREDENTIALS: {
    copy: "That email and password don't match. Check them and try again.",
    kind: "field",
  },
  EMAIL_TAKEN: {
    copy: "This email already has an account. Sign in instead.",
    kind: "field",
  },
  RATE_LIMITED: {
    copy: "Too many attempts. Try again in a few minutes.",
    kind: "busy",
  },
  RATE_LIMIT_UNAVAILABLE: {
    copy: "We can't check sign-ins right now. Try again soon.",
    kind: "busy",
  },
  INVALID_REQUEST: {
    copy: "Check your details and try again.",
    kind: "field",
  },
  SEAT_TAKEN: {
    copy: "Someone just took that seat. Pick another.",
    kind: "toast",
  },
  SEAT_SOLD: {
    copy: "That seat has already been sold. Pick another.",
    kind: "toast",
  },
  HOLD_LIMIT: {
    copy: "You can hold up to 8 seats per showtime.",
    kind: "toast",
  },
  HOLD_EXPIRED: {
    copy: "Your seats were released. Pick them again.",
    kind: "toast",
  },
  NOT_ADMITTED: {
    copy: "Join the waiting room before choosing seats.",
    kind: "toast",
  },
  HOLDS_UNAVAILABLE: {
    copy: "Seats aren't available to hold right now. Try again.",
    kind: "busy",
  },
  WAITING_ROOM_UNAVAILABLE: {
    copy: "The waiting room isn't available right now. Try again.",
    kind: "busy",
  },
  SERVER_BUSY: {
    copy: "Lots of people are booking right now. Try again soon.",
    kind: "busy",
  },
  SHOWTIME_NOT_FOUND: { copy: "This showtime isn't available.", kind: "fatal" },
  SHOWTIME_CANCELLED: { copy: "This showtime was cancelled.", kind: "fatal" },
  SHOWTIME_CLOSED: { copy: "This showtime is no longer open for booking.", kind: "fatal" },
  SEAT_NOT_FOUND: { copy: "That seat isn't available.", kind: "toast" },
  MOVIE_NOT_FOUND: { copy: "This film isn't available.", kind: "fatal" },
  TMDB_UNAVAILABLE: {
    copy: "We can't load film details right now. Try again.",
    kind: "busy",
  },
  ORDER_IN_PROGRESS: {
    copy: "This order is already being processed.",
    kind: "toast",
  },
  ORDER_NOT_CANCELLABLE: {
    copy: "This order can't be cancelled right now.",
    kind: "toast",
  },
  IDEMPOTENCY_KEY_REQUIRED: {
    copy: "Something went wrong. Try again.",
    kind: "fatal",
  },
  IDEMPOTENCY_KEY_REUSED: {
    copy: "Something went wrong. Try again.",
    kind: "fatal",
  },
  PAYMENT_PROVIDER_UNAVAILABLE: {
    copy: "Payments aren't available right now. Try again.",
    kind: "busy",
  },
  UNAUTHORIZED: { copy: "Your session ended. Sign in again.", kind: "fatal" },
  FORBIDDEN: { copy: "You don't have access to that.", kind: "fatal" },
  NOT_FOUND: { copy: "We couldn't find that.", kind: "fatal" },
  INTERNAL_ERROR: { copy: "Something went wrong. Try again.", kind: "fatal" },
  INVALID_REFRESH_TOKEN: { copy: "Your session ended. Sign in again.", kind: "fatal" },
  UNKNOWN_ERROR: { copy: "Something went wrong. Try again.", kind: "fatal" },
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly retryAfterSeconds?: number;
  readonly endpoint?: string;
  readonly method?: string;

  constructor(
    status: number,
    code: ApiErrorCode = "UNKNOWN_ERROR",
    message?: string,
    retryAfterSeconds?: number,
    endpoint?: string,
    method?: string,
  ) {
    super(message ?? errorTable[code]?.copy ?? "Something went wrong. Try again.");
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.endpoint = endpoint;
    this.method = method;
  }
}

export class NetworkError extends Error {
  constructor() {
    super("No connection.");
    this.name = "NetworkError";
  }
}

export class TimeoutError extends Error {
  constructor() {
    super("Request timed out.");
    this.name = "TimeoutError";
  }
}

export class SessionEndedError extends Error {
  constructor() {
    super("Session ended.");
    this.name = "SessionEndedError";
  }
}

export function mapApiError(error: unknown): ErrorMapping & { code: ApiErrorCode; retryAfterSeconds?: number } {
  if (error instanceof TimeoutError || error instanceof NetworkError) {
    return { code: "UNKNOWN_ERROR", kind: "offline", copy: "No connection. Check your internet and try again." };
  }
  if (error instanceof ApiError) {
    const mapped = errorTable[error.code] ?? errorTable.UNKNOWN_ERROR;
    if (error.code === "RATE_LIMITED") {
      const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
      return {
        ...mapped,
        code: error.code,
        retryAfterSeconds: error.retryAfterSeconds,
        copy: `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
      };
    }
    return { ...mapped, code: error.code, retryAfterSeconds: error.retryAfterSeconds };
  }
  return { ...errorTable.UNKNOWN_ERROR, code: "UNKNOWN_ERROR" };
}

export async function readApiFailure(
  response: FetchResponse,
  endpoint?: string,
  method?: string,
): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const code = readCode(body);
  const message = readMessage(body);
  return new ApiError(
    response.status,
    code,
    message,
    parseRetryAfter(response),
    endpoint,
    method,
  );
}

function readCode(body: unknown): ApiErrorCode {
  if (isRecord(body) && typeof body.code === "string") {
    const code = body.code as ApiErrorCode;
    if (code in errorTable) return code;
  }
  return "UNKNOWN_ERROR";
}

function readMessage(body: unknown): string | undefined {
  if (isRecord(body) && typeof body.error === "string" && body.error.trim().length > 0) {
    return body.error;
  }
  return undefined;
}
