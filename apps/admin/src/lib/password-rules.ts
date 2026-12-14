// Mirrors PasswordRule.java (docs/business-flow.md, "Password reset"):
// at least 8 characters with uppercase, lowercase, number and symbol, within bcrypt's 72-byte limit.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

export interface PasswordRuleChecks {
  minLength: boolean;
  maxBytes: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasDigit: boolean;
  hasSymbol: boolean;
}

const textEncoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).length;
}

export function evaluatePassword(value: string): PasswordRuleChecks {
  return {
    minLength: value.length >= PASSWORD_MIN_LENGTH,
    maxBytes: utf8ByteLength(value) <= PASSWORD_MAX_BYTES,
    hasUpper: /\p{Lu}/u.test(value),
    hasLower: /\p{Ll}/u.test(value),
    hasDigit: /\p{Nd}/u.test(value),
    hasSymbol: /[^\p{Lu}\p{Ll}\p{Nd}\s]/u.test(value),
  };
}

export function isPasswordWithinByteLimit(value: string): boolean {
  return utf8ByteLength(value) <= PASSWORD_MAX_BYTES;
}

export function hasRequiredPasswordClasses(value: string): boolean {
  const checks = evaluatePassword(value);
  return (
    checks.minLength && checks.hasUpper && checks.hasLower && checks.hasDigit && checks.hasSymbol
  );
}

export function isPasswordValid(value: string): boolean {
  return isPasswordWithinByteLimit(value) && hasRequiredPasswordClasses(value);
}
