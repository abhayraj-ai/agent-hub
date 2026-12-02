# Adding a capability

A capability is an agent repo that serves MCP tools behind a bearer token and describes them in `capability.json`. This checklist takes a repo from nothing to registered.

## 1. Build it

- New repo: click **Use this template** on [agent-capability-template](https://github.com/abhayraj-ai/agent-capability-template).
- Existing Next.js repo: copy `src/capability/kit.ts`, `scripts/capability.mjs`, `src/app/api/mcp/route.ts` and `src/app/api/health/route.ts` from the template, and add `@modelcontextprotocol/sdk` and `zod` (plus `ajv`, `ajv-formats` and `vitest` as dev dependencies).
- Another stack: serve MCP over Streamable HTTP at the path in your manifest, check `Authorization: Bearer` against `CAPABILITY_TOKENS`, and publish each skill as the resource `skill://<id>/<skill>`.

## 2. Describe it

`capability.json` at the repo root:

| Field | Rule |
|---|---|
| `id` | kebab-case, 3–32 characters, never changed after registration |
| `version` | semantic version; bump it when tools change |
| `tools[].name` | snake_case, at most 30 characters, matching the served tool |
| `tools[].sideEffects` | `none`, `reads_external`, `writes_data`, `contacts_people` or `spends_money` |
| `tools[].requiresConfirmation` | required `true` for `contacts_people` and `spends_money` |
| `tools[].mode` | `async_job` for work over 60 seconds: return a job id and provide a status tool |
| `tools[].timeoutMs` | 1,000–60,000 |
| `skills` | one `skills/<name>/SKILL.md` per skill |
| `evals` | eval cases, at least one per tool; mark paid or side-effecting cases `"live": false` |

Write the `SKILL.md` for another agent: when to use each tool, what to fill in, what to check in the result, and the limits a user must hear about.

## 3. Verify it

```bash
npm run capability:sync    # embed skills
npm run capability:check   # manifest and evals against the hub schema
npm test                   # contract, tools and auth
```

Deploy with `CAPABILITY_TOKENS` and your own keys set, then from this repo:

```bash
CAPABILITY_TOKEN_<ID>=<token> npm run capability:check -- ../your-repo/capability.json \
  --url https://your-deployment.example.com --evals ../your-repo/evals/cases.json
```

## 4. Register it

1. Copy `capability.json` to `capabilities/<id>.json` here.
2. `npm run registry:generate`, then `npm test`.
3. Add `CAPABILITY_TOKEN_<ID>` to the hub's environment (and as a repository secret for the weekly capability check), then add the capability to the matrix in `.github/workflows/capabilities.yml`.
4. Open the PR. Review the declared side effects carefully: they decide which calls the hub lets through without asking the user.

## Changing or removing a capability

- New or changed tools: bump `version` in the capability repo, deploy, then update `capabilities/<id>.json` here. Until then the hub keeps exposing only the old declared tools.
- Temporarily off: add the id to `HUB_DISABLED_CAPABILITIES`.
- Retiring: set `status` to `deprecated`; the hub stops serving it. Delete the entry in a later PR.
