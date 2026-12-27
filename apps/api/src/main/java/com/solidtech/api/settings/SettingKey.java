package com.solidtech.api.settings;

import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/**
 * The store-wide settings stored in the {@code settings} table (docs/business-flow.md, "Staff,
 * roles and settings"). Order is display order.
 */
public enum SettingKey {
    exchange_rate("4100", Kind.INTEGER, 1, 100_000),
    reservation_minutes("30", Kind.INTEGER, 1, 1_440),
    acknowledged_hold_until("19:30", Kind.TIME, 0, 0),
    business_day_cutoff("19:30", Kind.TIME, 0, 0),
    courier_return_days("7", Kind.INTEGER, 0, 365),
    change_of_mind_days("3", Kind.INTEGER, 0, 365),
    exchange_fee("2.00", Kind.MONEY, 0, 0),
    low_stock_threshold("3", Kind.INTEGER, 0, 10_000);

    private enum Kind {
        INTEGER,
        TIME,
        MONEY
    }

    private static final Pattern INTEGER_PATTERN = Pattern.compile("^\\d+$");
    private static final Pattern TIME_PATTERN = Pattern.compile("^([01]\\d|2[0-3]):[0-5]\\d$");
    private static final Pattern MONEY_PATTERN = Pattern.compile("^\\d+(\\.\\d{1,2})?$");
    private static final BigDecimal MAX_MONEY = new BigDecimal("99999999.99");
    private static final int MONEY_SCALE = 2;

    private final String defaultValue;
    private final Kind kind;
    private final int min;
    private final int max;

    SettingKey(String defaultValue, Kind kind, int min, int max) {
        this.defaultValue = defaultValue;
        this.kind = kind;
        this.min = min;
        this.max = max;
    }

    public String defaultValue() {
        return defaultValue;
    }

    /** Parses a setting key name, returning empty when unknown. */
    public static Optional<SettingKey> fromKey(String key) {
        if (key == null) {
            return Optional.empty();
        }
        for (SettingKey candidate : values()) {
            if (candidate.name().equals(key)) {
                return Optional.of(candidate);
            }
        }
        return Optional.empty();
    }

    /** Validates and normalizes a raw value for this setting key. */
    String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            throw invalidValue("Value must not be blank for " + name() + ".");
        }
        String trimmed = raw.strip();
        return switch (kind) {
            case INTEGER -> normalizeInteger(trimmed);
            case TIME -> normalizeTime(trimmed);
            case MONEY -> normalizeMoney(trimmed);
        };
    }

    private String normalizeInteger(String trimmed) {
        if (!INTEGER_PATTERN.matcher(trimmed).matches()) {
            throw invalidValue(name() + " must be a whole number.");
        }
        long parsed;
        try {
            parsed = Long.parseLong(trimmed);
        } catch (NumberFormatException ex) {
            throw invalidValue(name() + " must be between " + min + " and " + max + ".");
        }
        if (parsed < min || parsed > max) {
            throw invalidValue(name() + " must be between " + min + " and " + max + ".");
        }
        return Long.toString(parsed);
    }

    private String normalizeTime(String trimmed) {
        if (!TIME_PATTERN.matcher(trimmed).matches()) {
            throw invalidValue(name() + " must be in 24-hour HH:MM format.");
        }
        return trimmed;
    }

    private String normalizeMoney(String trimmed) {
        if (!MONEY_PATTERN.matcher(trimmed).matches()) {
            throw invalidValue(name() + " must be a USD amount with up to 2 decimal places.");
        }
        BigDecimal amount;
        try {
            amount = new BigDecimal(trimmed);
        } catch (NumberFormatException ex) {
            throw invalidValue(name() + " must be a valid USD amount.");
        }
        if (amount.compareTo(BigDecimal.ZERO) < 0 || amount.compareTo(MAX_MONEY) > 0) {
            throw invalidValue(
                    name() + " must be between 0.00 and " + MAX_MONEY.toPlainString() + ".");
        }
        return amount.setScale(MONEY_SCALE, RoundingMode.UNNECESSARY).toPlainString();
    }

    private static ApiException invalidValue(String detail) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SETTING_VALUE", detail);
    }
}
