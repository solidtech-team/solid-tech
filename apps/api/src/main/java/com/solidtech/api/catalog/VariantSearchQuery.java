package com.solidtech.api.catalog;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.CommonAbstractCriteria;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Order;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Repository;

/**
 * Criteria-based variant search across product names and option values (business-flow, Catalog).
 * Built with standard JPA Criteria so the exact same query runs on PostgreSQL and Oracle.
 */
@Repository
class VariantSearchQuery {

    private static final char LIKE_ESCAPE = '\\';

    record MatchedVariantRow(
            ProductVariant variant,
            String productName,
            boolean productActive,
            Long thumbnailImageId) {}

    /** An extra condition on the variants to list, on top of the search text. */
    @FunctionalInterface
    interface VariantFilter {

        VariantFilter NONE = (cb, variant) -> cb.conjunction();

        Predicate toPredicate(CriteriaBuilder cb, Root<ProductVariant> variant);

        /** Variants with at least one unit reserved. */
        static VariantFilter reserved(Map<Long, Integer> reservedByVariantId) {
            if (reservedByVariantId.isEmpty()) {
                return (cb, variant) -> cb.disjunction();
            }
            return (cb, variant) -> variant.get("id").in(reservedByVariantId.keySet());
        }

        /** Variants with nothing available: none on hand, or all of it reserved. */
        static VariantFilter out(Map<Long, Integer> reservedByVariantId) {
            Map<Integer, List<Long>> variantIdsByReserved =
                    reservedByVariantId.entrySet().stream()
                            .collect(
                                    Collectors.groupingBy(
                                            Map.Entry::getValue,
                                            Collectors.mapping(
                                                    Map.Entry::getKey, Collectors.toList())));
            return (cb, variant) -> {
                List<Predicate> anyOf = new ArrayList<>();
                anyOf.add(cb.le(variant.<Integer>get("stockOnHand"), 0));
                variantIdsByReserved.forEach((reserved, variantIds) ->
                        anyOf.add(
                                cb.and(
                                        variant.get("id").in(variantIds),
                                        cb.le(variant.<Integer>get("stockOnHand"), reserved))));
                return cb.or(anyOf.toArray(Predicate[]::new));
            };
        }
    }

    private final EntityManager entityManager;

