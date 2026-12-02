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
  return result.content.map((block) => (block.type === "text" ? (block.text ?? "") : `[${block.type}]`)).join("\n");
}

export function ToolRunner({
  tool,
  schema,
  owner,
  slowHint,
}: {
  tool: string;
  schema: ObjectSchema | null;
  owner: boolean;
  slowHint: boolean;
}) {
  const [values, setValues] = useState<FormValues>(() => (schema ? initialValues(schema) : {}));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ result: ToolResult; ms: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  if (!schema) {
    return <p className="muted">This agent is offline, so its inputs can&apos;t be loaded. Check back when its light is green.</p>;
  }

  async function call(args: Record<string, unknown>) {
    setRunning(true);
    setFailure(null);
    setResult(null);
    try {
      const response = await fetch("/api/studio/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, arguments: args }),
      });
      const body = (await response.json()) as { result?: ToolResult; ms?: number; error?: string };
      if (!response.ok || !body.result) {
        setFailure(body.error ?? `The run failed (${response.status}).`);
        return;
      }
      const structured = body.result.structuredContent as { status?: string; confirmationToken?: string; expiresAt?: number } | undefined;
      if (structured?.status === "confirmation_required" && structured.confirmationToken) {
        setPending({ token: structured.confirmationToken, args, expiresAt: structured.expiresAt ?? Date.now() });
        return;
      }
      setPending(null);
      setResult({ result: body.result, ms: body.ms ?? 0 });
    } catch {
      setFailure("The studio could not be reached. Check your connection and run again.");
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
      {owner ? (
        <button type="submit" className="button" disabled={running}>
          {running ? "Running…" : "Run tool"}
        </button>
      ) : (
        <p className="muted" style={{ marginBottom: 0 }}>
          <Link href="/sign-in">Sign in</Link> to run this tool.
        </p>
      )}
      {running && slowHint && <p className="muted" style={{ marginTop: 10 }}>This tool can take up to a minute.</p>}

      {pending && (
        <div className="approval" role="alert">
          <p>
            <strong>This tool needs your approval.</strong> It will run with the inputs above. The approval expires at{" "}
            {new Date(pending.expiresAt).toLocaleTimeString()}.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="button" disabled={running} onClick={() => call({ ...pending.args, confirmation_token: pending.token })}>
              Approve and run
            </button>
            <button type="button" className="button quiet" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}

      {result && (
        <div className={`result${result.result.isError ? " is-error" : ""}`} aria-live="polite">
          <div className="result-head">
            <span>{result.result.isError ? "The tool reported a problem" : "Result"}</span>
            <span>{(result.ms / 1000).toFixed(1)} s</span>
          </div>
          <pre className="block">{resultText(result.result)}</pre>
        </div>
      )}
    </form>
  );
}
