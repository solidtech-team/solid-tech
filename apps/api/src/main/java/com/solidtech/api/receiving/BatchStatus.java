package com.solidtech.api.receiving;

/** Lifecycle status of a forwarder batch (docs/business-flow.md, "Receiving and costing"). */
public enum BatchStatus {
    collecting,
    sent,
    receiving,
    costed
}
