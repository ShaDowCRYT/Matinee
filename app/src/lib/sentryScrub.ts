const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const TOKEN_RE =
  /(Bearer\s+)[^\s]+|(refreshToken|accessToken|password|token)\s*[:=]\s*[^\s,;"']+/gi;

export function scrubSentryPayload(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (typeof value === "string") {
    return value.replace(EMAIL_RE, "[email]").replace(TOKEN_RE, "$1[redacted]");
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSentryPayload(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const lower = key.toLowerCase();
      if (
        lower.includes("token") ||
        lower.includes("password") ||
        lower.includes("email") ||
        lower === "headers" ||
        lower === "data" ||
        lower === "body" ||
        lower === "cookies" ||
        lower === "authorization"
      ) {
        out[key] = "[redacted]";
      } else {
        out[key] = scrubSentryPayload(item, depth + 1);
      }
    }
    return out;
  }
  return value;
}
