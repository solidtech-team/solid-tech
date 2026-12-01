/**
 * Payments: money received against orders (cash, transfer, pay on delivery). Only the server
 * calculates amounts; money is BigDecimal.
 *
 * <p>Owner: Sothcheat.
 *
 * <p>Flat package: only this module's service and the types it returns are public; entities,
 * repositories, controllers and helpers stay package-private. Other modules call the public service
 * only, never this module's tables or repositories.
 */
package com.solidtech.api.payments;
