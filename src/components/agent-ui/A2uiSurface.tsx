"use client";

import { useMemo, useState } from "react";
import { A2uiSurfaceInput, actionMessage, readPath, resolveText, writePath, type A2uiComponent } from "@/lib/a2ui";

/**
 * Renders an A2UI surface with Agent Studio's own components. Only catalog
 * components render; agent text is plain text (no HTML); cycles and depth are capped.
 */
export function A2uiSurface({ input, onAction, disabled }: { input: unknown; onAction: (message: string) => void; disabled?: boolean }) {
  const parsed = useMemo(() => A2uiSurfaceInput.safeParse(input), [input]);
  const [model, setModel] = useState<Record<string, unknown>>(() => (parsed.success ? (parsed.data.dataModel ?? {}) : {}));
  const [sent, setSent] = useState<string | null>(null);

  if (!parsed.success) return <p className="subtle" style={{ fontSize: 13 }}>This view couldn&apos;t be displayed.</p>;
  const surface = parsed.data;
  const byId = new Map(surface.components.map((component) => [component.id, component]));
  const root = byId.get("root") ?? surface.components[0];

  function childIds(children: Extract<A2uiComponent, { children: unknown }>["children"], scope: string): Array<{ id: string; scope: string }> {
    if (Array.isArray(children)) return children.map((child) => ({ id: child, scope }));
    const items = readPath(model, children.path, scope);
    if (!Array.isArray(items)) return [];
    const base = children.path.startsWith("/") ? children.path : `${scope}/${children.path}`;
    return items.slice(0, 50).map((_, index) => ({ id: children.componentId, scope: `${base}/${index}` }));
  }

  function render(componentId: string, scope: string, depth: number, key: string): React.ReactNode {
    const component = byId.get(componentId);
    if (!component || depth > 12) return null;
    switch (component.component) {
      case "Text": {
        const text = resolveText(component.text, model, scope);
        const variant = component.variant ?? "body";
        if (variant === "caption") return <p key={key} className="a2ui-caption">{text}</p>;
        if (variant === "body") return <p key={key} className="a2ui-text">{text}</p>;
        const Tag = (variant === "h1" || variant === "h2" ? "h3" : "h4") as "h3" | "h4";
        return <Tag key={key} className={`a2ui-heading a2ui-${variant}`}>{text}</Tag>;
      }
      case "Row":
      case "Column":
      case "List":
        return (
          <div
            key={key}
            className={`a2ui-${component.component === "Row" || (component.component === "List" && component.direction === "horizontal") ? "row" : "column"}`}
            role={component.component === "List" ? "list" : undefined}
          >
            {childIds(component.children, scope).map((child, index) =>
              component.component === "List" ? (
                <div role="listitem" key={`${key}.${index}`}>
                  {render(child.id, child.scope, depth + 1, `${key}.${index}`)}
                </div>
              ) : (
                render(child.id, child.scope, depth + 1, `${key}.${index}`)
              ),
            )}
          </div>
        );
      case "Card":
        return (
          <div key={key} className="a2ui-card">
            {render(component.child, scope, depth + 1, `${key}.c`)}
          </div>
        );
      case "Divider":
        return <hr key={key} className="a2ui-divider" />;
      case "Button": {
        const context = Object.fromEntries(
          Object.entries(component.action.event.context ?? {}).map(([name, value]) => [name, value && typeof value === "object" ? readPath(model, value.path, scope) : value]),
        );
        const variant = component.variant === "primary" ? "btn" : component.variant === "borderless" ? "btn btn-ghost" : "btn btn-secondary";
        return (
          <button
            key={key}
            type="button"
            className={`${variant} btn-sm`}
            disabled={disabled || sent !== null}
            onClick={() => {
              setSent(component.id);
              onAction(actionMessage({ name: component.action.event.name, surfaceId: surface.surfaceId, sourceComponentId: component.id, context }));
            }}
          >
            {render(component.child, scope, depth + 1, `${key}.l`)}
          </button>
        );
      }
      case "TextField": {
        const fieldId = `${surface.surfaceId}-${component.id}-${scope.replace(/\W/g, "")}`;
        const value = readPath(model, component.value.path, scope);
        const common = {
          id: fieldId,
          value: value == null ? "" : String(value),
          disabled: disabled || sent !== null,
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setModel((current) => writePath(current, component.value.path, component.variant === "number" ? Number(event.target.value) : event.target.value, scope)),
        };
        return (
          <div key={key} className="field a2ui-field">
            <label htmlFor={fieldId}>{resolveText(component.label, model, scope)}</label>
            {component.variant === "longText" ? <textarea {...common} /> : <input {...common} type={component.variant === "number" ? "number" : "text"} />}
          </div>
        );
      }
      case "CheckBox": {
        const checked = Boolean(readPath(model, component.value.path, scope));
        return (
          <label key={key} className="a2ui-check">
            <input
              type="checkbox"
              checked={checked}
              disabled={disabled || sent !== null}
              onChange={(event) => setModel((current) => writePath(current, component.value.path, event.target.checked, scope))}
            />
            {resolveText(component.label, model, scope)}
          </label>
        );
      }
      case "ChoicePicker": {
        const multiple = component.variant === "multipleSelection";
        const current = readPath(model, component.value.path, scope);
        const selected = new Set(Array.isArray(current) ? current.map(String) : current == null ? [] : [String(current)]);
        const label = resolveText(component.label, model, scope);
        return (
          <fieldset key={key} className="a2ui-choices">
            {label && <legend>{label}</legend>}
            <div className="chips">
              {component.options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="chip"
                  aria-pressed={selected.has(option.value)}
                  disabled={disabled || sent !== null}
                  onClick={() => {
                    const next = multiple
                      ? selected.has(option.value)
                        ? [...selected].filter((value) => value !== option.value)
                        : [...selected, option.value]
                      : option.value;
                    setModel((model) => writePath(model, component.value.path, next, scope));
                  }}
                >
                  {resolveText(option.label, model, scope)}
                </button>
              ))}
            </div>
          </fieldset>
        );
      }
    }
  }

  return (
    <section className="a2ui-surface" aria-label={surface.title ?? "Interactive view"}>
      {surface.title && <h3 className="a2ui-title">{surface.title}</h3>}
      {root && render(root.id, "", 0, "root")}
      {sent && <p className="a2ui-caption" role="status">Sent. Waiting for the agent…</p>}
    </section>
  );
}
