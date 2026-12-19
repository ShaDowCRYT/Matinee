export const LAGOS_TIME_ZONE = "Africa/Lagos";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: LAGOS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: LAGOS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function partsToRecord(parts: Intl.DateTimeFormatPart[]): Record<string, string> {
  const record: Record<string, string> = {};
  for (const part of parts) {
    record[part.type] = part.value;
  }
  return record;
}

function toDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

export function formatLagosDate(value: Date | string): string {
  const parts = partsToRecord(dateFormatter.formatToParts(toDate(value)));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatLagosTime(value: Date | string): string {
  const parts = partsToRecord(dateTimeFormatter.formatToParts(toDate(value)));
  return `${parts.hour}:${parts.minute}`;
}

export function parseDateString(value: string): { year: number; month: number; day: number } {
  const [year, month, day] = value.split("-").map(Number);
  return { year: year ?? 0, month: month ?? 0, day: day ?? 0 };
}

export function isRealDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const { year, month, day } = parseDateString(value);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDaysToDate(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function addDays(date: string, days: number): string {
  const { year, month, day } = parseDateString(date);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  const y = result.getUTCFullYear();
  const m = String(result.getUTCMonth() + 1).padStart(2, "0");
  const d = String(result.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function lagosOffsetMs(date: Date): number {
  const parts = partsToRecord(dateTimeFormatter.formatToParts(date));
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

export function lagosLocalToUtc(date: string, hour: number, minute: number): Date {
  const { year, month, day } = parseDateString(date);
  const naive = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset = lagosOffsetMs(new Date(naive));
  return new Date(naive - offset);
}

export function lagosDateRangeUtc(from: string, days: number): { start: Date; end: Date } {
  return {
    start: lagosLocalToUtc(from, 0, 0),
    end: lagosLocalToUtc(addDays(from, days), 0, 0),
  };
}

export function todayLagosDate(now: Date = new Date()): string {
  return formatLagosDate(now);
}

export function groupByLagosDate<T extends { startsAt: Date | string }>(
  items: T[],
): Array<{ date: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const date = formatLagosDate(item.startsAt);
    const existing = groups.get(date);
    if (existing === undefined) {
      groups.set(date, [item]);
    } else {
      existing.push(item);
    }
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, grouped]) => ({ date, items: grouped }));
}
