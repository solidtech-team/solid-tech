import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { Slider } from "@solid-tech/ui/components/slider";
import { Loader2Icon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { useEffect, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { MIN_SHARP_PHOTO_SIZE, type PhotoCrop } from "@/features/catalog/photo-image";
import { SmallPhotoWarning } from "@/features/catalog/small-photo-warning";
import type { PickedPhoto } from "@/features/catalog/use-product-photos";
import { cn } from "@/lib/utils";

const MAX_ZOOM = 3;

/** Lets the admin choose which square of a picked photo is kept. */
export function PhotoCropDialog({
  photo,
  open,
  onOpenChange,
  onApply,
  returnFocusTo,
}: {
  photo?: PickedPhoto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (crop: PhotoCrop, cropArea: Area) => Promise<void>;
  returnFocusTo: () => HTMLElement | null;
}) {
  // The cropper measures itself once, so it waits until the dialog has finished growing.
  const [isFullSize, setIsFullSize] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} onOpenChangeComplete={setIsFullSize}>
      <DialogContent finalFocus={returnFocusTo} className="sm:max-w-130">
        <DialogHeader>
          <DialogTitle>Adjust photo</DialogTitle>
          <DialogDescription>Drag or zoom the photo to choose what to keep.</DialogDescription>
        </DialogHeader>
        {photo && (
          <CropForm
            photo={photo}
            isReady={isFullSize}
            onCancel={() => onOpenChange(false)}
            onApply={async (crop, cropArea) => {
              await onApply(crop, cropArea);
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CropForm({
  photo,
  isReady,
  onCancel,
  onApply,
}: {
  photo: PickedPhoto;
  isReady: boolean;
  onCancel: () => void;
  onApply: (crop: PhotoCrop, cropArea: Area) => Promise<void>;
}) {
  const src = useObjectUrl(photo.file);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [chosen, setChosen] = useState<{ crop: PhotoCrop; cropArea: Area }>();
  const [isApplying, setIsApplying] = useState(false);
  const cropSize = (chosen?.crop ?? photo.crop).width;

  const apply = async () => {
    if (!chosen) return;
    setIsApplying(true);
    await onApply(chosen.crop, chosen.cropArea);
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="relative aspect-square w-full overflow-hidden rounded-md bg-surface-sunken">
          {isReady && src && (
            <Cropper
              image={src}
              aspect={1}
              crop={position}
              zoom={zoom}
              maxZoom={MAX_ZOOM}
              keyboardStep={10}
              initialCroppedAreaPercentages={photo.cropArea}
              onCropChange={setPosition}
              onZoomChange={setZoom}
              onCropAreaChange={(cropArea, crop) => setChosen({ crop, cropArea })}
              cropperProps={{
                role: "group",
                "aria-label": "Photo position. Use the arrow keys to move the photo.",
              }}
              classes={{
                cropAreaClassName:
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring",
              }}
            />
          )}
        </div>
        <div className="flex items-center gap-3 text-ink-muted">
          <ZoomOutIcon className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <Slider
            aria-label="Zoom"
            min={1}
            max={MAX_ZOOM}
            step={0.05}
            largeStep={0.5}
            value={zoom}
            onValueChange={setZoom}
          />
          <ZoomInIcon className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
        </div>
        {/* Always takes its space, so the slider doesn't move away while it is dragged. */}
        <SmallPhotoWarning className={cn(cropSize >= MIN_SHARP_PHOTO_SIZE && "invisible")} />
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" disabled={!chosen || isApplying} onClick={() => void apply()}>
          {isApplying && (
            <Loader2Icon className="animate-spin" aria-hidden="true" data-icon="inline-start" />
          )}
          Apply
        </Button>
      </DialogFooter>
    </>
  );
}

function useObjectUrl(file: File): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url;
}
