import { describe, expect, it } from "vite-plus/test";
import { evaluatePassword, isPasswordValid } from "./password-rules";

describe("password-rules", () => {
  it("accepts compliant passwords within bcrypt's 72-byte limit", () => {
    expect(isPasswordValid("Desk-Lamp-42!")).toBe(true);
    expect(isPasswordValid(`Aa1!${"a".repeat(68)}`)).toBe(true);
  });

  it("rejects passwords missing length, character classes, or exceeding 72 bytes", () => {
    for (const weak of [
      "",
      "Short1!",
      "alllower1!",
      "ALLUPPER1!",
      "NoDigits!!",
      "NoSymbol12",
      "SpaceOnly1 A",
      `Aa1!${"a".repeat(69)}`,
      `Aa1!${"é".repeat(35)}`,
    ]) {
      expect(isPasswordValid(weak), weak).toBe(false);
    }
  });

  it("reports each rule individually for the live checklist", () => {
    expect(evaluatePassword("Ab1!")).toEqual({
      minLength: false,
      maxBytes: true,
      hasUpper: true,
      hasLower: true,
      hasDigit: true,
      hasSymbol: true,
    });
  });
});
