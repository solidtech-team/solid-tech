package com.solidtech.api.staff;

import java.nio.charset.StandardCharsets;

/**
 * The demo password rule (docs/business-flow.md, "Password reset"): at least 8 characters with an
 * uppercase letter, a lowercase letter, a number and a symbol, within bcrypt's 72-byte limit.
 */
final class PasswordRule {

    static final int MIN_LENGTH = 8;
    static final int MAX_BYTES = 72;

    private PasswordRule() {}

    static boolean isMetBy(String password) {
        if (password == null
                || password.length() < MIN_LENGTH
                || password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            return false;
        }
        boolean upper = false;
        boolean lower = false;
        boolean digit = false;
        boolean symbol = false;
        for (int i = 0; i < password.length(); i++) {
            char c = password.charAt(i);
            if (Character.isUpperCase(c)) {
                upper = true;
            } else if (Character.isLowerCase(c)) {
                lower = true;
            } else if (Character.isDigit(c)) {
                digit = true;
            } else if (!Character.isWhitespace(c)) {
                symbol = true;
            }
        }
        return upper && lower && digit && symbol;
    }
}
