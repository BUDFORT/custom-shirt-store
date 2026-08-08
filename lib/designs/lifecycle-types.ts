export type AssetEligibilityReason =
  | "ELIGIBLE_EXPIRED_PENDING"
  | "ELIGIBLE_READY_UNUSED_GRACE_ELAPSED"
  | "BLOCKED_BY_DESIGN"
  | "BLOCKED_BY_ACTIVE_CHECKOUT"
  | "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT"
  | "BLOCKED_BY_INTEGRITY_FAILURE"
  | "BLOCKED_BY_GRACE_PERIOD"
  | "BLOCKED_BY_LEGACY_ADMIN_DEPENDENCY"
  | "INCIDENT_ASSET_NOT_FOUND"
  | "INCIDENT_MALFORMED_SNAPSHOT"
  | "INCIDENT_MISSING_EXPECTED_RECORD"
  | "INCIDENT_STORAGE_MISMATCH";

export type AssetEligibility = Readonly<{
  assetId: string;
  outcome: "eligible" | "blocked" | "incident";
  reason: AssetEligibilityReason;
  estimatedBytes: number;
}>;

export type StorageInspectionCode =
  | "PENDING_QUARANTINE_PRESENT"
  | "PENDING_FINAL_MATCH_REPAIRABLE"
  | "PENDING_FINAL_AND_QUARANTINE_MATCH_REPAIRABLE"
  | "PENDING_FINAL_UNVERIFIABLE"
  | "PENDING_FINAL_MISMATCH"
  | "PENDING_NEITHER_PRESENT"
  | "READY_MATCH"
  | "READY_QUARANTINE_DUPLICATE"
  | "READY_OBJECT_MISSING"
  | "READY_CHECKSUM_MISMATCH"
  | "READY_TYPE_SIZE_MISMATCH";

export type StorageInspection = Readonly<{
  assetId: string;
  code: StorageInspectionCode;
  outcome: "consistent" | "repairable" | "incident" | "observed";
  finalKey: string;
  quarantineDuplicate: boolean;
}>;
