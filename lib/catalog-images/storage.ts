import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AdminAuthError } from "../admin/auth/errors.ts";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const IMAGE_KEY = /^[a-f0-9]{32}\.(?:png|jpg|jpeg|webp)$/;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

function validateKey(key: string) {
  if (!IMAGE_KEY.test(key)) throw new AdminAuthError("INVALID_REQUEST", "The image reference is invalid.", 400);
  return key;
}

export function catalogImageStorage(rootInput = ".data/catalog-images") {
  const driver = process.env.CATALOG_IMAGE_STORAGE_DRIVER ?? "local";
  if (driver === "s3") return s3CatalogImageStorage();
  if (driver !== "local") throw new Error("CATALOG_IMAGE_STORAGE_DRIVER must be local or s3.");
  const root = path.resolve(rootInput);
  const resolve = (key: string) => {
    const safeKey = validateKey(key);
    const file = path.resolve(root, safeKey);
    if (!file.startsWith(`${root}${path.sep}`)) throw new AdminAuthError("INVALID_REQUEST", "The image reference is invalid.", 400);
    return file;
  };
  return {
    async write(key: string, bytes: Buffer, contentType: string) {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes, { flag: "wx" });
      await writeFile(`${file}.type`, contentType, { flag: "wx" });
    },
    async read(key: string) {
      const file = resolve(key);
      try {
        return { bytes: await readFile(file), contentType: (await readFile(`${file}.type`, "utf8")).trim() };
      } catch {
        throw new AdminAuthError("NOT_FOUND", "The image could not be found.", 404);
      }
    },
    async remove(key: string) {
      const file = resolve(key);
      await Promise.all([rm(file, { force: true }), rm(`${file}.type`, { force: true })]);
    },
    async exists(key: string) {
      const file = resolve(key);
      try {
        const [{ size }, type] = await Promise.all([stat(file), readFile(`${file}.type`, "utf8")]);
        return { byteSize: size, contentType: type.trim(), sha256: digest(await readFile(file)) };
      } catch {
        return null;
      }
    },
    async move(from: string, to: string) {
      const source = resolve(from);
      const destination = resolve(to);
      await mkdir(path.dirname(destination), { recursive: true });
      await rename(source, destination);
      await rename(`${source}.type`, `${destination}.type`);
    },
  };
}

/** Catalog media uses a distinct S3/R2 prefix and remains served through the app route. */
function s3CatalogImageStorage() {
  const endpoint = process.env.CATALOG_S3_ENDPOINT;
  const bucket = process.env.CATALOG_S3_BUCKET;
  const accessKeyId = process.env.CATALOG_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.CATALOG_S3_SECRET_ACCESS_KEY;
  const prefix = process.env.CATALOG_S3_PREFIX ?? "catalog-images";
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !/^catalog-images(?:\/[-a-z0-9_]+)*$/i.test(prefix))
    throw new Error("Complete isolated CATALOG_S3_* configuration is required for R2 catalog images.");
  const client = new S3Client({ endpoint, region: process.env.CATALOG_S3_REGION ?? "auto", forcePathStyle: process.env.CATALOG_S3_FORCE_PATH_STYLE === "true", credentials: { accessKeyId, secretAccessKey } });
  const objectKey = (key: string) => `${prefix}/${validateKey(key)}`;
  return {
    async write(key: string, bytes: Buffer, contentType: string) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: objectKey(key), Body: bytes, ContentType: contentType, Metadata: { sha256: digest(bytes) } }));
    },
    async read(key: string) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
        if (!result.Body) throw new Error("Missing object body");
        return { bytes: Buffer.from(await result.Body.transformToByteArray()), contentType: result.ContentType ?? "application/octet-stream" };
      } catch { throw new AdminAuthError("NOT_FOUND", "The image could not be found.", 404); }
    },
    async remove(key: string) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey(key) })); },
    async exists(key: string) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
        if (!result.Body) return null;
        const bytes = Buffer.from(await result.Body.transformToByteArray());
        return { byteSize: bytes.length, contentType: result.ContentType ?? "application/octet-stream", sha256: digest(bytes) };
      } catch { return null; }
    },
    async move() { throw new Error("Catalog image objects are immutable and are never moved."); },
  };
}
