# Onboarding agents

Anyone with an account can connect agents in Agent Studio at **/agents/new**. Everything a
user adds is private to them until they publish it. Published agents show up under
“Published by others”; another user who adds one gets a copy without the publisher's auth
value and supplies their own.

## What you can add

| Kind | What you provide | What Agent Studio does |
| --- | --- | --- |
| **MCP server** | A deployed Streamable HTTP MCP URL, plus an optional auth header and value | Connects, lists the tools, stores a snapshot |
| **Subagent** | A deployed agent URL, speaking **A2A** (agent card at `/.well-known/agent-card.json`) or **MCP** | Reads the card or tools; the orchestrator delegates tasks to it |
| **Skill** | A `SKILL.md` (front matter `name`, `description`) pasted or uploaded, up to 60 KB | Stores it; the orchestrator reads it before acting |
| **Plugin** | A `plugin.json` pasted, uploaded or fetched from an https URL | Checks every part, then adds a plugin plus one entry per part |

### plugin.json

Compatible with the `mcpServers` block of Claude Code plugins, extended with remote
subagents and inline skills:

```json
{
  "name": "Research kit",
  "description": "Search, summarise and cite.",
  "mcpServers": { "search": { "type": "http", "url": "https://search.example.com/mcp" } },
  "subagents": [{ "name": "Writer", "url": "https://writer.example.com", "protocol": "a2a" }],
  "skills": [{ "markdown": "---\nname: cite-sources\n---\nAlways cite sources." }]
}
```

Up to 12 parts. Plugin parts can't carry secrets; connect authenticated servers individually.

## Safety rules for endpoints

- https on port 443 only; no credentials in the URL; no redirects.
- Hosts that resolve to private, loopback, link-local or metadata addresses are refused,
  checked again at connect time (DNS rebinding).
- 12 s to connect while onboarding, 60 s per tool call, 2 MB response cap, 64 tools per server.
- Tools not marked `readOnlyHint` in their MCP annotations ask for approval before running.
- Per-user daily limits: 120 connection checks, 40 new agents, 200 tool runs, 50 agents total.

## Models and credits

Agent Studio runs every model itself, through Vercel AI Gateway on the hub's account, and keeps
all data in its own Supabase project. Users never bring provider keys. They pay with prepaid
credits (1 credit = US$0.01):

- **Model calls** are charged after each call at the AI Gateway list price for the tokens used,
  times `STUDIO_CREDIT_MARKUP` (default 1.5), rounded up, at least 1 credit. Prices come from
  AI Gateway's public `/v1/models` list, refreshed hourly; a model with no listed price is never
  offered. Users pick from `STUDIO_MODELS` (models missing from the gateway are hidden).
- **Built-in agent runs** (web research, trip planner) cost `STUDIO_CREDITS_PER_TOOL_RUN`
  (default 2) per successful call. Agents users connect themselves cost nothing extra.
- A chat needs at least `STUDIO_MIN_CREDITS_TO_START` (default 2). The balance is checked before
  every model call, so a run stops cleanly when it reaches zero; at most one call can take the
  balance slightly below zero.
- New accounts get `STUDIO_SIGNUP_CREDITS` (default 50) once.
- The hub owner is never charged.

Every change goes through `studio_credit_apply`, which writes an append-only ledger row and is
idempotent on `(reason, ref)`: model calls are keyed by the provider's response id, tool runs by
the tool-call id, purchases by the Checkout Session id, refunds by charge id plus refunded amount,
disputes by dispute id. Webhook retries and replays never double-count.

### Buying credits (Stripe)

`/billing` shows the balance, packs, rates and recent activity. Buying opens Stripe Checkout,
created on the server from `STUDIO_CREDIT_PACKS` (default: 500 for $5, 2,200 for $20, 6,000
for $50); the browser only names a pack. `POST /api/billing/webhook` verifies the Stripe
signature on the raw body, then:

| Event | Effect |
| --- | --- |
| `checkout.session.completed`, `checkout.session.async_payment_succeeded` (paid) | Adds the pack's credits, if the amount paid covers the pack price |
| `charge.refunded` | Removes credits in proportion to the amount refunded |
| `charge.dispute.created` | Removes the pack's credits |

## Setting up a deployment

The live deployment uses the Clerk app **agent-studio** (Vercel Marketplace, Hobby plan, development instance) with Google and GitHub sign-in on shared credentials. Moving to a Clerk production instance needs a custom domain.


1. **Supabase**: create a project (free tier is fine) and run
   `supabase/migrations/0001_studio_platform.sql` in the SQL editor. RLS is on with no
   policies, so only the server's secret key can touch these tables.
   Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
2. **Clerk**: add the Clerk integration from the Vercel Marketplace (or create an
   application at clerk.com). Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
   Put your own Clerk user id in `STUDIO_OWNER_USER_IDS`.
   - **Google and GitHub sign-in**: Clerk dashboard → Configure → SSO connections → add
     Google and GitHub, for sign-up and sign-in. Development instances work with Clerk's
     shared credentials. For production, turn on "Use custom credentials" for each and paste a
     client ID and secret from your own OAuth app: a Google Cloud OAuth client (Web
     application) and a GitHub OAuth App, each with the Authorized redirect URI / Authorization
     callback URL that Clerk shows on that screen. The sign-in and sign-up pages show these
     buttons first, above email.
3. **Encryption**: set `STUDIO_ENCRYPTION_KEY` to `openssl rand -base64 32`. Keep a copy
   somewhere safe; losing or changing it makes stored keys unreadable.
4. **Stripe**: in the Stripe dashboard, add a webhook endpoint
   `https://<your domain>/api/billing/webhook` for `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `charge.refunded` and `charge.dispute.created`.
   Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Use test-mode keys first.
5. **AI Gateway budget**: paying users' model calls are billed to the hub's Vercel team. Raise
   the AI Gateway spend limit to match expected usage; credits are priced above cost by the markup.
6. **LangSmith** (optional): set `LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY` and `LANGSMITH_PROJECT`.
7. Redeploy. Until 1–3 are set, accounts stay off; until 4 is set, users can use their welcome
   credits but can't buy more.

## The orchestrator

Chat runs a LangGraph agent (`createAgent` from `langchain`) built per request with:

- the model the user picked, served by Vercel AI Gateway on the hub's account;
- a credit-metering middleware that checks the balance before each model call and charges the
  reported token usage after it;
- tools from the built-in agents, the user's MCP servers and subagents, and a `skills__read` tool;
- `humanInTheLoopMiddleware` on every tool that is not read-only, so a run pauses until the user
  approves or declines in the chat; plus model-call and tool-call limits per run.

Paused runs are stored by a LangGraph checkpointer: Postgres when `SUPABASE_DB_URL` (the Supabase
connection string, pooler on port 6543) is set, in memory otherwise. Each chat is its own thread,
`<user id>:<chat id>`.

Traces go to LangSmith when `LANGSMITH_TRACING=true` and `LANGSMITH_API_KEY` are set on the
deployment. Each run is tagged with the model used.
