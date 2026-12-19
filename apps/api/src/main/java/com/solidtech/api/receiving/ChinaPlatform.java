package com.solidtech.api.receiving;

/**
 * China platform where the store buys products (docs/business-flow.md, "Receiving and costing").
 * The constants match the database CHECK constraint ({@code product_links_platform_check}).
 */
public enum ChinaPlatform {
    pinduoduo,
    taobao,
    /** Shown as "1688" in the UI (a Java identifier cannot start with a digit). */
    alibaba_1688
}
