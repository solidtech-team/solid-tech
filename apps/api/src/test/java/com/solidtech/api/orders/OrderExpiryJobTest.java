package com.solidtech.api.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.solidtech.api.inventory.ReservationService;
import java.io.IOException;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.config.CronTask;
import org.springframework.scheduling.config.ScheduledTaskHolder;

/** INV-3 (#59): the job's schedule and what it does when one order fails. No database. */
@ExtendWith(OutputCaptureExtension.class)
class OrderExpiryJobTest {

    private final ReservationService reservationService = mock(ReservationService.class);
    private final OrderService orderService = mock(OrderService.class);
    private final OrderExpiryJob job = new OrderExpiryJob(reservationService, orderService);

    @Test
    void oneOrderThatFailsIsLoggedAndTheOthersStillExpire(CapturedOutput output) {
        when(reservationService.orderIdsWithEndedHolds()).thenReturn(List.of(41L, 42L));
        doThrow(new IllegalStateException("made-up failure")).when(orderService).expire(41L);

        job.expireOrders();

        verify(orderService).expire(42L);
        assertThat(output).contains("ERROR", "Order 41", "made-up failure");
    }

    /** With the store's own settings, which the other tests replace to keep the job off. */
    @Test
    void theJobRunsEveryMinute() throws IOException {
        try (var context = new AnnotationConfigApplicationContext()) {
            new YamlPropertySourceLoader()
                    .load("application.yml", new ClassPathResource("application.yml"))
                    .forEach(context.getEnvironment().getPropertySources()::addLast);
            context.scan("com.solidtech.api.platform.time");
            context.registerBean(OrderExpiryJob.class, () -> job);
            context.refresh();

            assertThat(context.getBean(ScheduledTaskHolder.class).getScheduledTasks())
                    .singleElement()
                    .extracting(scheduled -> ((CronTask) scheduled.getTask()).getExpression())
                    .isEqualTo("0 * * * * *");
        }
    }
}
