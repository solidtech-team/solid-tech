import type { ProductPhoto } from "@solid-tech/api-client";
import { useEffect, useRef, useState } from "react";
import type { Area } from "react-easy-crop";
import {
  centredSquare,
  makePhotoFiles,
  readPhoto,
  type PhotoCrop,
  type PhotoFiles,
} from "@/features/catalog/photo-image";
import type { PhotoChanges } from "@/features/catalog/save-photos";

export const MAX_PRODUCT_PHOTOS = 10;

/** A photo picked from the device. The file stays at hand, so its crop can change until Save. */
export interface PickedPhoto {
  file: File;
  files: PhotoFiles;
  crop: PhotoCrop;
  /** The crop in percent, once the admin has adjusted it: how the crop dialog opens it again. */
  cropArea?: Area;
}

/** One photo in the product form: saved already (`savedId`), or `picked` and not saved yet. */
export interface FormPhoto {
  key: string;
  src: string;
  savedId?: number;
  picked?: PickedPhoto;
  /** A saved photo the admin removed. It stays, with Undo, until the product is saved. */
  isRemoved?: boolean;
  /** Its upload got no answer, so the API may have it already. */
  mayBeSaved?: boolean;
}

/**
 * The photos of one product while its form is open: the saved ones plus the changes the admin
 * made. Leaving the page without saving drops the changes.
 */
export function useProductPhotos(savedPhotos: ProductPhoto[], savedThumbnailId?: number | null) {
  const [newPhotos, setNewPhotos] = useState<FormPhoto[]>([]);
  const [pickedThumbnailKey, setPickedThumbnailKey] = useState<string>();
  const [openKey, setOpenKey] = useState<string>();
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

  const addPreview = (files: PhotoFiles) => {
    const url = URL.createObjectURL(files.small);
    previewUrls.current.add(url);
    return url;
  };
  const dropPreview = (url: string) => {
    URL.revokeObjectURL(url);
    previewUrls.current.delete(url);
  };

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
  // The photo shown large: the one last tapped or added, else the thumbnail.
  const openPhoto = photos.find((photo) => photo.key === openKey) ?? thumbnail ?? photos[0];

  const addFiles = async (files: File[]) => {
    const accepted = files.slice(0, Math.max(0, freeSpaces));
    setProblems(
      files.length > accepted.length
        ? ["A product can have up to 10 photos. Remove one to add another."]
        : [],
    );
    setPreparingCount((count) => count + accepted.length);
    // One at a time: a phone can run out of memory with ten camera photos open at once.
    let lastAddedKey: string | undefined;
    for (const file of accepted) {
      try {
        const picked = await preparePhoto(file);
        const src = addPreview(picked.files);
        const key = `new-${nextId.current++}`;
        setNewPhotos((current) => [...current, { key, src, picked }]);
        lastAddedKey = key;
      } catch {
        setProblems((current) => [...current, unusableFile(file)]);
      } finally {
        setPreparingCount((count) => count - 1);
      }
    }
    // The last photo added opens, because it is the one to check and adjust. Only once they are
    // all ready, so the open photo doesn't change under the admin's finger while they come in.
    if (lastAddedKey) setOpenKey(lastAddedKey);
  };

  const adjustPhoto = async ({ key, src, picked }: FormPhoto, crop: PhotoCrop, cropArea: Area) => {
    if (!picked) return;
    try {
      const adjusted = { ...(await preparePhoto(picked.file, crop)), cropArea };
      const newSrc = addPreview(adjusted.files);
      setNewPhotos((current) =>
        current.map((photo) =>
          photo.key === key ? { key, src: newSrc, picked: adjusted } : photo,
        ),
      );
      dropPreview(src);
    } catch {
      setProblems([unusableFile(picked.file)]);
    }
  };

  const removePhoto = ({ key, src, savedId }: FormPhoto) => {
    setProblems([]);
    if (savedId !== undefined) {
      // It stays open under its veil, with Undo, even when it was the thumbnail.
      setOpenKey(key);
      setRemovedIds((ids) => [...ids, savedId]);
      return;
    }
    setNewPhotos((current) => current.filter((photo) => photo.key !== key));
    dropPreview(src);
  };

  const undoRemove = ({ savedId }: FormPhoto) => {
    if (freeSpaces <= 0) {
      setProblems(["A product can have up to 10 photos. Remove one to bring this one back."]);
      return;
    }
    setProblems([]);
    setRemovedIds((ids) => ids.filter((id) => id !== savedId));
  };

  // A new photo is sent as the thumbnail even when the API would choose it: if its first upload
  // fails, the API gives its place to the next photo.
  const isThumbnailSaved = thumbnail === defaultThumbnail && thumbnail?.savedId !== undefined;
  const changes: PhotoChanges = {
    removedIds,
    added: newPhotos,
    thumbnail: isThumbnailSaved ? undefined : thumbnail,
  };

  return {
    photos,
    thumbnailKey: thumbnail?.key,
    openKey: openPhoto?.key,
    openPhoto: (photo: FormPhoto) => setOpenKey(photo.key),
    preparingCount,
    problems,
    photoCount,
    changes,
    addFiles,
    adjustPhoto,
    makeThumbnail: (photo: FormPhoto) => setPickedThumbnailKey(photo.key),
    removePhoto,
    undoRemove,
  };
}

export type ProductPhotosState = ReturnType<typeof useProductPhotos>;

function savedKey(photoId: number): string {
  return `saved-${photoId}`;
}

function unusableFile(file: File): string {
  return `${file.name}: This file can't be used. Pick a JPEG, PNG or WebP.`;
}

async function preparePhoto(file: File, chosenCrop?: PhotoCrop): Promise<PickedPhoto> {
  const photo = await readPhoto(file);
  try {
    const crop = chosenCrop ?? centredSquare(photo.width, photo.height);
    return { file, crop, files: await makePhotoFiles(photo, crop) };
  } finally {
    photo.close();
  }
}
