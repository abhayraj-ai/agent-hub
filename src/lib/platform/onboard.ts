import "server-only";
import { fetchPluginManifest, parseSkill, ProbeError, probeA2a, probeMcp } from "./probe";
import { countMyAgents, insertAgent, type NewAgent } from "./store";
import { PluginManifest, slugify, type AgentInput, type ToolSnapshot, type UserAgent } from "./types";

export const MAX_AGENTS_PER_USER = 50;

export class OnboardError extends Error {}

export interface ProbeResult {
  kind: AgentInput["kind"];
  name: string;
  description: string;
  tools: ToolSnapshot[];
  components?: Array<{ kind: "mcp" | "subagent" | "skill"; name: string; tools: number; error?: string }>;
}

async function probeEndpoint(
  protocol: "mcp" | "a2a",
  endpoint: string,
  header?: string | null,
  value?: string | null,
): Promise<{ tools: ToolSnapshot[]; card?: Record<string, unknown>; suggestedName?: string; suggestedDescription?: string }> {
  if (protocol === "mcp") {
    const result = await probeMcp(endpoint, header, value);
    return { tools: result.tools, suggestedName: result.serverName };
  }
  const result = await probeA2a(endpoint, header, value);
  return { tools: result.tools, card: result.card, suggestedName: result.card.name, suggestedDescription: result.card.description };
}

function parseManifest(text: string): PluginManifest {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OnboardError("The plugin manifest is not valid JSON.");
  }
  const parsed = PluginManifest.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new OnboardError(`The plugin manifest is invalid at ${issue.path.join(".") || "the top level"}: ${issue.message}`);
  }
  const total = Object.keys(parsed.data.mcpServers).length + parsed.data.subagents.length + parsed.data.skills.length;
  if (total === 0) throw new OnboardError("The plugin bundles nothing. Add mcpServers, subagents or skills.");
  if (total > 12) throw new OnboardError("A plugin can bundle at most 12 parts.");
  return parsed.data;
}

async function loadManifest(input: Extract<AgentInput, { kind: "plugin" }>): Promise<PluginManifest> {
  if (input.manifest?.trim()) return parseManifest(input.manifest);
  if (input.manifestUrl) return parseManifest(await fetchPluginManifest(input.manifestUrl));
  throw new OnboardError("Paste a plugin.json or give its URL.");
}

/** Checks an input without saving it: connects to endpoints and parses files. */
export async function probeInput(input: AgentInput): Promise<ProbeResult> {
  try {
    switch (input.kind) {
      case "mcp": {
        const result = await probeEndpoint("mcp", input.endpoint, input.authHeader, input.authValue);
        return { kind: "mcp", name: input.name, description: input.description, tools: result.tools };
      }
      case "subagent": {
        const result = await probeEndpoint(input.protocol, input.endpoint, input.authHeader, input.authValue);
        return {
          kind: "subagent",
          name: input.name || result.suggestedName || "Subagent",
          description: input.description || result.suggestedDescription || "",
          tools: result.tools,
        };
      }
      case "skill": {
        const skill = parseSkill(input.markdown);
        const name = input.name || skill.name;
        if (!name) throw new OnboardError("Give the skill a name, or add name: to its front matter.");
        return { kind: "skill", name, description: input.description || skill.description || "", tools: [] };
      }
      case "plugin": {
        const manifest = await loadManifest(input);
        const components: NonNullable<ProbeResult["components"]> = [];
        for (const [name, server] of Object.entries(manifest.mcpServers)) {
          try {
            components.push({ kind: "mcp", name, tools: (await probeMcp(server.url)).tools.length });
          } catch (error) {
            components.push({ kind: "mcp", name, tools: 0, error: error instanceof Error ? error.message : "Failed" });
          }
        }
        for (const subagent of manifest.subagents) {
          try {
            components.push({ kind: "subagent", name: subagent.name, tools: (await probeEndpoint(subagent.protocol, subagent.url)).tools.length });
          } catch (error) {
            components.push({ kind: "subagent", name: subagent.name, tools: 0, error: error instanceof Error ? error.message : "Failed" });
          }
        }
        for (const skill of manifest.skills) {
          components.push({ kind: "skill", name: skill.name || parseSkill(skill.markdown).name || "Unnamed skill", tools: 0 });
        }
        return { kind: "plugin", name: manifest.name, description: manifest.description, tools: [], components };
      }
    }
  } catch (error) {
    if (error instanceof ProbeError || error instanceof OnboardError) throw error;
    throw new OnboardError(error instanceof Error ? error.message : "Could not check this agent.");
  }
}

