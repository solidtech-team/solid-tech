package com.solidtech.api.receiving;

/** How a forwarder or batch splits its shipping fee (docs/business-flow.md, step 4). */
public enum FeeBasis {
    weight,
    volume
}
