const IST_OFFSET_MINUTES = 330;

function pad(value: number, length = 2): string {
  return String(Math.trunc(Math.abs(value))).padStart(length, "0");
}

/**
 * Format an instant as an ISO-8601 string carrying an explicit +05:30 offset.
 * India has no DST, so a fixed offset is exact.
 */
export function toIstIso(date: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  const shifted = new Date(date.getTime() + IST_OFFSET_MINUTES * 60_000);
  const year = shifted.getUTCFullYear();
  const month = pad(shifted.getUTCMonth() + 1);
  const day = pad(shifted.getUTCDate());
  const hour = pad(shifted.getUTCHours());
  const minute = pad(shifted.getUTCMinutes());
  const second = pad(shifted.getUTCSeconds());
  const millis = pad(shifted.getUTCMilliseconds(), 3);
  return `${year}-${month}-${day}T${hour}:${minute}:${second}.${millis}+05:30`;
}

/** Parse a date-only value such as 30-11-2026 or 30/11/26 as midnight IST. */
export function parseIstDateOnly(day: number, month: number, year: number): Date | null {
  const fullYear = year < 100 ? 2000 + year : year;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${pad(fullYear, 4)}-${pad(month)}-${pad(day)}T00:00:00+05:30`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Human-readable IST timestamp for narratives and logs. */
export function formatIstForNarrative(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}
