"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type AvailableMethod = { id: string; code: string; name: string; active: boolean; assigned: boolean };
type AssignedMethod = { id: string; code: string; name: string; active: boolean };
export function AdminProductionMethodAssignments({ csrfToken, productId, assigned, available }: { csrfToken: string; productId: string; assigned: AssignedMethod[]; available: AvailableMethod[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function assign(methodId: string) {
    setPendingId(methodId); setError(null);
    const res = await fetch(`/api/admin/catalog/${productId}/production-methods`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, productionMethodIds: [methodId] }) });
    const body = await res.json();
    if (!res.ok) { setError(body.error?.message ?? "Assignment failed."); setPendingId(null); return; }
    router.refresh();
  }
  async function unassign(methodId: string) {
    setPendingId(methodId); setError(null);
    const res = await fetch(`/api/admin/catalog/${productId}/production-methods`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, productionMethodId: methodId }) });
    const body = await res.json();
    if (!res.ok) { setError(body.error?.message ?? "Unassignment failed."); setPendingId(null); return; }
    router.refresh();
  }
  return <section className="admin-detail-section"><h2>Production Methods</h2><p><a href={`/admin/catalog/${productId}/production-methods`}>Manage Production Methods</a></p>{error && <p role="alert">{error}</p>}<div className="admin-summary-grid"><div><h3>Current Assignments</h3>{assigned.length ? <ul>{assigned.map((method) => <li key={method.id}>{method.name} ({method.code}) {method.active ? "" : "ARCHIVED"} <button className="button button-light" type="button" disabled={pendingId === method.id} onClick={() => unassign(method.id)}>Unassign</button></li>)}</ul> : <p className="admin-empty">No methods assigned.</p>}</div><div><h3>Available Active Methods</h3>{available.length ? <ul>{available.map((method) => <li key={method.id}>{method.name} ({method.code}) {method.assigned ? "Assigned" : <button className="button" type="button" disabled={pendingId === method.id || !method.active} onClick={() => assign(method.id)}>Assign</button>}</li>)}</ul> : <p className="admin-empty">No active methods available.</p>}</div></div></section>;
}
