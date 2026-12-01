/**
 * Settings: store-wide settings (one key per setting). Also owns delivery methods
 * (delivery_methods).
 *
 * <p>Owner: Koemseng.
 *
 * <p>Flat package: only this module's service and the types it returns are public; entities,
 * repositories, controllers and helpers stay package-private. Other modules call the public service
 * only, never this module's tables or repositories.
 */
package com.solidtech.api.settings;
