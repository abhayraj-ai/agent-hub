/**
 * Checks a deployed capability against its manifest before it is registered
 * or after it is redeployed:
 *   1. the manifest is valid,
 *   2. every declared tool is served (and nothing undeclared is),
 *   3. every declared skill can be read,
 *   4. the live eval cases pass.
 *
 * Usage:
 *   CAPABILITY_TOKEN_WEB_RESEARCH=... npm run capability:check -- web-research
 *   npm run capability:check -- ./path/to/capability.json --url https://preview.example.com --evals ./evals/cases.json
 */
import { readFileSync } from "node:fs";
import { capabilityTokenEnv, evalFileSchema, parseManifest, type CapabilityManifest } from "../src/lib/manifest";
import { createHttpConnector } from "../src/lib/gateway/connector";

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function loadJson(source: string): Promise<unknown> {
  if (/^https:\/\//.test(source)) {
    const response = await fetch(source, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`GET ${source} -> ${response.status}`);
    return response.json();
  }
  return JSON.parse(readFileSync(source, "utf8"));
}

async function main() {
  const target = process.argv[2];
  if (!target || target.startsWith("--")) {
    console.error("usage: npm run capability:check -- <capability-id | path/to/capability.json> [--url <base>] [--evals <path|url>]");
    process.exit(2);
  }

  const manifestSource = target.endsWith(".json") ? target : `capabilities/${target}.json`;
  let manifest: CapabilityManifest = parseManifest(await loadJson(manifestSource));
  const url = argValue("--url");
  if (url) manifest = { ...manifest, endpoints: { ...manifest.endpoints, production: url } };

  const tokenEnv = capabilityTokenEnv(manifest.id);
  const token = process.env[tokenEnv];
  if (!token) {
    console.error(`Set ${tokenEnv} to a token the capability accepts.`);
    process.exit(2);
  }

  const connector = createHttpConnector(() => token);
  const failures: string[] = [];
  const ok = (message: string) => console.log(`  ok    ${message}`);
  const fail = (message: string) => {
    failures.push(message);
    console.log(`  FAIL  ${message}`);
  };

  console.log(`\n${manifest.name} ${manifest.version} at ${manifest.endpoints.production}${manifest.mcp.path}\n`);

  const live = await connector.listTools(manifest, AbortSignal.timeout(15_000));
  const liveNames = new Set(live.map((tool) => tool.name));
  for (const spec of manifest.tools) {
    if (liveNames.has(spec.name)) ok(`tool ${spec.name} is served`);
    else fail(`tool ${spec.name} is declared but not served`);
  }
  for (const name of liveNames) {
    if (!manifest.tools.some((spec) => spec.name === name)) {
      console.log(`  warn  tool ${name} is served but not declared; the hub will not expose it`);
    }
  }

  for (const skill of manifest.skills) {
    try {
      const text = await connector.readResource(manifest, `skill://${manifest.id}/${skill.name}`, AbortSignal.timeout(10_000));
      if (text.trim().length > 0) ok(`skill ${skill.name} is readable`);
      else fail(`skill ${skill.name} is empty`);
    } catch (error) {
      fail(`skill ${skill.name} could not be read: ${error instanceof Error ? error.message : error}`);
    }
  }

  const evalsSource =
    argValue("--evals") ?? `https://raw.githubusercontent.com/${manifest.repository}/HEAD/${manifest.evals}`;
  const { cases } = evalFileSchema.parse(await loadJson(evalsSource));
  for (const testCase of cases) {
    if (!testCase.live) {
      console.log(`  skip  eval ${testCase.id} (live: false)`);
      continue;
    }
    const started = Date.now();
    try {
      const result = await connector.callTool(manifest, testCase.tool, testCase.arguments, AbortSignal.timeout(65_000));
      const ms = Date.now() - started;
      const text = result.content.map((block) => (block.type === "text" ? block.text : "")).join("\n").toLowerCase();
      const problems: string[] = [];
      if (Boolean(result.isError) !== testCase.expect.isError) problems.push(`isError=${Boolean(result.isError)}`);
      for (const needle of testCase.expect.textIncludes) {
        if (!text.includes(needle.toLowerCase())) problems.push(`missing "${needle}"`);
      }
      if (testCase.expect.maxMs && ms > testCase.expect.maxMs) problems.push(`took ${ms} ms`);
      if (problems.length) fail(`eval ${testCase.id}: ${problems.join(", ")}`);
      else ok(`eval ${testCase.id} (${ms} ms)`);
    } catch (error) {
      fail(`eval ${testCase.id}: ${error instanceof Error ? error.message : error}`);
    }
  }

  console.log(failures.length ? `\n${failures.length} check(s) failed.` : "\nAll checks passed.");
  process.exit(failures.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
