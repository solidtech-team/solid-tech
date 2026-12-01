/**
 * Orders: website, walk-in POS and Telegram orders, their lifecycle and discounts. Also owns order
 * delivery (order_deliveries): fee charged, courier cost, delivery status, restock when a parcel
 * comes back.
 *
 * <p>Owner: Sothcheat.
 *
 * <p>Flat package: only this module's service and the types it returns are public; entities,
 * repositories, controllers and helpers stay package-private. Other modules call the public service
 * only, never this module's tables or repositories.
 */
package com.solidtech.api.orders;
