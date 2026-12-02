import { describe, expect, it } from "vitest";
import { agentHue, initials } from "../src/components/AgentAvatar";

describe("agent avatars", () => {
  it("gives each registered agent a stable, distinct hue", () => {
    expect(agentHue("web-research")).toBe(agentHue("web-research"));
    expect(agentHue("web-research")).not.toBe(agentHue("trip-planner"));
  });

  it("drops the word agent from initials", () => {
    expect(initials("Web Research Agent")).toBe("WR");
    expect(initials("Planner")).toBe("PL");
  });
});
