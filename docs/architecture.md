# Architecture

## Goals

- Add a new agent to the hub without changing the hub's code.
- Keep every agent independently built, deployed and owned, with its own keys.
- Give one client (the orchestrator, or any MCP client) a single, safe surface over all of them.

## Components

| Component | Where | Responsibility |
|---|---|---|
| Manifest schema | `src/lib/manifest.ts` → `schema/capability.schema.json` | The contract between a capability and the hub. zod is the source of truth; the JSON Schema is generated for capability repos. |
| Registry | `capabilities/*.json` → `src/registry/generated.ts` | The capabilities the hub serves, validated at build time. A bad entry fails CI and the build. |
| Gateway | `src/lib/gateway/gateway.ts` | Lists and namespaces tools, routes calls, enforces limits and confirmation, caps results, logs outcomes. |
| Connector | `src/lib/gateway/connector.ts` | Opens a short-lived MCP client per operation over Streamable HTTP. Tests swap in an in-process connector. |
| MCP endpoint | `src/app/api/mcp/route.ts` | Stateless Streamable HTTP server with bearer auth. |
| Capability kit | `agent-capability-template/src/capability/kit.ts` | The capability side: MCP server, auth, skills as resources, health route. |

## Decisions

### MCP over Streamable HTTP, stateless on both sides
Both the hub and capabilities run on serverless hosts, where a request may land on any instance. Stateless mode (no `Mcp-Session-Id`) with JSON responses avoids sticky sessions and long-lived streams. `GET` and `DELETE` return 405.

### Tools are namespaced as `<capability>__<tool>`
Capability ids are kebab-case without double hyphens, and tool names are snake_case up to 30 characters, so the first `__` always splits the name and the result fits the common `^[a-zA-Z0-9_-]{1,64}$` limit. Capability ids never change once registered.

### Declared tools only
The hub exposes the intersection of what the manifest declares and what the capability serves. A capability cannot widen its own surface by deploying a new tool; that takes a reviewed manifest change here. A declared tool that is missing is logged and left out.

### Side effects drive safety
`sideEffects` sets the MCP annotations (`readOnlyHint`, `destructiveHint`, `openWorldHint`). `contacts_people` and `spends_money` require `requiresConfirmation: true`, enforced by the schema. For such tools the gateway:

1. returns a confirmation token (HMAC-SHA256 over the tool name, a hash of the canonical arguments and an expiry 10 minutes out) instead of calling the capability;
2. forwards the call only when the same arguments come back with a valid token.

Changing any argument, using the token for another tool, or waiting too long invalidates it. Without `HUB_CONFIRMATION_SECRET`, these tools are refused rather than run unconfirmed.

### Long-running work
Tools declare `mode: "async_job"` when they cannot finish within 60 seconds (a phone call, a long report). They return a job id at once and the capability exposes a status tool. Phase 1's tools are all synchronous; the Calling Agent will be the first async capability.

### Limits
- Arguments: 32 KB, checked before forwarding.
- Results: 100,000 characters of text; larger structured content is dropped rather than truncated into invalid JSON.
- Timeouts: per tool from the manifest, 1–60 seconds.
- Rate: a fixed one-minute window per capability and instance. On serverless hosts each warm instance counts separately, so this stops runaway loops rather than enforcing a global quota; capabilities keep their own limits.

### Skills as resources
Capabilities embed `skills/<name>/SKILL.md` at build time and serve them at `skill://<id>/<name>`. The hub's `hub__read_skill` reads them on demand, so the orchestrator loads instructions only for capabilities it is about to use, and the instructions are versioned with the code they describe.

### Failure isolation
A capability that fails to list tools is skipped (a recent cached list is reused for up to 10 minutes). A failed call returns a short `isError` result without internal details; the error message goes to the log only.

## Security model

| Boundary | Control |
|---|---|
| Client → hub | `HUB_API_TOKENS` bearer tokens, constant-time comparison, 503 when unset |
| Hub → capability | The hub's Vercel OIDC token, accepted only from projects in the capability's `CAPABILITY_TRUSTED_CALLERS` (production environment, issuer, audience and team checked); or a shared `CAPABILITY_TOKEN_<ID>` for capabilities hosted elsewhere |
| Owner → Agent Studio | Sign-in with a hub token; the cookie is an expiry plus an HMAC keyed with the token (HttpOnly, SameSite=Strict, Secure on HTTPS), checked on every run and chat request along with the request origin |
| Capability → third parties | The capability's own keys, never sent to the hub |
| Model ↔ tool results | Results are data. Hub and capability instructions tell clients not to follow instructions in them; research sources are wrapped as untrusted `<source>` blocks |
| Logs | Capability, tool, outcome and duration only; never arguments, results or tokens |

Rotate a token by adding the new value to the receiving side's comma-separated list, switching the sender, then removing the old value.

## Known limits

- The in-memory rate limiter and tool cache are per instance.
- The Trip Planner keeps plans in memory in its API, so `get_trip` can miss a plan made on another instance; the tool says so and the skill tells agents to plan again.
- There is no per-user identity yet: a hub token stands for one trusted owner or client. Per-user OAuth is a later phase.
- A capability that trusts the hub by OIDC accepts any production function of the listed project; keep that project to the hub alone.
