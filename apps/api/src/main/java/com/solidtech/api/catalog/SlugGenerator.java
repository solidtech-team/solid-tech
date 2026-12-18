package com.solidtech.api.catalog;

import java.text.Normalizer;
import java.util.Locale;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/** Turns catalog names into URL-safe unique slugs ({@code light-bars}, {@code light-bars-2}). */
final class SlugGenerator {

    private static final int SUFFIX_RESERVE = 12;
    private static final int DEFAULT_MAX_LENGTH = 120;
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{M}+");
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");

    private SlugGenerator() {}

    static String baseSlug(String name) {
        return baseSlug(name, DEFAULT_MAX_LENGTH, "category");
    }

    static String baseSlug(String name, int maxLength, String fallback) {
        int maxBaseLength = Math.max(1, maxLength - SUFFIX_RESERVE);
        String normalized = Normalizer.normalize(name, Normalizer.Form.NFKD);
        String ascii = COMBINING_MARKS.matcher(normalized).replaceAll("");
        String slug =
                NON_ALNUM
                        .matcher(ascii.toLowerCase(Locale.ROOT))
                        .replaceAll("-")
                        .replaceAll("^-+|-+$", "");
        if (slug.isEmpty()) {
            return fallback;
        }
        if (slug.length() > maxBaseLength) {
            slug = slug.substring(0, maxBaseLength).replaceAll("-+$", "");
        }
        return slug.isEmpty() ? fallback : slug;
    }

    static String uniqueSlug(String name, Predicate<String> slugExists) {
        return uniqueSlug(name, DEFAULT_MAX_LENGTH, "category", slugExists);
    }

    static String uniqueSlug(
            String name, int maxLength, String fallback, Predicate<String> slugExists) {
        String base = baseSlug(name, maxLength, fallback);
        if (!slugExists.test(base)) {
            return base;
        }
        int suffix = 2;
        while (true) {
            String candidate = base + "-" + suffix;
            if (!slugExists.test(candidate)) {
                return candidate;
            }
            suffix++;
        }
    }
}
