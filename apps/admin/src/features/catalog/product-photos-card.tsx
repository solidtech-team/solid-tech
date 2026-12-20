import { Button } from "@solid-tech/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import { FieldDescription, FieldError } from "@solid-tech/ui/components/field";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { ImagePlusIcon, Loader2Icon, UploadIcon } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { ACCEPTED_PHOTO_TYPES } from "@/features/catalog/photo-image";
import { MAX_PRODUCT_PHOTOS, type ProductPhotosState } from "@/features/catalog/use-product-photos";
import { cn } from "@/lib/utils";

/** The Photos card of the product form. Its changes are saved with the product. */
export function ProductPhotosCard({ photos }: { photos: ProductPhotosState }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const { savedPhotos, newPhotos, preparingCount, problems, photoCount } = photos;
  const isFull = photoCount >= MAX_PRODUCT_PHOTOS;

  const pickFiles = () => fileInput.current?.click();

  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setIsDropTarget(true);
    },
    onDragLeave: (event: DragEvent) => {
      // Moving over a tile inside the card also fires this; only leaving the card counts.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      setIsDropTarget(false);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setIsDropTarget(false);
      void photos.addFiles([...event.dataTransfer.files]);
    },
  };

  return (
    <Card {...dropHandlers}>
      <CardHeader>
        <CardTitle>Photos</CardTitle>
        {photoCount > 0 && (
          <CardAction className="type-body-sm text-ink-muted tabular-nums">
            {photoCount} of {MAX_PRODUCT_PHOTOS}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="@container flex flex-col gap-3">
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPTED_PHOTO_TYPES.join(",")}
          aria-label="Photo files"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            void photos.addFiles([...(event.target.files ?? [])]);
            // So picking the same file again still counts as a change.
            event.target.value = "";
          }}
        />

        {photoCount === 0 ? (
          <div
            className={cn(
              "flex min-h-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-surface p-6 text-center transition-control",
              isDropTarget && "border-primary bg-primary-soft",
            )}
          >
            <PhotoTile className="size-14" />
            <Button type="button" variant="secondary" size="sm" onClick={pickFiles}>
              <UploadIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Add photos
            </Button>
            <span className="hidden type-caption text-ink-muted md:block">or drop them here</span>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-4 @sm:grid-cols-3 @lg:grid-cols-4 @2xl:grid-cols-5">
            {savedPhotos.map((photo, index) => (
              <li key={photo.id}>
                <PhotoTile src={photo.smallUrl} alt={`Photo ${index + 1}`} className="w-full" />
              </li>
            ))}
            {newPhotos.map((photo, index) => (
              <li key={photo.id}>
                <PhotoTile
                  src={photo.previewUrl}
                  alt={`Photo ${savedPhotos.length + index + 1}, not saved yet`}
                  className="w-full"
                />
              </li>
            ))}
            {Array.from({ length: preparingCount }, (_, index) => (
              <li
                key={`preparing-${index}`}
                className="grid aspect-square place-items-center rounded-md bg-shelf text-ink-muted"
              >
                <Loader2Icon className="size-6 animate-spin" aria-hidden="true" />
                <span className="sr-only">Preparing photo</span>
              </li>
            ))}
            {!isFull && (
              <li>
                <button
                  type="button"
                  onClick={pickFiles}
                  className={cn(
                    "flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong bg-surface-raised p-2 type-label text-primary transition-control hover:bg-primary-soft active:scale-96",
                    isDropTarget && "border-primary bg-primary-soft",
                  )}
                >
                  <ImagePlusIcon className="size-5" strokeWidth={2} aria-hidden="true" />
                  Add photos
                </button>
              </li>
            )}
          </ul>
        )}

        <FieldError errors={problems.map((message) => ({ message }))} />
        <FieldDescription>
          Photos are cropped to a square. The first one is the thumbnail shown in lists.
        </FieldDescription>
      </CardContent>
    </Card>
  );
}
