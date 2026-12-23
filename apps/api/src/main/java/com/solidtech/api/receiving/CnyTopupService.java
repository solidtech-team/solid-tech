package com.solidtech.api.receiving;

import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.persistence.EntityManager;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

/**
 * Public service for recording and listing USD-to-CNY Alipay top-ups (docs/business-flow.md,
 * "Receiving and costing", step 2). Admin only.
 */
@Service
@Validated
public class CnyTopupService {

    public record CnyTopupView(
            Long id,
            LocalDate toppedUpOn,
            BigDecimal usdAmount,
            BigDecimal cnyAmount,
            BigDecimal rate,
            String note,
            boolean editable,
            Long createdBy,
            String createdByName,
            Instant createdAt) {}

    public record CnyTopupSummaryView(
            CnyBalanceService.CnyBalanceView balance, List<CnyTopupView> items) {}

    private final CnyTopupRepository repository;
    private final CnyBalanceService balanceService;
    private final CnyOrderSpendLookup orderSpendLookup;
    private final StaffService staffService;
    private final EntityManager entityManager;

    CnyTopupService(
            CnyTopupRepository repository,
            CnyBalanceService balanceService,
            CnyOrderSpendLookup orderSpendLookup,
            StaffService staffService,
            EntityManager entityManager) {
        this.repository = repository;
        this.balanceService = balanceService;
        this.orderSpendLookup = orderSpendLookup;
        this.staffService = staffService;
        this.entityManager = entityManager;
    }

    /** Lists the current CNY balance summary and every top-up, newest first. */
    @Transactional(readOnly = true)
    public CnyTopupSummaryView listWithBalance() {
        CnyBalanceService.CnyBalanceView balance = balanceService.currentBalance();
        List<CnyTopup> topups = repository.findAllByOrderByToppedUpOnDescCreatedAtDescIdDesc();
        Optional<Instant> latestOrderAt = orderSpendLookup.latestOrderCreatedAt();
        Map<Long, String> names = loadStaffNames(topups);
        List<CnyTopupView> items =
                topups.stream().map(t -> toView(t, names, latestOrderAt)).toList();
        return new CnyTopupSummaryView(balance, items);
    }

    /**
     * Records a new USD-to-CNY top-up under the balance lock and returns it with its exchange rate
     * (CNY divided by USD, 6 decimals HALF_UP).
     */
    @Transactional
    public CnyTopupView create(
            @NotNull LocalDate toppedUpOn,
            @NotNull @Positive BigDecimal usdAmount,
            @NotNull @Positive BigDecimal cnyAmount,
            String note,
            Long createdBy) {
        balanceService.lockBalance();
        BigDecimal scaledUsd =
                usdAmount.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        BigDecimal scaledCny =
                cnyAmount.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        CnyTopup created =
                repository.saveAndFlush(
                        new CnyTopup(toppedUpOn, scaledUsd, scaledCny, cleanNote(note), createdBy));
        entityManager.refresh(created);
        return toView(
                created,
                staffService.namesById(Set.of(createdBy)),
                orderSpendLookup.latestOrderCreatedAt());
    }

    /**
     * Edits an existing top-up under the balance lock. Refused with 409 {@code CNY_TOPUP_LOCKED}
     * once a China order has been saved after this top-up (docs/business-flow.md, "Receiving and
     * costing", Corrections).
     */
    @Transactional
    public CnyTopupView update(
            Long id,
            @NotNull LocalDate toppedUpOn,
            @NotNull @Positive BigDecimal usdAmount,
            @NotNull @Positive BigDecimal cnyAmount,
            String note) {
        balanceService.lockBalance();
        CnyTopup topup = findTopup(id);
        Optional<Instant> latestOrderAt = orderSpendLookup.latestOrderCreatedAt();
        if (!isEditable(topup.getCreatedAt(), latestOrderAt)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CNY_TOPUP_LOCKED",
                    "CNY top-up " + id + " cannot be edited after a China order was saved");
        }
        BigDecimal scaledUsd =
                usdAmount.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        BigDecimal scaledCny =
                cnyAmount.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        topup.update(toppedUpOn, scaledUsd, scaledCny, cleanNote(note));
        repository.saveAndFlush(topup);
        return toView(topup, staffService.namesById(Set.of(topup.getCreatedBy())), latestOrderAt);
    }

    private CnyTopup findTopup(Long id) {
        return repository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "CNY top-up " + id + " not found"));
    }

    private Map<Long, String> loadStaffNames(List<CnyTopup> topups) {
        Set<Long> staffIds = new HashSet<>();
        for (CnyTopup topup : topups) {
            staffIds.add(topup.getCreatedBy());
        }
        return staffService.namesById(staffIds);
    }

    private CnyTopupView toView(
            CnyTopup topup, Map<Long, String> staffNames, Optional<Instant> latestOrderAt) {
        BigDecimal usd =
                topup.getUsdAmount()
                        .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        BigDecimal cny =
                topup.getCnyAmount()
                        .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
        boolean editable = isEditable(topup.getCreatedAt(), latestOrderAt);
        return new CnyTopupView(
                topup.getId(),
                topup.getToppedUpOn(),
                usd,
                cny,
                CnyBalanceService.computeRate(cny, usd),
                topup.getNote(),
                editable,
                topup.getCreatedBy(),
                staffNames.getOrDefault(topup.getCreatedBy(), ""),
                topup.getCreatedAt());
    }

    static boolean isEditable(Instant topupCreatedAt, Optional<Instant> latestOrderAt) {
        return latestOrderAt.isEmpty() || !latestOrderAt.get().isAfter(topupCreatedAt);
    }

    private static String cleanNote(String note) {
        if (note == null) {
            return null;
        }
        String trimmed = note.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
