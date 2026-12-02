"use client";

/**
 * Builds a form from a tool's JSON Schema. Handles the shapes capability
 * tools use: strings (with enums and patterns), numbers, integers, booleans
 * and arrays of strings. Anything else is edited as JSON.
 */

export interface JsonSchemaProperty {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  items?: JsonSchemaProperty;
}

export interface ObjectSchema {
  type: "object";
  properties?: Record<string, object>;
  required?: string[];
}

export type FormValues = Record<string, string | boolean>;

function typeOf(property: JsonSchemaProperty): string {
  const type = Array.isArray(property.type) ? property.type.find((t) => t !== "null") : property.type;
  if (type === "array" && (property.items?.type === "string" || !property.items?.type)) return "string-list";
  return type ?? "json";
}

function label(name: string): string {
  const text = name.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function initialValues(schema: ObjectSchema): FormValues {
  const values: FormValues = {};
  for (const [name, raw] of Object.entries(schema.properties ?? {})) {
    const property = raw as JsonSchemaProperty;
    const type = typeOf(property);
    if (type === "boolean") values[name] = property.default === true;
    else if (type === "string-list") values[name] = Array.isArray(property.default) ? property.default.join("\n") : "";
    else if (type === "json") values[name] = property.default !== undefined ? JSON.stringify(property.default, null, 2) : "";
    else values[name] = property.default !== undefined ? String(property.default) : "";
  }
  return values;
}

/** Turns form values into tool arguments; returns field errors instead when something is invalid. */
export function toArguments(
  schema: ObjectSchema,
  values: FormValues,
): { args: Record<string, unknown> } | { errors: Record<string, string> } {
  const args: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const required = new Set(schema.required ?? []);
  for (const [name, raw] of Object.entries(schema.properties ?? {})) {
    const property = raw as JsonSchemaProperty;
    const type = typeOf(property);
    const value = values[name];
    if (type === "boolean") {
      args[name] = Boolean(value);
      continue;
    }
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) {
      if (required.has(name) && property.default === undefined) errors[name] = "Fill this in.";
      continue;
    }
    if (type === "number" || type === "integer") {
      const number = Number(text);
      if (!Number.isFinite(number) || (type === "integer" && !Number.isInteger(number))) errors[name] = `Enter a ${type === "integer" ? "whole " : ""}number.`;
      else if (property.minimum !== undefined && number < property.minimum) errors[name] = `At least ${property.minimum}.`;
      else if (property.maximum !== undefined && number > property.maximum) errors[name] = `At most ${property.maximum}.`;
      else args[name] = number;
    } else if (type === "string-list") {
      args[name] = text.split(/\n|,/).map((item) => item.trim()).filter(Boolean);
    } else if (type === "json") {
      try {
        args[name] = JSON.parse(text);
      } catch {
        errors[name] = "Enter valid JSON.";
      }
    } else {
      if (property.minLength !== undefined && text.length < property.minLength) errors[name] = `At least ${property.minLength} characters.`;
      else if (property.pattern && !new RegExp(property.pattern).test(text)) errors[name] = "This doesn't match the expected format.";
      else args[name] = text;
    }
  }
  return Object.keys(errors).length ? { errors } : { args };
}

export function SchemaForm({
  idPrefix,
  schema,
  values,
  errors,
  onChange,
  disabled,
}: {
  idPrefix: string;
  schema: ObjectSchema;
  values: FormValues;
  errors: Record<string, string>;
  onChange: (name: string, value: string | boolean) => void;
  disabled?: boolean;
}) {
  const required = new Set(schema.required ?? []);
  const entries = Object.entries(schema.properties ?? {}).filter(([name]) => name !== "confirmation_token");
  if (entries.length === 0) return <p className="muted">This tool takes no input.</p>;

  return (
    <>
      {entries.map(([name, raw]) => {
        const property = raw as JsonSchemaProperty;
        const type = typeOf(property);
        const id = `${idPrefix}-${name}`;
        const hintId = `${id}-hint`;
        const errorId = `${id}-error`;
        const describedBy = [property.description ? hintId : "", errors[name] ? errorId : ""].filter(Boolean).join(" ") || undefined;
        const value = values[name];
        const optional = !(required.has(name) && property.default === undefined);

        if (type === "boolean") {
          return (
            <div className="field" key={name}>
              <label className="check" htmlFor={id}>
                <input id={id} type="checkbox" checked={Boolean(value)} disabled={disabled} onChange={(e) => onChange(name, e.target.checked)} />
                {label(name)}
              </label>
              {property.description && <small className="hint" id={hintId}>{property.description}</small>}
            </div>
          );
        }

        let control: React.ReactNode;
        if (property.enum) {
          control = (
            <select id={id} value={String(value ?? "")} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange(name, e.target.value)}>
              <option value="">Choose…</option>
              {property.enum.map((option) => (
                <option key={String(option)} value={String(option)}>
                  {String(option)}
                </option>
              ))}
            </select>
          );
        } else if (type === "string-list" || type === "json" || (property.maxLength ?? 0) > 300) {
          control = (
            <textarea
              id={id}
              value={String(value ?? "")}
              disabled={disabled}
              aria-describedby={describedBy}
              aria-invalid={Boolean(errors[name])}
              onChange={(e) => onChange(name, e.target.value)}
              placeholder={type === "string-list" ? "One per line" : undefined}
            />
          );
        } else {
          control = (
            <input
              id={id}
              type={type === "number" || type === "integer" ? "number" : "text"}
              value={String(value ?? "")}
              disabled={disabled}
              aria-describedby={describedBy}
              aria-invalid={Boolean(errors[name])}
              onChange={(e) => onChange(name, e.target.value)}
            />
          );
        }

        return (
          <div className="field" key={name}>
            <label htmlFor={id}>
              {label(name)}
              {optional && <span className="optional"> (optional)</span>}
            </label>
            {control}
            {property.description && <small className="hint" id={hintId}>{property.description}</small>}
            {errors[name] && (
              <p className="error-text" id={errorId}>
                {errors[name]}
              </p>
            )}
          </div>
        );
      })}
    </>
  );
}
