import "server-only";

import { createHash } from "node:crypto";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { DesignError } from "../errors.ts";
import type { DesignAssetStorage, ExpectedStoredArtwork, StorageComponent, StorageInspection, StoredArtwork, StoredArtworkHead, VerifiedDeleteReceipt } from "./contracts.ts";
import { StorageIntegrityError } from "./contracts.ts";

const KEY = /^(?:(?:quarantine|ready)\/[a-f0-9]{64}\/[A-Za-z0-9_-]{16,80}\.(?:png|jpg|svg)|orders\/[A-Za-z0-9_-]{8,100}\/items\/[A-Za-z0-9_-]{8,100}\/artifacts\/[A-Za-z0-9_-]{8,100}\/[a-f0-9]{64}\.(?:png|jpg|svg))$/;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const REQUIRED: readonly StorageComponent[] = ["payload", "type", "sha256"];

export type S3ObjectStorageOptions = Readonly<{
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}>;
type S3Sender = Pick<S3Client, "send">;

function unavailable(): never { throw new DesignError("STORAGE_UNAVAILABLE", "Custom design storage is unavailable.", 503); }
function notFound(error: unknown) {
  const value = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return value?.$metadata?.httpStatusCode === 404 || value?.name === "NoSuchKey" || value?.name === "NotFound";
}
async function bytesFromBody(body: unknown): Promise<Buffer> {
  if (!body || typeof (body as { transformToByteArray?: unknown }).transformToByteArray !== "function") unavailable();
  try { return Buffer.from(await (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray()); } catch { unavailable(); }
}

/** Private S3-compatible storage. Cloudflare R2 is configured through its HTTPS endpoint. */
export function s3DesignAssetStorage(options: S3ObjectStorageOptions, sender: S3Sender = new S3Client({ endpoint: options.endpoint, region: options.region, forcePathStyle: options.forcePathStyle ?? true, credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey } })) : DesignAssetStorage {
  const prefix = options.prefix.replace(/^\/+|\/+$/g, "");
  const objectKey = (key: string) => { if (!KEY.test(key)) throw new DesignError("INVALID_REQUEST", "The artwork reference is invalid.", 400); return `${prefix}/${key}`; };
  const inspect = async (key: string, components: readonly StorageComponent[] = REQUIRED): Promise<StorageInspection> => {
    try {
      const object = await sender.send(new GetObjectCommand({ Bucket: options.bucket, Key: objectKey(key) }));
      const bytes = await bytesFromBody(object.Body), sha256 = digest(bytes), contentType = object.ContentType;
      if (!contentType || object.ContentLength !== bytes.length || object.Metadata?.sha256 !== sha256) return { state: "UNAVAILABLE", code: "STORAGE_UNAVAILABLE" };
      return { state: "PRESENT", contentType, byteSize: bytes.length, sha256, components };
    } catch (error) { if (notFound(error)) return { state: "ABSENT", components }; return { state: "UNAVAILABLE", code: "STORAGE_UNAVAILABLE" }; }
  };
  const read = async (key: string): Promise<StoredArtwork> => {
    try { const object = await sender.send(new GetObjectCommand({ Bucket: options.bucket, Key: objectKey(key) })); if (!object.ContentType) unavailable(); return { bytes: await bytesFromBody(object.Body), contentType: object.ContentType }; }
    catch (error) { if (error instanceof DesignError) throw error; if (notFound(error)) throw new DesignError("ASSET_UNAVAILABLE", "Artwork is unavailable.", 404); unavailable(); }
  };
  const head = async (key: string): Promise<StoredArtworkHead | null> => {
    try { const object = await sender.send(new HeadObjectCommand({ Bucket: options.bucket, Key: objectKey(key) })); if (!object.ContentType || object.ContentLength === undefined) unavailable(); return { contentType: object.ContentType, byteSize: object.ContentLength, sha256: object.Metadata?.sha256 }; }
    catch (error) { if (notFound(error)) return null; unavailable(); }
  };
  const put = async (key: string, value: StoredArtwork, ifNoneMatch?: string) => {
    const sha256 = digest(value.bytes);
    try { await sender.send(new PutObjectCommand({ Bucket: options.bucket, Key: objectKey(key), Body: value.bytes, ContentType: value.contentType, ContentLength: value.bytes.length, Metadata: { sha256 }, ...(ifNoneMatch ? { IfNoneMatch: ifNoneMatch } : {}) })); }
    catch (error) { throw error; }
  };
  return {
    async write(key, value) { try { await put(key, value); } catch { unavailable(); } },
    async writeOnce(key, value, metadata) {
      if (digest(value.bytes) !== metadata.sha256) throw new StorageIntegrityError();
      try { await put(key, value, "*"); return "created"; }
      catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if (status !== 409 && status !== 412 && (error as { name?: string })?.name !== "PreconditionFailed") unavailable();
        const existing = await read(key);
        if (existing.contentType !== value.contentType || existing.bytes.length !== value.bytes.length || digest(existing.bytes) !== metadata.sha256) throw new StorageIntegrityError();
        return "exists";
      }
    },
    head,
    read,
    async move(from, to) {
      try {
        await sender.send(new CopyObjectCommand({ Bucket: options.bucket, Key: objectKey(to), CopySource: `${encodeURIComponent(options.bucket)}/${objectKey(from).split("/").map(encodeURIComponent).join("/")}`, MetadataDirective: "COPY" }));
        await sender.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(from) }));
      } catch { unavailable(); }
    },
    async remove(key) { try { await sender.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(key) })); } catch { unavailable(); } },
    inspectDeletionTarget: inspect,
    async deleteVerified(key, expected: ExpectedStoredArtwork): Promise<VerifiedDeleteReceipt> {
      const before = await inspect(key, expected.components);
      if (before.state === "ABSENT") return { outcome: "ALREADY_ABSENT", componentsExpected: expected.components, componentsRemoved: [], postDeleteState: "ABSENT" };
      if (before.state === "UNAVAILABLE") return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: [] };
      if (before.state === "PARTIAL") return { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: [], postDeleteState: "PARTIAL" };
      if (before.sha256 !== expected.sha256 || before.contentType !== expected.contentType || before.byteSize !== expected.byteSize) return { outcome: "IDENTITY_MISMATCH", componentsExpected: expected.components };
      try { await sender.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: objectKey(key) })); } catch { return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: [] }; }
      const after = await inspect(key, expected.components);
      if (after.state === "ABSENT") return { outcome: "REMOVED", componentsExpected: expected.components, componentsRemoved: expected.components, postDeleteState: "ABSENT" };
      if (after.state === "PARTIAL") return { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: [], postDeleteState: "PARTIAL" };
      return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: [] };
    },
  };
}
