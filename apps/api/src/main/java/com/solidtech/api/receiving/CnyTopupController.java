package com.solidtech.api.receiving;

import com.solidtech.api.generated.api.CnyTopupsApi;
import com.solidtech.api.generated.model.CnyBalance;
import com.solidtech.api.generated.model.CnyTopup;
import com.solidtech.api.generated.model.CnyTopupListResponse;
import com.solidtech.api.generated.model.CreateCnyTopupRequest;
import com.solidtech.api.generated.model.UpdateCnyTopupRequest;
import com.solidtech.api.platform.security.CurrentStaff;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * CNY Alipay top-ups and balance summary are admin-only (docs/business-flow.md, "Receiving and
 * costing", step 2). Employees receive 403 FORBIDDEN on every endpoint.
 */
@RestController
class CnyTopupController implements CnyTopupsApi {

    private final CnyTopupService service;
    private final CurrentStaff currentStaff;

    CnyTopupController(CnyTopupService service, CurrentStaff currentStaff) {
        this.service = service;
        this.currentStaff = currentStaff;
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CnyTopupListResponse> listCnyTopups() {
        CnyTopupService.CnyTopupSummaryView summary = service.listWithBalance();
        List<CnyTopup> items = summary.items().stream().map(CnyTopupController::toModel).toList();
        return ResponseEntity.ok(
                new CnyTopupListResponse(toBalanceModel(summary.balance()), items));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CnyTopup> createCnyTopup(CreateCnyTopupRequest request) {
        CnyTopupService.CnyTopupView created =
                service.create(
                        request.getToppedUpOn(),
                        parseMoney(request.getUsdAmount()),
                        parseMoney(request.getCnyAmount()),
                        request.getNote(),
                        currentStaff.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(toModel(created));
    }

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CnyTopup> updateCnyTopup(Long id, UpdateCnyTopupRequest request) {
        CnyTopupService.CnyTopupView updated =
                service.update(
                        id,
                        request.getToppedUpOn(),
                        parseMoney(request.getUsdAmount()),
                        parseMoney(request.getCnyAmount()),
                        request.getNote());
        return ResponseEntity.ok(toModel(updated));
    }

    private static BigDecimal parseMoney(String raw) {
        return new BigDecimal(raw)
                .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
    }

    private static String formatMoney(BigDecimal value) {
        return value.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY)
                .toPlainString();
    }

    private static String formatRate(BigDecimal value) {
        return value.setScale(CnyBalanceService.RATE_SCALE, RoundingMode.UNNECESSARY)
                .toPlainString();
    }

    private static CnyBalance toBalanceModel(CnyBalanceService.CnyBalanceView view) {
        return new CnyBalance(
                formatMoney(view.cnyBalance()),
                formatMoney(view.usdValue()),
                view.averageRate() != null ? formatRate(view.averageRate()) : null);
    }

    private static CnyTopup toModel(CnyTopupService.CnyTopupView view) {
        return new CnyTopup(
                view.id(),
                view.toppedUpOn(),
                formatMoney(view.usdAmount()),
                formatMoney(view.cnyAmount()),
                formatRate(view.rate()),
                view.note(),
                view.editable(),
                view.createdBy(),
                view.createdByName(),
                OffsetDateTime.ofInstant(view.createdAt(), ZoneOffset.UTC));
    }
}
