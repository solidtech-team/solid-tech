package com.solidtech.api.catalog;

import com.solidtech.api.platform.web.ApiException;
import jakarta.persistence.EntityManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The only way to change a variant's stock on hand. For {@code inventory} alone, which writes the
 * stock movement in the same transaction: that is why both methods refuse to run outside one. Every
 * other module goes through {@code inventory}.
 */
@Service
public class VariantStockService {

    private final ProductVariantRepository repository;
    private final EntityManager entityManager;

    VariantStockService(ProductVariantRepository repository, EntityManager entityManager) {
        this.repository = repository;
        this.entityManager = entityManager;
    }

    /**
     * Locks the variant until the transaction ends, so changes to its stock happen in turn, and
     * returns its stock on hand. The variant's stock, price and archived flag are current for the
     * rest of the transaction, even when it had read the variant before. Numbers taken from that
     * earlier read may be old.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public int lockOnHand(Long variantId) {
        ProductVariant variant =
                repository
                        .findByIdForUpdate(variantId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Variant " + variantId + " not found"));
        // Hibernate keeps the values of a variant the transaction had already read.
        entityManager.refresh(variant);
        return variant.getStockOnHand();
    }

    /** Adds {@code change} (negative to take stock out) and returns the new stock on hand. */
    @Transactional(propagation = Propagation.MANDATORY)
    public int change(Long variantId, int change) {
        if (repository.changeStockOnHand(variantId, change) == 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "INSUFFICIENT_STOCK",
                    "Variant "
                            + variantId
                            + " doesn't have enough stock for a change of "
                            + change);
        }
        return repository.findStockOnHand(variantId);
    }
}
