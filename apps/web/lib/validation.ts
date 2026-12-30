export const EMAIL_REGEX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export const CURRENCY_OPTIONS = [
  { code: "IDR", label: "IDR — Indonesian Rupiah" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "SGD", label: "SGD — Singapore Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "MYR", label: "MYR — Malaysian Ringgit" },
  { code: "JPY", label: "JPY — Japanese Yen" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "CNY", label: "CNY — Chinese Yuan" },
  { code: "THB", label: "THB — Thai Baht" },
  { code: "INR", label: "INR — Indian Rupee" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "CHF", label: "CHF — Swiss Franc" },
  { code: "HKD", label: "HKD — Hong Kong Dollar" },
  { code: "KRW", label: "KRW — South Korean Won" },
  { code: "PHP", label: "PHP — Philippine Peso" },
  { code: "VND", label: "VND — Vietnamese Dong" },
  { code: "AED", label: "AED — UAE Dirham" },
  { code: "SAR", label: "SAR — Saudi Riyal" },
] as const;

export const CURRENCY_CODES = new Set<string>(CURRENCY_OPTIONS.map((c) => c.code));

export const TIMEZONE_OPTIONS = [
  { value: "Asia/Jakarta", label: "Asia/Jakarta (WIB, UTC+7)" },
  { value: "Asia/Makassar", label: "Asia/Makassar (WITA, UTC+8)" },
  { value: "Asia/Jayapura", label: "Asia/Jayapura (WIT, UTC+9)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT, UTC+8)" },
  { value: "Asia/Kuala_Lumpur", label: "Asia/Kuala_Lumpur (MYT, UTC+8)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (JST, UTC+9)" },
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "America/New_York", label: "America/New_York (EST/EDT)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PST/PDT)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (AEST/AEDT)" },
] as const;

export function isValidEmail(email: string): boolean {
  const cleaned = email.trim();
  if (!cleaned || cleaned.length > 255 || cleaned.includes("..")) return false;
  return EMAIL_REGEX.test(cleaned);
}

export function isValidCurrency(code: string): boolean {
  return CURRENCY_CODES.has(code.trim().toUpperCase());
}

export function validatePositiveNumber(value: string, label = "Amount"): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required.`;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return `${label} must be greater than 0.`;
  return null;
}
