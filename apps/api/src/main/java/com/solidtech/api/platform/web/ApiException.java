package com.solidtech.api.platform.web;

import org.springframework.http.HttpStatus;

/**
 * Throw from any module to answer with an RFC 9457 problem: the HTTP status, a stable
 * machine-readable {@code code} (e.g. {@code INSUFFICIENT_STOCK}) and a human-readable detail.
 */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiException(HttpStatus status, String code, String detail) {
        super(detail);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
