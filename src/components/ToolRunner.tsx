"use client";

import Link from "next/link";
import { useState } from "react";
import { initialValues, SchemaForm, toArguments, type FormValues, type ObjectSchema } from "./SchemaForm";

interface ToolResult {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
}

interface Pending {
  token: string;
  args: Record<string, unknown>;
  expiresAt: number;
}

function resultText(result: ToolResult): string {
  const text = result.content.map((block) => (block.type === "text" ? (block.text ?? "") : `[${block.type}]`)).join("\n");
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function ToolRunner({
  tool,
  schema,
  owner,
  slowHint,
  returnTo,
  runUrl,
}: {
  tool: string;
  schema: ObjectSchema | null;
  owner: boolean;
  slowHint: boolean;
  returnTo: string;
  /** Runs a user's own agent instead of a hub capability; it confirms with `confirmed: true`. */
  runUrl?: string;
}) {
  const [values, setValues] = useState<FormValues>(() => (schema ? initialValues(schema) : {}));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ result: ToolResult; ms: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  if (!schema) {
    return (
      <div className="panel-body">
        <p className="muted" style={{ margin: 0 }}>
          This agent is offline, so its inputs can&apos;t be loaded. They appear here once it reports online.
        </p>
      </div>
    );
  }

  async function call(args: Record<string, unknown>) {
    setRunning(true);
    setFailure(null);
    setResult(null);
    try {
      const confirmed = Boolean(args.confirmation_token);
      const { confirmation_token: _token, ...plain } = args;
      void _token;
      const response = await fetch(runUrl ?? "/api/studio/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(runUrl ? { tool, arguments: plain, confirmed } : { tool, arguments: args }),
      });
      const body = (await response.json()) as {
        result?: ToolResult | { isError: boolean; text: string };
        ms?: number;
        error?: string;
        confirmationRequired?: boolean;
      };
      if (runUrl && body.confirmationRequired) {
        setPending({ token: "user-confirm", args: plain, expiresAt: Date.now() + 10 * 60_000 });
        return;
      }
      if (!response.ok || !body.result) {
        setFailure(body.error ?? `The run failed (${response.status}).`);
        return;
      }
      const normalized: ToolResult =
        "text" in body.result ? { isError: body.result.isError, content: [{ type: "text", text: body.result.text }] } : body.result;
      const structured = normalized.structuredContent as { status?: string; confirmationToken?: string; expiresAt?: number } | undefined;
      if (structured?.status === "confirmation_required" && structured.confirmationToken) {
        setPending({ token: structured.confirmationToken, args, expiresAt: structured.expiresAt ?? Date.now() });
        return;
      }
      setPending(null);
      setResult({ result: normalized, ms: body.ms ?? 0 });
    } catch {
      setFailure("Agent Studio could not be reached. Check your connection and run again.");
    } finally {
      setRunning(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!schema) return;
    const parsed = toArguments(schema, values);
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    void call(parsed.args);
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="panel-body">
        <SchemaForm
          idPrefix={tool}
          schema={schema}
          values={values}
          errors={errors}
          disabled={running}
          onChange={(name, value) => {
            setValues((current) => ({ ...current, [name]: value }));
            setErrors((current) => {
              const { [name]: _removed, ...rest } = current;
              void _removed;
              return rest;
            });
          }}
        />
      </div>
      <div className="panel-foot">
        {owner ? (
          <button type="submit" className="btn" disabled={running}>
            {running ? "Running…" : "Run"}
          </button>
        ) : (
          <Link className="btn" href={`/sign-in?next=${encodeURIComponent(returnTo)}`}>
            Sign in to run
          </Link>
        )}
        <span className="subtle" style={{ fontSize: 13 }}>
          {running && slowHint ? "This tool can take up to a minute." : owner ? "Runs against the live agent." : "Browsing is open; running is for the owner."}
        </span>
      </div>

      {pending && (
        <div className="approval" role="alert">
          <p>
            <strong>Approve this run?</strong> It acts on your behalf with the inputs above. The approval expires at{" "}
            {new Date(pending.expiresAt).toLocaleTimeString()}.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" disabled={running} onClick={() => call({ ...pending.args, confirmation_token: pending.token })}>
              Approve and run
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {failure && (
        <p className="error-text" role="alert" style={{ padding: "0 20px 16px" }}>
          {failure}
        </p>
      )}

      {result && (
        <div className={`result${result.result.isError ? " is-error" : ""}`} aria-live="polite">
          <div className="result-head">
            <span className={`status ${result.result.isError ? "off" : "on"}`}>{result.result.isError ? "The tool reported a problem" : "Completed"}</span>
            <span className="subtle mono">{(result.ms / 1000).toFixed(1)} s</span>
          </div>
          <pre>{resultText(result.result)}</pre>
        </div>
      )}
    </form>
  );
}
