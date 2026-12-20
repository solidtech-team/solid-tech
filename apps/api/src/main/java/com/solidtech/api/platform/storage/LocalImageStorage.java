package com.solidtech.api.platform.storage;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Keeps image files in a folder on this server and serves them under {@code /media/}. Enough for
 * development and the demo; the real store moves to Cloudflare R2 (#146).
 */
@Component
class LocalImageStorage implements ImageStorage, WebMvcConfigurer {

    private static final Duration ONE_YEAR = Duration.ofDays(365);

    private final Path directory;
    private final String baseUrl;

    LocalImageStorage(
            @Value("${solidtech.media.directory}") String directory,
            @Value("${solidtech.media.base-url}") String baseUrl) {
        this.directory = Path.of(directory).toAbsolutePath().normalize();
        this.baseUrl = baseUrl;
    }

    @Override
    public void save(String key, byte[] content) {
        Path file = fileOf(key);
        try {
            Files.createDirectories(file.getParent());
            Files.write(file, content, StandardOpenOption.CREATE_NEW);
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not store image " + key, ex);
        }
    }

    @Override
    public void delete(String key) {
        try {
            Files.deleteIfExists(fileOf(key));
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not delete image " + key, ex);
        }
    }

    @Override
    public String urlOf(String key) {
        return baseUrl + "/" + key;
    }

    /** A stored file never changes, so browsers and a CDN may keep it for a year without asking. */
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/media/**")
                .addResourceLocations("file:" + directory + "/")
                .setCacheControl(CacheControl.maxAge(ONE_YEAR).cachePublic().immutable());
    }

    private Path fileOf(String key) {
        Path file = directory.resolve(key).normalize();
        if (!file.startsWith(directory)) {
            throw new IllegalArgumentException("Image key leaves the media folder: " + key);
        }
        return file;
    }
}
