import { describe, expect, it } from "vitest";
import { A2uiSurfaceInput, actionMessage, parseActionMessage, readPath, resolveText, toA2uiMessages, writePath } from "@/lib/a2ui";

describe("A2UI subset", () => {
  const surface = A2uiSurfaceInput.parse({
    surfaceId: "plans",
    dataModel: { plans: [{ name: "Old town" }, { name: "Markets" }], form: { budget: 1200 } },
    components: [
      { id: "root", component: "List", children: { path: "/plans", componentId: "card" } },
      { id: "card", component: "Card", child: "name" },
      { id: "name", component: "Text", text: { path: "name" } },
      { id: "go", component: "Button", child: "name", action: { event: { name: "choose", context: { plan: { path: "name" } } } } },
    ],
  });

  it("emits protocol messages for the surface", () => {
    const messages = toA2uiMessages(surface);
    expect(messages.map((message) => Object.keys(message).find((key) => key !== "version"))).toEqual(["createSurface", "updateComponents", "updateDataModel"]);
    expect(messages[0]).toMatchObject({ version: "v0.9.1", createSurface: { surfaceId: "plans" } });
  });

  it("resolves absolute and template-relative bindings", () => {
    expect(readPath(surface.dataModel, "/form/budget")).toBe(1200);
    expect(resolveText({ path: "name" }, surface.dataModel, "/plans/1")).toBe("Markets");
    expect(resolveText("literal", surface.dataModel)).toBe("literal");
  });

  it("writes immutably", () => {
    const model = { form: { budget: 1 } };
    const next = writePath(model, "/form/budget", 5);
    expect(next).toEqual({ form: { budget: 5 } });
    expect(model.form.budget).toBe(1);
  });

  it("rejects components outside the catalog and bad ids", () => {
    expect(A2uiSurfaceInput.safeParse({ surfaceId: "x", components: [{ id: "root", component: "Html", html: "<script>" }] }).success).toBe(false);
    expect(A2uiSurfaceInput.safeParse({ surfaceId: "x y", components: [{ id: "root", component: "Divider" }] }).success).toBe(false);
  });

  it("round-trips user actions", () => {
    const text = actionMessage({ name: "choose", surfaceId: "plans", sourceComponentId: "go", context: { plan: "Markets" } });
    expect(parseActionMessage(text)).toEqual({ name: "choose", context: { plan: "Markets" } });
    expect(parseActionMessage("hello")).toBeNull();
  });
});
