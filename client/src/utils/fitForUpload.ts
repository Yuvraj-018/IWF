/** The server host (Vercel) refuses requests over about 4.5 MB, so files are kept to 4 MB. */
export const MAX_UPLOAD_MB = 4;
const MAX_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
/** Photos above this are made lighter, so pages open quickly on a phone. */
const LIGHT_BYTES = 500 * 1024;

function draw(image: ImageBitmap, side: number): HTMLCanvasElement {
  const scale = Math.min(1, side / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function seeThrough(image: ImageBitmap): boolean {
  const small = draw(image, 200);
  const px = small.getContext("2d")?.getImageData(0, 0, small.width, small.height).data;
  if (!px) return true;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return true;
  return false;
}

/**
 * Makes a file small enough to upload. Large photos are resized in the browser (2000 pixels, still sharp
 * enough to read a scanned bill); any other file over the limit is refused with a message the user can act on.
 */
export async function fitForUpload(file: File): Promise<File> {
  const isPhoto = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (file.size <= (isPhoto ? LIGHT_BYTES : MAX_BYTES)) return file;
  const tooLarge = new Error(
    `This file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Please choose one under ${MAX_UPLOAD_MB} MB.`
  );
  const asItIs = () => {
    if (file.size <= MAX_BYTES) return file;
    throw tooLarge;
  };
  if (!isPhoto) return asItIs();

  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return asItIs();
  try {
    // JPEG and PNG can be printed on receipts and cards, WebP cannot. PNG only for a transparent background.
    const type = file.type === "image/webp" ? "image/webp" : file.type === "image/png" && seeThrough(image) ? "image/png" : "image/jpeg";
    for (const side of [2000, 1600, 1200]) {
      const canvas = draw(image, side);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
      if (!blob || blob.size > MAX_BYTES) continue;
      if (blob.size >= file.size) return asItIs();
      const ext = blob.type.split("/")[1].replace("jpeg", "jpg");
      return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${ext}`, { type: blob.type });
    }
  } finally {
    image.close();
  }
  return asItIs();
}