    VariantSearchQuery(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    Page<MatchedVariantRow> search(
            String rawQuery, boolean includeArchived, VariantFilter filter, Pageable pageable) {
        List<String> tokens = tokenize(rawQuery);
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();

        long totalItems = countMatches(cb, tokens, includeArchived, filter);
        if (totalItems == 0 || pageable.getOffset() >= totalItems) {
            return new PageImpl<>(List.of(), pageable, totalItems);
        }

        CriteriaQuery<Tuple> dataQuery = cb.createTupleQuery();
        Root<ProductVariant> variant = dataQuery.from(ProductVariant.class);
        Root<Product> product = dataQuery.from(Product.class);
        dataQuery.multiselect(
                variant.alias("variant"),
                product.get("name").alias("productName"),
                product.get("isActive").alias("productActive"),
                product.get("thumbnailImageId").alias("thumbnailImageId"));
        dataQuery.where(
                buildPredicates(cb, dataQuery, variant, product, tokens, includeArchived, filter));

        List<Order> orderBy = new ArrayList<>(4);
        if (includeArchived) {
            Expression<Integer> archivedOrder =
                    cb.<Integer>selectCase()
                            .when(
                                    cb.and(
                                            cb.isTrue(product.get("isActive")),
                                            cb.isTrue(variant.get("isActive"))),
                                    0)
                            .otherwise(1);
            orderBy.add(cb.asc(archivedOrder));
        }
        orderBy.add(cb.asc(cb.lower(product.get("name"))));
        orderBy.add(cb.asc(product.get("id")));
        orderBy.add(cb.asc(variant.get("id")));
        dataQuery.orderBy(orderBy);

        TypedQuery<Tuple> typedQuery = entityManager.createQuery(dataQuery);
        typedQuery.setFirstResult((int) pageable.getOffset());
        typedQuery.setMaxResults(pageable.getPageSize());

        List<MatchedVariantRow> rows =
                typedQuery.getResultList().stream()
                        .map(tuple ->
                                new MatchedVariantRow(
                                        tuple.get("variant", ProductVariant.class),
                                        tuple.get("productName", String.class),
                                        Boolean.TRUE.equals(
                                                tuple.get("productActive", Boolean.class)),
                                        tuple.get("thumbnailImageId", Long.class)))
                        .toList();
        return new PageImpl<>(rows, pageable, totalItems);
    }

    List<Long> findMatchingIds(String rawQuery, boolean includeArchived) {
        List<String> tokens = tokenize(rawQuery);
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Long> idQuery = cb.createQuery(Long.class);
        Root<ProductVariant> variant = idQuery.from(ProductVariant.class);
        Root<Product> product = idQuery.from(Product.class);
        idQuery.select(variant.get("id"));
        idQuery.where(
                buildPredicates(
                        cb,
                        idQuery,
                        variant,
                        product,
                        tokens,
                        includeArchived,
                        VariantFilter.NONE));
        return entityManager.createQuery(idQuery).getResultList();
    }

    private long countMatches(
            CriteriaBuilder cb,
            List<String> tokens,
            boolean includeArchived,
            VariantFilter filter) {
        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<ProductVariant> variant = countQuery.from(ProductVariant.class);
        Root<Product> product = countQuery.from(Product.class);
        countQuery.select(cb.count(variant.get("id")));
        countQuery.where(
                buildPredicates(cb, countQuery, variant, product, tokens, includeArchived, filter));
        Long count = entityManager.createQuery(countQuery).getSingleResult();
        return count != null ? count : 0L;
    }

    private static Predicate[] buildPredicates(
            CriteriaBuilder cb,
            CommonAbstractCriteria query,
            Root<ProductVariant> variant,
            Root<Product> product,
            List<String> tokens,
            boolean includeArchived,
            VariantFilter filter) {
        List<Predicate> predicates = new ArrayList<>(4 + tokens.size());
        predicates.add(cb.equal(variant.get("productId"), product.get("id")));
        predicates.add(filter.toPredicate(cb, variant));
        if (!includeArchived) {
            predicates.add(cb.isTrue(variant.get("isActive")));
            predicates.add(cb.isTrue(product.get("isActive")));
        }

        for (String token : tokens) {
            String pattern = "%" + escapeLike(token) + "%";
            Predicate nameMatches = cb.like(cb.lower(product.get("name")), pattern, LIKE_ESCAPE);

            Subquery<Integer> optionMatch = query.subquery(Integer.class);
            Root<VariantOptionValue> variantOptionValue =
                    optionMatch.from(VariantOptionValue.class);
            Root<OptionValue> optionValue = optionMatch.from(OptionValue.class);
            optionMatch.select(cb.literal(1));
            optionMatch.where(
                    cb.equal(variantOptionValue.get("variantId"), variant.get("id")),
                    cb.equal(optionValue.get("id"), variantOptionValue.get("optionValueId")),
                    cb.like(cb.lower(optionValue.get("value")), pattern, LIKE_ESCAPE));

            predicates.add(cb.or(nameMatches, cb.exists(optionMatch)));
        }

        return predicates.toArray(Predicate[]::new);
    }

    static List<String> tokenize(String rawQuery) {
        if (rawQuery == null || rawQuery.isEmpty()) {
            return List.of();
        }
        Set<String> tokens = new LinkedHashSet<>();
        for (String part : rawQuery.split("[\\s\\p{Z}\\p{Cntrl}]+")) {
            if (part.isEmpty()) {
                continue;
            }
            tokens.add(part.toLowerCase(Locale.ROOT));
        }
        return List.copyOf(tokens);
    }

    private static String escapeLike(String token) {
        StringBuilder escaped = new StringBuilder(token.length());
        for (int i = 0; i < token.length(); i++) {
            char ch = token.charAt(i);
            if (ch == LIKE_ESCAPE || ch == '%' || ch == '_') {
                escaped.append(LIKE_ESCAPE);
            }
            escaped.append(ch);
        }
        return escaped.toString();
    }
}
