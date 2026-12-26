const LAGOS_TZ = "Africa/Lagos";

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  NGN: "₦",
  EUR: "€",
  GBP: "£",
};

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: LAGOS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: LAGOS_TZ,
  weekday: "short",
});

const dayNumberFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: LAGOS_TZ,
  day: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: LAGOS_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatMoney(cents: number, currency = "USD"): string {
  const whole = Math.floor(Math.abs(cents) / 100);
  const remainder = Math.abs(cents) % 100;
  const sign = cents < 0 ? "-" : "";
  const symbol = CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency.toUpperCase()} `;
  return `${sign}${symbol}${whole}.${String(remainder).padStart(2, "0")}`;
}

export function formatRuntime(minutes: number | null | undefined): string | null {
  if (minutes === null || minutes === undefined || minutes <= 0) {
    return null;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function lagosDateKey(input: string | Date): string {
  const date = typeof input === "string" ? (/^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T12:00:00Z`) : new Date(input)) : input;
  const parts = dateKeyFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export function formatDateChip(
  iso: string,
  now: Date = new Date(),
): { day: string; dateNumber: string; isToday: boolean } {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  const key = lagosDateKey(date);
  const todayKey = lagosDateKey(now);
  const isToday = key === todayKey;
  const day = isToday ? "TODAY" : weekdayFormatter.format(date).toUpperCase();
  const dateNumber = dayNumberFormatter.format(date);
  return { day, dateNumber, isToday };
}

export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
}

export function formatRating(rating: number): string {
  const clamped = Number.isFinite(rating) ? rating : 0;
  const tenths = Math.round(clamped * 10);
  const whole = Math.floor(Math.abs(tenths) / 10);
  const frac = Math.abs(tenths) % 10;
  const sign = tenths < 0 ? "-" : "";
  return `${sign}${whole}.${frac}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}
