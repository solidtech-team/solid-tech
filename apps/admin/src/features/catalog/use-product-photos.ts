import type { ProductPhoto } from "@solid-tech/api-client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  centredSquare,
  makePhotoFiles,
  readPhoto,
  type PhotoFiles,
} from "@/features/catalog/photo-image";
import type { PhotoChanges } from "@/features/catalog/save-photos";

export const MAX_PRODUCT_PHOTOS = 10;

/** One photo in the product form: saved already (`savedId`) or picked and not saved yet (`files`). */
export interface FormPhoto {
  key: string;
  src: string;
  savedId?: number;
  files?: PhotoFiles;
}

/**
 * The photos of one product while its form is open: the saved ones plus the changes the admin
 * made. Leaving the page without saving drops the changes.
 */
export function useProductPhotos(savedPhotos: ProductPhoto[], savedThumbnailId?: number | null) {
  const [newPhotos, setNewPhotos] = useState<FormPhoto[]>([]);
  const [pickedThumbnailKey, setPickedThumbnailKey] = useState<string>();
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

  const photos: FormPhoto[] = [
    ...savedPhotos.map(({ id, smallUrl }) => ({ key: savedKey(id), src: smallUrl, savedId: id })),
    ...newPhotos,
  ];
  const photoCount = photos.length + preparingCount;
  const freeSpaces = MAX_PRODUCT_PHOTOS - photoCount;

  // Without a pick it is what the API would choose: the saved one, or a product's first photo.
  const defaultThumbnailKey =
    savedThumbnailId == null ? photos[0]?.key : savedKey(savedThumbnailId);
  const thumbnailKey = pickedThumbnailKey ?? defaultThumbnailKey;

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
          const photoFiles = await preparePhoto(file);
          const src = URL.createObjectURL(photoFiles.small);
          previewUrls.current.add(src);
          const key = `new-${nextId.current++}`;
          setNewPhotos((current) => [...current, { key, src, files: photoFiles }]);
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

  const changes: PhotoChanges = {
    added: newPhotos,
    thumbnail:
      thumbnailKey === defaultThumbnailKey
        ? undefined
        : photos.find((photo) => photo.key === thumbnailKey),
  };

  return {
    photos,
    thumbnailKey,
    preparingCount,
    problems,
    photoCount,
    changes,
    addFiles,
    makeThumbnail: setPickedThumbnailKey,
  };
}

export type ProductPhotosState = ReturnType<typeof useProductPhotos>;

function savedKey(photoId: number): string {
  return `saved-${photoId}`;
}

async function preparePhoto(file: File): Promise<PhotoFiles> {
  const photo = await readPhoto(file);
  try {
    return await makePhotoFiles(photo, centredSquare(photo.width, photo.height));
  } finally {
    photo.close();
  }
}
