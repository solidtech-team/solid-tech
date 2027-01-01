package com.solidtech.api.settings;

import com.solidtech.api.platform.web.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for delivery methods; other modules talk through this service only. */
@Service
public class DeliveryMethodService {

    private static final Pattern MONEY_PATTERN = Pattern.compile("^\\d{1,8}(\\.\\d{1,2})?$");
    private static final Pattern TIME_PATTERN = Pattern.compile("^([01]\\d|2[0-3]):[0-5]\\d$");
    private static final int MAX_TRANSIT_DAYS = 365;

    /** Read model of one delivery method, including its default cost (admin only). */
    public record DeliveryMethodView(
            Long id,
            String code,
            String name,
            DeliveryZone zone,
            BigDecimal defaultFee,
            BigDecimal defaultCost,
            CostPayer costPaidBy,
            boolean allowsPayOnDelivery,
            Integer transitDays,
            String sameDayCutoff,
            boolean isActive) {}

    private final DeliveryMethodRepository repository;

    DeliveryMethodService(DeliveryMethodRepository repository) {
        this.repository = repository;
    }

    /** Returns every delivery method in display order. */
    @Transactional(readOnly = true)
    public List<DeliveryMethodView> listAll() {
        return repository.findAllByOrderByIdAsc().stream()
                .map(DeliveryMethodService::toView)
                .toList();
    }

    /** Updates one delivery method's editable attributes and transit rule. */
    @Transactional
    public DeliveryMethodView update(
            Long id,
            String rawName,
            DeliveryZone zone,
            String rawDefaultFee,
            String rawDefaultCost,
            CostPayer costPaidBy,
            boolean allowsPayOnDelivery,
            Integer transitDays,
            String rawSameDayCutoff,
            boolean isActive) {
        DeliveryMethod method =
                repository
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "DELIVERY_METHOD_NOT_FOUND",
                                        "Delivery method " + id + " was not found."));

        String name = normalizeName(rawName);
        BigDecimal defaultFee = parseMoney("defaultFee", rawDefaultFee);
        BigDecimal defaultCost = parseMoney("defaultCost", rawDefaultCost);
        if (transitDays != null && (transitDays < 0 || transitDays > MAX_TRANSIT_DAYS)) {
            throw invalid("Transit days must be between 0 and " + MAX_TRANSIT_DAYS + ".");
        }
        String sameDayCutoff = normalizeCutoff(rawSameDayCutoff);
        if (sameDayCutoff != null && (transitDays == null || transitDays == 0)) {
            throw invalid("Set transit days above 0 before adding a same-day cutoff.");
        }

        method.update(
                name,
                zone,
                defaultFee,
                defaultCost,
                costPaidBy,
                allowsPayOnDelivery,
                transitDays,
                sameDayCutoff,
                isActive);
        return toView(repository.saveAndFlush(method));
    }

    private static String normalizeName(String raw) {
        if (raw == null || raw.isBlank()) {
            throw invalid("Delivery method name must not be blank.");
        }
        String trimmed = raw.strip();
        if (trimmed.length() > 100) {
            throw invalid("Delivery method name must be 100 characters or fewer.");
        }
        return trimmed;
    }

    private static BigDecimal parseMoney(String field, String raw) {
        if (raw == null || raw.isBlank()) {
            throw invalid(field + " is required.");
        }
        String trimmed = raw.strip();
        if (!MONEY_PATTERN.matcher(trimmed).matches()) {
            throw invalid(field + " must be a USD amount with up to 2 decimal places.");
        }
        return new BigDecimal(trimmed).setScale(2, RoundingMode.UNNECESSARY);
    }

    private static String normalizeCutoff(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.strip();
        if (!TIME_PATTERN.matcher(trimmed).matches()) {
            throw invalid("Same-day cutoff must be in 24-hour HH:MM format.");
        }
        return trimmed;
    }

    private static ApiException invalid(String detail) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DELIVERY_METHOD", detail);
    }

    private static DeliveryMethodView toView(DeliveryMethod method) {
        return new DeliveryMethodView(
                method.getId(),
                method.getCode(),
                method.getName(),
                method.getZone(),
                method.getDefaultFee(),
                method.getDefaultCost(),
                method.getCostPaidBy(),
                method.isAllowsPayOnDelivery(),
                method.getTransitDays(),
                method.getSameDayCutoff(),
                method.isActive());
    }
}
