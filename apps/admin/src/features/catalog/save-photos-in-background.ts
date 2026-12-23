import {
  getGetStaffProductQueryKey,
  getListStaffProductsQueryKey,
  getListStockQueryKey,
  problemNotice,
} from "@solid-tech/api-client";
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";
import type { QueryClient } from "@tanstack/react-query";
import {
  hasPhotoChanges,
  savePhotos,
  type PhotoChanges,
  type SavedVariantForPhotos,
  type UnsavedPhotos,
} from "@/features/catalog/save-photos";

interface PhotoSave {
  productId: number;
  changes: PhotoChanges;
  variants?: SavedVariantForPhotos[];
  queryClient: QueryClient;
  /** Goes to the product's edit page, from whatever page the admin is on by then. */
  openProduct: () => void;
}

/**
 * Saves a product's photo changes while the admin carries on working. One toast follows it from
 * start to end; when something fails it stays, and "Try again" sends only what is left.
 */
export async function savePhotosInBackground(
  save: PhotoSave,
  toastId?: string | number,
): Promise<void> {
  const { productId, changes, variants = [], queryClient } = save;
  if (!hasPhotoChanges(changes)) return;

  // An updated toast keeps what it isn't given, so a retry clears the failure's text and buttons.
  const id = toast.loading(startMessage(changes), { ...plainToast, id: toastId });
  startedSaving();
  try {
    const unsaved = await savePhotos(productId, changes, variants);
    if (unsaved) showFailure(save, unsaved, id);
    else toast.success("Photos saved.", { ...plainToast, id });
  } finally {
    finishedSaving();
  }
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetStaffProductQueryKey(productId) }),
    queryClient.invalidateQueries({ queryKey: getListStaffProductsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListStockQueryKey() }),
  ]);
}

const plainToast = {
  icon: undefined,
  description: undefined,
  action: undefined,
  cancel: undefined,
  closeButton: undefined,
  duration: undefined,
};

function showFailure(save: PhotoSave, { changes, error }: UnsavedPhotos, id: string | number) {
  const { kind, title, description } = problemNotice(error);
  const notice = {
    kind,
    title: failureMessage(changes.added.length, save.changes.added.length),
    description: `${title} ${description}`,
  };
  toastNotice(notice, {
    id,
    duration: Infinity,
    closeButton: true,
    cancel: { label: "Open product", onClick: save.openProduct },
    action: {
      label: "Try again",
      onClick: (event) => {
        // Sonner closes a toast when its button is clicked; this one goes on to show the retry.
        event.preventDefault();
        void savePhotosInBackground({ ...save, changes }, id);
      },
    },
  });
}

function startMessage({ added }: PhotoChanges): string {
  if (added.length === 0) return "Saving photos…";
  return added.length === 1 ? "Uploading 1 photo…" : `Uploading ${added.length} photos…`;
}

function failureMessage(failed: number, total: number): string {
  if (failed === 0) return "Some photo changes didn't save.";
  if (total === 1) return "The photo didn't upload.";
  return `${failed} of ${total} photos didn't upload.`;
}

// Closing the tab stops an upload for good, so the browser asks first, only while one is running.
let savesRunning = 0;

function askBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
}

function startedSaving() {
  savesRunning += 1;
  window.addEventListener("beforeunload", askBeforeLeaving);
}

function finishedSaving() {
  savesRunning -= 1;
  if (savesRunning === 0) window.removeEventListener("beforeunload", askBeforeLeaving);
}
