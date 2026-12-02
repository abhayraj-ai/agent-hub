import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { capabilityManifestSchema, capabilityTokenEnv } from "@/lib/manifest";
import { loadRegistry } from "@/lib/registry";
import { manifest } from "./fixtures";

describe("capability manifest", () => {
  it("accepts a complete manifest and fills defaults", () => {
    const parsed = manifest();
    expect(parsed.limits.maxCallsPerMinute).toBe(30);
    expect(parsed.health.path).toBe("/api/health");
    expect(parsed.tools[0].timeoutMs).toBe(30_000);
  });

  it("requires confirmation for tools that contact people or spend money", () => {
    expect(() =>
      manifest({ tools: [{ name: "place_call", summary: "Call a phone number now.", sideEffects: "contacts_people" }] }),
    ).toThrow(/requiresConfirmation/);
  });

  it("rejects ids that would break the tool namespace", () => {
    for (const id of ["Bad", "a", "double--hyphen", "trailing-", "has_underscore"]) {
      expect(capabilityManifestSchema.safeParse({ ...manifest(), id }).success, id).toBe(false);
    }
  });

  it("rejects non-https endpoints, unknown fields and duplicate tools", () => {
    expect(() => manifest({ endpoints: { production: "http://insecure.example.com" } })).toThrow();
    expect(() => manifest({ extra: true })).toThrow();
    const tool = { name: "echo", summary: "Echo the message back.", sideEffects: "none" };
    expect(() => manifest({ tools: [tool, tool] })).toThrow(/unique/);
  });

  it("derives the hub env var for a capability token", () => {
    expect(capabilityTokenEnv("web-research")).toBe("CAPABILITY_TOKEN_WEB_RESEARCH");
  });
});

describe("registry", () => {
  it("loads every committed capability", () => {
    const files = readdirSync("capabilities").filter((file) => file.endsWith(".json"));
    const entries = files.map((file) => JSON.parse(readFileSync(`capabilities/${file}`, "utf8")));
    const registry = loadRegistry(entries);
    expect(registry.map((c) => c.id).sort()).toEqual(files.map((f) => f.replace(".json", "")).sort());
  });

  it("rejects reserved and duplicate ids", () => {
    expect(() => loadRegistry([{ ...manifest(), id: "hub" }])).toThrow(/reserved/);
    expect(() => loadRegistry([manifest(), manifest()])).toThrow(/duplicate/);
  });
});

describe("endpoint overrides", () => {
  it("replaces only the named capabilities", async () => {
    const { applyEndpointOverrides } = await import("@/lib/hub");
    const [overridden] = applyEndpointOverrides([manifest()], "demo-agent=http://localhost:3001, other=http://x");
    expect(overridden.endpoints.production).toBe("http://localhost:3001/");
    expect(applyEndpointOverrides([manifest()], undefined)[0].endpoints.production).toBe("https://demo.example.com");
  });
});