function uniqueSlug(base: string, taken: Set<string>): string {
  let slug = slugify(base);
  if (slug.length < 3) slug = `${slug}-agent`;
  let candidate = slug;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${slug.slice(0, 44)}-${n}`;
  taken.add(candidate);
  return candidate;
}

/** Probes, then saves. A plugin becomes one parent row plus one row per part. */
export async function onboard(ownerId: string, input: AgentInput, existingSlugs: Set<string>): Promise<UserAgent> {
  const existing = await countMyAgents(ownerId);
  if (existing >= MAX_AGENTS_PER_USER) throw new OnboardError(`You can add up to ${MAX_AGENTS_PER_USER} agents. Remove one to add another.`);

  if (input.kind === "mcp" || input.kind === "subagent") {
    const protocol = input.kind === "mcp" ? "mcp" : input.protocol;
    const result = await probeEndpoint(protocol, input.endpoint, input.authHeader, input.authValue);
    const name = input.kind === "subagent" ? input.name || result.suggestedName || "Subagent" : input.name;
    return insertAgent(ownerId, {
      kind: input.kind,
      slug: uniqueSlug(name, existingSlugs),
      name,
      description: input.description || result.suggestedDescription || "",
      endpoint: input.endpoint,
      protocol,
      authHeader: input.authHeader,
      authValue: input.authValue,
      tools: result.tools,
      card: result.card ?? null,
    });
  }

  if (input.kind === "skill") {
    const probe = await probeInput(input);
    return insertAgent(ownerId, {
      kind: "skill",
      slug: uniqueSlug(probe.name, existingSlugs),
      name: probe.name,
      description: probe.description,
      skillMarkdown: input.markdown,
    });
  }

  const manifest = await loadManifest(input);
  const parts = Object.keys(manifest.mcpServers).length + manifest.subagents.length + manifest.skills.length;
  if (existing + 1 + parts > MAX_AGENTS_PER_USER) throw new OnboardError(`This plugin would take you past ${MAX_AGENTS_PER_USER} agents.`);

  const children: NewAgent[] = [];
  for (const [name, server] of Object.entries(manifest.mcpServers)) {
    const result = await probeEndpoint("mcp", server.url).catch((error: Error) => {
      throw new OnboardError(`MCP server "${name}": ${error.message}`);
    });
    children.push({ kind: "mcp", slug: "", name, description: server.description ?? "", endpoint: server.url, protocol: "mcp", tools: result.tools });
  }
  for (const subagent of manifest.subagents) {
    const result = await probeEndpoint(subagent.protocol, subagent.url).catch((error: Error) => {
      throw new OnboardError(`Subagent "${subagent.name}": ${error.message}`);
    });
    children.push({
      kind: "subagent",
      slug: "",
      name: subagent.name,
      description: subagent.description ?? result.suggestedDescription ?? "",
      endpoint: subagent.url,
      protocol: subagent.protocol,
      tools: result.tools,
      card: result.card ?? null,
    });
  }
  for (const skill of manifest.skills) {
    const parsed = parseSkill(skill.markdown);
    const name = skill.name || parsed.name || "Skill";
    children.push({ kind: "skill", slug: "", name, description: parsed.description ?? "", skillMarkdown: skill.markdown });
  }

  const parent = await insertAgent(ownerId, {
    kind: "plugin",
    slug: uniqueSlug(manifest.name, existingSlugs),
    name: manifest.name,
    description: manifest.description,
    card: { version: manifest.version ?? null, parts: children.map((child) => ({ kind: child.kind, name: child.name })) },
  });
  for (const child of children) {
    await insertAgent(ownerId, { ...child, slug: uniqueSlug(`${manifest.name}-${child.name}`, existingSlugs), pluginId: parent.id });
  }
  return parent;
}
