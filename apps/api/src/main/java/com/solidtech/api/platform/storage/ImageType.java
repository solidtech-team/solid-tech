package com.solidtech.api.platform.storage;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;

/** The image files we accept, told apart by their first bytes: a file's name can say anything. */
public enum ImageType {
    JPEG("jpg"),
    PNG("png"),
    WEBP("webp");

    private static final byte[] JPEG_START = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    private static final byte[] PNG_START = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    // A WebP file is "RIFF", four bytes of length, then "WEBP".
    private static final byte[] RIFF = "RIFF".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] WEBP_MARK = "WEBP".getBytes(StandardCharsets.US_ASCII);
    private static final int WEBP_MARK_OFFSET = 8;

    private final String extension;

    ImageType(String extension) {
        this.extension = extension;
    }

    public String extension() {
        return extension;
    }

    /** The file's real type, or empty when it isn't an image we accept. */
    public static Optional<ImageType> detect(byte[] content) {
        if (hasBytesAt(content, 0, JPEG_START)) {
            return Optional.of(JPEG);
        }
        if (hasBytesAt(content, 0, PNG_START)) {
            return Optional.of(PNG);
        }
        if (hasBytesAt(content, 0, RIFF) && hasBytesAt(content, WEBP_MARK_OFFSET, WEBP_MARK)) {
            return Optional.of(WEBP);
        }
        return Optional.empty();
    }

    private static boolean hasBytesAt(byte[] content, int offset, byte[] expected) {
        int end = offset + expected.length;
        return content.length >= end
                && Arrays.equals(content, offset, end, expected, 0, expected.length);
    }
}
