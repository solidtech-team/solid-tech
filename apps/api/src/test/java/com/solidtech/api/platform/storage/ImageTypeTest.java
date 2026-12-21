package com.solidtech.api.platform.storage;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class ImageTypeTest {

    @Test
    void tellsTheAcceptedTypesApartByTheirFirstBytes() {
        assertThat(ImageType.detect(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0}))
                .contains(ImageType.JPEG);
        assertThat(ImageType.detect(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 26, '\n'}))
                .contains(ImageType.PNG);
        assertThat(ImageType.detect(ascii("RIFF....WEBPVP8 "))).contains(ImageType.WEBP);
    }

    @Test
    void refusesEverythingElse() {
        assertThat(ImageType.detect(new byte[0])).isEmpty();
        assertThat(ImageType.detect(ascii("GIF89a"))).isEmpty();
        assertThat(ImageType.detect(ascii("<svg xmlns='http://www.w3.org/2000/svg'/>"))).isEmpty();
        assertThat(ImageType.detect(ascii("RIFF....WAVEfmt "))).isEmpty();
        assertThat(ImageType.detect(ascii("RIFF"))).isEmpty();
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }
}
