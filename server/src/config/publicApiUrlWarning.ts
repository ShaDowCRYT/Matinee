export const PUBLIC_API_URL_INCOMPLETE_WARNING =
  "PUBLIC_API_URL looks incomplete (include http:// and the port). Payment return pages will fail.";

export function isPublicApiUrlIncomplete(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  try {
    const parsed = new URL(trimmed);
    const hasHttpScheme = parsed.protocol === "http:" || parsed.protocol === "https:";
    return !hasHttpScheme || parsed.port.length === 0;
  } catch {
    return true;
  }
}

export function warnIfPublicApiUrlIncomplete(
  nodeEnv: string,
  publicApiUrl: string | undefined,
  warn: (message: string) => void,
): void {
  if (nodeEnv === "production") return;
  if (isPublicApiUrlIncomplete(publicApiUrl)) {
    warn(PUBLIC_API_URL_INCOMPLETE_WARNING);
  }
}
