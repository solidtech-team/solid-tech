package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;

/**
 * Validates and normalizes product option matrices and per-variant prices (business-flow, Catalog):
 * option names and values are unique case-insensitively, the Cartesian product is capped, and every
 * variant has exactly one value per option.
 */
final class ProductVariantRules {

    static final int MAX_OPTIONS = 5;
    static final int MAX_VALUES_PER_OPTION = 50;
    static final int MAX_VARIANTS = 100;
    private static final int MAX_LABEL_LENGTH = 50;

    record NormalizedOption(String name, List<String> values) {}

    record NormalizedVariant(List<String> orderedValues, BigDecimal price) {}

    record NormalizedVariantPlan(
            List<NormalizedOption> options, List<NormalizedVariant> variants) {}

    private ProductVariantRules() {}

    static NormalizedVariantPlan validateAndNormalize(
            List<ProductService.OptionInput> rawOptions,
            List<ProductService.VariantInput> rawVariants) {
        if (rawOptions.size() > MAX_OPTIONS) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PRODUCT_VARIANTS_MISMATCH",
                    "A product can have at most " + MAX_OPTIONS + " options");
        }

        List<NormalizedOption> normalizedOptions = new ArrayList<>(rawOptions.size());
        Map<String, Integer> optionIndexByKey = new HashMap<>();
        List<Map<String, String>> canonicalValueByOption = new ArrayList<>(rawOptions.size());
        long expectedCombinations = 1;

        for (int i = 0; i < rawOptions.size(); i++) {
            ProductService.OptionInput option = rawOptions.get(i);
            if (option == null || option.name() == null || option.name().trim().isEmpty()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Each option must have a name");
            }
            String trimmedName = option.name().trim();
            if (trimmedName.length() > MAX_LABEL_LENGTH) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Option name exceeds " + MAX_LABEL_LENGTH + " characters");
            }
            String optionKey = key(trimmedName);
            if (optionIndexByKey.putIfAbsent(optionKey, i) != null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_OPTION_DUPLICATE",
                        "Duplicate option name: " + trimmedName);
            }

            List<String> rawValues = option.values();
            if (rawValues == null
                    || rawValues.isEmpty()
                    || rawValues.size() > MAX_VALUES_PER_OPTION) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Option "
                                + trimmedName
                                + " must have between 1 and "
                                + MAX_VALUES_PER_OPTION
                                + " values");
            }

            List<String> normalizedValues = new ArrayList<>(rawValues.size());
            Map<String, String> valueByKey = new HashMap<>();
            for (String rawValue : rawValues) {
                if (rawValue == null || rawValue.trim().isEmpty()) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_VARIANTS_MISMATCH",
                            "Option " + trimmedName + " contains a blank value");
                }
                String trimmedValue = rawValue.trim();
                if (trimmedValue.length() > MAX_LABEL_LENGTH) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_VARIANTS_MISMATCH",
                            "Option value exceeds " + MAX_LABEL_LENGTH + " characters");
                }
                String valueKey = key(trimmedValue);
                if (valueByKey.putIfAbsent(valueKey, trimmedValue) != null) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_OPTION_DUPLICATE",
                            "Duplicate value " + trimmedValue + " for option " + trimmedName);
                }
                normalizedValues.add(trimmedValue);
            }

            expectedCombinations *= normalizedValues.size();
            if (expectedCombinations > MAX_VARIANTS) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_TOO_MANY_VARIANTS",
                        "Options produce more than " + MAX_VARIANTS + " variants");
            }

            normalizedOptions.add(new NormalizedOption(trimmedName, List.copyOf(normalizedValues)));
            canonicalValueByOption.add(valueByKey);
        }

        if (rawVariants == null || rawVariants.isEmpty()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PRODUCT_VARIANTS_MISMATCH",
                    "Every option combination must be provided with a price");
        }
        if (rawVariants.size() > MAX_VARIANTS) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PRODUCT_TOO_MANY_VARIANTS",
                    "A product can have at most " + MAX_VARIANTS + " variants");
        }

        Map<List<String>, BigDecimal> priceByCombination = new HashMap<>();
        int optionCount = normalizedOptions.size();

        for (ProductService.VariantInput variant : rawVariants) {
            if (variant == null || variant.price() == null || variant.price().signum() < 0) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Each variant must have a non-negative price");
            }
            BigDecimal normalizedPrice;
            try {
                normalizedPrice = variant.price().setScale(2, RoundingMode.UNNECESSARY);
            } catch (ArithmeticException ex) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Variant price must have at most 2 decimal places");
            }

            List<ProductService.VariantOptionSelectionInput> selections = variant.optionValues();
            if (selections == null || selections.size() != optionCount) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Each variant must have exactly one value per option");
            }

            String[] orderedValues = new String[optionCount];
            Set<Integer> seenOptionIndices = new HashSet<>();
            for (ProductService.VariantOptionSelectionInput selection : selections) {
                if (selection == null
                        || selection.optionName() == null
                        || selection.value() == null) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_VARIANTS_MISMATCH",
                            "Each variant option selection must include optionName and value");
                }
                Integer optionIdx = optionIndexByKey.get(key(selection.optionName().trim()));
                if (optionIdx == null) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_VARIANTS_MISMATCH",
                            "Unknown option on variant: " + selection.optionName());
                }
                if (!seenOptionIndices.add(optionIdx)) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_VARIANTS_MISMATCH",
                            "Variant repeats option: " + selection.optionName());
                }
                String canonicalValue =
                        canonicalValueByOption.get(optionIdx).get(key(selection.value().trim()));
                if (canonicalValue == null) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "PRODUCT_VARIANTS_MISMATCH",
                            "Unknown value "
                                    + selection.value()
                                    + " for option "
                                    + selection.optionName());
                }
                orderedValues[optionIdx] = canonicalValue;
            }

            List<String> combination = List.of(orderedValues);
            if (priceByCombination.putIfAbsent(combination, normalizedPrice) != null) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "PRODUCT_VARIANTS_MISMATCH",
                        "Duplicate variant combination: " + String.join(" / ", combination));
            }
        }

        if (priceByCombination.size() != expectedCombinations) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PRODUCT_VARIANTS_MISMATCH",
                    "Expected "
                            + expectedCombinations
                            + " variant combinations, got "
                            + priceByCombination.size());
        }

        // Order variants deterministically in option Cartesian order (e.g. Black/1m, Black/2m,
        // ...).
        List<NormalizedVariant> orderedVariants = new ArrayList<>((int) expectedCombinations);
        collectOrderedCombinations(
                normalizedOptions,
                0,
                new ArrayList<>(optionCount),
                priceByCombination,
                orderedVariants);

        return new NormalizedVariantPlan(
                List.copyOf(normalizedOptions), List.copyOf(orderedVariants));
    }

    static String key(String value) {
        return value.trim().toLowerCase(Locale.ROOT);
    }

    private static void collectOrderedCombinations(
            List<NormalizedOption> options,
            int depth,
            List<String> current,
            Map<List<String>, BigDecimal> priceByCombination,
            List<NormalizedVariant> out) {
        if (depth == options.size()) {
            List<String> combination = List.copyOf(current);
            out.add(new NormalizedVariant(combination, priceByCombination.get(combination)));
            return;
        }
        for (String value : options.get(depth).values()) {
            current.add(value);
            collectOrderedCombinations(options, depth + 1, current, priceByCombination, out);
            current.removeLast();
        }
    }
}
