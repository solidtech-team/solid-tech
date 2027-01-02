package com.solidtech.api.inventory;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.catalog.VariantStockService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.settings.SettingKey;
import com.solidtech.api.settings.SettingsService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Public service for the units that website orders hold. An order's status never proves that its
 * hold is still running, because the order expires a little later than the hold: lock the order,
 * then check the hold itself. All active reservations of one order share one end time, so they are
 * extended together: the order expires as soon as one of them ends.
 */
@Service
public class ReservationService {

    /** One order line to hold units for. */
    public record HoldLine(Long orderItemId, Long variantId, int quantity) {}

    /** The end time of a hold that runs until staff confirm or cancel the order. */
    private static final Instant UNTIL_HANDLED = Instant.parse("9999-12-31T00:00:00Z");

    private final StockReservationRepository repository;
    private final VariantStockService variantStockService;
    private final ProductService productService;
    private final SettingsService settingsService;
    private final Clock clock;

    ReservationService(
            StockReservationRepository repository,
            VariantStockService variantStockService,
            ProductService productService,
            SettingsService settingsService,
            Clock clock) {
        this.repository = repository;
        this.variantStockService = variantStockService;
        this.productService = productService;
        this.settingsService = settingsService;
        this.clock = clock;
    }

    /**
     * Reserves every line of an order for {@code reservation_minutes}, or none of them: an archived
     * variant or too few available units refuses the whole order (business-flow, Reservations and
     * overselling). The caller locks the order first and saves its lines and status in the same
     * transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void hold(Long orderId, List<HoldLine> lines) {
        // A variant can be on several lines, and its units are counted together. Sorted by id, so
        // two orders lock the variants they share in the same order and never wait in a circle.
        TreeMap<Long, Long> quantityByVariantId =
                lines.stream()
                        .collect(
                                Collectors.groupingBy(
                                        HoldLine::variantId,
                                        TreeMap::new,
                                        Collectors.summingLong(HoldLine::quantity)));
        quantityByVariantId.keySet().forEach(variantStockService::lockOnHand);
        requireAvailable(quantityByVariantId);

        Instant expiresAt =
                clock.instant()
                        .plus(
                                Duration.ofMinutes(
                                        settingsService.getInt(SettingKey.reservation_minutes)));
        repository.saveAll(
                lines.stream()
                        .map(line ->
                                new StockReservation(
                                        orderId,
                                        line.orderItemId(),
                                        line.variantId(),
                                        line.quantity(),
                                        expiresAt))
                        .toList());
    }

    /**
     * Keeps the units of an order that gets a payment held until staff confirm or cancel it, or
     * refuses when its hold has ended, because the units may be promised to someone else by then
     * (business-flow, Reservations and overselling). The caller locks the order first and saves the
     * payment in the same transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void keepUntilHandled(Long orderId) {
        repository.findActiveVariantIds(orderId).forEach(variantStockService::lockOnHand);
        // Read after the locks: while this waited, the hold may have ended and another order may
        // have taken the units. The database's own time won't do, because PostgreSQL's stands still
        // from the start of the transaction.
        Instant now = clock.instant();
        if (repository.moveEndOfRunningHolds(orderId, now, UNTIL_HANDLED) == 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ORDER_HOLD_ENDED",
                    "The hold of order " + orderId + " has ended");
        }
    }

    /** The orders that still have an active reservation although its time has passed. */
    @Transactional(readOnly = true)
    public List<Long> orderIdsWithEndedHolds() {
        return repository.findOrderIdsWithEndedHolds();
    }

    /**
     * Expires the order's reservations whose time has passed, and returns how many there were: 0
     * when the hold was extended or used in the meantime. The caller locks the order first and
     * changes its status in the same transaction.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public int expireEndedHolds(Long orderId) {
        return repository.expireEndedHolds(orderId);
    }

    private void requireAvailable(Map<Long, Long> quantityByVariantId) {
        List<Long> unavailable =
                productService.stockByIds(quantityByVariantId.keySet()).stream()
                        .filter(variant ->
                                !variant.isActive()
                                        || quantityByVariantId.get(variant.variantId())
                                                > variant.available())
                        .map(ProductService.VariantStockView::variantId)
                        .sorted()
                        .toList();
        if (!unavailable.isEmpty()) {
            // Customers see this answer too, so it never says how many units are left.
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "ITEMS_UNAVAILABLE",
                    "Variants "
                            + unavailable
                            + " are archived or don't have enough available units");
        }
    }
}
