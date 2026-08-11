import "server-only";

import { createHash } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { DesignAssetStorage } from "../designs/storage/contracts.ts";

export type IntegrityManifestEntry = Readonly<{
  artifactId: string;
  status: "READY" | "MISSING" | "MISMATCH" | "UNAVAILABLE";
  expectedSha256: string;
  actualSha256: string | null;
  expectedByteSize: number | null;
  actualByteSize: number | null;
  expectedContentType: string;
  actualContentType: string | null;
  artifactStatus: string;
}>;

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** Server-only operational report. It deliberately omits private storage keys. */
export async function createProductionArtifactIntegrityManifest(database: PrismaClient, storage: DesignAssetStorage, orderId: string): Promise<readonly IntegrityManifestEntry[]> {
  const artifacts = await database.productionArtifact.findMany({ where: { orderItem: { orderId } }, select: { id: true, storageKey: true, sha256: true, byteSize: true, contentType: true, status: true }, orderBy: { id: "asc" } });
  return Promise.all(artifacts.map(async (artifact) => {
    try {
      const inspection = await storage.inspectDeletionTarget(artifact.storageKey);
      if (inspection.state === "ABSENT") {
        return Object.freeze({ artifactId: artifact.id, status: "MISSING" as const, expectedSha256: artifact.sha256, actualSha256: null, expectedByteSize: artifact.byteSize, actualByteSize: null, expectedContentType: artifact.contentType, actualContentType: null, artifactStatus: artifact.status });
      }
      if (inspection.state !== "PRESENT") {
        return Object.freeze({ artifactId: artifact.id, status: "UNAVAILABLE" as const, expectedSha256: artifact.sha256, actualSha256: null, expectedByteSize: artifact.byteSize, actualByteSize: null, expectedContentType: artifact.contentType, actualContentType: null, artifactStatus: artifact.status });
      }
      const value = await storage.read(artifact.storageKey), actualSha256 = sha256(value.bytes);
      const valid = actualSha256 === artifact.sha256 && value.bytes.length === artifact.byteSize && value.contentType === artifact.contentType;
      return Object.freeze({ artifactId: artifact.id, status: valid ? "READY" : "MISMATCH", expectedSha256: artifact.sha256, actualSha256, expectedByteSize: artifact.byteSize, actualByteSize: value.bytes.length, expectedContentType: artifact.contentType, actualContentType: value.contentType, artifactStatus: artifact.status });
    } catch {
      return Object.freeze({ artifactId: artifact.id, status: "UNAVAILABLE", expectedSha256: artifact.sha256, actualSha256: null, expectedByteSize: artifact.byteSize, actualByteSize: null, expectedContentType: artifact.contentType, actualContentType: null, artifactStatus: artifact.status });
    }
  }));
}
