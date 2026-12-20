package com.solidtech.api.catalog;

import java.util.Collection;
import java.util.Map;

/**
 * Port for looking up active unexpired reserved quantities per variant (business-flow, Reservations
 * and overselling). Implemented by {@code inventory} so {@code catalog} never depends on {@code
 * inventory}.
 */
public interface ReservedStock {

    Map<Long, Integer> quantitiesByVariantIds(Collection<Long> variantIds);
}
