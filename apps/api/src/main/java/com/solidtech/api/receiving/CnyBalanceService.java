package com.solidtech.api.receiving;

import java.math.BigDecimal;
import java.math.RoundingMode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Public service for the Alipay CNY balance, its USD value, weighted average CNY/USD rate, and the
 * balance concurrency lock (docs/business-flow.md, "Receiving and costing", step 2). Shared by CNY
 * top-ups (RCV-4) and China orders (RCV-5).
 */
@Service
public class CnyBalanceService {

    static final int MONEY_SCALE = 2;
    static final int RATE_SCALE = 6;

    public record CnyBalanceView(
            BigDecimal cnyBalance, BigDecimal usdValue, BigDecimal averageRate) {}

    private final CnyTopupRepository topupRepository;
    private final CnyBalanceLockRepository lockRepository;
    private final CnyOrderSpendLookup orderSpendLookup;

    CnyBalanceService(
            CnyTopupRepository topupRepository,
            CnyBalanceLockRepository lockRepository,
            CnyOrderSpendLookup orderSpendLookup) {
        this.topupRepository = topupRepository;
        this.lockRepository = lockRepository;
        this.orderSpendLookup = orderSpendLookup;
    }

    /**
     * Acquires {@code SELECT ... FOR UPDATE} on the fixed {@code cny_balance_lock} row inside the
     * active transaction so two admins cannot save a top-up, China order or cancel concurrently and
     * overdraw the balance.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockBalance() {
        lockRepository
                .findByIdForUpdate(CnyBalanceLock.SINGLE_ROW_ID)
                .orElseThrow(() ->
                        new IllegalStateException(
                                "cny_balance_lock row "
                                        + CnyBalanceLock.SINGLE_ROW_ID
                                        + " is missing"));
    }

    /**
     * Computes the current CNY balance, its USD value, and the weighted average CNY/USD rate (6
     * decimals, HALF_UP). Returns {@code null} for {@code averageRate} when the balance is zero.
     */
    @Transactional(readOnly = true)
    public CnyBalanceView currentBalance() {
        CnyTopupRepository.TopupTotals topups = topupRepository.sumTotals();
        CnyOrderSpendLookup.OrderSpend spent = orderSpendLookup.totalNonCancelledSpend();

        BigDecimal totalTopupCny = normalizeMoney(topups.getTotalCny());
        BigDecimal totalTopupUsd = normalizeMoney(topups.getTotalUsd());
        BigDecimal cnyBalance =
                totalTopupCny
                        .subtract(normalizeMoney(spent.cnySpent()))
                        .setScale(MONEY_SCALE, RoundingMode.UNNECESSARY);
        BigDecimal usdValue =
                totalTopupUsd
                        .subtract(normalizeMoney(spent.usdSpent()))
                        .setScale(MONEY_SCALE, RoundingMode.UNNECESSARY);

        BigDecimal averageRate =
                cnyBalance.signum() > 0 && usdValue.signum() > 0
                        ? computeRate(cnyBalance, usdValue)
                        : null;
        return new CnyBalanceView(cnyBalance, usdValue, averageRate);
    }

    /** Computes CNY per 1 USD rounded half-up to 6 decimals (docs/business-flow.md, Numbers). */
    static BigDecimal computeRate(BigDecimal cnyAmount, BigDecimal usdAmount) {
        return cnyAmount.divide(usdAmount, RATE_SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal normalizeMoney(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO.setScale(MONEY_SCALE, RoundingMode.UNNECESSARY);
        }
        return value.setScale(MONEY_SCALE, RoundingMode.UNNECESSARY);
    }
}
