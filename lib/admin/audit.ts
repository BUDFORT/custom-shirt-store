import "server-only";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { AdminPrincipal } from "./auth/types.ts";

type AuditDatabase = Pick<PrismaClient, "auditEvent">;
type AuditInput = Readonly<{
  action: string;
  resourceType: string;
  resourceId?: string;
  correlationId?: string;
  metadata?: Record<string, string | number | boolean | null>;
}>;

const forbiddenKeys = /secret|token|password|cookie|authorization|storagekey|connection|string|url/i;
function redactMetadata(metadata: AuditInput["metadata"]): Record<string, string | number | boolean | null> | undefined {
  if (!metadata) return undefined;
  return Object.fromEntries(Object.entries(metadata).filter(([key]) => !forbiddenKeys.test(key)));
}

export async function recordAuditEvent(database: AuditDatabase, principal: AdminPrincipal, input: AuditInput): Promise<void> {
  await database.auditEvent.create({
    data: {
      actorSubject: principal.subject,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      correlationId: input.correlationId,
      metadata: redactMetadata(input.metadata),
    },
  });
}
