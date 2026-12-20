import type { ProductPhoto } from "@solid-tech/api-client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  centredSquare,
  makePhotoFiles,
  readPhoto,
  type PhotoFiles,
} from "@/features/catalog/photo-image";

export const MAX_PRODUCT_PHOTOS = 10;

/** A photo the admin picked. Nothing is uploaded until the product is saved. */
export interface NewPhoto {
  id: string;
  files: PhotoFiles;
  previewUrl: string;
}

/**
 * The photos of one product while its form is open: the saved ones plus the changes the admin
 * made. Leaving the page without saving drops the changes.
 */
export function useProductPhotos(savedPhotos: ProductPhoto[]) {
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [preparingCount, setPreparingCount] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  const nextId = useRef(1);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const photoCount = savedPhotos.length + newPhotos.length + preparingCount;
  const freeSpaces = MAX_PRODUCT_PHOTOS - photoCount;

  const addFiles = useCallback(
    async (files: File[]) => {
      const accepted = files.slice(0, Math.max(0, freeSpaces));
      setProblems(
        files.length > accepted.length
          ? ["A product can have up to 10 photos. Remove one to add another."]
          : [],
      );
      setPreparingCount((count) => count + accepted.length);
      // One at a time: a phone can run out of memory with ten camera photos open at once.
      for (const file of accepted) {
        try {
          const photo = await preparePhoto(file);
          const previewUrl = URL.createObjectURL(photo.small);
          previewUrls.current.add(previewUrl);
          const id = `new-${nextId.current++}`;
          setNewPhotos((photos) => [...photos, { id, files: photo, previewUrl }]);
        } catch {
          setProblems((current) => [
            ...current,
            `${file.name}: This file can't be used. Pick a JPEG, PNG or WebP.`,
          ]);
        } finally {
          setPreparingCount((count) => count - 1);
        }
      }
    },
    [freeSpaces],
  );

  return { savedPhotos, newPhotos, preparingCount, problems, photoCount, addFiles };
}

export type ProductPhotosState = ReturnType<typeof useProductPhotos>;

async function preparePhoto(file: File): Promise<PhotoFiles> {
  const photo = await readPhoto(file);
  try {
    return await makePhotoFiles(photo, centredSquare(photo.width, photo.height));
  } finally {
    photo.close();
  }
}
