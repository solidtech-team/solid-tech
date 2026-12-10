package com.solidtech.api.receiving;

import com.solidtech.api.platform.web.ApiException;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/** Normalises supplier phone numbers (+855…) and Telegram usernames (strips @ and t.me links). */
final class SupplierNormalizer {

    private static final Pattern ALLOWED_PHONE_CHARS = Pattern.compile("^[+0-9\\s()-]+$");
    private static final Pattern TELEGRAM_URL_PREFIX =
            Pattern.compile(
                    "^(?:https?://)?(?:www\\.)?(?:t\\.me|telegram\\.me)/",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern VALID_TELEGRAM = Pattern.compile("^[A-Za-z0-9_]{5,32}$");

    private SupplierNormalizer() {}

    static String normalizeName(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "Supplier name is required");
        }
        return raw.trim();
    }

    static String normalizePhone(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (!ALLOWED_PHONE_CHARS.matcher(trimmed).matches()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "INVALID_PHONE", "Invalid characters in phone number");
        }
        String digits = trimmed.replaceAll("[^0-9]", "");
        String normalized;
        if (trimmed.startsWith("+")) {
            if (digits.length() < 8 || digits.length() > 15) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST, "INVALID_PHONE", "Phone must have 8 to 15 digits");
            }
            normalized = "+" + digits;
        } else if (digits.startsWith("0")) {
            if (digits.length() < 9 || digits.length() > 10) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_PHONE",
                        "Local phone must have 9 or 10 digits");
            }
            normalized = "+855" + digits.substring(1);
        } else if (digits.startsWith("855") && digits.length() >= 11 && digits.length() <= 12) {
            normalized = "+" + digits;
        } else {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_PHONE",
                    "Use a 9-10 digit local phone or + international number");
        }
        if (normalized.length() > 20) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PHONE", "Phone is too long");
        }
        return normalized;
    }

    static String normalizeTelegram(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String cleaned = TELEGRAM_URL_PREFIX.matcher(raw.trim()).replaceFirst("");
        int slashOrQuery = cleaned.indexOf('/');
        if (slashOrQuery >= 0) {
            cleaned = cleaned.substring(0, slashOrQuery);
        }
        int query = cleaned.indexOf('?');
        if (query >= 0) {
            cleaned = cleaned.substring(0, query);
        }
        while (cleaned.startsWith("@")) {
            cleaned = cleaned.substring(1);
        }
        cleaned = cleaned.trim();
        if (cleaned.isEmpty()) {
            return null;
        }
        if (!VALID_TELEGRAM.matcher(cleaned).matches()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_TELEGRAM",
                    "Telegram username must be 5 to 32 letters, numbers or underscores");
        }
        return cleaned;
    }

    static String normalizeNote(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim();
    }
}
