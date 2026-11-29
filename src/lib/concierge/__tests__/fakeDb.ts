// TEST FIXTURE ONLY: a tiny in-memory stand-in for the Supabase client, supporting the queries Concierge uses.
import { randomUUID } from "crypto";
export function fakeDb() {
  const T: Record<string, any[]> = {};
  const tbl = (n: string) => (T[n] ||= []);
  const UNIQUE: Record<string, string[][]> = { booking_orders: [["idempotency_key"]], flight_offers: [["session_id", "provider", "provider_offer_id"]], concierge_sessions: [["public_session_ref"]] };
  let seq = 1;
  function q(name: string) {
    const filters: ((r: any) => boolean)[] = []; let op: any = null; let order: [string, boolean] | null = null; let lim = Infinity; let countMode = false; let ret = false;
    const api: any = {
      select: (_c?: string, o?: any) => { if (o?.count) countMode = true; ret = true; return api; },
      insert: (rows: any) => { op = { kind: "insert", rows: Array.isArray(rows) ? rows : [rows] }; return api; },
      upsert: (rows: any, o: any) => { op = { kind: "upsert", rows: Array.isArray(rows) ? rows : [rows], on: o?.onConflict?.split(",") }; return api; },
      update: (patch: any) => { op = { kind: "update", patch }; return api; },
      delete: () => { op = { kind: "delete" }; return api; },
      eq: (k: string, v: any) => { filters.push((r) => r[k] === v); return api; },
      neq: (k: string, v: any) => { filters.push((r) => r[k] !== v); return api; },
      in: (k: string, v: any[]) => { filters.push((r) => v.includes(r[k])); return api; },
      is: (k: string, v: any) => { filters.push((r) => (r[k] ?? null) === v); return api; },
      gte: (k: string, v: any) => { filters.push((r) => r[k] >= v); return api; },
      lt: (k: string, v: any) => { filters.push((r) => r[k] < v); return api; },
      or: (expr: string) => { const parts = expr.split(","); filters.push((r) => parts.some((p) => { const [k, o, ...v] = p.split("."); const val = v.join("."); return o === "is" ? (r[k] ?? null) === null : o === "lt" ? r[k] != null && r[k] < val : false; })); return api; },
      order: (k: string, o?: any) => { order = [k, o?.ascending !== false]; return api; },
      limit: (n: number) => { lim = n; return api; },
      maybeSingle: () => run().then((r: any) => ({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error })),
      single: () => run().then((r: any) => ({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error || (Array.isArray(r.data) && !r.data.length ? { message: "no rows" } : null) })),
      then: (res: any, rej: any) => run().then(res, rej),
    };
    async function run(): Promise<any> {
      const rows = tbl(name);
      if (op?.kind === "insert" || op?.kind === "upsert") {
        const out: any[] = [];
        for (const r0 of op.rows) {
          const r = { id: r0.id ?? (name.endsWith("events") ? seq++ : randomUUID()), created_at: new Date().toISOString(), version: 1, result: {}, ...r0 };
          if (name === "concierge_approvals") r.status ??= "pending", r.requested_at ??= new Date().toISOString();
          const keys = op.kind === "upsert" ? [op.on] : UNIQUE[name] || [];
          const clash = keys.map((k: string[]) => rows.find((x) => k.every((f) => x[f] === r[f]))).find(Boolean);
          if (clash && op.kind === "insert") return { data: null, error: { message: "duplicate key value violates unique constraint" } };
          if (clash) { Object.assign(clash, r0); out.push(clash); } else { rows.push(r); out.push(r); }
        }
        return { data: ret ? out : null, error: null };
      }
      let hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op?.kind === "update") { hit.forEach((r) => Object.assign(r, op.patch)); return { data: ret ? hit.map((r) => ({ ...r })) : null, error: null }; }
      if (op?.kind === "delete") { T[name] = rows.filter((r) => !hit.includes(r)); return { data: null, error: null }; }
      if (order) { const [k, asc] = order; hit = hit.slice().sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1)); }
      if (countMode) return { data: null, count: hit.length, error: null };
      return { data: hit.slice(0, lim).map((r) => ({ ...r })), error: null };
    }
    return api;
  }
  return { tables: T, client: { from: (n: string) => q(n), rpc: async () => ({ data: null, error: null }) } };
}
