import { z } from "zod";

export const AGENT_KINDS = ["mcp", "subagent", "skill", "plugin"] as const;
export type AgentKind = (typeof AGENT_KINDS)[number];

export const PROVIDERS = ["openai", "anthropic", "google", "deepseek", "langsmith"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const MODEL_PROVIDERS = ["openai", "anthropic", "google", "deepseek"] as const;
export type ModelProvider = (typeof MODEL_PROVIDERS)[number];

export const PROVIDER_LABELS: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  deepseek: "DeepSeek",
  langsmith: "LangSmith (your own traces)",
};

/** What a stored tool looks like after probing an endpoint. */
export const ToolSnapshot = z.object({
  name: z.string().max(128),
  description: z.string().max(1000).default(""),
  inputSchema: z.record(z.string(), z.unknown()).nullable().default(null),
  readOnly: z.boolean().default(false),
});
export type ToolSnapshot = z.infer<typeof ToolSnapshot>;

export interface UserAgent {
  id: string;
  ownerId: string;
  kind: AgentKind;
  slug: string;
  name: string;
  description: string;
  endpoint: string | null;
  protocol: "mcp" | "a2a" | null;
  authHeader: string | null;
  authLast4: string | null;
  hasSecret: boolean;
  skillMarkdown: string | null;
  tools: ToolSnapshot[];
  card: Record<string, unknown> | null;
  pluginId: string | null;
  visibility: "private" | "public";
  status: "ok" | "error";
  statusDetail: string | null;
  checkedAt: string | null;
  createdAt: string;
}

export const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "") || "agent";

const name = z.string().trim().min(2, "Use at least 2 characters.").max(80);
const description = z.string().trim().max(600).default("");
const endpoint = z.string().trim().url("Enter a full https:// URL.").max(500);
const authHeader = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9-]{1,64}$/, "Use a header name such as Authorization or X-API-Key.")
  .default("Authorization");
const authValue = z.string().max(4000).optional();

export const McpInput = z.object({
  kind: z.literal("mcp"),
  name,
  description,
  endpoint,
  authHeader,
  authValue,
});

export const SubagentInput = z.object({
  kind: z.literal("subagent"),
  name,
  description,
  endpoint,
  protocol: z.enum(["a2a", "mcp"]),
  authHeader,
  authValue,
});

export const SkillInput = z.object({
  kind: z.literal("skill"),
  name: name.optional(),
  description: description.optional(),
  markdown: z.string().min(20, "Paste the full SKILL.md.").max(60_000, "Skills are limited to 60,000 characters."),
});

/** A bundle: Claude-style plugin.json, extended with remote subagents and inline skills. */
export const PluginManifest = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(600).default(""),
  version: z.string().max(40).optional(),
  mcpServers: z
    .record(
      z.string().max(60),
      z.object({ type: z.enum(["http", "streamable-http"]).optional(), url: z.string().url(), description: z.string().max(600).optional() }),
    )
    .default({}),
  subagents: z
    .array(z.object({ name: z.string().min(2).max(80), url: z.string().url(), protocol: z.enum(["a2a", "mcp"]).default("a2a"), description: z.string().max(600).optional() }))
    .max(10)
    .default([]),
  skills: z
    .array(z.object({ name: z.string().min(2).max(80).optional(), markdown: z.string().min(20).max(60_000) }))
    .max(10)
    .default([]),
});
export type PluginManifest = z.infer<typeof PluginManifest>;

export const PluginInput = z.object({
  kind: z.literal("plugin"),
  manifestUrl: z.string().trim().url().max(500).optional(),
  manifest: z.string().max(200_000).optional(),
});

export const AgentInput = z.discriminatedUnion("kind", [McpInput, SubagentInput, SkillInput, PluginInput]);
export type AgentInput = z.infer<typeof AgentInput>;

export const KeyInput = z.object({
  provider: z.enum(PROVIDERS),
  key: z.string().trim().min(8, "That key looks too short.").max(400),
});

export const PatchInput = z.object({
  visibility: z.enum(["private", "public"]).optional(),
  name: name.optional(),
  description: description.optional(),
  refresh: z.boolean().optional(),
});
