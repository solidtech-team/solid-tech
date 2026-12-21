package com.solidtech.api.receiving;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Single fixed row ({@code id = 1}) locked with {@code SELECT ... FOR UPDATE} when saving a top-up,
 * a China order or a cancel so two admins cannot overdraw the CNY balance at the same moment.
 */
@Entity
@Table(name = "cny_balance_lock")
class CnyBalanceLock {

    static final int SINGLE_ROW_ID = 1;

    @Id
    @Column(name = "id", nullable = false)
    private Integer id;

    protected CnyBalanceLock() {}

    Integer getId() {
        return id;
    }
}
