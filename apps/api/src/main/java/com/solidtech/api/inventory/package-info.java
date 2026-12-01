/**
 * Inventory: the stock ledger (stock_movements), stock on hand, reservations for website orders and
 * protection against overselling.
 *
 * <p>Owner: Sothcheat.
 *
 * <p>Flat package: only this module's service and the types it returns are public; entities,
 * repositories, controllers and helpers stay package-private. Other modules call the public service
 * only, never this module's tables or repositories.
 */
package com.solidtech.api.inventory;
