// Session persistence: ownership, guarded transitions, leases, events and approvals. Server-only.
import { db } from "@/lib/server/push";
import { canTransition, sanitize, snapshotHash, newRef, type State, type Risk } from "../engine";

export class ConciergeError extends Error { constructor(msg: string, public status = 400, public code = "bad_request") { super(msg); } }
const c = () => db();
const now = () => new Date().toISOString();

export async function createSession(uid: string, service: "booking" | "discover" | "scheduling" | "browse", title: string, summary: string, spec: any) {
  const { data, error } = await c().from("concierge_sessions").insert({ public_session_ref: newRef(), user_id: uid, service_type: service, task_title: title, task_summary: summary, task_spec: spec, state: "created", current_step: "start" }).select("*").single();
  if (error) throw new ConciergeError(error.message, 500, "db");
  return data;
}
/** Loads a session by its public reference, only for its owner (no insecure direct object references). */
export async function ownedSession(uid: string, ref: string) {
  const { data } = await c().from("concierge_sessions").select("*").eq("public_session_ref", ref).eq("user_id", uid).maybeSingle();
  if (!data) throw new ConciergeError("Session not found.", 404, "not_found");
  return data;
}
export async function listSessions(uid: string) {
  const { data } = await c().from("concierge_sessions").select("public_session_ref, service_type, task_title, state, service_status, created_at, updated_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(30);
  return data || [];
}

export type EventIn = { event_type: "instruction" | "intent" | "action" | "outcome" | "state" | "approval" | "error"; actor_type: "user" | "agent" | "provider" | "system" | "worker"; step_id?: string; provider_name?: string; action_type?: string; target?: string; intent_summary?: string; result_status?: "completed" | "running" | "pending" | "failed" | "skipped" | "needs_user_action"; result_summary?: string; risk_level?: Risk; approval_id?: string; evidence_id?: string; metadata?: any };
export async function addEvent(s: { id: string; user_id: string }, e: EventIn) {
  await c().from("concierge_session_events").insert({ session_id: s.id, user_id: s.user_id, ...e, metadata: sanitize(e.metadata || {}) });
}

/** Moves a session to a new state if that's a legal transition and nobody changed it meanwhile. */
export async function transition(s: any, to: State, patch: Record<string, any> = {}, note?: string) {
  if (!canTransition(s.state, to)) throw new ConciergeError(`A session can't go from ${s.state} to ${to}.`, 409, "illegal_transition");
  const extra: any = { updated_at: now() };
  if (to === "executing" && !s.started_at) extra.started_at = now();
  if (["completed", "research_completed"].includes(to)) extra.completed_at = now();
  if (to === "cancelled") extra.cancelled_at = now();
  const { data } = await c().from("concierge_sessions").update({ state: to, version: s.version + 1, ...extra, ...patch }).eq("id", s.id).eq("version", s.version).select("*").maybeSingle();
  if (!data) throw new ConciergeError("The session changed at the same moment. Please try again.", 409, "stale");
  if (s.state !== to) await addEvent(data, { event_type: "state", actor_type: "system", result_status: "completed", result_summary: note || `Status: ${to.replace(/_/g, " ")}.`, metadata: { from: s.state, to } });
  return data;
}
export async function patchSession(s: any, patch: Record<string, any>) {
  const { data } = await c().from("concierge_sessions").update({ ...patch, version: s.version + 1, updated_at: now() }).eq("id", s.id).eq("version", s.version).select("*").maybeSingle();
  if (!data) throw new ConciergeError("The session changed at the same moment. Please try again.", 409, "stale");
  return data;
}

/** Claims a short lease so only one worker runs a step at a time. Returns null if someone else holds it. */
export async function claim(s: any, seconds = 60) {
  const { data } = await c().from("concierge_sessions").update({ locked_until: new Date(Date.now() + seconds * 1000).toISOString() }).eq("id", s.id)
    .or(`locked_until.is.null,locked_until.lt.${now()}`).select("*").maybeSingle();
  return data;
}
export const release = (id: string) => c().from("concierge_sessions").update({ locked_until: null }).eq("id", id);

/** Creates a transaction-specific approval with an immutable snapshot and its fingerprint (4.2). */
export async function requestApproval(s: any, a: { action_type: string; risk_level: "R2" | "R3"; provider_name: string; target_summary: string; snapshot: any; amount?: number | null; currency?: string | null; expires_at?: string | null }) {
  // Any earlier pending approval in this session no longer applies.
  await c().from("concierge_approvals").update({ status: "invalidated", decided_at: now(), decision_reason: "Replaced by a newer approval request" }).eq("session_id", s.id).eq("status", "pending");
  const { data, error } = await c().from("concierge_approvals").insert({ session_id: s.id, user_id: s.user_id, action_type: a.action_type, risk_level: a.risk_level, provider_name: a.provider_name, target_summary: a.target_summary, action_snapshot: a.snapshot, snapshot_hash: snapshotHash(a.snapshot), amount: a.amount ?? null, currency: a.currency ?? null, expires_at: a.expires_at ?? null }).select("*").single();
  if (error) throw new ConciergeError(error.message, 500, "db");
  await addEvent(s, { event_type: "approval", actor_type: "system", action_type: a.action_type, risk_level: a.risk_level, provider_name: a.provider_name, result_status: "needs_user_action", approval_id: data.id, result_summary: `Approval needed: ${a.target_summary}` });
  return data;
}
export async function approvalFor(s: any, id: string) {
  const { data } = await c().from("concierge_approvals").select("*").eq("id", id).eq("session_id", s.id).eq("user_id", s.user_id).maybeSingle();
  if (!data) throw new ConciergeError("Approval not found.", 404, "not_found");
  return data;
}
export async function decide(approval: any, status: "approved" | "rejected" | "expired" | "invalidated", by: string | null, reason?: string) {
  const { data } = await c().from("concierge_approvals").update({ status, decided_at: now(), decided_by: by, decision_reason: reason || null }).eq("id", approval.id).eq("status", "pending").select("*").maybeSingle();
  if (!data) throw new ConciergeError("This approval is no longer pending.", 409, "not_pending");
  return data;
}
/** True if the stored snapshot still matches its fingerprint (nothing was altered). */
export const snapshotIntact = (approval: any) => snapshotHash(approval.action_snapshot) === approval.snapshot_hash;
