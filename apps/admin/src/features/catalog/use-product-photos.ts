import type { ProductPhoto } from "@solid-tech/api-client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Area } from "react-easy-crop";
import {
  centredSquare,
  makePhotoFiles,
  readPhoto,
  type PhotoCrop,
  type PhotoFiles,
} from "@/features/catalog/photo-image";
import type { PhotoChanges } from "@/features/catalog/save-photos";
import {
  buildVariantPhotoPayload,
  formatMissingPhotoNote,
  inferFollowOption,
  inferPhotoTargets,
  isVariantInForm,
  orderSavedPhotos,
  readyLinkOptions,
  sanitizePhotoTarget,
  togglePhotoValue as computeToggledValue,
  valuesWithoutOwnPhoto,
  type PhotoLinkOption,
  type PhotoTarget,
  type VariantPhotoSnapshot,
} from "@/features/catalog/variant-photo-links";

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
export function useProductPhotos(
  savedPhotos: ProductPhoto[],
  savedThumbnailId?: number | null,
  options: PhotoLinkOption[] = [],
  savedVariants: VariantPhotoSnapshot[] = [],
) {
  const [newPhotos, setNewPhotos] = useState<FormPhoto[]>([]);
  const [pickedThumbnailKey, setPickedThumbnailKey] = useState<string>();
  const [openKey, setOpenKey] = useState<string>();
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [preparingCount, setPreparingCount] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  const [pickedFollowOptionKey, setPickedFollowOptionKey] = useState<string>();
  const [pickedTargetsByOption, setPickedTargetsByOption] = useState<
    Record<string, Record<string, PhotoTarget>>
  >({});
  const [customOrder, setCustomOrder] = useState<string[]>();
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

  const linkOptions = useMemo(() => readyLinkOptions(options), [options]);
  const inferredFollowOption = useMemo(
    () => inferFollowOption(linkOptions, savedVariants),
    [linkOptions, savedVariants],
  );
  const inferredOption = useMemo(
    () =>
      inferredFollowOption
        ? linkOptions.find((opt) => opt.name === inferredFollowOption)
        : undefined,
    [inferredFollowOption, linkOptions],
  );
  const activeOption = useMemo(() => {
    if (pickedFollowOptionKey) {
      const matched = linkOptions.find((opt) => optionTrackKey(opt) === pickedFollowOptionKey);
      if (matched) return matched;
    }
    return inferredOption;
  }, [inferredOption, linkOptions, pickedFollowOptionKey]);
  const followOption = activeOption?.name;
  const followValues = activeOption?.values ?? [];

  const inferredTargets = useMemo(
    () =>
      inferPhotoTargets(
        savedPhotos.map((photo) => photo.id),
        linkOptions,
        savedVariants,
        inferredFollowOption,
      ),
    [savedPhotos, linkOptions, savedVariants, inferredFollowOption],
  );

  const orderedSavedPhotos = useMemo(
    () => orderSavedPhotos(savedPhotos, savedVariants, linkOptions, inferredFollowOption),
    [savedPhotos, savedVariants, linkOptions, inferredFollowOption],
  );

  const basePhotos: FormPhoto[] = [
    ...orderedSavedPhotos.map(({ id, smallUrl }) => ({
      key: savedKey(id),
      src: smallUrl,
      savedId: id,
      isRemoved: removedIds.includes(id),
    })),
    ...newPhotos,
  ];
  const photos: FormPhoto[] = customOrder
    ? [
        ...customOrder
          .map((key) => basePhotos.find((photo) => photo.key === key))
          .filter((photo): photo is FormPhoto => photo !== undefined),
        ...basePhotos.filter((photo) => !customOrder.includes(photo.key)),
      ]
    : basePhotos;
  const keptPhotos = photos.filter((photo) => !photo.isRemoved);
  const photoCount = keptPhotos.length + preparingCount;
  const freeSpaces = MAX_PRODUCT_PHOTOS - photoCount;

  const activeBucketKey = optionTrackKey(activeOption);
  const inferredBucketKey = optionTrackKey(inferredOption);
  const activeBucket = pickedTargetsByOption[activeBucketKey] ?? {};
  const inferredBucket = pickedTargetsByOption[inferredBucketKey] ?? {};
  const isInferredOption = activeBucketKey === inferredBucketKey;

  const targetsByKey: Record<string, PhotoTarget> = {};
  for (const photo of photos) {
    const picked = activeBucket[photo.key];
    if (picked !== undefined) {
      targetsByKey[photo.key] = sanitizePhotoTarget(picked, followValues);
    } else if (photo.savedId !== undefined) {
      // All means every variant, whichever option it was pressed under.
      const isAllElsewhere = Object.values(pickedTargetsByOption).some(
        (bucket) => bucket[photo.key] === "all",
      );
      if (isAllElsewhere) {
        targetsByKey[photo.key] = "all";
      } else if (isInferredOption) {
        targetsByKey[photo.key] = inferredTargets[photo.savedId] ?? [];
      } else {
        const inferredOrPicked = inferredBucket[photo.key] ?? inferredTargets[photo.savedId];
        targetsByKey[photo.key] = inferredOrPicked === "all" ? "all" : [];
      }
    } else {
      // Newly added photos default to All unless explicitly narrowed under another option.
      const narrowedElsewhere = Object.entries(pickedTargetsByOption).some(
        ([bucketKey, bucket]) =>
          bucketKey !== activeBucketKey && photo.key in bucket && bucket[photo.key] !== "all",
      );
      targetsByKey[photo.key] = narrowedElsewhere ? [] : "all";
    }
  }

  // Without a pick it is what the API would choose: the saved one, or else the oldest saved photo left.
  const findKept = (key?: string) => keptPhotos.find((photo) => photo.key === key);
  const oldestKeptSaved = keptPhotos.reduce<FormPhoto | undefined>((oldest, photo) => {
    if (photo.savedId === undefined) return oldest;
    if (!oldest || oldest.savedId === undefined || photo.savedId < oldest.savedId) return photo;
    return oldest;
  }, undefined);
  const defaultThumbnail =
    (savedThumbnailId != null && findKept(savedKey(savedThumbnailId))) ||
    oldestKeptSaved ||
    keptPhotos[0];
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
    setPickedTargetsByOption((current) => {
      let changed = false;
      const next: Record<string, Record<string, PhotoTarget>> = {};
      for (const [bucketKey, bucket] of Object.entries(current)) {
        if (key in bucket) {
          changed = true;
          const rest = { ...bucket };
          delete rest[key];
          next[bucketKey] = rest;
        } else {
          next[bucketKey] = bucket;
        }
      }
      return changed ? next : current;
    });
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

  const setFollowOption = (nextName: string) => {
    if (nextName === followOption) return;
    const nextKey = nextName.trim().toLowerCase();
    const matched = linkOptions.find((opt) => opt.name.trim().toLowerCase() === nextKey);
    setPickedFollowOptionKey(matched ? optionTrackKey(matched) : nextKey);
  };

  const selectAllForPhoto = (photo: FormPhoto) => {
    setPickedFollowOptionKey(activeBucketKey);
    setPickedTargetsByOption((existing) => ({
      ...existing,
      [activeBucketKey]: { ...existing[activeBucketKey], [photo.key]: "all" },
    }));
  };

  const toggleValueForPhoto = (photo: FormPhoto, value: string) => {
    const current = targetsByKey[photo.key] ?? [];
    const next = computeToggledValue(current, value, followValues);
    setPickedFollowOptionKey(activeBucketKey);
    setPickedTargetsByOption((existing) => ({
      ...existing,
      [activeBucketKey]: { ...existing[activeBucketKey], [photo.key]: next },
    }));
  };

  const isPhotoLinked = (photo: FormPhoto | undefined): boolean => {
    if (!photo || photo.isRemoved || linkOptions.length === 0) return false;
    const target = targetsByKey[photo.key];
    return target === "all" || (Array.isArray(target) && target.length > 0);
  };
  const linkedIndices = photos
    .map((photo, index) => (isPhotoLinked(photo) ? index : -1))
    .filter((index) => index !== -1);
  const openIndex = openPhoto ? photos.findIndex((photo) => photo.key === openPhoto.key) : -1;
  const openLinkedPos = openIndex === -1 ? -1 : linkedIndices.indexOf(openIndex);
  const isOpenLinked = openLinkedPos !== -1;
  const canMoveOpenLeft = isOpenLinked && openLinkedPos > 0;
  const canMoveOpenRight = isOpenLinked && openLinkedPos < linkedIndices.length - 1;

  const movePhoto = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= photos.length ||
      toIndex >= photos.length ||
      !isPhotoLinked(photos[fromIndex]) ||
      !isPhotoLinked(photos[toIndex])
    ) {
      return;
    }
    const keys = photos.map((photo) => photo.key);
    const [moved] = keys.splice(fromIndex, 1);
    if (!moved) return;
    keys.splice(toIndex, 0, moved);
    setCustomOrder(keys);
  };

  const moveOpenPhoto = (delta: -1 | 1) => {
    if (!isOpenLinked) return;
    const targetIndex = linkedIndices[openLinkedPos + delta];
    if (targetIndex === undefined) return;
    movePhoto(openIndex, targetIndex);
  };

  const hasVariantLinkChanges = computeHasVariantLinkChanges(
    keptPhotos,
    removedIds,
    targetsByKey,
    followOption,
    savedVariants,
    linkOptions,
  );
  const currentVariantLinks =
    linkOptions.length > 0 && keptPhotos.length > 0
      ? {
          orderedPhotos: keptPhotos.map(({ key, savedId }) => ({ key, savedId })),
          targetsByKey: Object.fromEntries(
            keptPhotos.map((photo) => [photo.key, targetsByKey[photo.key]]),
          ),
          followOption,
          formOptions: linkOptions,
        }
      : undefined;

  const missingPhotoNote = formatMissingPhotoNote(
    valuesWithoutOwnPhoto(
      followValues,
      keptPhotos.map((photo) => photo.key),
      targetsByKey,
    ),
  );

  // A new photo is sent as the thumbnail even when the API would choose it: if its first upload
  // fails, the API gives its place to the next photo.
  const isThumbnailSaved = thumbnail === defaultThumbnail && thumbnail?.savedId !== undefined;
  const changes: PhotoChanges = {
    removedIds,
    added: newPhotos,
    thumbnail: isThumbnailSaved ? undefined : thumbnail,
    variantLinks: hasVariantLinkChanges ? currentVariantLinks : undefined,
  };

  return {
    photos,
    thumbnailKey: thumbnail?.key,
    openKey: openPhoto?.key,
    openPhoto: (photo: FormPhoto) => setOpenKey(photo.key),
    preparingCount,
    problems,
    photoCount,
    linkOptions,
    followOption,
    followValues,
    targetsByKey,
    missingPhotoNote,
    isPhotoLinked,
    isOpenLinked,
    openLinkedPos,
    linkedCount: linkedIndices.length,
    canMoveOpenLeft,
    canMoveOpenRight,
    currentVariantLinks,
    changes,
    addFiles,
    adjustPhoto,
    makeThumbnail: (photo: FormPhoto) => setPickedThumbnailKey(photo.key),
    removePhoto,
    undoRemove,
    setFollowOption,
    selectAllForPhoto,
    toggleValueForPhoto,
    movePhoto,
    moveOpenPhoto,
  };
}

