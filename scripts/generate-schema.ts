/**
 * Writes schema/capability.schema.json from the zod manifest schema.
 * `--check` fails when the committed file is out of date (used in CI).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { capabilityManifestSchema, evalFileSchema } from "../src/lib/manifest";

const BASE = "https://raw.githubusercontent.com/abhayraj-ai/agent-hub/main/schema";
const targets = [
  { file: "schema/capability.schema.json", schema: capabilityManifestSchema, title: "Agent hub capability manifest" },
  { file: "schema/evals.schema.json", schema: evalFileSchema, title: "Agent hub capability eval cases" },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generated JSON is edited by path below
type JsonObject = Record<string, any>;

/**
 * Rules zod checks in code but cannot express in JSON Schema are added here,
 * so capability repos that validate with the JSON Schema get the same answer.
 */
function addCrossFieldRules(file: string, json: JsonObject) {
  if (!file.endsWith("capability.schema.json")) return;
  for (const key of ["production", "preview"]) {
    json.properties.endpoints.properties[key].pattern = "^https://";
  }
  json.properties.tools.items.if = {
    properties: { sideEffects: { enum: ["contacts_people", "spends_money"] } },
    required: ["sideEffects"],
  };
  json.properties.tools.items.then = {
    properties: { requiresConfirmation: { const: true } },
    required: ["requiresConfirmation"],
  };
  json.properties.tools.uniqueItems = true;
}

let stale = false;
for (const target of targets) {
  const json: JsonObject = {
    $id: `${BASE}/${target.file.split("/").pop()}`,
    title: target.title,
    ...z.toJSONSchema(target.schema, { io: "input", unrepresentable: "any" }),
  };
  addCrossFieldRules(target.file, json);
  const text = `${JSON.stringify(json, null, 2)}\n`;
  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(target.file, "utf8");
    } catch {
      /* missing counts as stale */
    }
    if (current !== text) {
      console.error(`${target.file} is out of date. Run: npm run schema:generate`);
      stale = true;
    }
  } else {
    writeFileSync(target.file, text);
    console.log(`wrote ${target.file}`);
  }
}
if (stale) process.exit(1);
