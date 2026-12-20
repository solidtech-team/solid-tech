// Turns a photo the admin picked into the two square files we store. It runs in the browser, so
// the upload is small and the original, with its location data, never leaves the device.

export const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const LARGE_PHOTO_SIZE = 1600;
export const SMALL_PHOTO_SIZE = 640;

/** Below this many pixels a photo looks blurry on the product page. */
export const MIN_SHARP_PHOTO_SIZE = 800;

// High on purpose: the files are converted once more, to AVIF or WebP, when the store goes live
// (issue 146), and each conversion loses a little.
const PHOTO_QUALITY = 0.9;

/** A square part of the original photo, in its own pixels. */
export interface PhotoCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The same square photo twice: `large` for the product page, `small` for lists and cards. */
export interface PhotoFiles {
  large: Blob;
  small: Blob;
}

/** The biggest square in the middle of a photo. */
export function centredSquare(width: number, height: number): PhotoCrop {
  const side = Math.min(width, height);
  return {
    x: Math.round((width - side) / 2),
    y: Math.round((height - side) / 2),
    width: side,
    height: side,
  };
}

/** Reads a photo upright. Rejects when the browser can't open it (an iPhone's HEIC on Windows). */
export async function readPhoto(file: File): Promise<ImageBitmap> {
  if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
    throw new Error(`Not an accepted photo type: ${file.type}`);
  }
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

/** Crops a photo and saves it in both sizes, never larger than the crop itself. */
export async function makePhotoFiles(photo: ImageBitmap, crop: PhotoCrop): Promise<PhotoFiles> {
  const large = await encode(resize(photo, crop, LARGE_PHOTO_SIZE));
  const small = await encode(resize(photo, crop, SMALL_PHOTO_SIZE));
  return { large, small };
}

function resize(photo: ImageBitmap, crop: PhotoCrop, maxSize: number): HTMLCanvasElement {
  const size = Math.min(maxSize, crop.width);
  let source: CanvasImageSource = photo;
  let area = crop;
  // Halving step by step keeps fine detail (keycap letters) that one big jump would blur.
  while (area.width / 2 > size) {
    const half = Math.round(area.width / 2);
    source = paint(source, area, half);
    area = { x: 0, y: 0, width: half, height: half };
  }
  return paint(source, area, size);
}

function paint(source: CanvasImageSource, area: PhotoCrop, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't edit photos.");
  // White under a see-through photo, so every product photo has the same kind of background.
  context.fillStyle = "white";
  context.fillRect(0, 0, size, size);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, size, size);
  return canvas;
}

/** WebP, or JPEG from a browser that can't write WebP (Safari answers with a big PNG instead). */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const webp = await toBlob(canvas, "image/webp");
  return webp.type === "image/webp" ? webp : toBlob(canvas, "image/jpeg");
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The photo couldn't be saved."))),
      type,
      PHOTO_QUALITY,
    );
  });
}
