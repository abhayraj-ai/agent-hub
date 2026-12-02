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

## Model keys

Users add their own keys under **API keys** (OpenAI, Anthropic, Google Gemini, DeepSeek, and
optionally LangSmith for their own traces). Each key is checked against the provider, then
sealed with AES-256-GCM bound to the user and provider. Only the last four characters are
ever sent to the browser. Without a key, a user gets a few free chats a day on the hub's
AI Gateway budget.

## Setting up a deployment

1. **Supabase**: create a project (free tier is fine) and run
   `supabase/migrations/0001_studio_platform.sql` in the SQL editor. RLS is on with no
   policies, so only the server's secret key can touch these tables.
   Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
2. **Clerk**: add the Clerk integration from the Vercel Marketplace (or create an
   application at clerk.com). Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
   Put your own Clerk user id in `STUDIO_OWNER_USER_IDS`.
3. **Encryption**: set `STUDIO_ENCRYPTION_KEY` to `openssl rand -base64 32`. Keep a copy
   somewhere safe; losing or changing it makes stored keys unreadable.
4. **LangSmith** (optional): set `LANGSMITH_API_KEY` and `LANGSMITH_PROJECT`.
5. Redeploy. Until all of 1–3 are set, accounts stay off and the hub works as before.

## The orchestrator

Chat runs a LangGraph agent (`createAgent` from `langchain`) built per request with:

- the user's model: their own key (Anthropic, OpenAI, Gemini or DeepSeek, first one found), or the
  free-trial model on Vercel AI Gateway;
- tools from the built-in agents, the user's MCP servers and subagents, and a `skills__read` tool;
- `humanInTheLoopMiddleware` on every tool that is not read-only, so a run pauses until the user
  approves or declines in the chat; plus model-call and tool-call limits per run.

Paused runs are stored by a LangGraph checkpointer: Postgres when `SUPABASE_DB_URL` (the Supabase
connection string, pooler on port 6543) is set, in memory otherwise. Each chat is its own thread,
`<user id>:<chat id>`.

Traces go to LangSmith when `LANGSMITH_TRACING=true` and `LANGSMITH_API_KEY` are set on the
deployment. A user who adds their own LangSmith key also gets their runs in their own project.
