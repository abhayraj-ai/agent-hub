import { z } from "zod";

/**
 * The capability manifest (`capability.json`) is the contract between a
 * capability repo and the hub. This zod schema is the source of truth; the
 * JSON Schema in `schema/capability.schema.json` is generated from it with
 * `npm run schema:generate` and is what capability repos validate against.
 */

export const SCHEMA_VERSION = 1 as const;

/** Lower-case words joined by single hyphens, 3–32 characters. */
export const CAPABILITY_ID_PATTERN = /^[a-z](?:[a-z0-9]|-(?=[a-z0-9])){1,30}[a-z0-9]$/;

/** snake_case tool names, at most 30 characters, so a namespaced name fits in 64. */
export const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{1,29}$/;

const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/**
 * What a tool can do to the world. The gateway uses this to set MCP tool
 * annotations and to decide which calls need the user's confirmation.
 */
export const sideEffectsSchema = z
  .enum(["none", "reads_external", "writes_data", "contacts_people", "spends_money"])
  .describe(
    "none: pure computation. reads_external: reads from the web or a third-party API. " +
      "writes_data: creates or changes stored records. contacts_people: sends a message, email or call. " +
      "spends_money: makes a purchase or a paid booking.",
  );

/** Side effects that always require the user's explicit confirmation. */
export const CONFIRMATION_REQUIRED_EFFECTS = new Set(["contacts_people", "spends_money"]);

export const toolSpecSchema = z
  .object({
    name: z.string().regex(TOOL_NAME_PATTERN, "snake_case, 2–30 characters"),
    summary: z.string().min(10).max(300).describe("One sentence the orchestrator uses to choose this tool."),
    sideEffects: sideEffectsSchema,
    requiresConfirmation: z
      .boolean()
      .default(false)
      .describe("When true, the gateway asks the user before forwarding the call."),
    mode: z
      .enum(["sync", "async_job"])
      .default("sync")
      .describe("async_job tools return a job id at once; the capability exposes a status tool for the result."),
    timeoutMs: z.number().int().min(1_000).max(60_000).default(30_000),
  })
  .strict()
  .superRefine((tool, ctx) => {
    if (CONFIRMATION_REQUIRED_EFFECTS.has(tool.sideEffects) && !tool.requiresConfirmation) {
      ctx.addIssue({
        code: "custom",
        path: ["requiresConfirmation"],
        message: `tools with sideEffects "${tool.sideEffects}" must set requiresConfirmation: true`,
      });
    }
  });

export const skillRefSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
    path: z
      .string()
      .regex(/^skills\/[a-z][a-z0-9-]{1,40}\/SKILL\.md$/, "skills/<name>/SKILL.md"),
  })
  .strict();

export const capabilityManifestSchema = z
  .object({
    $schema: z.string().optional(),
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: z
      .string()
      .regex(CAPABILITY_ID_PATTERN, "lower-case words joined by single hyphens, 3–32 characters")
      .describe("Stable id. Becomes the tool namespace in the hub, so never rename it."),
    name: z.string().min(3).max(60),
    version: z.string().regex(SEMVER_PATTERN, "semantic version, for example 1.2.0"),
    description: z.string().min(20).max(500),
    repository: z.string().regex(REPOSITORY_PATTERN, "owner/repo"),
    status: z.enum(["experimental", "stable", "deprecated"]),
    mcp: z
      .object({
        transport: z.literal("streamable-http"),
        path: z.string().regex(/^\/[A-Za-z0-9/_-]*$/).default("/api/mcp"),
      })
      .strict(),
    endpoints: z
      .object({
        production: z.url({ protocol: /^https$/ }),
        preview: z.url({ protocol: /^https$/ }).optional(),
      })
      .strict(),
    health: z
      .object({ path: z.string().regex(/^\/[A-Za-z0-9/_-]*$/).default("/api/health") })
      .strict()
      .default({ path: "/api/health" }),
    auth: z
      .object({ type: z.literal("bearer") })
      .strict()
      .describe("The hub sends Authorization: Bearer <token>; the capability checks it against CAPABILITY_TOKENS."),
    tools: z
      .array(toolSpecSchema)
      .min(1)
      .max(20)
      .refine((tools) => new Set(tools.map((t) => t.name)).size === tools.length, "tool names must be unique"),
    skills: z.array(skillRefSchema).max(10).default([]),
    evals: z.string().regex(/^evals\/[A-Za-z0-9/_.-]+\.json$/).default("evals/cases.json"),
    limits: z
      .object({ maxCallsPerMinute: z.number().int().min(1).max(600).default(30) })
      .strict()
      .default({ maxCallsPerMinute: 30 }),
  })
  .strict();

export type CapabilityManifest = z.output<typeof capabilityManifestSchema>;
export type ToolSpec = CapabilityManifest["tools"][number];

export function parseManifest(input: unknown): CapabilityManifest {
  return capabilityManifestSchema.parse(input);
}

/** The env var on the hub that holds the bearer token for a capability. */
export function capabilityTokenEnv(id: string): string {
  return `CAPABILITY_TOKEN_${id.toUpperCase().replace(/-/g, "_")}`;
}

/** Eval cases a capability ships in `evals/cases.json`. */
export const evalCaseSchema = z
  .object({
    id: z.string().min(1),
    tool: z.string().regex(TOOL_NAME_PATTERN),
    arguments: z.record(z.string(), z.unknown()),
    expect: z
      .object({
        isError: z.boolean().default(false),
        textIncludes: z.array(z.string()).default([]),
        maxMs: z.number().int().positive().optional(),
      })
      .strict(),
    live: z.boolean().default(true).describe("false: skip when checking a deployed endpoint (for example, paid calls)."),
  })
  .strict();

export const evalFileSchema = z
  .object({ $schema: z.string().optional(), cases: z.array(evalCaseSchema).min(1).max(50) })
  .strict();
export type EvalCase = z.output<typeof evalCaseSchema>;
