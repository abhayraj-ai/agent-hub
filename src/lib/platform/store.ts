import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { encryptionKey, supabaseConfig } from "./config";
import { lastFour, open, seal, type Sealed } from "./crypto";
import type { AgentKind, ToolSnapshot, UserAgent } from "./types";

export class StoreUnavailableError extends Error {}

let client: SupabaseClient | undefined;

function db(): SupabaseClient {
  const config = supabaseConfig();
  if (!config) throw new StoreUnavailableError("Supabase is not configured.");
  client ??= createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

function key(): Buffer {
  const value = encryptionKey();
  if (!value) throw new StoreUnavailableError("STUDIO_ENCRYPTION_KEY is not configured.");
  return value;
}

interface Row {
  id: string;
  owner_id: string;
  kind: AgentKind;
  slug: string;
  name: string;
  description: string;
  endpoint: string | null;
  protocol: "mcp" | "a2a" | null;
  auth_header: string | null;
  auth_secret: Sealed | null;
  auth_last4: string | null;
  skill_markdown: string | null;
  tools: ToolSnapshot[];
  card: Record<string, unknown> | null;
  plugin_id: string | null;
  visibility: "private" | "public";
  status: "ok" | "error";
  status_detail: string | null;
  checked_at: string | null;
  created_at: string;
}

const COLUMNS =
  "id, owner_id, kind, slug, name, description, endpoint, protocol, auth_header, auth_secret, auth_last4, skill_markdown, tools, card, plugin_id, visibility, status, status_detail, checked_at, created_at";

function toAgent(row: Row): UserAgent {
  return {
    id: row.id,
    ownerId: row.owner_id,
    kind: row.kind,
    slug: row.slug,
    name: row.name,
    description: row.description,
    endpoint: row.endpoint,
    protocol: row.protocol,
    authHeader: row.auth_header,
    authLast4: row.auth_last4,
    hasSecret: Boolean(row.auth_secret),
    skillMarkdown: row.skill_markdown,
    tools: Array.isArray(row.tools) ? row.tools : [],
    card: row.card,
    pluginId: row.plugin_id,
    visibility: row.visibility,
    status: row.status,
    statusDetail: row.status_detail,
    checkedAt: row.checked_at,
    createdAt: row.created_at,
  };
}

const secretContext = (ownerId: string, slug: string) => `agent-auth:${ownerId}:${slug}`;

function fail(error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === "23505") throw new DuplicateError("You already have an agent with that name.");
  throw new Error(`Database error: ${error.message}`);
}

export class DuplicateError extends Error {}

export async function listMyAgents(ownerId: string): Promise<UserAgent[]> {
  const { data, error } = await db().from("studio_agents").select(COLUMNS).eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(200);
  fail(error);
  return (data as Row[]).map(toAgent);
}

export async function listPublicAgents(limit = 60): Promise<UserAgent[]> {
  const { data, error } = await db().from("studio_agents").select(COLUMNS).eq("visibility", "public").order("created_at", { ascending: false }).limit(limit);
  fail(error);
  return (data as Row[]).map(toAgent);
}

/** An agent the viewer may see: their own, or a public one. */
export async function getVisibleAgent(id: string, viewerId: string | null): Promise<UserAgent | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await db().from("studio_agents").select(COLUMNS).eq("id", id).maybeSingle();
  fail(error);
  if (!data) return null;
  const agent = toAgent(data as Row);
  return agent.ownerId === viewerId || agent.visibility === "public" ? agent : null;
}

export async function getOwnAgent(id: string, ownerId: string): Promise<UserAgent | null> {
  const agent = await getVisibleAgent(id, ownerId);
  return agent && agent.ownerId === ownerId ? agent : null;
}

export async function countMyAgents(ownerId: string): Promise<number> {
  const { count, error } = await db().from("studio_agents").select("id", { count: "exact", head: true }).eq("owner_id", ownerId);
  fail(error);
  return count ?? 0;
}

export interface NewAgent {
  kind: AgentKind;
  slug: string;
  name: string;
  description: string;
  endpoint?: string | null;
  protocol?: "mcp" | "a2a" | null;
  authHeader?: string | null;
  authValue?: string | null;
  skillMarkdown?: string | null;
  tools?: ToolSnapshot[];
  card?: Record<string, unknown> | null;
  pluginId?: string | null;
}

