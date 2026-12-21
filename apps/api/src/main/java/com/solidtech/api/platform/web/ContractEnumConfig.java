package com.solidtech.api.platform.web;

import org.openapitools.configuration.EnumConverterConfiguration;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

/**
 * Reads the contract's enums in query parameters by their contract value ({@code ?show=out}). The
 * generated converters sit outside our packages, so Spring doesn't find them by itself.
 */
@Configuration(proxyBeanMethods = false)
@Import(EnumConverterConfiguration.class)
class ContractEnumConfig {}
