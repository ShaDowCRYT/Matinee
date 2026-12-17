// Copied from rota: server/src/lib/errors.ts (9eb0544). Changes: HttpError carries a stable `code` for error bodies.
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const DEFAULT_CODES: Record<number, string> = {
  400: "INVALID_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
  503: "SERVICE_UNAVAILABLE",
};

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly details?: unknown;

  constructor(
    status: number,
    message: string,
    codeOrHeaders?: string | Record<string, string>,
    optionsOrHeaders: Record<string, string> | { headers?: Record<string, string>; details?: unknown } = {},
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    if (typeof codeOrHeaders === "string") {
      this.code = codeOrHeaders;
      const maybe = optionsOrHeaders as { headers?: Record<string, string>; details?: unknown };
      if (
        maybe &&
        typeof maybe === "object" &&
        !Array.isArray(maybe) &&
        ("headers" in maybe || "details" in maybe)
      ) {
        this.headers = maybe.headers ?? {};
        this.details = maybe.details;
      } else {
        this.headers = (optionsOrHeaders as Record<string, string>) ?? {};
      }
    } else {
      this.code = DEFAULT_CODES[status] ?? "ERROR";
      this.headers = codeOrHeaders ?? {};
    }
  }
}

export function isPayloadTooLarge(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.too.large"
  );
}

export function isMalformedJson(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  );
}

export function getPostgresErrorCode(error: unknown): string | undefined {
  let current = error;
  const visited = new Set<unknown>();

  for (let depth = 0; depth < 5; depth += 1) {
    if (current === null || typeof current !== "object" || visited.has(current)) {
      return undefined;
    }
    visited.add(current);

    const record = current as { code?: unknown; cause?: unknown };
    if (typeof record.code === "string") {
      return record.code;
    }
    current = record.cause;
  }

  return undefined;
}

export function isUniqueViolation(error: unknown): boolean {
  return getPostgresErrorCode(error) === "23505";
}
