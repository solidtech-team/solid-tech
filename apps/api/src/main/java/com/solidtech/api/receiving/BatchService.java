package com.solidtech.api.receiving;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.persistence.EntityManager;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.validation.annotation.Validated;

/**
 * Public service for forwarder batches and their China order parcels (docs/business-flow.md,
 * "Receiving and costing", step 4). Generates daily {@code B-YYMMDD-NN} batch codes using the Phnom
 * Penh date from {@code platform/time}.
 */
@Service
@Validated
public class BatchService {

    static final int WEIGHT_SCALE = 3;
    private static final ZoneId PHNOM_PENH = ZoneId.of("Asia/Phnom_Penh");
    private static final DateTimeFormatter CODE_DATE_FORMAT = DateTimeFormatter.ofPattern("yyMMdd");
    private static final int MAX_CODE_ATTEMPTS = 10;

    public record BatchSummaryView(
            Long id,
            String batchCode,
            Long forwarderId,
            String forwarderName,
            FeeBasis feeBasis,
            String forwarderTracking,
            BatchStatus status,
            BigDecimal feeUsd,
            BigDecimal totalWeightKg,
            LocalDate sentOn,
            LocalDate arrivedOn,
            int parcelCount,
            Long createdBy,
            String createdByName,
            Instant createdAt) {}

    public record BatchPageView(
            List<BatchSummaryView> items, int page, int size, long totalItems, int totalPages) {}

    public record BatchParcelView(
            Long id,
            Long batchId,
            Long chinaOrderId,
            ChinaPlatform platform,
            String platformOrderNo,
            LocalDate orderedOn,
            ChinaOrderStatus chinaOrderStatus,
            int itemCount,
            int totalQuantity,
            BigDecimal totalCny,
            BigDecimal totalUsd,
            List<ChinaOrderService.ChinaOrderSummaryItemView> itemsSummary,
            List<ChinaOrderService.ChinaOrderTrackingSummaryView> trackingNumbers,
            BigDecimal weightKg,
            BigDecimal feeShareUsd) {}

    public record BatchDetailView(
            Long id,
            String batchCode,
            Long forwarderId,
            String forwarderName,
            FeeBasis feeBasis,
            String forwarderTracking,
            BatchStatus status,
            BigDecimal feeUsd,
            BigDecimal totalWeightKg,
            LocalDate sentOn,
            LocalDate arrivedOn,
            Long costedBy,
            String costedByName,
            Instant costedAt,
            String note,
            boolean editable,
            boolean canSend,
            List<BatchParcelView> parcels,
            Long createdBy,
            String createdByName,
            Instant createdAt) {}

    private final BatchRepository batchRepository;
    private final BatchParcelRepository parcelRepository;
    private final ForwarderRepository forwarderRepository;
    private final ChinaOrderRepository chinaOrderRepository;
    private final ChinaOrderItemRepository chinaOrderItemRepository;
    private final ChinaTrackingNumberRepository chinaTrackingRepository;
    private final ProductService productService;
    private final StaffService staffService;
    private final Clock clock;
    private final EntityManager entityManager;
    private final TransactionTemplate requiresNewTransaction;

