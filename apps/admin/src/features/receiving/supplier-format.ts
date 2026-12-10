// Client-side phone & Telegram formatting helpers matching SupplierNormalizer on the API.
const ALLOWED_PHONE_CHARS = /^[+0-9\s()-]+$/;
const TELEGRAM_URL_PREFIX = /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\//i;
const VALID_TELEGRAM = /^[A-Za-z0-9_]{5,32}$/;

export function normalizePhonePreview(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !ALLOWED_PHONE_CHARS.test(trimmed)) return null;
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (trimmed.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.startsWith("0")) {
    return digits.length >= 9 && digits.length <= 10 ? `+855${digits.slice(1)}` : null;
  }
  if (digits.startsWith("855") && digits.length >= 11 && digits.length <= 12) {
    return `+${digits}`;
  }
  return null;
}

export function formatDisplayPhone(phone: string): string {
  if (phone.startsWith("+855")) {
    const rest = phone.slice(4);
    if (rest.length === 8 || rest.length === 9) {
      return `+855 ${rest.slice(0, 2)} ${rest.slice(2, 5)} ${rest.slice(5)}`;
    }
  }
  return phone;
}

export function cleanTelegramInput(raw: string): string {
  let cleaned = raw.trim().replace(TELEGRAM_URL_PREFIX, "");
  const slash = cleaned.indexOf("/");
  if (slash >= 0) cleaned = cleaned.slice(0, slash);
  const query = cleaned.indexOf("?");
  if (query >= 0) cleaned = cleaned.slice(0, query);
  cleaned = cleaned.replace(/^@+/, "").trim();
  return cleaned;
}

export function isValidTelegramUsername(raw: string): boolean {
  const cleaned = cleanTelegramInput(raw);
  return cleaned === "" || VALID_TELEGRAM.test(cleaned);
}

const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return shortDateFormatter.format(date);
}