export async function insertAgent(ownerId: string, agent: NewAgent): Promise<UserAgent> {
  const secret = agent.authValue?.trim();
  const { data, error } = await db()
    .from("studio_agents")
    .insert({
      owner_id: ownerId,
      kind: agent.kind,
      slug: agent.slug,
      name: agent.name,
      description: agent.description,
      endpoint: agent.endpoint ?? null,
      protocol: agent.protocol ?? null,
      auth_header: secret ? agent.authHeader : null,
      auth_secret: secret ? seal(key(), secret, secretContext(ownerId, agent.slug)) : null,
      auth_last4: secret ? lastFour(secret) : null,
      skill_markdown: agent.skillMarkdown ?? null,
      tools: agent.tools ?? [],
      card: agent.card ?? null,
      plugin_id: agent.pluginId ?? null,
      checked_at: agent.endpoint ? new Date().toISOString() : null,
    })
    .select(COLUMNS)
    .single();
  fail(error);
  return toAgent(data as Row);
}

export async function updateAgent(
  id: string,
  ownerId: string,
  patch: Partial<{ name: string; description: string; visibility: "private" | "public"; tools: ToolSnapshot[]; status: "ok" | "error"; statusDetail: string | null }>,
): Promise<UserAgent | null> {
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.visibility !== undefined) row.visibility = patch.visibility;
  if (patch.tools !== undefined) row.tools = patch.tools;
  if (patch.status !== undefined) {
    row.status = patch.status;
    row.status_detail = patch.statusDetail ?? null;
    row.checked_at = new Date().toISOString();
  }
  const { data, error } = await db().from("studio_agents").update(row).eq("id", id).eq("owner_id", ownerId).select(COLUMNS).maybeSingle();
  fail(error);
  return data ? toAgent(data as Row) : null;
}

export async function deleteAgent(id: string, ownerId: string): Promise<boolean> {
  const { data, error } = await db().from("studio_agents").delete().eq("id", id).eq("owner_id", ownerId).select("id");
  fail(error);
  return (data ?? []).length > 0;
}

/** The decrypted auth value for an agent; only for server-side calls by its owner. */
export async function agentSecret(agent: UserAgent): Promise<string | null> {
  if (!agent.hasSecret) return null;
  const { data, error } = await db().from("studio_agents").select("auth_secret").eq("id", agent.id).eq("owner_id", agent.ownerId).single();
  fail(error);
  const sealed = (data as { auth_secret: Sealed | null }).auth_secret;
  return sealed ? open(key(), sealed, secretContext(agent.ownerId, agent.slug)) : null;
}

export type CreditReason = "signup_grant" | "purchase" | "usage_model" | "usage_tool" | "refund" | "dispute" | "adjustment";

/** Applies a credit change exactly once per (reason, ref); returns the balance after it. */
export async function applyCredits(ownerId: string, delta: number, reason: CreditReason, ref: string, detail: Record<string, unknown> = {}): Promise<number> {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new Error("Credit changes must be non-zero whole numbers.");
  const { data, error } = await db().rpc("studio_credit_apply", { p_owner: ownerId, p_delta: delta, p_reason: reason, p_ref: ref.slice(0, 200), p_detail: detail });
  fail(error);
  return Number(data);
}

export async function creditBalance(ownerId: string): Promise<number> {
  const { data, error } = await db().from("studio_credit_accounts").select("balance").eq("owner_id", ownerId).maybeSingle();
  fail(error);
  return data ? Number((data as { balance: number }).balance) : 0;
}

export interface LedgerEntry {
  delta: number;
  reason: CreditReason;
  detail: Record<string, unknown>;
  balanceAfter: number;
  createdAt: string;
}

export async function creditLedger(ownerId: string, limit = 50): Promise<LedgerEntry[]> {
  const { data, error } = await db()
    .from("studio_credit_ledger")
    .select("delta, reason, detail, balance_after, created_at")
    .eq("owner_id", ownerId)
    .order("id", { ascending: false })
    .limit(limit);
  fail(error);
  return (data as Array<{ delta: number; reason: CreditReason; detail: Record<string, unknown>; balance_after: number; created_at: string }>).map((row) => ({
    delta: Number(row.delta),
    reason: row.reason,
    detail: row.detail ?? {},
    balanceAfter: Number(row.balance_after),
    createdAt: row.created_at,
  }));
}

/** Takes one unit of a daily quota; false when it is used up. */
export async function takeQuota(ownerId: string, kind: string, limit: number): Promise<boolean> {
  const { data, error } = await db().rpc("studio_take_quota", { p_owner: ownerId, p_kind: kind, p_limit: limit });
  fail(error);
  return data === true;
}

export async function listPluginParts(pluginId: string, ownerId: string): Promise<UserAgent[]> {
  const { data, error } = await db().from("studio_agents").select(COLUMNS).eq("plugin_id", pluginId).eq("owner_id", ownerId).order("created_at");
  fail(error);
  return (data as Row[]).map(toAgent);
}
