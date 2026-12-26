/** The server host (Vercel) refuses requests over about 4.5 MB, so files are kept to 4 MB. */
export const MAX_UPLOAD_MB = 4;
const MAX_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

/**
 * Makes a file small enough to upload. Large photos are resized in the browser;
 * any other file over the limit is refused with a message the user can act on.
 */
export async function fitForUpload(file: File): Promise<File> {
  if (file.size <= MAX_BYTES) return file;
  const tooLarge = new Error(
    `This file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Please choose one under ${MAX_UPLOAD_MB} MB.`
  );
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw tooLarge;

  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw tooLarge;
  // WebP keeps a logo's transparent background; browsers that cannot write it fall back to PNG.
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  try {
    for (const side of [2560, 1920, 1280]) {
      const scale = Math.min(1, side / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
      if (blob && blob.size <= MAX_BYTES) {
        const ext = blob.type.split("/")[1].replace("jpeg", "jpg");
        return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${ext}`, { type: blob.type });
      }
    }
  } finally {
    image.close();
  }
  throw tooLarge;
}
