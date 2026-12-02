import "server-only";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { hubGateway, hubRegistry } from "../hub";
import type { CapabilityManifest, ToolSpec } from "../manifest";
import { qualify } from "../gateway/names";

export interface CatalogTool {
  name: string;
  shortName: string;
  title: string;
  description: string;
  sideEffects: ToolSpec["sideEffects"];
  requiresConfirmation: boolean;
  mode: ToolSpec["mode"];
  timeoutMs: number;
  /** null when the capability is offline, so the form cannot be built. */
  inputSchema: Tool["inputSchema"] | null;
}

export interface CatalogCapability {
  id: string;
  name: string;
  version: string;
  status: CapabilityManifest["status"];
  description: string;
  repository: string;
  endpoint: string;
  skills: string[];
  online: boolean;
  tools: CatalogTool[];
}

/** Manifest data plus each tool's live input schema, from the gateway's cached tool list. */
export async function loadCatalog(): Promise<CatalogCapability[]> {
  const live = new Map((await hubGateway().listTools()).map((tool) => [tool.name, tool]));
  return hubRegistry().map((capability) => {
    const tools = capability.tools.map((spec) => {
      const name = qualify(capability.id, spec.name);
      const tool = live.get(name);
      return {
        name,
        shortName: spec.name,
        title: tool?.title?.replace(`${capability.name}: `, "") ?? spec.name,
        description: spec.summary,
        sideEffects: spec.sideEffects,
        requiresConfirmation: spec.requiresConfirmation,
        mode: spec.mode,
        timeoutMs: spec.timeoutMs,
        inputSchema: tool?.inputSchema ?? null,
      };
    });
    return {
      id: capability.id,
      name: capability.name,
      version: capability.version,
      status: capability.status,
      description: capability.description,
      repository: capability.repository,
      endpoint: capability.endpoints.production,
      skills: capability.skills.map((skill) => skill.name),
      online: tools.some((tool) => tool.inputSchema !== null),
      tools,
    };
  });
}

const skillCache = new Map<string, { at: number; text: string }>();
const SKILL_TTL_MS = 5 * 60_000;

/** A capability's SKILL.md, read through the gateway and cached for five minutes. */
export async function loadSkill(capabilityId: string, skill: string): Promise<string | null> {
  const key = `${capabilityId}/${skill}`;
  const cached = skillCache.get(key);
  if (cached && Date.now() - cached.at < SKILL_TTL_MS) return cached.text;
  const result = await hubGateway().callTool("hub__read_skill", { capability: capabilityId, skill });
  if (result.isError) return cached?.text ?? null;
  const text = result.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
  skillCache.set(key, { at: Date.now(), text });
  return text;
}

export interface CapabilityHealth {
  id: string;
  status: "up" | "down";
  httpStatus?: number;
  ms: number;
}

export async function checkHealth(): Promise<CapabilityHealth[]> {
  return Promise.all(
    hubRegistry().map(async (capability) => {
      const started = Date.now();
      try {
        const response = await fetch(new URL(capability.health.path, capability.endpoints.production), {
          signal: AbortSignal.timeout(4_000),
          cache: "no-store",
        });
        return { id: capability.id, status: response.ok ? "up" : "down", httpStatus: response.status, ms: Date.now() - started } as const;
      } catch {
        return { id: capability.id, status: "down", ms: Date.now() - started } as const;
      }
    }),
  );
}