export type ProductPhotosState = ReturnType<typeof useProductPhotos>;

function computeHasVariantLinkChanges(
  keptPhotos: FormPhoto[],
  removedIds: number[],
  targetsByKey: Record<string, PhotoTarget>,
  followOption: string | undefined,
  savedVariants: VariantPhotoSnapshot[],
  linkOptions: PhotoLinkOption[],
): boolean {
  if (linkOptions.length === 0) return false;
  // On a new product, save links whenever any kept photo is assigned to variants.
  if (savedVariants.length === 0) {
    return keptPhotos.some((photo) => {
      const target = targetsByKey[photo.key];
      return target === "all" || (Array.isArray(target) && target.length > 0);
    });
  }
  // Any newly added photo with an active target needs linking once uploaded.
  if (
    keptPhotos.some((photo) => {
      if (photo.savedId !== undefined) return false;
      const target = targetsByKey[photo.key];
      return target === "all" || (Array.isArray(target) && target.length > 0);
    })
  ) {
    return true;
  }
  const variantsInForm = savedVariants.filter((variant) => isVariantInForm(variant, linkOptions));
  const removed = new Set(removedIds);
  const desired = buildVariantPhotoPayload(
    keptPhotos,
    targetsByKey,
    followOption,
    variantsInForm,
    linkOptions,
  );
  return variantsInForm.some((variant, index) => {
    const expectedAfterDeletes = variant.photoIds.filter((id) => !removed.has(id));
    const nextIds = desired[index]?.photoIds ?? [];
    if (expectedAfterDeletes.length !== nextIds.length) return true;
    return expectedAfterDeletes.some((id, pos) => id !== nextIds[pos]);
  });
}

function optionTrackKey(option: PhotoLinkOption | undefined): string {
  if (!option) return "";
  return option.id ?? option.name.trim().toLowerCase();
}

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
