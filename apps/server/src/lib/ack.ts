/**
 * A 1930 acknowledgement is exactly 14 digits and always starts with 3.
 * Kept tiny and explicit so extractors and routes cannot disagree.
 */
export const ACK_14_PATTERN = /^3\d{13}$/;

export function isValidAck14(value: string | null | undefined): boolean {
  return typeof value === "string" && ACK_14_PATTERN.test(value.trim());
}

export function normalizeAck14(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return ACK_14_PATTERN.test(trimmed) ? trimmed : null;
}
