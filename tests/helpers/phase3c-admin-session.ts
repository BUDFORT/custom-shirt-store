import "server-only";
import { prisma } from "../../lib/prisma.ts";
import { createAdminSession } from "../../lib/admin/auth/session.ts";

const targetDatabase = "customshirtstore_phase3c_cross_test";

function assertIsolatedDatabase() {
  if (process.env.RUN_DATABASE_TESTS !== "1") {
    throw new Error("RUN_DATABASE_TESTS=1 is required for the Phase 3C route harness.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || new URL(databaseUrl).pathname.replace(/^\//, "") !== targetDatabase) {
    throw new Error("The Phase 3C route harness must use its retained isolated database.");
  }
}

async function create() {
  const artifact = await prisma.productionArtifact.findFirst({
    where: { id: { startsWith: "cross_artifact_" }, status: "READY" },
    select: { id: true, orderItemId: true, sha256: true, contentType: true, orderItem: { select: { orderId: true } } },
  });
  if (!artifact) throw new Error("Retained Phase 3C artifact fixture was not found.");

  const session = await createAdminSession();
  process.stdout.write(JSON.stringify({
    token: session.token,
    sessionId: session.sessionId,
    orderId: artifact.orderItem.orderId,
    orderItemId: artifact.orderItemId,
    artifactId: artifact.id,
    sha256: artifact.sha256,
    contentType: artifact.contentType,
  }));
}

async function remove() {
  const sessionId = process.env.PHASE3C_ADMIN_SESSION_ID;
  if (!sessionId) throw new Error("PHASE3C_ADMIN_SESSION_ID is required for teardown.");
  await prisma.adminSession.delete({ where: { id: sessionId } });
}

assertIsolatedDatabase();
if (process.env.PHASE3C_ADMIN_SESSION_ACTION === "create") await create();
else if (process.env.PHASE3C_ADMIN_SESSION_ACTION === "remove") await remove();
else throw new Error("PHASE3C_ADMIN_SESSION_ACTION must be create or remove.");
