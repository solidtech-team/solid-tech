package com.solidtech.api.staff;

/**
 * What a staff member may do (docs/business-flow.md, "People and what they can do"). The constants
 * are the database values ({@code staff_role_check}).
 */
public enum StaffRole {
    /** Everything, including cost, profit, staff and settings. */
    admin,
    /** Sells and handles orders and stock; never sees cost or profit. */
    employee
}
