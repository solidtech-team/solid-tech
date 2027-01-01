package com.solidtech.api.platform.time;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import org.springframework.stereotype.Component;

/**
 * Store-local calendar helper backed by the shared {@link Clock} bean so business dates (batch
 * codes, sent dates, arrival dates) follow Phnom Penh time consistently and stay testable.
 */
@Component
public class StoreTime {

    public static final ZoneId PHNOM_PENH = ZoneId.of("Asia/Phnom_Penh");

    private final Clock clock;

    StoreTime(Clock clock) {
        this.clock = clock;
    }

    /** Returns today's calendar date in Phnom Penh ({@code Asia/Phnom_Penh}). */
    public LocalDate today() {
        return LocalDate.now(clock.withZone(PHNOM_PENH));
    }
}
