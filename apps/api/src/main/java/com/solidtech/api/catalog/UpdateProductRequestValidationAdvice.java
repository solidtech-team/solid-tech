package com.solidtech.api.catalog;

import com.solidtech.api.generated.model.UpdateProductRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Validator;
import jakarta.validation.constraints.NotNull;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import java.util.Set;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Enforces that {@code PATCH /api/v1/staff/products/{id}} explicitly includes {@code
 * flatDeliveryFee} (either a money string or {@code null}), because OpenAPI Generator with {@code
 * openApiNullable=false} otherwise deserializes an omitted field as {@code null}.
 */
@ControllerAdvice(assignableTypes = ProductController.class)
class UpdateProductRequestValidationAdvice extends RequestBodyAdviceAdapter {

    private final JsonMapper jsonMapper;
    private final Validator validator;

    UpdateProductRequestValidationAdvice(JsonMapper jsonMapper, Validator validator) {
        this.jsonMapper = jsonMapper;
        this.validator = validator;
    }

    @Override
    public boolean supports(
            MethodParameter methodParameter,
            Type targetType,
            Class<? extends HttpMessageConverter<?>> converterType) {
        return UpdateProductRequest.class.equals(targetType);
    }

    @Override
    public HttpInputMessage beforeBodyRead(
            HttpInputMessage inputMessage,
            MethodParameter parameter,
            Type targetType,
            Class<? extends HttpMessageConverter<?>> converterType)
            throws IOException {
        byte[] body = inputMessage.getBody().readAllBytes();
        JsonNode root = parseOrNull(body);
        if (root != null && root.isObject() && !root.has("flatDeliveryFee")) {
            Set<ConstraintViolation<FlatDeliveryFeeField>> violations =
                    validator.validate(new FlatDeliveryFeeField(null));
            throw new ConstraintViolationException(violations);
        }
        return new BufferedHttpInputMessage(inputMessage.getHeaders(), body);
    }

    private JsonNode parseOrNull(byte[] body) {
        if (body.length == 0) {
            return null;
        }
        try {
            return jsonMapper.readTree(body);
        } catch (JacksonException ignored) {
            return null;
        }
    }

    private record FlatDeliveryFeeField(@NotNull Boolean flatDeliveryFee) {}

    private static final class BufferedHttpInputMessage implements HttpInputMessage {

        private final HttpHeaders headers;
        private final byte[] body;

        private BufferedHttpInputMessage(HttpHeaders headers, byte[] body) {
            this.headers = headers;
            this.body = body;
        }

        @Override
        public InputStream getBody() {
            return new ByteArrayInputStream(body);
        }

        @Override
        public HttpHeaders getHeaders() {
            return headers;
        }
    }
}
