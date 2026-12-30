const LAGOS_TZ = "Africa/Lagos";
const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  NGN: "₦",
  EUR: "€",
  GBP: "£",
};

function tryCreateFormatter(options: Intl.DateTimeFormatOptions, locale: string): Intl.DateTimeFormat | null {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: LAGOS_TZ });
  } catch {
    return null;
  }
}

const dateKeyFormatter = tryCreateFormatter(
  { year: "numeric", month: "2-digit", day: "2-digit" },
  "en-CA",
);
const weekdayFormatter = tryCreateFormatter({ weekday: "short" }, "en-US");
const dayNumberFormatter = tryCreateFormatter({ day: "numeric" }, "en-US");
const timeFormatter = tryCreateFormatter(
  { hour: "2-digit", minute: "2-digit", hour12: false },
  "en-GB",
);

function toLagosShiftedDate(date: Date): Date {
  return new Date(date.getTime() + LAGOS_OFFSET_MS);
}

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

export function lagosDateKey(input: string | Date, useFallback = false): string {
  const date =
    typeof input === "string"
      ? /^\d{4}-\d{2}-\d{2}$/.test(input)
        ? new Date(`${input}T12:00:00Z`)
        : new Date(input)
      : input;
  if (!useFallback && dateKeyFormatter) {
    const parts = dateKeyFormatter.formatToParts(date);
    const year = parts.find((p) => p.type === "year")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    return `${year}-${month}-${day}`;
  }
  const shifted = toLagosShiftedDate(date);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDateChip(
  iso: string,
  now: Date = new Date(),
  useFallback = false,
): { day: string; dateNumber: string; isToday: boolean } {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  const key = lagosDateKey(date, useFallback);
  const todayKey = lagosDateKey(now, useFallback);
  const isToday = key === todayKey;
  if (!useFallback && weekdayFormatter && dayNumberFormatter) {
    const day = isToday ? "TODAY" : weekdayFormatter.format(date).toUpperCase();
    const dateNumber = dayNumberFormatter.format(date);
    return { day, dateNumber, isToday };
  }
  const shifted = toLagosShiftedDate(date);
  const day = isToday ? "TODAY" : (WEEKDAYS[shifted.getUTCDay()] ?? "DAY");
  const dateNumber = String(shifted.getUTCDate());
  return { day, dateNumber, isToday };
}

export function formatTime(iso: string, useFallback = false): string {
  const date = new Date(iso);
  if (!useFallback && timeFormatter) {
    return timeFormatter.format(date);
  }
  const shifted = toLagosShiftedDate(date);
  const hour = String(shifted.getUTCHours()).padStart(2, "0");
  const minute = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hour}:${minute}`;
}

export function formatShowtimeDateLabel(iso: string, now: Date = new Date()): string {
  const chip = formatDateChip(iso, now);
  const day = chip.isToday ? "Today" : `${chip.day} ${chip.dateNumber}`;
  return `${day} · ${formatTime(iso)}`;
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
