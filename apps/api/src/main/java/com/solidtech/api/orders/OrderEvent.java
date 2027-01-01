package com.solidtech.api.orders;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.Map;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** One line of an order's history: who changed what. It is never edited or deleted. */
@Entity
@Immutable
@Table(name = "order_events")
class OrderEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    /** Null when the system or the customer made the change. */
    @Column(name = "staff_id")
    private Long staffId;

    @Column(name = "event_type", nullable = false, length = 50)
    private String eventType;

    /** The values before and after, by field name. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "details")
    private Map<String, Object> details;

    protected OrderEvent() {}

    OrderEvent(Long orderId, Long staffId, String eventType, Map<String, Object> details) {
        this.orderId = orderId;
        this.staffId = staffId;
        this.eventType = eventType;
        this.details = details;
    }

    Map<String, Object> getDetails() {
        return details;
    }
}
