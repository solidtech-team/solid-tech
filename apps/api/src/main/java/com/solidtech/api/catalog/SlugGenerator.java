package com.solidtech.api.catalog;

import java.text.Normalizer;
import java.util.Locale;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/** Turns category names into URL-safe unique slugs ({@code light-bars}, {@code light-bars-2}). */
final class SlugGenerator {

    private static final int MAX_BASE_LENGTH = 108;
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{M}+");
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");

    private SlugGenerator() {}

    static String baseSlug(String name) {
        String normalized = Normalizer.normalize(name, Normalizer.Form.NFKD);
        String ascii = COMBINING_MARKS.matcher(normalized).replaceAll("");
        String slug =
                NON_ALNUM
                        .matcher(ascii.toLowerCase(Locale.ROOT))
                        .replaceAll("-")
                        .replaceAll("^-+|-+$", "");
        if (slug.isEmpty()) {
            return "category";
        }
        if (slug.length() > MAX_BASE_LENGTH) {
            slug = slug.substring(0, MAX_BASE_LENGTH).replaceAll("-+$", "");
        }
        return slug.isEmpty() ? "category" : slug;
    }

    static String uniqueSlug(String name, Predicate<String> slugExists) {
        String base = baseSlug(name);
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
