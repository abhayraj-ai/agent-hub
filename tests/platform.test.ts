import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { lastFour, open, seal } from "@/lib/platform/crypto";
import { parseSkill } from "@/lib/platform/probe";
import { AgentInput, PluginManifest, slugify } from "@/lib/platform/types";
import { checkUrlShape, isPrivateAddress, UnsafeUrlError } from "@/lib/platform/url-guard";

describe("secret sealing", () => {
  const key = randomBytes(32);

  it("round-trips and binds a secret to its owner and purpose", () => {
    const sealed = seal(key, "sk-live-123456", "provider-key:user_a:openai");
    expect(JSON.stringify(sealed)).not.toContain("sk-live");
    expect(open(key, sealed, "provider-key:user_a:openai")).toBe("sk-live-123456");
    expect(() => open(key, sealed, "provider-key:user_b:openai")).toThrow();
    expect(() => open(randomBytes(32), sealed, "provider-key:user_a:openai")).toThrow();
    expect(lastFour("sk-live-123456 ")).toBe("3456");
  });
});

describe("endpoint guard", () => {
  it("accepts public https URLs only", () => {
    expect(checkUrlShape("https://agent.example.com/mcp").hostname).toBe("agent.example.com");
    for (const bad of [
      "http://agent.example.com/mcp",
      "https://user:pw@agent.example.com/mcp",
      "https://127.0.0.1/mcp",
      "https://169.254.169.254/latest",
      "https://[::1]/mcp",
      "https://10.1.2.3/mcp",
      "https://localhost/mcp",
      "https://agent.example.com:8443/mcp",
      "not a url",
    ]) {
      expect(() => checkUrlShape(bad), bad).toThrow(UnsafeUrlError);
    }
  });

  it("classifies private addresses", () => {
    expect(["10.0.0.1", "172.20.1.1", "192.168.1.1", "100.64.0.1", "::ffff:127.0.0.1", "fd00::1", "fe80::1"].every(isPrivateAddress)).toBe(true);
    expect(["8.8.8.8", "76.76.21.21", "2606:4700::1111"].some(isPrivateAddress)).toBe(false);
  });
});

describe("onboarding inputs", () => {
  it("reads skill front matter", () => {
    const skill = parseSkill("---\nname: pr-review\ndescription: \"Reviews pull requests\"\n---\n# Steps\nRead the diff.");
    expect(skill).toMatchObject({ name: "pr-review", description: "Reviews pull requests" });
    expect(skill.body.startsWith("# Steps")).toBe(true);
    expect(parseSkill("# No front matter here").name).toBeNull();
  });

  it("validates each agent kind", () => {
    expect(AgentInput.safeParse({ kind: "mcp", name: "Docs", endpoint: "https://docs.example.com/mcp" }).success).toBe(true);
    expect(AgentInput.safeParse({ kind: "subagent", name: "Writer", endpoint: "https://w.example.com", protocol: "a2a" }).success).toBe(true);
    expect(AgentInput.safeParse({ kind: "mcp", name: "Docs", endpoint: "https://x.example.com", authHeader: "Bad Header" }).success).toBe(false);
    expect(AgentInput.safeParse({ kind: "skill", markdown: "short" }).success).toBe(false);
    expect(AgentInput.safeParse({ kind: "unknown" }).success).toBe(false);
  });

  it("accepts a plugin bundle", () => {
    const parsed = PluginManifest.parse({
      name: "Research kit",
      mcpServers: { search: { type: "http", url: "https://search.example.com/mcp" } },
      subagents: [{ name: "Writer", url: "https://writer.example.com" }],
      skills: [{ markdown: "---\nname: cite\n---\nAlways cite sources." }],
    });
    expect(parsed.subagents[0].protocol).toBe("a2a");
    expect(Object.keys(parsed.mcpServers)).toEqual(["search"]);
  });

  it("makes slugs", () => {
    expect(slugify("  My Research Agent! ")).toBe("my-research-agent");
    expect(slugify("Ünïcode Tööl")).toBe("unicode-tool");
  });
});
