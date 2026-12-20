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
  /** A saved photo the admin removed. It stays, with Undo, until the product is saved. */
  isRemoved?: boolean;
}

/**
 * The photos of one product while its form is open: the saved ones plus the changes the admin
 * made. Leaving the page without saving drops the changes.
 */
export function useProductPhotos(savedPhotos: ProductPhoto[], savedThumbnailId?: number | null) {
  const [newPhotos, setNewPhotos] = useState<FormPhoto[]>([]);
  const [pickedThumbnailKey, setPickedThumbnailKey] = useState<string>();
  const [removedIds, setRemovedIds] = useState<number[]>([]);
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
    ...savedPhotos.map(({ id, smallUrl }) => ({
      key: savedKey(id),
      src: smallUrl,
      savedId: id,
      isRemoved: removedIds.includes(id),
    })),
    ...newPhotos,
  ];
  const keptPhotos = photos.filter((photo) => !photo.isRemoved);
  const photoCount = keptPhotos.length + preparingCount;
  const freeSpaces = MAX_PRODUCT_PHOTOS - photoCount;

  // Without a pick it is what the API would choose: the saved one, or else the oldest one left.
  const findKept = (key?: string) => keptPhotos.find((photo) => photo.key === key);
  const defaultThumbnail =
    (savedThumbnailId != null && findKept(savedKey(savedThumbnailId))) || keptPhotos[0];
  const thumbnail = findKept(pickedThumbnailKey) ?? defaultThumbnail;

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

  const removePhoto = ({ key, src, savedId }: FormPhoto) => {
    setProblems([]);
    if (savedId !== undefined) {
      setRemovedIds((ids) => [...ids, savedId]);
      return;
    }
    setNewPhotos((current) => current.filter((photo) => photo.key !== key));
    URL.revokeObjectURL(src);
    previewUrls.current.delete(src);
  };

  const undoRemove = ({ savedId }: FormPhoto) =>
    setRemovedIds((ids) => ids.filter((id) => id !== savedId));

  const changes: PhotoChanges = {
    removedIds,
    added: newPhotos,
    thumbnail: thumbnail === defaultThumbnail ? undefined : thumbnail,
  };

  return {
    photos,
    thumbnailKey: thumbnail?.key,
    preparingCount,
    problems,
    photoCount,
    changes,
    addFiles,
    makeThumbnail: (photo: FormPhoto) => setPickedThumbnailKey(photo.key),
    removePhoto,
    undoRemove,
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
