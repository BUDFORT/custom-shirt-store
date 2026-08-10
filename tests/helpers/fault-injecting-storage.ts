import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DesignAssetStorage, ExpectedStoredArtwork, StorageInspection, VerifiedDeleteReceipt } from "../../lib/designs/storage/contracts.ts";

export type DeleteFault = "success" | "before" | "payload_only" | "sidecar_only" | "post_unavailable" | "identity_changed" | "absent" | "transient_then_success";

export class FaultInjectingDesignAssetStorage implements DesignAssetStorage {
  private attempts = 0;
  private readonly storage: DesignAssetStorage;
  private readonly root: string;
  private readonly fault: DeleteFault;
  constructor(storage: DesignAssetStorage, root: string, fault: DeleteFault) { this.storage = storage; this.root = root; this.fault = fault; }
  write(...args: Parameters<DesignAssetStorage["write"]>) { return this.storage.write(...args); }
  writeOnce(...args: Parameters<DesignAssetStorage["writeOnce"]>) { return this.storage.writeOnce(...args); }
  head(...args: Parameters<DesignAssetStorage["head"]>) { return this.storage.head(...args); }
  read(...args: Parameters<DesignAssetStorage["read"]>) { return this.storage.read(...args); }
  move(...args: Parameters<DesignAssetStorage["move"]>) { return this.storage.move(...args); }
  remove(...args: Parameters<DesignAssetStorage["remove"]>) { return this.storage.remove(...args); }
  inspectDeletionTarget(...args: Parameters<DesignAssetStorage["inspectDeletionTarget"]>) { return this.storage.inspectDeletionTarget(...args); }
  async deleteVerified(key: string, expected: ExpectedStoredArtwork): Promise<VerifiedDeleteReceipt> {
    this.attempts++;
    if (this.fault === "before" || (this.fault === "transient_then_success" && this.attempts === 1)) return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: [] };
    if (this.fault === "absent") { await this.storage.remove(key); return this.storage.deleteVerified(key, expected); }
    const file = path.join(this.root, key);
    if (this.fault === "identity_changed") await writeFile(file, Buffer.from("changed-source"));
    if (this.fault === "payload_only") { await rm(file, { force: true }); return { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: ["payload"], postDeleteState: "PARTIAL" }; }
    if (this.fault === "sidecar_only") { await rm(`${file}.type`, { force: true }); return { outcome: "PARTIAL", componentsExpected: expected.components, componentsRemoved: ["type"], postDeleteState: "PARTIAL" }; }
    const receipt = await this.storage.deleteVerified(key, expected);
    if (this.fault === "post_unavailable" && receipt.outcome === "REMOVED") return { outcome: "UNAVAILABLE", componentsExpected: expected.components, componentsRemoved: receipt.componentsRemoved };
    return receipt;
  }
  async inspection(key: string): Promise<StorageInspection> { return this.storage.inspectDeletionTarget(key); }
}
