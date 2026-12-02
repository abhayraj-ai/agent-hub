import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { CapabilityManifest, ToolSpec } from "../manifest";
import { canonicalJson, issueConfirmationToken, verifyConfirmationToken } from "./confirmation";
import type { CapabilityConnector } from "./connector";
import { namespaceOf, qualify, splitQualified } from "./names";
import { RateLimiter } from "./rate-limit";

export const HUB_NAMESPACE = "hub";
export const MAX_ARGUMENT_BYTES = 32 * 1024;
export const MAX_RESULT_CHARS = 100_000;
const LIST_TIMEOUT_MS = 8_000;
const TOOL_CACHE_TTL_MS = 60_000;
const STALE_CACHE_MS = 10 * 60_000;
const CONFIRMATION_ARG = "confirmation_token";

export type GatewayLogEvent = Record<string, string | number | boolean | undefined>;

export interface GatewayOptions {
  capabilities: CapabilityManifest[];
  connector: CapabilityConnector;
  /** Signs confirmation tokens. Without it, tools that need confirmation are refused. */
  confirmationSecret?: string;
  disabled?: ReadonlySet<string>;
  now?: () => number;
  log?: (event: GatewayLogEvent) => void;
  rateLimiter?: RateLimiter;
}

interface CachedTools {
  fetchedAt: number;
  tools: Tool[];
}

type ToolHandlerResult = CallToolResult;

function seconds(ms: number): string {
  const value = Math.round(ms / 1000);
  return `${value} second${value === 1 ? "" : "s"}`;
}

function errorResult(message: string): ToolHandlerResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

function textResult(text: string, structuredContent?: Record<string, unknown>): ToolHandlerResult {
  return structuredContent
    ? { content: [{ type: "text", text }], structuredContent }
    : { content: [{ type: "text", text }] };
}

function annotationsFor(spec: ToolSpec): Tool["annotations"] {
  const readOnly = spec.sideEffects === "none" || spec.sideEffects === "reads_external";
  return {
    readOnlyHint: readOnly,
    destructiveHint: !readOnly,
    openWorldHint: spec.sideEffects !== "none",
  };
}

function withConfirmationArgument(schema: Tool["inputSchema"]): Tool["inputSchema"] {
  const copy = structuredClone(schema);
  copy.properties = {
    ...(copy.properties ?? {}),
    [CONFIRMATION_ARG]: {
      type: "string",
      description:
        "Leave out on the first call. The hub then describes the action and returns a token. " +
        "Pass that token only after the user has approved this exact action.",
    },
  };
  return copy;
}

/** Keeps a capability's answer within a size the orchestrator can afford to read. */
function capResult(result: CallToolResult): CallToolResult {
  let budget = MAX_RESULT_CHARS;
  let truncated = false;
  const content = result.content.map((block) => {
    if (block.type !== "text") return block;
    if (block.text.length <= budget) {
      budget -= block.text.length;
      return block;
    }
    truncated = true;
    const text = `${block.text.slice(0, Math.max(0, budget))}\n\n[truncated by agent-hub: result exceeded ${MAX_RESULT_CHARS} characters]`;
    budget = 0;
    return { ...block, text };
  });
  const structuredTooLarge =
    result.structuredContent !== undefined && JSON.stringify(result.structuredContent).length > MAX_RESULT_CHARS;
  const capped: CallToolResult = { ...result, content };
  if (structuredTooLarge || truncated) delete capped.structuredContent;
  return capped;
}

export class Gateway {
  private readonly byNamespace = new Map<string, CapabilityManifest>();
  private readonly cache = new Map<string, CachedTools>();
  private readonly now: () => number;
  private readonly log: (event: GatewayLogEvent) => void;
  private readonly rateLimiter: RateLimiter;

