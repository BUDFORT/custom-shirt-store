export const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;
const allowedTypes:Record<string,readonly string[]>={png:["image/png"],jpg:["image/jpeg"],jpeg:["image/jpeg"],svg:["image/svg+xml"]};

export type ArtworkValidation = { ok: true } | { ok: false; message: string };

export function validateArtworkFile(file: Pick<File, "name" | "size" | "type">): ArtworkValidation {
  if (file.size <= 0) return { ok:false, message:"Choose an artwork file that is not empty." };
  if (file.size > MAX_ARTWORK_BYTES) return { ok:false, message:"Artwork must be 10 MB or smaller." };
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!allowedTypes[extension]?.includes(file.type.toLowerCase())) {
    return { ok:false, message:"Upload a PNG, JPG, JPEG, or SVG file." };
  }
  return { ok:true };
}
