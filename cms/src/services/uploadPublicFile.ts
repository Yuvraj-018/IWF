import { api } from "./api";

/** Uploads a PDF/image to the media library and returns its public URL. */
export async function uploadPublicFile(file: File, key: string, title: string): Promise<string> {
  const fd = new FormData();
  fd.append("key", key);
  fd.append("title", title);
  fd.append("category", "reports");
  fd.append("mediaType", file.type.startsWith("image/") ? "photo" : "document");
  fd.append("altText", title);
  fd.append("file", file);
  const res = await api.uploadMedia(fd);
  const url = res?.data?.url;
  if (!res?.success || !url) throw new Error(res?.message || "Upload failed");
  return url;
}
