package com.solidtech.api.platform.security;

import com.solidtech.api.staff.StaffService;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Ends open Spring Session rows after commit when a staff account's access changes (deactivated,
 * role or username changed, or password reset).
 */
@Component
class StaffSessionInvalidator {

    private final FindByIndexNameSessionRepository<? extends Session> sessionRepository;

    StaffSessionInvalidator(FindByIndexNameSessionRepository<? extends Session> sessionRepository) {
        this.sessionRepository = sessionRepository;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onStaffAccessChanged(StaffService.StaffAccessChanged event) {
        sessionRepository
                .findByPrincipalName(event.username())
                .keySet()
                .forEach(sessionRepository::deleteById);
    }
}
