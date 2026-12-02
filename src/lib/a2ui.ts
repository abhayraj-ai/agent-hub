import { z } from "zod";

/**
 * A subset of A2UI v0.9.1 (https://a2ui.org): the agent describes a surface as a
 * flat list of components from a trusted catalog, plus a data model. The client
 * renders only catalog components with its own design system — never agent HTML
 * or scripts. Buttons send A2UI `action` events back as the user's next message.
 */
export const A2UI_VERSION = "v0.9.1";
export const A2UI_CATALOG = "https://a2ui.org/specification/v0_9_1/catalogs/basic/catalog.json";

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/);
const Binding = z.object({ path: z.string().min(1).max(200) });
const DynText = z.union([z.string().max(4000), Binding]);
const Children = z.union([z.array(id).max(60), z.object({ path: z.string().max(200), componentId: id })]);
const ActionContext = z.record(z.string().max(64), z.union([z.string().max(500), z.number(), z.boolean(), z.null(), Binding]));
const Action = z.object({ event: z.object({ name: z.string().min(1).max(64), context: ActionContext.optional() }) });

const base = { id };
export const A2uiComponent = z.discriminatedUnion("component", [
  z.object({ ...base, component: z.literal("Text"), text: DynText, variant: z.enum(["h1", "h2", "h3", "h4", "h5", "body", "caption"]).optional() }),
  z.object({ ...base, component: z.literal("Row"), children: Children, justify: z.string().max(20).optional(), align: z.string().max(20).optional() }),
  z.object({ ...base, component: z.literal("Column"), children: Children, justify: z.string().max(20).optional(), align: z.string().max(20).optional() }),
  z.object({ ...base, component: z.literal("List"), children: Children, direction: z.enum(["vertical", "horizontal"]).optional() }),
  z.object({ ...base, component: z.literal("Card"), child: id }),
  z.object({ ...base, component: z.literal("Divider"), axis: z.enum(["horizontal", "vertical"]).optional() }),
  z.object({ ...base, component: z.literal("Button"), child: id, variant: z.enum(["primary", "borderless", "default"]).optional(), action: Action }),
  z.object({ ...base, component: z.literal("TextField"), label: DynText, value: Binding, variant: z.enum(["shortText", "longText", "number"]).optional() }),
  z.object({ ...base, component: z.literal("CheckBox"), label: DynText, value: Binding }),
  z.object({
    ...base,
    component: z.literal("ChoicePicker"),
    label: DynText.optional(),
    options: z.array(z.object({ label: DynText, value: z.string().max(200) })).min(1).max(20),
    value: Binding,
    variant: z.enum(["mutuallyExclusive", "multipleSelection"]).optional(),
  }),
]);
export type A2uiComponent = z.infer<typeof A2uiComponent>;

/** What the orchestrator's ui__render tool takes: one surface, rendered in the chat. */
export const A2uiSurfaceInput = z.object({
  surfaceId: id,
  title: z.string().max(120).optional(),
  components: z.array(A2uiComponent).min(1).max(80),
  dataModel: z.record(z.string(), z.unknown()).optional(),
});
export type A2uiSurfaceInput = z.infer<typeof A2uiSurfaceInput>;

/** The same surface as A2UI protocol messages, for interoperability and logging. */
export function toA2uiMessages(surface: A2uiSurfaceInput) {
  return [
    { version: A2UI_VERSION, createSurface: { surfaceId: surface.surfaceId, catalogId: A2UI_CATALOG } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: surface.surfaceId, components: surface.components } },
    ...(surface.dataModel ? [{ version: A2UI_VERSION, updateDataModel: { surfaceId: surface.surfaceId, value: surface.dataModel } }] : []),
  ];
}

/** Reads an A2UI JSON-pointer-like path ("/a/b/0") from the data model, relative to a template scope. */
export function readPath(model: unknown, path: string, scope = ""): unknown {
  const full = path.startsWith("/") ? path : `${scope}/${path}`;
  let node: unknown = model;
  for (const key of full.split("/").filter(Boolean)) {
    if (node == null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[decodeURIComponent(key)];
  }
  return node;
}

/** Writes a path immutably; returns a new model. */
export function writePath(model: Record<string, unknown>, path: string, value: unknown, scope = ""): Record<string, unknown> {
  const full = path.startsWith("/") ? path : `${scope}/${path}`;
  const keys = full.split("/").filter(Boolean);
  if (keys.length === 0) return model;
  const root: Record<string, unknown> = { ...model };
  let node = root;
  keys.forEach((key, index) => {
    if (index === keys.length - 1) node[key] = value;
    else {
      const next = node[key];
      node[key] = next && typeof next === "object" && !Array.isArray(next) ? { ...(next as Record<string, unknown>) } : {};
      node = node[key] as Record<string, unknown>;
    }
  });
  return root;
}

export function resolveText(value: z.infer<typeof DynText> | undefined, model: unknown, scope = ""): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  const found = readPath(model, value.path, scope);
  return found == null ? "" : typeof found === "object" ? JSON.stringify(found) : String(found);
}

/** The A2UI client-to-server action, sent back to the agent as the user's next message. */
export function actionMessage(action: { name: string; surfaceId: string; sourceComponentId: string; context: Record<string, unknown> }): string {
  return `${ACTION_PREFIX}${JSON.stringify({ ...action, timestamp: new Date().toISOString() })}`;
}
export const ACTION_PREFIX = "[a2ui-action] ";

export function parseActionMessage(text: string): { name: string; context: Record<string, unknown> } | null {
  if (!text.startsWith(ACTION_PREFIX)) return null;
  try {
    const parsed = JSON.parse(text.slice(ACTION_PREFIX.length)) as { name?: unknown; context?: unknown };
    return typeof parsed.name === "string" ? { name: parsed.name, context: (parsed.context as Record<string, unknown>) ?? {} } : null;
  } catch {
    return null;
  }
}
