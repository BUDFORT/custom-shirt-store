import "server-only";

export type StoredArtwork = { bytes: Buffer; contentType: string };
export type StoredArtworkHead = { contentType: string; byteSize: number; sha256?: string };
export type StorageComponent = "payload" | "type" | "sha256";
export type ExpectedStoredArtwork = Readonly<{ sha256: string; contentType: string; byteSize: number; components: readonly StorageComponent[] }>;
export type StorageInspection =
  | Readonly<{ state: "PRESENT"; contentType: string; byteSize: number; sha256: string; components: readonly StorageComponent[] }>
  | Readonly<{ state: "ABSENT"; components: readonly StorageComponent[] }>
  | Readonly<{ state: "PARTIAL"; components: Readonly<Record<StorageComponent, boolean>>; reason: "MISSING_REQUIRED_COMPONENT" | "UNEXPECTED_COMPONENT" }>
  | Readonly<{ state: "UNAVAILABLE"; code: "STORAGE_UNAVAILABLE" }>;
export type VerifiedDeleteReceipt =
  | Readonly<{ outcome: "REMOVED" | "ALREADY_ABSENT"; componentsExpected: readonly StorageComponent[]; componentsRemoved: readonly StorageComponent[]; postDeleteState: "ABSENT" }>
  | Readonly<{ outcome: "IDENTITY_MISMATCH"; componentsExpected: readonly StorageComponent[] }>
  | Readonly<{ outcome: "PARTIAL"; componentsExpected: readonly StorageComponent[]; componentsRemoved: readonly StorageComponent[]; postDeleteState: "PARTIAL" }>
  | Readonly<{ outcome: "UNAVAILABLE"; componentsExpected: readonly StorageComponent[]; componentsRemoved: readonly StorageComponent[] }>;

export class StorageIntegrityError extends Error { constructor() { super("Stored artwork does not match the expected artifact."); this.name = "StorageIntegrityError"; } }
export interface DesignAssetStorage {
  write(key: string, value: StoredArtwork): Promise<void>;
  writeOnce(key: string, value: StoredArtwork, metadata: { sha256: string }): Promise<"created" | "exists">;
  head(key: string): Promise<StoredArtworkHead | null>;
  read(key: string): Promise<StoredArtwork>;
  move(from: string, to: string): Promise<void>;
  /** Legacy non-cleanup primitive. The cleanup domain must use deleteVerified. */
  remove(key: string): Promise<void>;
  /** Server-only destructive primitive. No route may expose its key or receipt. */
  inspectDeletionTarget(key: string, expectedComponents?: readonly StorageComponent[]): Promise<StorageInspection>;
  deleteVerified(key: string, expected: ExpectedStoredArtwork): Promise<VerifiedDeleteReceipt>;
}
