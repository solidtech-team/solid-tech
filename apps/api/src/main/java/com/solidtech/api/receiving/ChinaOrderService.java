package com.solidtech.api.receiving;

import com.solidtech.api.catalog.ProductService;
import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import jakarta.persistence.EntityManager;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

/**
 * Public service for China orders on Pinduoduo, Taobao and 1688 (docs/business-flow.md, "Receiving
 * and costing", step 3). Admin only; writes serialize under the CNY balance lock.
 */
@Service
@Validated
public class ChinaOrderService {

    private static final BigDecimal ZERO_MONEY =
            BigDecimal.ZERO.setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);

    public record ChinaOrderLineInput(
            @NotNull Long variantId,
            Long productLinkId,
            @Positive int quantity,
            @NotNull @DecimalMin("0.00") BigDecimal unitPriceCny) {}

    public record ChinaOrderLineView(
            Long id,
            Long variantId,
            Long productId,
            String productName,
            String variantLabel,
            Long productLinkId,
            String productLinkUrl,
            int quantity,
            BigDecimal unitPriceCny,
            BigDecimal lineTotalCny) {}

    public record ChinaOrderTrackingView(
            Long id, String carrier, String trackingNo, Instant createdAt) {}

    public record ChinaOrderSummaryView(
            Long id,
            ChinaPlatform platform,
            String platformOrderNo,
            ChinaOrderStatus status,
            LocalDate orderedOn,
            BigDecimal cnyPerUsd,
            BigDecimal subtotalCny,
            BigDecimal chinaShippingCny,
            BigDecimal totalCny,
            BigDecimal totalUsd,
            int itemCount,
            int totalQuantity,
            int trackingCount,
            Long createdBy,
            String createdByName,
            Instant createdAt) {}

    public record ChinaOrderDetailView(
            Long id,
            ChinaPlatform platform,
            String platformOrderNo,
            ChinaOrderStatus status,
            LocalDate orderedOn,
            BigDecimal cnyPerUsd,
            BigDecimal subtotalCny,
            BigDecimal chinaShippingCny,
            BigDecimal totalCny,
            BigDecimal totalUsd,
            String note,
            boolean editable,
            boolean cancellable,
            List<ChinaOrderLineView> items,
            List<ChinaOrderTrackingView> trackingNumbers,
            Long createdBy,
            String createdByName,
            Instant createdAt) {}

    public record ChinaOrderPageView(
            CnyBalanceService.CnyBalanceView balance,
            List<ChinaOrderSummaryView> items,
            int page,
            int size,
            long totalItems,
            int totalPages) {}

    private final ChinaOrderRepository orderRepository;
    private final ChinaOrderItemRepository itemRepository;
    private final ChinaTrackingNumberRepository trackingRepository;
    private final ProductLinkRepository productLinkRepository;
    private final CnyTopupRepository topupRepository;
    private final CnyBalanceService balanceService;
    private final ChinaOrderBatchLookup batchLookup;
    private final ProductService productService;
    private final StaffService staffService;
    private final EntityManager entityManager;

    ChinaOrderService(
            ChinaOrderRepository orderRepository,
            ChinaOrderItemRepository itemRepository,
            ChinaTrackingNumberRepository trackingRepository,
            ProductLinkRepository productLinkRepository,
            CnyTopupRepository topupRepository,
            CnyBalanceService balanceService,
            ChinaOrderBatchLookup batchLookup,
            ProductService productService,
            StaffService staffService,
            EntityManager entityManager) {
        this.orderRepository = orderRepository;
        this.itemRepository = itemRepository;
        this.trackingRepository = trackingRepository;
        this.productLinkRepository = productLinkRepository;
        this.topupRepository = topupRepository;
        this.balanceService = balanceService;
        this.batchLookup = batchLookup;
        this.productService = productService;
        this.staffService = staffService;
        this.entityManager = entityManager;
    }

    /**
     * Lists China orders newest first with optional status and platform filters, together with the
     * current CNY balance summary.
     */
    @Transactional(readOnly = true)
    public ChinaOrderPageView list(
            ChinaOrderStatus status, ChinaPlatform platform, Pageable pageable) {
        CnyBalanceService.CnyBalanceView balance = balanceService.currentBalance();
        Page<ChinaOrder> page = findFilteredPage(status, platform, pageable);
        List<ChinaOrder> orders = page.getContent();
        if (orders.isEmpty()) {
            return new ChinaOrderPageView(
                    balance,
                    List.of(),
                    page.getNumber(),
                    page.getSize(),
                    page.getTotalElements(),
                    page.getTotalPages());
        }

        List<Long> orderIds = orders.stream().map(ChinaOrder::getId).toList();
        Map<Long, ChinaOrderItemRepository.OrderItemTotals> itemTotalsByOrder = new HashMap<>();
        for (ChinaOrderItemRepository.OrderItemTotals row :
                itemRepository.summarizeByOrderIds(orderIds)) {
            itemTotalsByOrder.put(row.getChinaOrderId(), row);
        }
        Map<Long, Integer> trackingCountsByOrder = new HashMap<>();
        for (ChinaTrackingNumberRepository.OrderTrackingCount row :
                trackingRepository.countByOrderIds(orderIds)) {
            trackingCountsByOrder.put(
                    row.getChinaOrderId(), Math.toIntExact(row.getTrackingCount()));
        }
        Set<Long> staffIds = new HashSet<>();
        for (ChinaOrder order : orders) {
            staffIds.add(order.getCreatedBy());
        }
        Map<Long, String> staffNames = staffService.namesById(staffIds);

        List<ChinaOrderSummaryView> summaries =
                orders.stream()
                        .map(order ->
                                toSummaryView(
                                        order,
                                        itemTotalsByOrder.get(order.getId()),
                                        trackingCountsByOrder.getOrDefault(order.getId(), 0),
                                        staffNames))
                        .toList();
        return new ChinaOrderPageView(
                balance,
                summaries,
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    /** Returns one China order with its lines, locked rate, tracking numbers and lock flags. */
    @Transactional(readOnly = true)
    public ChinaOrderDetailView getById(Long id) {
        ChinaOrder order = findOrder(id);
        List<ChinaOrderItem> items = itemRepository.findAllByChinaOrderIdOrderByIdAsc(id);
        List<ChinaTrackingNumber> trackings =
                trackingRepository.findAllByChinaOrderIdOrderByCreatedAtAscIdAsc(id);
        return buildDetailView(order, items, trackings);
    }

    /**
     * Edits an {@code ordered} China order's details, shipping and lines under the CNY balance
     * lock. Keeps {@code platform} and {@code cny_per_usd} fixed. Refused with 409 once the order
     * is in a costed batch ({@code CHINA_ORDER_IN_COSTED_BATCH}), no longer {@code ordered} ({@code
     * CHINA_ORDER_NOT_EDITABLE}), or when the cost increase exceeds the remaining CNY balance.
     */
    @Transactional
    public ChinaOrderDetailView update(
            Long id,
            @NotBlank @Size(max = 64) String platformOrderNo,
            @NotNull LocalDate orderedOn,
            @DecimalMin("0.00") BigDecimal chinaShippingCny,
            @Size(max = 1000) String note,
            @NotEmpty List<@Valid ChinaOrderLineInput> items) {
        balanceService.lockBalance();

        ChinaOrder order = findOrder(id);
        if (order.getStatus() != ChinaOrderStatus.ordered) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_NOT_EDITABLE",
                    "China order " + id + " is " + order.getStatus() + " and cannot be edited");
        }
        if (batchLookup.isInCostedBatch(id)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_IN_COSTED_BATCH",
                    "China order " + id + " is already in a costed batch");
        }

        String cleanOrderNo = platformOrderNo.strip();
        if (orderRepository.existsByPlatformAndPlatformOrderNoAndIdNot(
                order.getPlatform(), cleanOrderNo, id)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_DUPLICATE_NO",
                    "China order " + cleanOrderNo + " already exists for " + order.getPlatform());
        }

        ValidatedLines validated = validateAndResolveLines(order.getPlatform(), items);
        List<ChinaOrderItem> existingItems = itemRepository.findAllByChinaOrderIdOrderByIdAsc(id);
        BigDecimal oldTotalCny = orderTotalCny(existingItems, order.getChinaShippingCny());
        BigDecimal newShipping = normalizeNullableMoney(chinaShippingCny);
        BigDecimal newTotalCny =
                newShipping != null
                        ? validated.subtotalCny().add(newShipping)
                        : validated.subtotalCny();
        BigDecimal deltaCny = newTotalCny.subtract(oldTotalCny);
        if (deltaCny.signum() > 0) {
            CnyBalanceService.CnyBalanceView balance = balanceService.currentBalance();
            if (deltaCny.compareTo(balance.cnyBalance()) > 0) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        "INSUFFICIENT_CNY_BALANCE",
                        "Order increase ¥"
                                + deltaCny
                                + " exceeds remaining CNY balance ¥"
                                + balance.cnyBalance());
            }
        }

        order.updateDetails(cleanOrderNo, orderedOn, newShipping, cleanNote(note));
        orderRepository.saveAndFlush(order);

        Map<Long, ChinaOrderItem> existingByVariant = new HashMap<>();
        for (ChinaOrderItem existing : existingItems) {
            existingByVariant.put(existing.getVariantId(), existing);
        }
        Set<Long> incomingVariants = new HashSet<>();
        for (ChinaOrderLineInput line : items) {
            incomingVariants.add(line.variantId());
        }
        List<ChinaOrderItem> toDelete =
                existingItems.stream()
                        .filter(existing -> !incomingVariants.contains(existing.getVariantId()))
                        .toList();
        if (!toDelete.isEmpty()) {
            itemRepository.deleteAll(toDelete);
            itemRepository.flush();
        }

        List<ChinaOrderItem> toSave = new ArrayList<>(items.size());
        for (ChinaOrderLineInput line : items) {
            ChinaOrderItem existing = existingByVariant.get(line.variantId());
            if (existing != null) {
                existing.update(
                        line.productLinkId(), line.quantity(), normalizeMoney(line.unitPriceCny()));
                toSave.add(existing);
            } else {
                toSave.add(
                        new ChinaOrderItem(
                                id,
                                line.variantId(),
                                line.productLinkId(),
                                line.quantity(),
                                normalizeMoney(line.unitPriceCny())));
            }
        }
        List<ChinaOrderItem> savedItems = itemRepository.saveAllAndFlush(toSave);
        List<ChinaTrackingNumber> trackings =
                trackingRepository.findAllByChinaOrderIdOrderByCreatedAtAscIdAsc(id);

        return toDetailView(
                order,
                savedItems,
                trackings,
                validated.variantsById(),
                validated.linksById(),
                staffService.namesById(Set.of(order.getCreatedBy())));
    }

    /**
     * Adds a China courier tracking number (and optional carrier, e.g. ZTO Express) to an {@code
     * ordered} China order that is not yet in a costed batch. Multiple tracking numbers are allowed
     * for split packages; duplicate numbers on the same order fail with 409.
     */
    @Transactional
    public ChinaOrderTrackingView addTrackingNumber(
            Long orderId,
            @Size(max = 50) String carrier,
            @NotBlank @Size(max = 64) String trackingNo) {
        ChinaOrder order = findOrder(orderId);
        ensureEditable(order);

        String cleanTracking = trackingNo.strip();
        if (trackingRepository.existsByChinaOrderIdAndTrackingNo(orderId, cleanTracking)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_TRACKING_NUMBER_EXISTS",
                    "Tracking number " + cleanTracking + " is already on China order " + orderId);
        }
        ChinaTrackingNumber saved =
                trackingRepository.saveAndFlush(
                        new ChinaTrackingNumber(orderId, cleanNote(carrier), cleanTracking));
        if (entityManager != null) {
            entityManager.refresh(saved);
        }
        return new ChinaOrderTrackingView(
                saved.getId(), saved.getCarrier(), saved.getTrackingNo(), saved.getCreatedAt());
    }

    /**
     * Removes a China courier tracking number from an {@code ordered} China order that is not yet
     * in a costed batch.
     */
    @Transactional
    public void removeTrackingNumber(Long orderId, Long trackingId) {
        ChinaOrder order = findOrder(orderId);
        ensureEditable(order);

        ChinaTrackingNumber tracking =
                trackingRepository
                        .findByIdAndChinaOrderId(trackingId, orderId)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Tracking number "
                                                + trackingId
                                                + " not found for China order "
                                                + orderId));
        trackingRepository.delete(tracking);
        trackingRepository.flush();
    }

    /**
     * Cancels an {@code ordered} China order under the CNY balance lock, returning its CNY to the
     * Alipay balance. Refused with 409 if the order is already in any batch ({@code
     * CHINA_ORDER_IN_BATCH}) or no longer {@code ordered} ({@code CHINA_ORDER_NOT_CANCELLABLE}).
     */
    @Transactional
    public ChinaOrderDetailView cancel(Long id) {
        balanceService.lockBalance();

        ChinaOrder order = findOrder(id);
        if (order.getStatus() != ChinaOrderStatus.ordered) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_NOT_CANCELLABLE",
                    "China order " + id + " is " + order.getStatus() + " and cannot be cancelled");
        }
        if (batchLookup.isInAnyBatch(id)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_IN_BATCH",
                    "China order " + id + " is already in a batch and cannot be cancelled");
        }

        order.markCancelled();
        orderRepository.saveAndFlush(order);

        List<ChinaOrderItem> items = itemRepository.findAllByChinaOrderIdOrderByIdAsc(id);
        List<ChinaTrackingNumber> trackings =
                trackingRepository.findAllByChinaOrderIdOrderByCreatedAtAscIdAsc(id);
        return buildDetailView(order, items, trackings);
    }

    private void ensureEditable(ChinaOrder order) {
        if (order.getStatus() != ChinaOrderStatus.ordered) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_NOT_EDITABLE",
                    "China order "
                            + order.getId()
                            + " is "
                            + order.getStatus()
                            + " and cannot be edited");
        }
        if (batchLookup.isInCostedBatch(order.getId())) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_IN_COSTED_BATCH",
                    "China order " + order.getId() + " is already in a costed batch");
        }
    }

    /**
     * Saves a new China order as {@code ordered} under the CNY balance lock, capturing the current
     * weighted average CNY/USD rate (6 decimals). For a ¥0 replacement order when the balance is
     * ¥0, falls back to the latest non-cancelled order or top-up rate; refuses if no top-up exists.
     */
    @Transactional
    public ChinaOrderDetailView create(
            @NotNull ChinaPlatform platform,
            @NotBlank @Size(max = 64) String platformOrderNo,
            @NotNull LocalDate orderedOn,
            @DecimalMin("0.00") BigDecimal chinaShippingCny,
            @Size(max = 1000) String note,
            @NotEmpty List<@Valid ChinaOrderLineInput> items,
            Long createdBy) {
        balanceService.lockBalance();

        String cleanOrderNo = platformOrderNo.strip();
        if (orderRepository.existsByPlatformAndPlatformOrderNo(platform, cleanOrderNo)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CHINA_ORDER_DUPLICATE_NO",
                    "China order " + cleanOrderNo + " already exists for " + platform);
        }

        ValidatedLines validated = validateAndResolveLines(platform, items);
        BigDecimal shipping = normalizeNullableMoney(chinaShippingCny);
        BigDecimal totalCny =
                shipping != null ? validated.subtotalCny().add(shipping) : validated.subtotalCny();

        CnyBalanceService.CnyBalanceView balance = balanceService.currentBalance();
        if (totalCny.compareTo(balance.cnyBalance()) > 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "INSUFFICIENT_CNY_BALANCE",
                    "Order total ¥" + totalCny + " exceeds CNY balance ¥" + balance.cnyBalance());
        }
        BigDecimal lockedRate = resolveOrderRate(balance, totalCny);

        ChinaOrder order =
                orderRepository.saveAndFlush(
                        new ChinaOrder(
                                platform,
                                cleanOrderNo,
                                orderedOn,
                                lockedRate,
                                shipping,
                                cleanNote(note),
                                createdBy));
        if (entityManager != null) {
            entityManager.refresh(order);
        }

        List<ChinaOrderItem> savedItems = new ArrayList<>(items.size());
        for (ChinaOrderLineInput line : items) {
            savedItems.add(
                    new ChinaOrderItem(
                            order.getId(),
                            line.variantId(),
                            line.productLinkId(),
                            line.quantity(),
                            normalizeMoney(line.unitPriceCny())));
        }
        savedItems = itemRepository.saveAllAndFlush(savedItems);

        return toDetailView(
                order,
                savedItems,
                List.of(),
                validated.variantsById(),
                validated.linksById(),
                staffService.namesById(Set.of(createdBy)));
    }

    private ChinaOrder findOrder(Long id) {
        return orderRepository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "China order " + id + " not found"));
    }

    private ChinaOrderDetailView buildDetailView(
            ChinaOrder order, List<ChinaOrderItem> items, List<ChinaTrackingNumber> trackings) {
        Set<Long> variantIds = new HashSet<>();
        Set<Long> linkIds = new HashSet<>();
        for (ChinaOrderItem item : items) {
            variantIds.add(item.getVariantId());
            if (item.getProductLinkId() != null) {
                linkIds.add(item.getProductLinkId());
            }
        }
        Map<Long, ProductService.VariantStockView> variantsById = new HashMap<>();
        if (!variantIds.isEmpty()) {
            for (ProductService.VariantStockView view : productService.stockByIds(variantIds)) {
                variantsById.put(view.variantId(), view);
            }
        }
        Map<Long, ProductLink> linksById = new HashMap<>();
        if (!linkIds.isEmpty()) {
            for (ProductLink link : productLinkRepository.findAllById(linkIds)) {
                linksById.put(link.getId(), link);
            }
        }
        return toDetailView(
                order,
                items,
                trackings,
                variantsById,
                linksById,
                staffService.namesById(Set.of(order.getCreatedBy())));
    }

    private static BigDecimal orderTotalCny(
            List<ChinaOrderItem> items, BigDecimal chinaShippingCny) {
        BigDecimal total = ZERO_MONEY;
        for (ChinaOrderItem item : items) {
            BigDecimal unitPrice = normalizeMoney(item.getUnitPriceCny());
            total = total.add(unitPrice.multiply(BigDecimal.valueOf(item.getQuantity())));
        }
        BigDecimal shipping = normalizeNullableMoney(chinaShippingCny);
        return shipping != null ? total.add(shipping) : total;
    }

    private Page<ChinaOrder> findFilteredPage(
            ChinaOrderStatus status, ChinaPlatform platform, Pageable pageable) {
        if (status != null && platform != null) {
            return orderRepository.findByStatusAndPlatformOrderByOrderedOnDescCreatedAtDescIdDesc(
                    status, platform, pageable);
        }
        if (status != null) {
            return orderRepository.findByStatusOrderByOrderedOnDescCreatedAtDescIdDesc(
                    status, pageable);
        }
        if (platform != null) {
            return orderRepository.findByPlatformOrderByOrderedOnDescCreatedAtDescIdDesc(
                    platform, pageable);
        }
        return orderRepository.findAllByOrderByOrderedOnDescCreatedAtDescIdDesc(pageable);
    }

    private record ValidatedLines(
            BigDecimal subtotalCny,
            Map<Long, ProductService.VariantStockView> variantsById,
            Map<Long, ProductLink> linksById) {}

    private ValidatedLines validateAndResolveLines(
            ChinaPlatform platform, List<ChinaOrderLineInput> items) {
        Set<Long> variantIds = new LinkedHashSet<>();
        Set<Long> linkIds = new LinkedHashSet<>();
        for (ChinaOrderLineInput item : items) {
            if (!variantIds.add(item.variantId())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "CHINA_ORDER_DUPLICATE_VARIANT",
                        "Variant " + item.variantId() + " appears more than once in the order");
            }
            if (item.productLinkId() != null) {
                linkIds.add(item.productLinkId());
            }
        }

        Map<Long, ProductService.VariantStockView> variantsById = new HashMap<>();
        for (ProductService.VariantStockView view : productService.stockByIds(variantIds)) {
            variantsById.put(view.variantId(), view);
        }
        for (Long variantId : variantIds) {
            if (!variantsById.containsKey(variantId)) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST, "NOT_FOUND", "Variant " + variantId + " not found");
            }
        }

        Map<Long, ProductLink> linksById = new HashMap<>();
        if (!linkIds.isEmpty()) {
            for (ProductLink link : productLinkRepository.findAllById(linkIds)) {
                linksById.put(link.getId(), link);
            }
        }

        BigDecimal subtotalCny = ZERO_MONEY;
        for (ChinaOrderLineInput item : items) {
            ProductService.VariantStockView variant = variantsById.get(item.variantId());
            if (item.productLinkId() != null) {
                ProductLink link = linksById.get(item.productLinkId());
                if (link == null || !linkMatchesLine(link, variant, platform)) {
                    throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            "CHINA_ORDER_LINK_MISMATCH",
                            "Product link "
                                    + item.productLinkId()
                                    + " does not match variant "
                                    + item.variantId()
                                    + " on "
                                    + platform);
                }
            }
            BigDecimal unitPrice = normalizeMoney(item.unitPriceCny());
            subtotalCny = subtotalCny.add(unitPrice.multiply(BigDecimal.valueOf(item.quantity())));
        }

        return new ValidatedLines(subtotalCny, variantsById, linksById);
    }

    private static boolean linkMatchesLine(
            ProductLink link, ProductService.VariantStockView variant, ChinaPlatform platform) {
        if (!Objects.equals(link.getProductId(), variant.productId())) {
            return false;
        }
        if (link.getPlatform() != platform) {
            return false;
        }
        return link.getVariantId() == null
                || Objects.equals(link.getVariantId(), variant.variantId());
    }

    private BigDecimal resolveOrderRate(
            CnyBalanceService.CnyBalanceView balance, BigDecimal totalCny) {
        if (balance.averageRate() != null) {
            return normalizeRate(balance.averageRate());
        }
        if (totalCny.signum() == 0) {
            return latestRecordedRate()
                    .orElseThrow(() ->
                            new ApiException(
                                    HttpStatus.CONFLICT,
                                    "INSUFFICIENT_CNY_BALANCE",
                                    "Record a CNY top-up before entering a China order"));
        }
        throw new ApiException(
                HttpStatus.CONFLICT,
                "INSUFFICIENT_CNY_BALANCE",
                "CNY balance has no positive rate for this order");
    }

    private Optional<BigDecimal> latestRecordedRate() {
        Optional<ChinaOrder> latestOrder =
                orderRepository.findFirstByStatusNotOrderByCreatedAtDescIdDesc(
                        ChinaOrderStatus.cancelled);
        Optional<CnyTopup> latestTopup = topupRepository.findFirstByOrderByCreatedAtDescIdDesc();
        if (latestOrder.isPresent() && latestTopup.isPresent()) {
            Instant orderAt = latestOrder.get().getCreatedAt();
            Instant topupAt = latestTopup.get().getCreatedAt();
            if (orderAt != null && (topupAt == null || orderAt.isAfter(topupAt))) {
                return Optional.of(normalizeRate(latestOrder.get().getCnyPerUsd()));
            }
            return Optional.of(
                    CnyBalanceService.computeRate(
                            normalizeMoney(latestTopup.get().getCnyAmount()),
                            normalizeMoney(latestTopup.get().getUsdAmount())));
        }
        if (latestOrder.isPresent()) {
            return Optional.of(normalizeRate(latestOrder.get().getCnyPerUsd()));
        }
        return latestTopup.map(t ->
                CnyBalanceService.computeRate(
                        normalizeMoney(t.getCnyAmount()), normalizeMoney(t.getUsdAmount())));
    }

    private ChinaOrderSummaryView toSummaryView(
            ChinaOrder order,
            ChinaOrderItemRepository.OrderItemTotals totals,
            int trackingCount,
            Map<Long, String> staffNames) {
        BigDecimal subtotalCny =
                totals != null ? normalizeMoney(totals.getSubtotalCny()) : ZERO_MONEY;
        BigDecimal shippingCny = normalizeNullableMoney(order.getChinaShippingCny());
        BigDecimal totalCny = shippingCny != null ? subtotalCny.add(shippingCny) : subtotalCny;
        BigDecimal rate = normalizeRate(order.getCnyPerUsd());
        BigDecimal totalUsd = computeUsdTotal(totalCny, rate);
        int itemCount = totals != null ? Math.toIntExact(totals.getItemCount()) : 0;
        int totalQuantity = totals != null ? Math.toIntExact(totals.getTotalQuantity()) : 0;
        return new ChinaOrderSummaryView(
                order.getId(),
                order.getPlatform(),
                order.getPlatformOrderNo(),
                order.getStatus(),
                order.getOrderedOn(),
                rate,
                subtotalCny,
                shippingCny,
                totalCny,
                totalUsd,
                itemCount,
                totalQuantity,
                trackingCount,
                order.getCreatedBy(),
                staffNames.getOrDefault(order.getCreatedBy(), ""),
                order.getCreatedAt());
    }

    private ChinaOrderDetailView toDetailView(
            ChinaOrder order,
            List<ChinaOrderItem> items,
            List<ChinaTrackingNumber> trackings,
            Map<Long, ProductService.VariantStockView> variantsById,
            Map<Long, ProductLink> linksById,
            Map<Long, String> staffNames) {
        BigDecimal subtotalCny = ZERO_MONEY;
        List<ChinaOrderLineView> lineViews = new ArrayList<>(items.size());
        for (ChinaOrderItem item : items) {
            BigDecimal unitPrice = normalizeMoney(item.getUnitPriceCny());
            BigDecimal lineTotal =
                    unitPrice
                            .multiply(BigDecimal.valueOf(item.getQuantity()))
                            .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
            subtotalCny = subtotalCny.add(lineTotal);
            ProductService.VariantStockView variant = variantsById.get(item.getVariantId());
            ProductLink link =
                    item.getProductLinkId() != null ? linksById.get(item.getProductLinkId()) : null;
            lineViews.add(
                    new ChinaOrderLineView(
                            item.getId(),
                            item.getVariantId(),
                            variant != null ? variant.productId() : 0L,
                            variant != null ? variant.productName() : "",
                            variant != null ? variant.variantLabel() : "",
                            item.getProductLinkId(),
                            link != null ? link.getUrl() : null,
                            item.getQuantity(),
                            unitPrice,
                            lineTotal));
        }

        BigDecimal shippingCny = normalizeNullableMoney(order.getChinaShippingCny());
        BigDecimal totalCny = shippingCny != null ? subtotalCny.add(shippingCny) : subtotalCny;
        BigDecimal rate = normalizeRate(order.getCnyPerUsd());
        BigDecimal totalUsd = computeUsdTotal(totalCny, rate);

        List<ChinaOrderTrackingView> trackingViews =
                trackings.stream()
                        .map(t ->
                                new ChinaOrderTrackingView(
                                        t.getId(),
                                        t.getCarrier(),
                                        t.getTrackingNo(),
                                        t.getCreatedAt()))
                        .toList();

        boolean editable =
                order.getStatus() == ChinaOrderStatus.ordered
                        && !batchLookup.isInCostedBatch(order.getId());
        boolean cancellable =
                order.getStatus() == ChinaOrderStatus.ordered
                        && !batchLookup.isInAnyBatch(order.getId());

        return new ChinaOrderDetailView(
                order.getId(),
                order.getPlatform(),
                order.getPlatformOrderNo(),
                order.getStatus(),
                order.getOrderedOn(),
                rate,
                subtotalCny,
                shippingCny,
                totalCny,
                totalUsd,
                order.getNote(),
                editable,
                cancellable,
                lineViews,
                trackingViews,
                order.getCreatedBy(),
                staffNames.getOrDefault(order.getCreatedBy(), ""),
                order.getCreatedAt());
    }

    static BigDecimal computeUsdTotal(BigDecimal totalCny, BigDecimal cnyPerUsd) {
        return totalCny.divide(cnyPerUsd, CnyBalanceService.MONEY_SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal normalizeMoney(BigDecimal value) {
        if (value == null) {
            return ZERO_MONEY;
        }
        return value.stripTrailingZeros()
                .setScale(CnyBalanceService.MONEY_SCALE, RoundingMode.UNNECESSARY);
    }

    private static BigDecimal normalizeNullableMoney(BigDecimal value) {
        return value == null ? null : normalizeMoney(value);
    }

    private static BigDecimal normalizeRate(BigDecimal value) {
        return value.stripTrailingZeros()
                .setScale(CnyBalanceService.RATE_SCALE, RoundingMode.UNNECESSARY);
    }

    private static String cleanNote(String note) {
        if (note == null) {
            return null;
        }
        String trimmed = note.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