    BatchService(
            BatchRepository batchRepository,
            BatchParcelRepository parcelRepository,
            ForwarderRepository forwarderRepository,
            ChinaOrderRepository chinaOrderRepository,
            ChinaOrderItemRepository chinaOrderItemRepository,
            ChinaTrackingNumberRepository chinaTrackingRepository,
            ProductService productService,
            StaffService staffService,
            Clock clock,
            EntityManager entityManager,
            PlatformTransactionManager transactionManager) {
        this.batchRepository = batchRepository;
        this.parcelRepository = parcelRepository;
        this.forwarderRepository = forwarderRepository;
        this.chinaOrderRepository = chinaOrderRepository;
        this.chinaOrderItemRepository = chinaOrderItemRepository;
        this.chinaTrackingRepository = chinaTrackingRepository;
        this.productService = productService;
        this.staffService = staffService;
        this.clock = clock;
        this.entityManager = entityManager;
        this.requiresNewTransaction = new TransactionTemplate(transactionManager);
        this.requiresNewTransaction.setPropagationBehavior(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Lists batches newest first with optional search, status and forwarder filters. */
    @Transactional(readOnly = true)
    public BatchPageView list(String q, BatchStatus status, Long forwarderId, Pageable pageable) {
        String trimmed = q == null ? "" : q.strip();
        boolean hasSearch = !trimmed.isEmpty();
        String pattern = hasSearch ? likePattern(trimmed) : "";

        Page<Batch> page =
                batchRepository.findFiltered(status, forwarderId, hasSearch, pattern, pageable);
        List<Batch> batches = page.getContent();
        if (batches.isEmpty()) {
            return new BatchPageView(
                    List.of(),
                    page.getNumber(),
                    page.getSize(),
                    page.getTotalElements(),
                    page.getTotalPages());
        }

        Set<Long> batchIds = new LinkedHashSet<>();
        Set<Long> forwarderIds = new LinkedHashSet<>();
        Set<Long> staffIds = new LinkedHashSet<>();
        for (Batch batch : batches) {
            batchIds.add(batch.getId());
            forwarderIds.add(batch.getForwarderId());
            staffIds.add(batch.getCreatedBy());
        }

        Map<Long, String> forwarderNames = new HashMap<>();
        for (Forwarder forwarder : forwarderRepository.findAllById(forwarderIds)) {
            forwarderNames.put(forwarder.getId(), forwarder.getName());
        }
        Map<Long, Integer> parcelCounts = new HashMap<>();
        for (BatchParcelRepository.BatchParcelCount row :
                parcelRepository.countByBatchIdIn(batchIds)) {
            parcelCounts.put(row.getBatchId(), Math.toIntExact(row.getParcelCount()));
        }
        Map<Long, String> staffNames = staffService.namesById(staffIds);

        List<BatchSummaryView> items =
                batches.stream()
                        .map(batch ->
                                new BatchSummaryView(
                                        batch.getId(),
                                        batch.getBatchCode(),
                                        batch.getForwarderId(),
                                        forwarderNames.getOrDefault(batch.getForwarderId(), ""),
                                        batch.getFeeBasis(),
                                        batch.getForwarderTracking(),
                                        batch.getStatus(),
                                        normalizeNullableMoney(batch.getFeeUsd()),
                                        normalizeNullableWeight(batch.getTotalWeightKg()),
                                        batch.getSentOn(),
                                        batch.getArrivedOn(),
                                        parcelCounts.getOrDefault(batch.getId(), 0),
                                        batch.getCreatedBy(),
                                        staffNames.getOrDefault(batch.getCreatedBy(), ""),
                                        batch.getCreatedAt()))
                        .toList();

        return new BatchPageView(
                items,
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    /**
     * Creates a new batch in {@code collecting} status with code {@code B-YYMMDD-NN} (Phnom Penh
     * date, daily numbering). Defaults {@code fee_basis} from the forwarder when omitted. Refuses
     * archived forwarders with 400 {@code FORWARDER_ARCHIVED}.
     */
    public BatchDetailView create(
            @NotNull Long forwarderId,
            FeeBasis feeBasis,
            @Size(max = 100) String forwarderTracking,
            @Positive BigDecimal totalWeightKg,
            @Size(max = 1000) String note,
            Long createdBy) {
        String cleanTracking = cleanOptionalText(forwarderTracking);
        BigDecimal scaledWeight = normalizeNullableWeight(totalWeightKg);
        String cleanNote = cleanOptionalText(note);
        LocalDate today = LocalDate.now(clock.withZone(PHNOM_PENH));
        String prefix = "B-" + today.format(CODE_DATE_FORMAT) + "-";

        for (int attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
            String[] attemptedCode = new String[1];
            try {
                BatchDetailView created =
                        requiresNewTransaction.execute(status -> {
                            Forwarder forwarder =
                                    forwarderRepository
                                            .findById(forwarderId)
                                            .orElseThrow(() ->
                                                    new ApiException(
                                                            HttpStatus.NOT_FOUND,
                                                            "FORWARDER_NOT_FOUND",
                                                            "Forwarder "
                                                                    + forwarderId
                                                                    + " not found"));
                            if (!forwarder.isActive()) {
                                throw new ApiException(
                                        HttpStatus.BAD_REQUEST,
                                        "FORWARDER_ARCHIVED",
                                        "Forwarder " + forwarderId + " is archived");
                            }
                            FeeBasis resolvedFeeBasis =
                                    feeBasis != null ? feeBasis : forwarder.getFeeBasis();
                            String batchCode = nextBatchCode(prefix);
                            attemptedCode[0] = batchCode;
                            Batch saved =
                                    batchRepository.saveAndFlush(
                                            new Batch(
                                                    batchCode,
                                                    forwarder.getId(),
                                                    resolvedFeeBasis,
                                                    cleanTracking,
                                                    scaledWeight,
                                                    cleanNote,
                                                    createdBy));
                            entityManager.refresh(saved);
                            return buildDetailView(saved, forwarder, List.of());
                        });
                return created;
            } catch (DataIntegrityViolationException ex) {
                if (!isBatchCodeConflict(attemptedCode[0])) {
                    throw ex;
                }
            }
        }
        throw new ApiException(
                HttpStatus.CONFLICT,
                "BATCH_CODE_CONFLICT",
                "Could not allocate a unique batch code for prefix " + prefix);
    }

    /** Returns one batch with all of its parcels and China order summaries. */
    @Transactional(readOnly = true)
    public BatchDetailView getById(Long id) {
        Batch batch = findBatch(id);
        return loadDetailView(batch);
    }

    /**
     * Updates a batch's charging method, tracking code, total weight and note before it is costed.
     * Refused with 409 {@code BATCH_NOT_EDITABLE} once costed.
     */
    @Transactional
    public BatchDetailView update(
            Long id,
            @NotNull FeeBasis feeBasis,
            @Size(max = 100) String forwarderTracking,
            @Positive BigDecimal totalWeightKg,
            @Size(max = 1000) String note) {
        Batch batch = findBatchForUpdate(id);
        ensureNotCosted(batch);
        batch.updateDetails(
                feeBasis,
                cleanOptionalText(forwarderTracking),
                normalizeNullableWeight(totalWeightKg),
                cleanOptionalText(note));
        batchRepository.saveAndFlush(batch);
        return loadDetailView(batch);
    }

    /**
     * Marks a {@code collecting} batch as {@code sent} with the given date so staff can receive it.
     * Requires status {@code collecting} (else 409 {@code BATCH_NOT_COLLECTING}) and at least one
     * parcel (else 400 {@code BATCH_EMPTY}).
     */
    @Transactional
    public BatchDetailView send(Long id, @NotNull LocalDate sentOn) {
        Batch batch = findBatchForUpdate(id);
        if (batch.getStatus() != BatchStatus.collecting) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "BATCH_NOT_COLLECTING",
                    "Batch " + id + " is " + batch.getStatus() + " and cannot be marked sent");
        }
        if (parcelRepository.countByBatchId(id) == 0) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "BATCH_EMPTY",
                    "Batch " + id + " must have at least one parcel before being marked sent");
        }
        batch.markSent(sentOn);
        batchRepository.saveAndFlush(batch);
        return loadDetailView(batch);
    }

