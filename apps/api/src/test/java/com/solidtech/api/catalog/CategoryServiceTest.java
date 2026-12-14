package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.solidtech.api.platform.web.ApiException;
import java.lang.reflect.Proxy;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;

class CategoryServiceTest {

    @Test
    void createReturnsConflictWhenSlugRaceExhaustsRetries() {
        AtomicBoolean raceTriggered = new AtomicBoolean(false);
        AtomicInteger saveAttempts = new AtomicInteger(0);
        CategoryRepository repository =
                (CategoryRepository)
                        Proxy.newProxyInstance(
                                CategoryRepository.class.getClassLoader(),
                                new Class<?>[] {CategoryRepository.class},
                                (proxy, method, args) -> {
                                    if ("existsBySlug".equals(method.getName())) {
                                        return raceTriggered.getAndSet(false);
                                    }
                                    if ("saveAndFlush".equals(method.getName())) {
                                        saveAttempts.incrementAndGet();
                                        raceTriggered.set(true);
                                        throw new DataIntegrityViolationException(
                                                "duplicate key value violates unique constraint");
                                    }
                                    throw new UnsupportedOperationException(method.getName());
                                });

        CategoryService service = new CategoryService(repository, new NoOpTransactionManager());

        assertThatThrownBy(() -> service.create("Keyboards", null))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException apiException = (ApiException) ex;
                    assertThat(apiException.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(apiException.getCode()).isEqualTo("CATEGORY_SLUG_CONFLICT");
                });
        assertThat(saveAttempts.get()).isEqualTo(10);
    }

    private static final class NoOpTransactionManager extends AbstractPlatformTransactionManager {

        @Override
        protected Object doGetTransaction() {
            return new Object();
        }

        @Override
        protected void doBegin(Object transaction, TransactionDefinition definition) {}

        @Override
        protected void doCommit(DefaultTransactionStatus status) {}

        @Override
        protected void doRollback(DefaultTransactionStatus status) {}
    }
}
