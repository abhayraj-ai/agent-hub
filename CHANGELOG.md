# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-01

### Added
- Capability manifest schema (zod source of truth, generated JSON Schema) and eval case schema.
- Build-time registry with Web Research and Trip Planner capabilities.
- MCP gateway at `/api/mcp`: namespaced tools, declared-tools-only exposure, bearer auth, per-capability rate limits, timeouts, size caps and signed confirmation for risky tools.
- `hub__list_capabilities` and `hub__read_skill` meta tools.
- `/api/health` with per-capability status, and a capabilities home page.
- `capability:check` script and a weekly capability check workflow.
