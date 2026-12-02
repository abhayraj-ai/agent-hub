# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-01

### Added
- Agent Studio: capability switchboard, per-capability pages with skills and schema-driven tool runners, approvals, and a chat orchestrator on Vercel AI Gateway with step, token, message and daily limits.
- Owner sign-in with a hub token; signed HttpOnly session cookie and same-origin checks.
- Keyless hub-to-capability auth with the hub's Vercel OIDC token.

### Changed
- `HUB_CONFIRMATION_SECRET` is optional; a key is derived from the hub token.

## [0.1.0] - 2026-12-01

### Added
- Capability manifest schema (zod source of truth, generated JSON Schema) and eval case schema.
- Build-time registry with Web Research and Trip Planner capabilities.
- MCP gateway at `/api/mcp`: namespaced tools, declared-tools-only exposure, bearer auth, per-capability rate limits, timeouts, size caps and signed confirmation for risky tools.
- `hub__list_capabilities` and `hub__read_skill` meta tools.
- `/api/health` with per-capability status, and a capabilities home page.
- `capability:check` script and a weekly capability check workflow.
