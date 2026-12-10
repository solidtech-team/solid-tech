package com.solidtech.api.receiving;

import com.solidtech.api.platform.web.ApiException;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;

/** Public service for suppliers; other modules (e.g. catalog) talk through this service only. */
@Service
@Validated
public class SupplierService {

    private static final Pattern PHONE_SEARCH_CHARS = Pattern.compile("^[+0-9\\s()-]+$");

    public record SupplierView(
            Long id,
            String name,
            String phone,
            String telegram,
            String note,
            int defaultProductCount,
            int arrivalCount,
            Instant lastArrivalAt) {}

    private final SupplierRepository repository;

    SupplierService(SupplierRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public List<SupplierView> list(String query) {
        List<Supplier> suppliers;
        if (query == null || query.isBlank()) {
            suppliers = repository.findAllByOrderByNameAscIdAsc();
        } else {
            String pattern = likePattern(query);
            String phonePattern = phoneLikePattern(query);
            suppliers =
                    phonePattern == null
                            ? repository.search(pattern)
                            : repository.searchWithPhone(pattern, phonePattern);
        }
        Map<Long, SupplierRepository.SupplierArrivalStats> statsById = arrivalStatsMap();
        return suppliers.stream().map(s -> toView(s, statsById.get(s.getId()))).toList();
    }

    @Transactional(readOnly = true)
    public SupplierView findById(Long id) {
        Supplier supplier =
                repository
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Supplier " + id + " not found"));
        return toView(supplier, repository.findArrivalStatsForSupplier(id));
    }

    @Transactional
    public SupplierView create(
            @NotBlank String name, String rawPhone, String rawTelegram, String rawNote) {
        String trimmedName = name.trim();
        String phone = SupplierNormalizer.normalizePhone(rawPhone);
        String telegram = SupplierNormalizer.normalizeTelegram(rawTelegram);
        String note = SupplierNormalizer.normalizeNote(rawNote);
        Supplier saved = repository.save(new Supplier(trimmedName, phone, telegram, note));
        return toView(saved, null);
    }

    @Transactional
    public SupplierView update(
            Long id, @NotBlank String name, String rawPhone, String rawTelegram, String rawNote) {
        Supplier supplier =
                repository
                        .findById(id)
                        .orElseThrow(() ->
                                new ApiException(
                                        HttpStatus.NOT_FOUND,
                                        "NOT_FOUND",
                                        "Supplier " + id + " not found"));
        supplier.setName(name.trim());
        supplier.setPhone(SupplierNormalizer.normalizePhone(rawPhone));
        supplier.setTelegram(SupplierNormalizer.normalizeTelegram(rawTelegram));
        supplier.setNote(SupplierNormalizer.normalizeNote(rawNote));
        Supplier saved = repository.save(supplier);
        return toView(saved, repository.findArrivalStatsForSupplier(id));
    }

    private static String likePattern(String query) {
        String trimmed = query.trim().toLowerCase(Locale.ROOT);
        if (trimmed.startsWith("@") && trimmed.length() > 1) {
            trimmed = trimmed.substring(1);
        }
        return "%" + escapeLike(trimmed) + "%";
    }

    private static String phoneLikePattern(String query) {
        String trimmed = query.trim();
        if (!PHONE_SEARCH_CHARS.matcher(trimmed).matches()) {
            return null;
        }
        String compact = trimmed.replaceAll("[\\s()-]", "");
        if (compact.isEmpty() || compact.equals("+")) {
            return null;
        }
        if (compact.startsWith("0") && compact.length() > 1) {
            compact = "+855" + compact.substring(1);
        }
        return "%" + escapeLike(compact) + "%";
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private Map<Long, SupplierRepository.SupplierArrivalStats> arrivalStatsMap() {
        Map<Long, SupplierRepository.SupplierArrivalStats> map = new HashMap<>();
        for (SupplierRepository.SupplierArrivalStats row : repository.findArrivalStats()) {
            map.put(row.getSupplierId(), row);
        }
        return map;
    }

    private SupplierView toView(
            Supplier supplier, SupplierRepository.SupplierArrivalStats arrivalStats) {
        int arrivals = arrivalStats == null ? 0 : Math.toIntExact(arrivalStats.getArrivalCount());
        Instant lastArrivalAt = arrivalStats == null ? null : arrivalStats.getLastArrivalAt();
        return new SupplierView(
                supplier.getId(),
                supplier.getName(),
                supplier.getPhone(),
                supplier.getTelegram(),
                supplier.getNote(),
                0,
                arrivals,
                lastArrivalAt);
    }
}
