export const OMITTED_ACCOUNT_ROWS = [
  "Payment history",
  "Region",
  "Help and terms",
] as const;

export function emailInitials(email: string): string {
  const local = (email.trim().split("@")[0] ?? "").replace(/[^a-zA-Z0-9._-]/g, "");
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  const letters = local.replace(/[^a-zA-Z0-9]/g, "");
  if (letters.length >= 2) return letters.slice(0, 2).toUpperCase();
  if (letters.length === 1) return letters.toUpperCase();
  return "?";
}

export function accountFooterLabel(version: string): string {
  return `Matinee ${version} · Film data from TMDB`;
}
