package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * Real {@link CnyOrderSpendLookup} backed by {@code china_orders} and {@code china_order_items}.
 * Sums non-cancelled orders' CNY totals and each order's cent-rounded USD value in Java using
 * {@link RoundingMode#HALF_UP} so PostgreSQL and Oracle produce identical results.
 */
@Component
class ChinaOrderSpendLookup implements CnyOrderSpendLookup {

    private final ChinaOrderRepository orderRepository;

    ChinaOrderSpendLookup(ChinaOrderRepository orderRepository) {
        this.orderRepository = orderRepository;
    }

    @Override
    public OrderSpend totalNonCancelledSpend() {
        BigDecimal totalCny =
                BigDecimal.ZERO.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        BigDecimal totalUsd =
                BigDecimal.ZERO.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        for (ChinaOrderRepository.OrderSpendRow row :
                orderRepository.findNonCancelledOrderSpend(ChinaOrderStatus.cancelled)) {
            BigDecimal itemsCny = normalizeMoney(row.getItemsTotalCny());
            BigDecimal shippingCny = normalizeMoney(row.getChinaShippingCny());
            BigDecimal orderCny = itemsCny.add(shippingCny);
            BigDecimal orderUsd =
                    orderCny.divide(
                            row.getCnyPerUsd(),
                            CnyBalanceService.MONEY_SCALE,
                            RoundingMode.HALF_UP);
            totalCny = totalCny.add(orderCny);
            totalUsd = totalUsd.add(orderUsd);
        }
        return new OrderSpend(totalCny, totalUsd);
    }

    @Override
    public Optional<Instant> latestOrderCreatedAt() {
        return orderRepository.findLatestCreatedAtByStatusNot(ChinaOrderStatus.cancelled);
    }

    private static BigDecimal normalizeMoney(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(
                    CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        }
        return value.stripTrailingZeros()
                .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
    }
}
