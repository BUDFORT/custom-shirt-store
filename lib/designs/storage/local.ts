import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DesignAssetStorage, ExpectedStoredArtwork, StorageComponent, StorageInspection, StoredArtwork, VerifiedDeleteReceipt } from "./contracts.ts";
import { StorageIntegrityError } from "./contracts.ts";
import { DesignError } from "../errors.ts";

const KEY = /^(?:(?:quarantine|ready)\/[a-f0-9]{64}\/[A-Za-z0-9_-]{16,80}\.(?:png|jpg|svg)|orders\/[A-Za-z0-9_-]{8,100}\/items\/[A-Za-z0-9_-]{8,100}\/artifacts\/[A-Za-z0-9_-]{8,100}\/[a-f0-9]{64}\.(?:png|jpg|svg))$/;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const REQUIRED: readonly StorageComponent[] = ["payload", "type", "sha256"];
const componentPath = (file: string, component: StorageComponent) => component === "payload" ? file : `${file}.${component}`;

export function localDesignAssetStorage(rootInput: string): DesignAssetStorage {
  if (process.env.NODE_ENV === "production") throw new DesignError("STORAGE_UNAVAILABLE", "Custom design storage is unavailable.", 503);
  const root = path.resolve(rootInput);
  const target = (key: string) => { if (!KEY.test(key)) throw new DesignError("INVALID_REQUEST", "The artwork reference is invalid.", 400); const value = path.resolve(root, key); if (!value.startsWith(`${root}${path.sep}`)) throw new DesignError("INVALID_REQUEST", "The artwork reference is invalid.", 400); return value; };
  const presence = async (file: string) => {
    const entries = await Promise.all(REQUIRED.map(async (component) => { try { await stat(componentPath(file, component)); return [component, true] as const; } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return [component, false] as const; throw error; } }));
    return Object.fromEntries(entries) as Record<StorageComponent, boolean>;
  };
  const inspect = async (key: string, components: readonly StorageComponent[] = REQUIRED): Promise<StorageInspection> => {
    const file = target(key);
    try {
      const all = await presence(file), expected = Object.fromEntries(REQUIRED.map((component) => [component, components.includes(component)])) as Record<StorageComponent, boolean>;
      const presentExpected = components.filter((component) => all[component]).length;
      const unexpected = REQUIRED.some((component) => !expected[component] && all[component]);
      if (!presentExpected && !unexpected) return { state: "ABSENT", components };
      if (presentExpected !== components.length || unexpected) return { state: "PARTIAL", components: all, reason: unexpected ? "UNEXPECTED_COMPONENT" : "MISSING_REQUIRED_COMPONENT" };
      const bytes = await readFile(file), contentType = (await readFile(`${file}.type`, "utf8")).trim(), storedSha = (await readFile(`${file}.sha256`, "utf8")).trim();
      return { state: "PRESENT", contentType, byteSize: bytes.length, sha256: digest(bytes) === storedSha ? storedSha : digest(bytes), components };
    } catch { return { state: "UNAVAILABLE", code: "STORAGE_UNAVAILABLE" }; }
  };
  async function read(key: string): Promise<StoredArtwork> { const file = target(key); try { return { bytes: await readFile(file), contentType: (await readFile(`${file}.type`, "utf8")).trim() }; } catch { throw new DesignError("ASSET_UNAVAILABLE", "Artwork is unavailable.", 404); } }
  return {
    async write(key, value) { const file = target(key); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, value.bytes, { flag: "wx" }); await writeFile(`${file}.type`, value.contentType, { flag: "wx" }); },
    async writeOnce(key, value, metadata) { const file = target(key); await mkdir(path.dirname(file), { recursive: true }); try { await writeFile(file, value.bytes, { flag: "wx" }); try { await writeFile(`${file}.type`, value.contentType, { flag: "wx" }); await writeFile(`${file}.sha256`, metadata.sha256, { flag: "wx" }); } catch (error) { await Promise.all([rm(file, { force: true }), rm(`${file}.type`, { force: true }), rm(`${file}.sha256`, { force: true })]); throw error; } return "created"; } catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; const existing = await read(key), hash = digest(existing.bytes); if (existing.contentType !== value.contentType || existing.bytes.length !== value.bytes.length || hash !== metadata.sha256) throw new StorageIntegrityError(); return "exists"; } },
    async head(key) { const state = await inspect(key); return state.state === "PRESENT" ? { contentType: state.contentType, byteSize: state.byteSize, sha256: state.sha256 } : null; },
    read,
    async move(from, to) { const source = target(from), destination = target(to); await mkdir(path.dirname(destination), { recursive: true }); await rename(source, destination); await rename(`${source}.type`, `${destination}.type`); await rename(`${source}.sha256`, `${destination}.sha256`); },
    async remove(key) { const file = target(key); await Promise.all(REQUIRED.map((component) => rm(componentPath(file, component), { force: true }))); },
    inspectDeletionTarget: inspect,
    async deleteVerified(key, expected: ExpectedStoredArtwork): Promise<VerifiedDeleteReceipt> {
      const before = await inspect(key, expected.components);
      if (before.state === "ABSENT") return { outcome: "ALREADY_ABSENT", componentsExpected: expected.components, componentsRemoved: [], postDeleteState: "ABSENT" };
      if (before.state === "UNAVAILABLE") return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: [] };
      if (before.state === "PARTIAL") return { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: [], postDeleteState: "PARTIAL" };
      if (before.sha256 !== expected.sha256 || before.contentType !== expected.contentType || before.byteSize !== expected.byteSize) return { outcome: "IDENTITY_MISMATCH", componentsExpected: expected.components };
      const file = target(key), removed: StorageComponent[] = [];
      try { for (const component of expected.components) { await rm(componentPath(file, component), { force: true }); removed.push(component); } } catch { const after = await inspect(key, expected.components); return after.state === "PARTIAL" ? { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: removed, postDeleteState: "PARTIAL" } : { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: removed }; }
      const after = await inspect(key, expected.components);
      if (after.state === "ABSENT") return { outcome: "REMOVED", componentsExpected: expected.components, componentsRemoved: removed, postDeleteState: "ABSENT" };
      if (after.state === "PARTIAL") return { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: removed, postDeleteState: "PARTIAL" };
      return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: removed };
    },
  };
}
