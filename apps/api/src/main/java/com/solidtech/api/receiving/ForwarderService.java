package com.solidtech.api.receiving;

import com.solidtech.api.platform.web.ApiException;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.validation.annotation.Validated;

/**
 * Public service for managing forwarders (docs/business-flow.md, "Receiving and costing", step 4).
 * Forwarders are archived, never deleted; archived forwarders stay visible on old batches but
 * cannot be chosen for new ones.
 */
@Service
@Validated
public class ForwarderService {

    public record ForwarderView(
            Long id, String name, FeeBasis feeBasis, boolean isActive, String note) {}

    private final ForwarderRepository repository;
    private final TransactionTemplate requiresNewTransaction;

    ForwarderService(
            ForwarderRepository repository, PlatformTransactionManager transactionManager) {
        this.repository = repository;
        this.requiresNewTransaction = new TransactionTemplate(transactionManager);
        this.requiresNewTransaction.setPropagationBehavior(
                TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Lists all forwarders, active first then archived, alphabetically by name. */
    @Transactional(readOnly = true)
    public List<ForwarderView> listAll() {
        return repository.findAllByOrderByIsActiveDescNameAscIdAsc().stream()
                .map(ForwarderService::toView)
                .toList();
    }

    /** Creates an active forwarder with a unique name and default fee basis. */
    public ForwarderView create(
            @NotBlank @Size(max = 50) String name,
            @NotNull FeeBasis feeBasis,
            @Size(max = 1000) String note) {
        String cleanName = name.strip();
        String cleanNote = cleanOptionalText(note);
        try {
            Forwarder saved =
                    requiresNewTransaction.execute(status -> {
                        if (repository.existsByNameIgnoreCase(cleanName)) {
                            throw nameConflict(cleanName);
                        }
                        return repository.saveAndFlush(
                                new Forwarder(cleanName, feeBasis, cleanNote));
                    });
            return toView(saved);
        } catch (DataIntegrityViolationException ex) {
            if (isNameTaken(cleanName, null)) {
                throw nameConflict(cleanName);
            }
            throw ex;
        }
    }

    /** Updates a forwarder's name, default fee basis and optional note. */
    public ForwarderView update(
            Long id,
            @NotBlank @Size(max = 50) String name,
            @NotNull FeeBasis feeBasis,
            @Size(max = 1000) String note) {
        String cleanName = name.strip();
        String cleanNote = cleanOptionalText(note);
        try {
            Forwarder updated =
                    requiresNewTransaction.execute(status -> {
                        Forwarder forwarder = findForwarder(id);
                        if (repository.existsByNameIgnoreCaseAndIdNot(cleanName, id)) {
                            throw nameConflict(cleanName);
                        }
                        forwarder.update(cleanName, feeBasis, cleanNote);
                        return repository.saveAndFlush(forwarder);
                    });
            return toView(updated);
        } catch (DataIntegrityViolationException ex) {
            if (isNameTaken(cleanName, id)) {
                throw nameConflict(cleanName);
            }
            throw ex;
        }
    }

    /**
     * Archives a forwarder (allowed even when batches reference it). Archived forwarders cannot be
     * picked for new batches.
     */
    @Transactional
    public ForwarderView archive(Long id) {
        Forwarder forwarder = findForwarder(id);
        forwarder.setActive(false);
        return toView(repository.saveAndFlush(forwarder));
    }

    /** Brings an archived forwarder back to active. */
    @Transactional
    public ForwarderView unarchive(Long id) {
        Forwarder forwarder = findForwarder(id);
        forwarder.setActive(true);
        return toView(repository.saveAndFlush(forwarder));
    }

    private Forwarder findForwarder(Long id) {
        return repository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(
                                HttpStatus.NOT_FOUND,
                                "NOT_FOUND",
                                "Forwarder " + id + " not found"));
    }

    private boolean isNameTaken(String name, Long excludeId) {
        return Boolean.TRUE.equals(
                requiresNewTransaction.execute(status ->
                        excludeId == null
                                ? repository.existsByNameIgnoreCase(name)
                                : repository.existsByNameIgnoreCaseAndIdNot(name, excludeId)));
    }

    private static ApiException nameConflict(String name) {
        return new ApiException(
                HttpStatus.CONFLICT,
                "FORWARDER_NAME_EXISTS",
                "Forwarder " + name + " already exists");
    }

    private static String cleanOptionalText(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static ForwarderView toView(Forwarder forwarder) {
        return new ForwarderView(
                forwarder.getId(),
                forwarder.getName(),
                forwarder.getFeeBasis(),
                forwarder.isActive(),
                forwarder.getNote());
    }
}