  constructor(private readonly options: GatewayOptions) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((event) => console.log(JSON.stringify(event)));
    this.rateLimiter = options.rateLimiter ?? new RateLimiter();
    for (const capability of options.capabilities) {
      if (capability.status === "deprecated" || options.disabled?.has(capability.id)) continue;
      this.byNamespace.set(namespaceOf(capability.id), capability);
    }
  }

  /** Capabilities the gateway serves, in registry order. */
  get enabledCapabilities(): CapabilityManifest[] {
    return [...this.byNamespace.values()];
  }

  async listTools(): Promise<Tool[]> {
    const perCapability = await Promise.all(this.enabledCapabilities.map((capability) => this.toolsOf(capability)));
    return [...this.metaTools(), ...perCapability.flat()];
  }

  async callTool(name: string, rawArgs: Record<string, unknown> | undefined): Promise<CallToolResult> {
    const args = rawArgs ?? {};
    const started = this.now();
    const parts = splitQualified(name);
    if (!parts) return errorResult(`Unknown tool "${name}".`);

    if (parts.namespace === HUB_NAMESPACE) return this.callMetaTool(parts.tool, args);

    const capability = this.byNamespace.get(parts.namespace);
    const spec = capability?.tools.find((tool) => tool.name === parts.tool);
    if (!capability || !spec) return errorResult(`Unknown tool "${name}".`);

    const finish = (outcome: string, result: CallToolResult): CallToolResult => {
      this.log({ event: "tool_call", capability: capability.id, tool: spec.name, outcome, ms: this.now() - started });
      return result;
    };

    if (Buffer.byteLength(canonicalJson(args)) > MAX_ARGUMENT_BYTES) {
      return finish("rejected_size", errorResult(`Arguments are larger than ${MAX_ARGUMENT_BYTES / 1024} KB.`));
    }

    if (!this.rateLimiter.tryTake(capability.id, capability.limits.maxCallsPerMinute, this.now())) {
      return finish(
        "rate_limited",
        errorResult(`${capability.name} is limited to ${capability.limits.maxCallsPerMinute} calls a minute. Try again shortly.`),
      );
    }

    let forwardArgs = args;
    if (spec.requiresConfirmation) {
      const secret = this.options.confirmationSecret;
      if (!secret) {
        return finish("confirmation_unconfigured", errorResult("This tool needs user confirmation, which is not configured on the hub, so it is disabled."));
      }
      const { [CONFIRMATION_ARG]: token, ...rest } = args;
      forwardArgs = rest;
      if (typeof token !== "string" || token.length === 0) {
        const issued = issueConfirmationToken(secret, name, rest, this.now());
        return finish(
          "confirmation_required",
          textResult(
            `Confirmation required. ${capability.name} will run "${spec.name}" (${spec.summary}) with these arguments:\n` +
              `${JSON.stringify(rest, null, 2)}\n\n` +
              `Show this to the user. Only if they approve, call ${name} again with the same arguments plus ` +
              `"${CONFIRMATION_ARG}": "${issued.token}". The token expires at ${new Date(issued.expiresAt).toISOString()}.`,
            { status: "confirmation_required", tool: name, confirmationToken: issued.token, expiresAt: issued.expiresAt },
          ),
        );
      }
      const check = verifyConfirmationToken(secret, token, name, rest, this.now());
      if (!check.ok) {
        return finish(
          "confirmation_rejected",
          errorResult(`The confirmation token is not valid (${check.reason}). Call again without ${CONFIRMATION_ARG} to get a new one, and ask the user again.`),
        );
      }
    }

    const signal = AbortSignal.timeout(spec.timeoutMs);
    try {
      const result = await this.options.connector.callTool(capability, spec.name, forwardArgs, signal);
      return finish(result.isError ? "tool_error" : "ok", capResult(result));
    } catch (error) {
      const timedOut = signal.aborted;
      this.log({
        event: "capability_error",
        capability: capability.id,
        tool: spec.name,
        error: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
      return finish(
        timedOut ? "timeout" : "unavailable",
        errorResult(
          timedOut
            ? `${capability.name} did not answer within ${seconds(spec.timeoutMs)}.`
            : `${capability.name} is unavailable right now.`,
        ),
      );
    }
  }

  private async toolsOf(capability: CapabilityManifest): Promise<Tool[]> {
    const now = this.now();
    const cached = this.cache.get(capability.id);
    if (cached && now - cached.fetchedAt < TOOL_CACHE_TTL_MS) return cached.tools;

    try {
      const live = await this.options.connector.listTools(capability, AbortSignal.timeout(LIST_TIMEOUT_MS));
      const tools = this.exposeTools(capability, live);
      this.cache.set(capability.id, { fetchedAt: now, tools });
      return tools;
    } catch (error) {
      this.log({
        event: "list_tools_failed",
        capability: capability.id,
        error: error instanceof Error ? error.message.slice(0, 200) : "unknown",
      });
      return cached && now - cached.fetchedAt < STALE_CACHE_MS ? cached.tools : [];
    }
  }

  /** Only tools both declared in the manifest and served live are exposed. */
  private exposeTools(capability: CapabilityManifest, live: Tool[]): Tool[] {
    const liveByName = new Map(live.map((tool) => [tool.name, tool]));
    const exposed: Tool[] = [];
    for (const spec of capability.tools) {
      const tool = liveByName.get(spec.name);
      if (!tool) {
        this.log({ event: "declared_tool_missing", capability: capability.id, tool: spec.name });
        continue;
      }
      const confirmation = spec.requiresConfirmation
        ? " Needs the user's approval: the first call returns a confirmation token to show them."
        : "";
      exposed.push({
        name: qualify(capability.id, spec.name),
        title: `${capability.name}: ${tool.title ?? spec.name}`,
        description: `[${capability.name}] ${tool.description ?? spec.summary}${confirmation}`,
        inputSchema: spec.requiresConfirmation ? withConfirmationArgument(tool.inputSchema) : tool.inputSchema,
        annotations: annotationsFor(spec),
      });
    }
    return exposed;
  }

  private metaTools(): Tool[] {
    return [
      {
        name: qualify(HUB_NAMESPACE, "list_capabilities"),
        title: "List capabilities",
        description:
          "Lists every capability connected to this hub: what it does, its tools, their side effects and its skills. " +
          "Call this first to decide which capability fits the task.",
        inputSchema: { type: "object", properties: {} },
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
      {
        name: qualify(HUB_NAMESPACE, "read_skill"),
        title: "Read a capability skill",
        description:
          "Returns a capability's SKILL.md: when to use its tools, in what order, and what to check. " +
          "Read it before using a capability for the first time in a task.",
        inputSchema: {
          type: "object",
          properties: {
            capability: { type: "string", description: "Capability id, for example web-research." },
            skill: { type: "string", description: "Skill name from list_capabilities." },
          },
          required: ["capability", "skill"],
        },
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
    ];
  }

  private async callMetaTool(tool: string, args: Record<string, unknown>): Promise<CallToolResult> {
    if (tool === "list_capabilities") {
      const capabilities = this.enabledCapabilities.map((capability) => ({
        id: capability.id,
        name: capability.name,
        status: capability.status,
        description: capability.description,
        tools: capability.tools.map((spec) => ({
          name: qualify(capability.id, spec.name),
          summary: spec.summary,
          sideEffects: spec.sideEffects,
          requiresConfirmation: spec.requiresConfirmation,
          mode: spec.mode,
        })),
        skills: capability.skills.map((skill) => skill.name),
      }));
      const text = capabilities
        .map(
          (c) =>
            `## ${c.name} (${c.id}, ${c.status})\n${c.description}\n` +
            c.tools
              .map((t) => `- ${t.name}: ${t.summary} [${t.sideEffects}${t.requiresConfirmation ? ", needs approval" : ""}]`)
              .join("\n") +
            (c.skills.length ? `\nSkills: ${c.skills.join(", ")}` : ""),
        )
        .join("\n\n");
      return textResult(text || "No capabilities are connected.", { capabilities });
    }

    if (tool === "read_skill") {
      const capabilityId = typeof args.capability === "string" ? args.capability : "";
      const skillName = typeof args.skill === "string" ? args.skill : "";
      const capability = this.byNamespace.get(namespaceOf(capabilityId));
      if (!capability || capability.id !== capabilityId) return errorResult(`Unknown capability "${capabilityId}".`);
      if (!capability.skills.some((skill) => skill.name === skillName)) {
        return errorResult(`${capability.name} has no skill named "${skillName}".`);
      }
      try {
        const text = await this.options.connector.readResource(
          capability,
          `skill://${capability.id}/${skillName}`,
          AbortSignal.timeout(LIST_TIMEOUT_MS),
        );
        return textResult(text.slice(0, MAX_RESULT_CHARS));
      } catch {
        return errorResult(`${capability.name} is unavailable right now, so its skill could not be read.`);
      }
    }

    return errorResult(`Unknown tool "${qualify(HUB_NAMESPACE, tool)}".`);
  }
}
