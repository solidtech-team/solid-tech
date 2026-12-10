package com.solidtech.api.platform.web;

import jakarta.validation.ElementKind;
import jakarta.validation.Path;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.springframework.core.MethodParameter;
import org.springframework.validation.BindingResult;
import org.springframework.validation.method.ParameterErrors;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.method.annotation.HandlerMethodValidationException;

/**
 * Turns Bean Validation failures into the {@code errors} list of a VALIDATION_FAILED problem: one
 * {@code { field, message }} per wrong field, where {@code field} is the JSON path a client knows
 * ({@code name}, {@code variants[0].price}) and {@code message} comes from
 * ValidationMessages.properties, with {@code {field}} filled in ("Enter a price above 0.").
 */
final class FieldErrors {

    record Entry(String field, String message) {}

    private FieldErrors() {}

    static List<Entry> of(BindingResult result) {
        return sorted(
                result.getFieldErrors().stream()
                        .map(e -> new Entry(e.getField(), e.getDefaultMessage())));
    }

    static List<Entry> of(HandlerMethodValidationException ex) {
        return sorted(ex.getParameterValidationResults().stream().flatMap(FieldErrors::entries));
    }

    /** Names the field in each message and sorts by field, so responses are stable. */
    static List<Entry> sorted(Stream<Entry> entries) {
        return entries.map(e -> new Entry(e.field(), named(e.message(), e.field())))
                .sorted(Comparator.comparing(Entry::field).thenComparing(Entry::message))
                .toList();
    }

    private static final Pattern WORD_BREAK = Pattern.compile("(?<=[a-z0-9])(?=[A-Z])");

    /**
     * Fills {@code {field}} with the last name in the path, in words: {@code variants[0].price}
     * becomes "price", {@code itemCount} "item count". "a {field}" becomes "an" before a vowel.
     */
    static String named(String message, String field) {
        if (message == null || !message.contains("{field}")) {
            return message;
        }
        String last = field.replaceAll("\\[[^]]*]", "");
        last = last.substring(last.lastIndexOf('.') + 1);
        String words = WORD_BREAK.matcher(last).replaceAll(" ").toLowerCase(Locale.ROOT);
        if (words.isBlank()) {
            words = "value";
        }
        String article = "aeio".indexOf(words.charAt(0)) >= 0 ? "an " : "a ";
        return message.replace("a {field}", article + words).replace("{field}", words);
    }

    private static Stream<Entry> entries(ParameterValidationResult result) {
        if (result instanceof ParameterErrors errors) {
            // A @Valid object (the request body): its own fields, already relative to the body.
            return errors.getFieldErrors().stream()
                    .map(e -> new Entry(e.getField(), e.getDefaultMessage()));
        }
        String field = parameterName(result.getMethodParameter());
        if (result.getContainerIndex() != null) {
            field += "[" + result.getContainerIndex() + "]";
        }
        String name = field;
        return result.getResolvableErrors().stream()
                .map(e -> new Entry(name, e.getDefaultMessage()));
    }

    /** The name the client sends: {@code @RequestParam("page")}, else the Java name. */
    private static String parameterName(MethodParameter parameter) {
        RequestParam param = parameter.getParameterAnnotation(RequestParam.class);
        if (param != null && !param.name().isEmpty()) {
            return param.name();
        }
        PathVariable path = parameter.getParameterAnnotation(PathVariable.class);
        if (path != null && !path.name().isEmpty()) {
            return path.name();
        }
        return parameter.getParameterName();
    }

    /**
     * A violation's property path as a JSON path: {@code create.request.variants[0].price} (method,
     * parameter, property) becomes {@code variants[0].price}; a plain parameter ({@code find.page})
     * becomes {@code page}.
     */
    static String jsonPath(Path path) {
        StringBuilder json = new StringBuilder();
        String parameter = null;
        for (Path.Node node : path) {
            ElementKind kind = node.getKind();
            if (kind == ElementKind.PARAMETER) {
                parameter = node.getName();
                continue;
            }
            if (kind != ElementKind.PROPERTY
                    && kind != ElementKind.CONTAINER_ELEMENT
                    && kind != ElementKind.BEAN) {
                continue; // method, constructor, return value, cross-parameter
            }
            if (node.isInIterable()) {
                Object index = node.getIndex() != null ? node.getIndex() : node.getKey();
                json.append('[').append(index).append(']');
            }
            String name = node.getName();
            if (name != null && !name.startsWith("<")) { // skip "<list element>"
                json.append(json.isEmpty() ? "" : ".").append(name);
            }
        }
        if (json.isEmpty() || json.charAt(0) == '[') {
            json.insert(0, parameter != null ? parameter : "");
        }
        return json.toString();
    }
}
