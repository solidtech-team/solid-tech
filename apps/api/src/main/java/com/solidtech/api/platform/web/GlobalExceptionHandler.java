package com.solidtech.api.platform.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.net.URI;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Every error leaves the API as RFC 9457 Problem Details (application/problem+json) with a stable
 * {@code code} property clients can switch on. Spring MVC's own exceptions (bad JSON, validation,
 * 404, 405, ...) go through {@link ResponseEntityExceptionHandler}; we add the code, and for
 * validation failures an {@code errors} list with one entry per wrong field. 401/403 from the
 * security filters are written by {@code platform.security.ProblemDetailSecurityHandler} in the
 * same shape.
 */
@RestControllerAdvice
class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    static final String CODE = "code";
    static final String ERRORS = "errors";
    static final String VALIDATION_FAILED = "VALIDATION_FAILED";
    private static final String VALIDATION_DETAIL =
            "Some fields aren't valid. Each one is listed in errors.";

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ApiException.class)
    ProblemDetail handleApiException(ApiException ex) {
        return problem(ex.getStatus(), ex.getMessage(), ex.getCode());
    }

    /**
     * A role check on a method ({@code @PreAuthorize("hasRole('ADMIN')")}) refused a signed-in
     * staff member: the same 403 FORBIDDEN the security filters write
     * (ProblemDetailSecurityHandler).
     */
    @ExceptionHandler(AccessDeniedException.class)
    ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        return problem(HttpStatus.FORBIDDEN, "You are not allowed to do this.", "FORBIDDEN");
    }

    /** Method validation on a {@code @Validated} bean (e.g. a module's service). */
    @ExceptionHandler(ConstraintViolationException.class)
    ProblemDetail handleConstraintViolation(ConstraintViolationException ex) {
        ProblemDetail problem =
                problem(HttpStatus.BAD_REQUEST, VALIDATION_DETAIL, VALIDATION_FAILED);
        problem.setProperty(
                ERRORS,
                FieldErrors.sorted(
                        ex.getConstraintViolations().stream()
                                .map(v ->
                                        new FieldErrors.Entry(
                                                FieldErrors.jsonPath(v.getPropertyPath()),
                                                v.getMessage()))));
        return problem;
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail handleUnexpected(Exception ex) {
        log.error("Unhandled exception", ex);
        return problem(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Something went wrong on our side.",
                "INTERNAL_ERROR");
    }

    /** A {@code @Valid @RequestBody} that fails: one entry per wrong field of the body. */
    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        ProblemDetail body = ex.getBody();
        body.setDetail(VALIDATION_DETAIL);
        body.setProperty(ERRORS, FieldErrors.of(ex.getBindingResult()));
        return handleExceptionInternal(ex, body, headers, status, request);
    }

    /** Constraints on controller parameters ({@code @RequestParam @Min(1) int page}). */
    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(
            HandlerMethodValidationException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        ProblemDetail body = ex.getBody();
        body.setDetail(VALIDATION_DETAIL);
        body.setProperty(ERRORS, FieldErrors.of(ex));
        return handleExceptionInternal(ex, body, headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex,
            Object body,
            HttpHeaders headers,
            HttpStatusCode statusCode,
            WebRequest request) {
        // Spring builds the ProblemDetail inside super (body is often null here), so add the
        // code and the request path to what it returns.
        ResponseEntity<Object> response =
                super.handleExceptionInternal(ex, body, headers, statusCode, request);
        if (response != null && response.getBody() instanceof ProblemDetail problem) {
            if (problem.getProperties() == null || !problem.getProperties().containsKey(CODE)) {
                problem.setProperty(CODE, codeFor(ex, statusCode));
            }
            if (problem.getInstance() == null && request instanceof ServletWebRequest servlet) {
                problem.setInstance(URI.create(servlet.getRequest().getRequestURI()));
            }
        }
        return response;
    }

    private static ProblemDetail problem(HttpStatusCode status, String detail, String code) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setProperty(CODE, code);
        HttpServletRequest request = currentRequest();
        if (request != null) {
            problem.setInstance(URI.create(request.getRequestURI()));
        }
        return problem;
    }

    private static HttpServletRequest currentRequest() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest()
                : null;
    }

    private static String codeFor(Exception ex, HttpStatusCode statusCode) {
        if (ex instanceof MethodArgumentNotValidException
                || ex instanceof HandlerMethodValidationException) {
            return VALIDATION_FAILED;
        }
        // Photos are the only uploads; this one passed the limit in application.yml.
        if (ex instanceof MaxUploadSizeExceededException) {
            return "PHOTO_TOO_LARGE";
        }
        HttpStatus status = HttpStatus.resolve(statusCode.value());
        return status != null ? status.name() : "HTTP_" + statusCode.value();
    }
}
