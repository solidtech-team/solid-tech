package com.solidtech.api.staff;

/**
 * The demo password rule (docs/business-flow.md, "Password reset"): at least 8 characters with an
 * uppercase letter, a lowercase letter, a number and a symbol.
 */
final class PasswordRule {

    static final int MIN_LENGTH = 8;

    private PasswordRule() {}

    static boolean isMetBy(String password) {
        if (password == null || password.length() < MIN_LENGTH) {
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
