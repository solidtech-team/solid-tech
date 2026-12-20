package com.solidtech.api.catalog;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.CommonAbstractCriteria;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Repository;

/**
 * Criteria-based active variant search across product names and option values (business-flow,
 * Catalog). Built with standard JPA Criteria so the exact same query runs on PostgreSQL and Oracle.
 */
@Repository
class VariantSearchQuery {

    private static final int MAX_TOKENS = 10;
    private static final char LIKE_ESCAPE = '\\';

    record MatchedVariantRow(ProductVariant variant, String productName) {}

    private final EntityManager entityManager;

    VariantSearchQuery(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    Page<MatchedVariantRow> searchActive(String rawQuery, Pageable pageable) {
        List<String> tokens = tokenize(rawQuery);
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();

        long totalItems = countMatches(cb, tokens);
        if (totalItems == 0 || pageable.getOffset() >= totalItems) {
            return new PageImpl<>(List.of(), pageable, totalItems);
        }

        CriteriaQuery<Tuple> dataQuery = cb.createTupleQuery();
        Root<ProductVariant> variant = dataQuery.from(ProductVariant.class);
        Root<Product> product = dataQuery.from(Product.class);
        dataQuery.multiselect(variant.alias("variant"), product.get("name").alias("productName"));
        dataQuery.where(buildPredicates(cb, dataQuery, variant, product, tokens));
        dataQuery.orderBy(
                cb.asc(cb.lower(product.get("name"))),
                cb.asc(product.get("id")),
                cb.asc(variant.get("id")));

        TypedQuery<Tuple> typedQuery = entityManager.createQuery(dataQuery);
        typedQuery.setFirstResult((int) pageable.getOffset());
        typedQuery.setMaxResults(pageable.getPageSize());

        List<MatchedVariantRow> rows =
                typedQuery.getResultList().stream()
                        .map(tuple ->
                                new MatchedVariantRow(
                                        tuple.get("variant", ProductVariant.class),
                                        tuple.get("productName", String.class)))
                        .toList();
        return new PageImpl<>(rows, pageable, totalItems);
    }

    private long countMatches(CriteriaBuilder cb, List<String> tokens) {
        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<ProductVariant> variant = countQuery.from(ProductVariant.class);
        Root<Product> product = countQuery.from(Product.class);
        countQuery.select(cb.count(variant.get("id")));
        countQuery.where(buildPredicates(cb, countQuery, variant, product, tokens));
        Long count = entityManager.createQuery(countQuery).getSingleResult();
        return count != null ? count : 0L;
    }

    private static Predicate[] buildPredicates(
            CriteriaBuilder cb,
            CommonAbstractCriteria query,
            Root<ProductVariant> variant,
            Root<Product> product,
            List<String> tokens) {
        List<Predicate> predicates = new ArrayList<>(3 + tokens.size());
        predicates.add(cb.equal(variant.get("productId"), product.get("id")));
        predicates.add(cb.isTrue(variant.get("isActive")));
        predicates.add(cb.isTrue(product.get("isActive")));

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
        if (rawQuery == null || rawQuery.isBlank()) {
            return List.of();
        }
        Set<String> tokens = new LinkedHashSet<>();
        for (String part : rawQuery.trim().split("\\s+")) {
            if (part.isEmpty()) {
                continue;
            }
            tokens.add(part.toLowerCase(Locale.ROOT));
            if (tokens.size() >= MAX_TOKENS) {
                break;
            }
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
