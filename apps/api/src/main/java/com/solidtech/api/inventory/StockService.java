package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.StockFilter;
import com.solidtech.api.catalog.ProductService.VariantStockPageView;
import com.solidtech.api.catalog.ProductService.VariantStockView;
import com.solidtech.api.catalog.VariantStockService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

/** Public service for stock; other modules talk through this service only. */
@Service
@Validated
public class StockService {

    /** One line of a variant's ledger; {@code createdByName} is null when the system did it. */
    public record StockMovementView(
            Long id,
            int quantityChange,
            int stockAfter,
            MovementReason reason,
            String note,
            String createdByName,
            Instant createdAt) {}

    private final ProductService productService;
    private final VariantStockService variantStockService;
    private final StaffService staffService;
    private final StockMovementRepository movementRepository;

    StockService(
            ProductService productService,
            VariantStockService variantStockService,
            StaffService staffService,
            StockMovementRepository movementRepository) {
        this.productService = productService;
        this.variantStockService = variantStockService;
        this.staffService = staffService;
        this.movementRepository = movementRepository;
    }

    /** Lists variants with their stock. Only an admin sees archived ones (business-flow, Stock). */
    @Transactional(readOnly = true)
    public VariantStockPageView list(
            String query, StockFilter filter, boolean isAdmin, Pageable pageable) {
        return productService.searchStock(query, filter, isAdmin, pageable);
    }

    /** One variant's stock. To an employee an archived variant doesn't exist, as in the list. */
    @Transactional(readOnly = true)
    public VariantStockView get(Long variantId, boolean isAdmin) {
        return productService.stockByIds(List.of(variantId)).stream()
                .filter(variant -> isAdmin || variant.isActive())
                .findFirst()
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Variant " + variantId + " not found"));
    }

    /**
     * Sets a variant's stock to what was counted on the shelf, as a movement for the difference. It
     * may cut into reserved units, because it records what is really there (business-flow, Stock
     * ledger).
     */
    @Transactional
    public StockMovementView correctCount(
            Long variantId,
            int countedQuantity,
            int onHandSeen,
            @NotBlank String note,
            Long staffId,
            boolean isAdmin) {
        int onHand = lockForManualChange(variantId, onHandSeen, isAdmin);
        if (countedQuantity == onHand) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "COUNT_UNCHANGED",
                    "Variant " + variantId + " already has " + onHand + " on hand");
        }
        return record(
                variantId,
                countedQuantity - onHand,
                MovementReason.count_correction,
                note.strip(),
                staffId);
    }

    /**
     * Makes every change to this variant wait its turn, then checks that the person may change it
     * and that the number they acted on is still the current one. Returns the stock on hand.
     */
    private int lockForManualChange(Long variantId, int onHandSeen, boolean isAdmin) {
        // The lock comes first: see VariantStockService.lockOnHand.
        int onHand = variantStockService.lockOnHand(variantId);
        get(variantId, isAdmin);
        if (onHand != onHandSeen) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "STOCK_CHANGED",
                    "Variant " + variantId + " has " + onHand + " on hand, not " + onHandSeen);
        }
        return onHand;
    }

    /** The one place stock changes: the new stock on hand and its movement, saved together. */
    private StockMovementView record(
            Long variantId, int change, MovementReason reason, String note, Long staffId) {
        int stockAfter = variantStockService.change(variantId, change);
        StockMovement movement =
                movementRepository.save(
                        new StockMovement(variantId, change, stockAfter, reason, note, staffId));
        return toViews(List.of(movement)).getFirst();
    }

    private List<StockMovementView> toViews(List<StockMovement> movements) {
        Map<Long, String> names =
                staffService.namesById(
                        movements.stream()
                                .map(StockMovement::getCreatedBy)
                                .filter(Objects::nonNull)
                                .distinct()
                                .toList());
        return movements.stream()
                .map(movement ->
                        new StockMovementView(
                                movement.getId(),
                                movement.getQuantityChange(),
                                movement.getStockAfter(),
                                movement.getReason(),
                                movement.getNote(),
                                movement.getCreatedBy() == null
                                        ? null
                                        : names.get(movement.getCreatedBy()),
                                movement.getCreatedAt()))
                .toList();
    }
}
