import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AdminAuthError } from "../admin/auth/errors.ts";

const IMAGE_KEY = /^[a-f0-9]{32}\.(?:png|jpg|jpeg|webp)$/;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

function validateKey(key: string) {
  if (!IMAGE_KEY.test(key)) throw new AdminAuthError("INVALID_REQUEST", "The image reference is invalid.", 400);
  return key;
}

export function catalogImageStorage(rootInput = ".data/catalog-images") {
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
