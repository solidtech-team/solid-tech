package com.solidtech.api.platform.storage;

/**
 * Where uploaded image files live. Modules keep only the key (e.g. {@code
 * products/12/3f2a9c1e.webp}) in the database and ask here for the address, so moving the files
 * somewhere else changes no data and no screen.
 */
public interface ImageStorage {

    /** Stores a new file. A key is never reused, so browsers may keep the file for good. */
    void save(String key, byte[] content);

    /** Deletes a file; nothing happens when it is already gone. */
    void delete(String key);

    /** The address a browser loads the file from. */
    String urlOf(String key);
}