    /**
     * Adds an {@code ordered} China order as a parcel to a non-costed batch. Split orders across
     * batches are allowed; the same order twice in one batch is refused with 400 {@code
     * BATCH_PARCEL_DUPLICATE}.
     */
    @Transactional
    public BatchParcelView addParcel(
            Long batchId, @NotNull Long chinaOrderId, @Positive BigDecimal weightKg) {
        Batch batch = findBatchForUpdate(batchId);
        ensureNotCosted(batch);

        ChinaOrder order =
                chinaOrderRepository
                        .findById(chinaOrderId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "CHINA_ORDER_NOT_FOUND",
                                        "China order " + chinaOrderId + " not found"));
        if (order.getStatus() != ChinaOrderStatus.ordered) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "CHINA_ORDER_NOT_ORDERED",
                    "China order "
                            + chinaOrderId
                            + " has status "
                            + order.getStatus()
                            + " and cannot be added to a batch");
        }
        if (parcelRepository.existsByBatchIdAndChinaOrderId(batchId, chinaOrderId)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "BATCH_PARCEL_DUPLICATE",
                    "China order " + chinaOrderId + " is already in batch " + batchId);
        }

        BatchParcel saved =
                parcelRepository.saveAndFlush(
                        new BatchParcel(batchId, chinaOrderId, normalizeNullableWeight(weightKg)));
        return buildParcelViews(List.of(saved)).getFirst();
    }

    /** Updates or clears a parcel's optional weight in kg before the batch is costed. */
    @Transactional
    public BatchParcelView updateParcel(
            Long batchId, Long parcelId, @Positive BigDecimal weightKg) {
        Batch batch = findBatchForUpdate(batchId);
        ensureNotCosted(batch);

        BatchParcel parcel =
                parcelRepository
                        .findByIdAndBatchId(parcelId, batchId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Parcel " + parcelId + " not found in batch " + batchId));
        parcel.updateWeightKg(normalizeNullableWeight(weightKg));
        BatchParcel saved = parcelRepository.saveAndFlush(parcel);
        return buildParcelViews(List.of(saved)).getFirst();
    }

    /**
     * Removes a parcel from a non-costed batch; its China order stays {@code ordered}. Refused with
     * 409 {@code BATCH_NOT_EDITABLE} once costed.
     */
    @Transactional
    public void removeParcel(Long batchId, Long parcelId) {
        Batch batch = findBatchForUpdate(batchId);
        ensureNotCosted(batch);

        BatchParcel parcel =
                parcelRepository
                        .findByIdAndBatchId(parcelId, batchId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Parcel " + parcelId + " not found in batch " + batchId));
        parcelRepository.delete(parcel);
        parcelRepository.flush();
    }

    private Batch findBatch(Long id) {
        return batchRepository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND, "NOT_FOUND", "Batch " + id + " not found"));
    }

    private Batch findBatchForUpdate(Long id) {
        return batchRepository
                .findByIdForUpdate(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND, "NOT_FOUND", "Batch " + id + " not found"));
    }

    private static void ensureNotCosted(Batch batch) {
        if (batch.getStatus() == BatchStatus.costed) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "BATCH_NOT_EDITABLE",
                    "Batch " + batch.getId() + " is already costed and cannot be changed");
        }
    }

    private String nextBatchCode(String prefix) {
        List<String> existing = batchRepository.findBatchCodesByPrefix(prefix + "%");
        int maxSeq = 0;
        for (String code : existing) {
            if (code != null && code.startsWith(prefix)) {
                String suffix = code.substring(prefix.length());
                try {
                    int parsed = Integer.parseInt(suffix);
                    if (parsed > maxSeq) {
                        maxSeq = parsed;
                    }
                } catch (NumberFormatException ignored) {
                    // Ignore any legacy/custom suffix that isn't numeric.
                }
            }
        }
        return prefix + String.format(Locale.ROOT, "%02d", maxSeq + 1);
    }

    private boolean isBatchCodeConflict(String code) {
        if (code == null) {
            return false;
        }
        return Boolean.TRUE.equals(
                requiresNewTransaction.execute(status -> batchRepository.existsByBatchCode(code)));
    }

    private BatchDetailView loadDetailView(Batch batch) {
        Forwarder forwarder =
                forwarderRepository
                        .findById(batch.getForwarderId())
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Forwarder " + batch.getForwarderId() + " not found"));
        List<BatchParcel> parcels = parcelRepository.findAllByBatchIdOrderByIdAsc(batch.getId());
        return buildDetailView(batch, forwarder, parcels);
    }

    private BatchDetailView buildDetailView(
            Batch batch, Forwarder forwarder, List<BatchParcel> parcels) {
        Set<Long> staffIds = new LinkedHashSet<>();
        staffIds.add(batch.getCreatedBy());
        if (batch.getCostedBy() != null) {
            staffIds.add(batch.getCostedBy());
        }
        Map<Long, String> staffNames = staffService.namesById(staffIds);
        List<BatchParcelView> parcelViews = buildParcelViews(parcels);

        boolean editable = batch.getStatus() != BatchStatus.costed;
        boolean canSend = batch.getStatus() == BatchStatus.collecting && !parcelViews.isEmpty();

        return new BatchDetailView(
                batch.getId(),
                batch.getBatchCode(),
                forwarder.getId(),
                forwarder.getName(),
                batch.getFeeBasis(),
                batch.getForwarderTracking(),
                batch.getStatus(),
                normalizeNullableMoney(batch.getFeeUsd()),
                normalizeNullableWeight(batch.getTotalWeightKg()),
                batch.getSentOn(),
                batch.getArrivedOn(),
                batch.getCostedBy(),
                batch.getCostedBy() != null ? staffNames.get(batch.getCostedBy()) : null,
                batch.getCostedAt(),
                batch.getNote(),
                editable,
                canSend,
                parcelViews,
                batch.getCreatedBy(),
                staffNames.getOrDefault(batch.getCreatedBy(), ""),
                batch.getCreatedAt());
    }

    private List<BatchParcelView> buildParcelViews(List<BatchParcel> parcels) {
        if (parcels.isEmpty()) {
            return List.of();
        }
        Set<Long> orderIds = new LinkedHashSet<>();
        for (BatchParcel parcel : parcels) {
            orderIds.add(parcel.getChinaOrderId());
        }

        Map<Long, ChinaOrder> ordersById = new HashMap<>();
        for (ChinaOrder order : chinaOrderRepository.findAllById(orderIds)) {
            ordersById.put(order.getId(), order);
        }

        Map<Long, List<ChinaOrderItem>> itemsByOrder = new HashMap<>();
        Set<Long> variantIds = new LinkedHashSet<>();
        for (ChinaOrderItem item :
                chinaOrderItemRepository.findAllByChinaOrderIdInOrderByChinaOrderIdAscIdAsc(
                        orderIds)) {
            itemsByOrder
                    .computeIfAbsent(item.getChinaOrderId(), ignored -> new ArrayList<>())
                    .add(item);
            variantIds.add(item.getVariantId());
        }

        Map<Long, List<ChinaTrackingNumber>> trackingsByOrder = new HashMap<>();
        for (ChinaTrackingNumber tracking :
                chinaTrackingRepository
                        .findAllByChinaOrderIdInOrderByChinaOrderIdAscCreatedAtAscIdAsc(orderIds)) {
            trackingsByOrder
                    .computeIfAbsent(tracking.getChinaOrderId(), ignored -> new ArrayList<>())
                    .add(tracking);
        }

        Map<Long, ProductService.VariantStockView> variantsById = new HashMap<>();
        if (!variantIds.isEmpty()) {
            for (ProductService.VariantStockView variant : productService.stockByIds(variantIds)) {
                variantsById.put(variant.variantId(), variant);
            }
        }

        List<BatchParcelView> result = new ArrayList<>(parcels.size());
        for (BatchParcel parcel : parcels) {
            ChinaOrder order = ordersById.get(parcel.getChinaOrderId());
            List<ChinaOrderItem> items = itemsByOrder.getOrDefault(order.getId(), List.of());
            List<ChinaTrackingNumber> trackings =
                    trackingsByOrder.getOrDefault(order.getId(), List.of());

            BigDecimal subtotalCny = BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);
            int totalQuantity = 0;
            List<ChinaOrderService.ChinaOrderSummaryItemView> summaryItems =
                    new ArrayList<>(items.size());
            for (ChinaOrderItem item : items) {
                BigDecimal lineTotal =
                        item.getUnitPriceCny()
                                .multiply(BigDecimal.valueOf(item.getQuantity()))
                                .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
                subtotalCny = subtotalCny.add(lineTotal);
                totalQuantity += item.getQuantity();
                ProductService.VariantStockView variant = variantsById.get(item.getVariantId());
                if (variant != null) {
                    summaryItems.add(
                            new ChinaOrderService.ChinaOrderSummaryItemView(
                                    variant.productName(),
                                    variant.variantLabel(),
                                    item.getQuantity()));
                }
            }
            BigDecimal shippingCny = normalizeNullableMoney(order.getChinaShippingCny());
            BigDecimal totalCny = shippingCny != null ? subtotalCny.add(shippingCny) : subtotalCny;
            BigDecimal totalUsd = ChinaOrderService.computeUsdTotal(totalCny, order.getCnyPerUsd());

            List<ChinaOrderService.ChinaOrderTrackingSummaryView> trackingViews =
                    trackings.stream()
                            .map(t ->
                                    new ChinaOrderService.ChinaOrderTrackingSummaryView(
                                            t.getCarrier(), t.getTrackingNo()))
                            .toList();

            result.add(
                    new BatchParcelView(
                            parcel.getId(),
                            parcel.getBatchId(),
                            order.getId(),
                            order.getPlatform(),
                            order.getPlatformOrderNo(),
                            order.getOrderedOn(),
                            order.getStatus(),
                            items.size(),
                            totalQuantity,
                            totalCny,
                            totalUsd,
                            summaryItems,
                            trackingViews,
                            normalizeNullableWeight(parcel.getWeightKg()),
                            normalizeNullableMoney(parcel.getFeeShareUsd())));
        }
        return result;
    }

    private static String likePattern(String query) {
        String escaped =
                query.toLowerCase(Locale.ROOT)
                        .replace("\\", "\\\\")
                        .replace("%", "\\%")
                        .replace("_", "\\_");
        return "%" + escaped + "%";
    }

    private static BigDecimal normalizeNullableMoney(BigDecimal value) {
        return value == null
                ? null
                : value.stripTrailingZeros()
                        .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
    }

    private static BigDecimal normalizeNullableWeight(BigDecimal value) {
        return value == null
                ? null
                : value.stripTrailingZeros().setScale(WEIGHT_SCALE, RoundingMode.UNNECESSARY);
    }

    private static String cleanOptionalText(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
