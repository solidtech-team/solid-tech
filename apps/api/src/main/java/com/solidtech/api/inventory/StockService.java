package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.ProductService.StockFilter;
import com.solidtech.api.catalog.ProductService.VariantStockPageView;
import com.solidtech.api.catalog.ProductService.VariantStockView;
import com.solidtech.api.catalog.VariantStockService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.validation.constraints.NotBlank;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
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
            Long variantId,
            int quantityChange,
            int stockAfter,
            MovementReason reason,
            String note,
            String createdByName,
            Instant createdAt) {}

    public record StockMovementPageView(
            List<StockMovementView> items, int page, int size, long totalItems, int totalPages) {}

    /** A variant's stock with its newest movement, null when its stock never changed. */
    public record StockItemView(VariantStockView stock, StockMovementView lastChange) {}

    public record StockItemPageView(
            List<StockItemView> items, int page, int size, long totalItems, int totalPages) {}

    /** A count correction, damaged unit or gift, with the variant it changed. */
    public record ManualChangeView(VariantStockView variant, StockMovementView movement) {}

    /** {@code recentCount}: manual changes in the last {@link #RECENT}. */
    public record ManualChangePageView(
            List<ManualChangeView> items,
            int page,
            int size,
            long totalItems,
            int totalPages,
            long recentCount) {}

    /** The changes a person makes by hand; admins see every one (business-flow, Stock ledger). */
    private static final EnumSet<MovementReason> MANUAL_REASONS =
            EnumSet.of(
                    MovementReason.count_correction, MovementReason.damaged, MovementReason.gift);

    private static final Duration RECENT = Duration.ofDays(7);

    private final ProductService productService;
    private final VariantStockService variantStockService;
    private final StaffService staffService;
    private final StockMovementRepository movementRepository;
    private final Clock clock;

    StockService(
            ProductService productService,
            VariantStockService variantStockService,
            StaffService staffService,
            StockMovementRepository movementRepository,
            Clock clock) {
        this.productService = productService;
        this.variantStockService = variantStockService;
        this.staffService = staffService;
        this.movementRepository = movementRepository;
        this.clock = clock;
    }

    /** Lists variants with their stock. Only an admin sees archived ones (business-flow, Stock). */
    @Transactional(readOnly = true)
    public StockItemPageView list(
            String query, StockFilter filter, boolean isAdmin, Pageable pageable) {
        VariantStockPageView page = productService.searchStock(query, filter, isAdmin, pageable);
        return new StockItemPageView(
                withLastChange(page.items()),
                page.page(),
                page.size(),
                page.totalItems(),
                page.totalPages());
    }

    /** One variant's stock. To an employee an archived variant doesn't exist, as in the list. */
    @Transactional(readOnly = true)
    public StockItemView get(Long variantId, boolean isAdmin) {
        return withLastChange(List.of(getVariant(variantId, isAdmin))).getFirst();
    }

    /** Everything that changed a variant's stock, newest first. */
    @Transactional(readOnly = true)
    public StockMovementPageView listMovements(Long variantId, boolean isAdmin, Pageable pageable) {
        getVariant(variantId, isAdmin);
        Page<StockMovement> page =
                movementRepository.findByVariantIdOrderByIdDesc(variantId, withinReach(pageable));
        return new StockMovementPageView(
                toViews(page.getContent()),
                pageable.getPageNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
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
        int onHand = lockForManualChange(variantId, onHandSeen, isAdmin).onHand();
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
     * Takes units out of stock that broke or were given away, for an admin only. A damaged unit may
     * cut into reserved units, because it is gone from the shelf either way; a gift is a choice, so
     * it can only use available units (business-flow, Stock ledger).
     */
    @Transactional
    public StockMovementView recordRemoval(
            Long variantId,
            MovementReason reason,
            int quantity,
            int onHandSeen,
            @NotBlank String note,
            Long staffId) {
        if (reason != MovementReason.damaged && reason != MovementReason.gift) {
            throw new IllegalArgumentException("Not a removal: " + reason);
        }
        VariantStockView variant = lockForManualChange(variantId, onHandSeen, true);
        if (reason == MovementReason.gift && quantity > variant.available()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "INSUFFICIENT_STOCK",
                    "Variant " + variantId + " has " + variant.available() + " available");
        }
        // More than on hand is refused by the guarded update, with the same code.
        return record(variantId, -quantity, reason, note.strip(), staffId);
    }

    /** Every count correction, damaged unit and gift, newest first, for admins. */
    @Transactional(readOnly = true)
    public ManualChangePageView listManualChanges(Pageable pageable) {
        Page<StockMovement> page =
                movementRepository.findByReasonInOrderByCreatedAtDescIdDesc(
                        MANUAL_REASONS, withinReach(pageable));
        List<StockMovementView> movements = toViews(page.getContent());
        Map<Long, VariantStockView> variantsById =
                productService
                        .stockByIds(
                                movements.stream()
                                        .map(StockMovementView::variantId)
                                        .distinct()
                                        .toList())
                        .stream()
                        .collect(
                                Collectors.toMap(VariantStockView::variantId, Function.identity()));
        return new ManualChangePageView(
                movements.stream()
                        .map(movement ->
                                new ManualChangeView(
                                        variantsById.get(movement.variantId()), movement))
                        .toList(),
                pageable.getPageNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages(),
                movementRepository.countByReasonInAndCreatedAtGreaterThanEqual(
                        MANUAL_REASONS, clock.instant().minus(RECENT)));
    }

    /**
     * The same rows for a page past the last offset a database query takes: there are none, but
     * asking for that page would fail.
     */
    private static Pageable withinReach(Pageable pageable) {
        int size = pageable.getPageSize();
        return pageable.getOffset() <= Integer.MAX_VALUE
                ? pageable
                : PageRequest.of(Integer.MAX_VALUE / size, size, pageable.getSort());
    }

    /**
     * Makes every change to this variant wait its turn, then checks that the person may change it
     * and that the number they acted on is still the current one. Returns the variant's stock.
     */
    private VariantStockView lockForManualChange(Long variantId, int onHandSeen, boolean isAdmin) {
        // The lock comes first: see VariantStockService.lockOnHand.
        int onHand = variantStockService.lockOnHand(variantId);
        VariantStockView variant = getVariant(variantId, isAdmin);
        if (onHand != onHandSeen) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "STOCK_CHANGED",
                    "Variant " + variantId + " has " + onHand + " on hand, not " + onHandSeen);
        }
        return variant;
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

    private VariantStockView getVariant(Long variantId, boolean isAdmin) {
        return productService.stockByIds(List.of(variantId)).stream()
                .filter(variant -> isAdmin || variant.isActive())
                .findFirst()
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Variant " + variantId + " not found"));
    }

    private List<StockItemView> withLastChange(List<VariantStockView> variants) {
        List<Long> variantIds = variants.stream().map(VariantStockView::variantId).toList();
        Map<Long, StockMovementView> lastByVariantId =
                toViews(movementRepository.findLastByVariantIds(variantIds)).stream()
                        .collect(
                                Collectors.toMap(
                                        StockMovementView::variantId, Function.identity()));
        return variants.stream()
                .map(variant ->
                        new StockItemView(variant, lastByVariantId.get(variant.variantId())))
                .toList();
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
                                movement.getVariantId(),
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
