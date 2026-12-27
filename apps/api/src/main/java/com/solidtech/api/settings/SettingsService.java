package com.solidtech.api.settings;

import com.solidtech.api.platform.web.ApiException;
import com.solidtech.api.staff.StaffService;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public service for store-wide settings; other modules talk through this service only. */
@Service
public class SettingsService {

    /** View of one setting row, including who last changed it and when. */
    public record SettingView(
            SettingKey key,
            String value,
            Long updatedBy,
            String updatedByName,
            Instant updatedAt) {}

    private final StoreSettingRepository repository;
    private final StaffService staffService;
    private final Clock clock;

    SettingsService(StoreSettingRepository repository, StaffService staffService, Clock clock) {
        this.repository = repository;
        this.staffService = staffService;
        this.clock = clock;
    }

    /** Returns every known store setting in display order with who last changed it and when. */
    @Transactional(readOnly = true)
    public List<SettingView> listAll() {
        List<StoreSetting> rows = repository.findAll();
        Map<String, StoreSetting> byKey = new HashMap<>(rows.size());
        Set<Long> staffIds = new HashSet<>();
        for (StoreSetting row : rows) {
            byKey.put(row.getKey(), row);
            if (row.getUpdatedBy() != null) {
                staffIds.add(row.getUpdatedBy());
            }
        }
        Map<Long, String> names = staffService.namesById(staffIds);
        Instant fallbackNow = clock.instant();

        List<SettingView> result = new ArrayList<>(SettingKey.values().length);
        for (SettingKey key : SettingKey.values()) {
            StoreSetting row = byKey.get(key.name());
            if (row != null) {
                result.add(toView(key, row, names));
            } else {
                result.add(new SettingView(key, key.defaultValue(), null, null, fallbackNow));
            }
        }
        return result;
    }

    /** Returns the current string value for {@code key}, falling back to its documented default. */
    @Transactional(readOnly = true)
    public String getValue(SettingKey key) {
        return repository
                .findById(key.name())
                .map(StoreSetting::getValue)
                .orElse(key.defaultValue());
    }

    /** Returns the current integer value for an integer setting key. */
    @Transactional(readOnly = true)
    public int getInt(SettingKey key) {
        return Integer.parseInt(getValue(key));
    }

    /** Returns the current decimal value for a money setting key (e.g. {@code exchange_fee}). */
    @Transactional(readOnly = true)
    public BigDecimal getMoney(SettingKey key) {
        return new BigDecimal(getValue(key));
    }

    /** Returns the current {@link LocalTime} for a time setting key ({@code HH:MM}). */
    @Transactional(readOnly = true)
    public LocalTime getTime(SettingKey key) {
        return LocalTime.parse(getValue(key));
    }

    /** Updates one setting value and records who changed it and when. */
    @Transactional
    public SettingView update(SettingKey key, String rawValue, Long updatedBy) {
        if (key == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Setting key not found.");
        }
        String normalized = key.normalize(rawValue);
        Instant now = clock.instant();
        StoreSetting setting =
                repository
                        .findById(key.name())
                        .orElseGet(() -> new StoreSetting(key.name(), normalized, updatedBy, now));
        setting.update(normalized, updatedBy, now);
        StoreSetting saved = repository.saveAndFlush(setting);

        Map<Long, String> names =
                updatedBy != null ? staffService.namesById(List.of(updatedBy)) : Map.of();
        return toView(key, saved, names);
    }

    private static SettingView toView(
            SettingKey key, StoreSetting row, Map<Long, String> staffNames) {
        Long updatedBy = row.getUpdatedBy();
        String updatedByName = updatedBy != null ? staffNames.get(updatedBy) : null;
        return new SettingView(key, row.getValue(), updatedBy, updatedByName, row.getUpdatedAt());
    }
}
