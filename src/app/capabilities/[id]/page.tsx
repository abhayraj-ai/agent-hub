import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/Markdown";
import type { ObjectSchema } from "@/components/SchemaForm";
import { StatusLight } from "@/components/StatusLight";
import { ToolRunner } from "@/components/ToolRunner";
import { hubRegistry } from "@/lib/hub";
import { loadCatalog, loadSkill } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const dynamic = "force-dynamic";

const EFFECTS: Record<string, string> = {
  none: "No side effects",
  reads_external: "Reads the web or an API",
  writes_data: "Writes data",
  contacts_people: "Contacts people",
  spends_money: "Spends money",
};

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const capability = hubRegistry().find((entry) => entry.id === id);
  return { title: capability?.name ?? "Agent" };
}

/** Strips the YAML front matter from a SKILL.md before rendering it. */
function skillBody(markdown: string): string {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, "");
}

export default async function CapabilityPage({ params }: Params) {
  const { id } = await params;
  const [catalog, owner] = await Promise.all([loadCatalog(), isOwner()]);
  const capability = catalog.find((entry) => entry.id === id);
  if (!capability) notFound();
  const skills = await Promise.all(capability.skills.map(async (name) => ({ name, text: await loadSkill(capability.id, name) })));

  return (
    <>
      <p className="crumbs">
        <Link href="/">Capabilities</Link> / {capability.name}
      </p>
      <div className="cap-head">
        <h1>{capability.name}</h1>
        <StatusLight online={capability.online} />
      </div>
      <p className="muted" style={{ maxWidth: "70ch" }}>
        {capability.description}
      </p>
      <p className="muted" style={{ fontSize: 14 }}>
        v{capability.version}, {capability.status}. Source:{" "}
        <a href={`https://github.com/${capability.repository}`}>{capability.repository}</a>
      </p>

      <div className="cap-layout">
        <section aria-labelledby="tools-heading">
          <h2 id="tools-heading" className="sr-only">
            Tools
          </h2>
          {capability.tools.map((tool, index) => (
            <details className="tool" key={tool.name} id={tool.shortName} open={index === 0}>
              <summary>
                <span className="tool-name">{tool.shortName}</span>
                <span>{tool.description}</span>
                <span className="tool-effects">
                  {EFFECTS[tool.sideEffects]}
                  {tool.requiresConfirmation ? ", asks for approval first" : ""}
                  {`, up to ${Math.round(tool.timeoutMs / 1000)} s`}
                </span>
              </summary>
              <div className="tool-body">
                <ToolRunner
                  tool={tool.name}
                  schema={tool.inputSchema as ObjectSchema | null}
                  owner={owner}
                  slowHint={tool.timeoutMs > 20_000}
                />
              </div>
            </details>
          ))}
        </section>

        <aside aria-labelledby="skill-heading" className="panel skill">
          <h2 id="skill-heading" style={{ fontSize: 16, marginBottom: 6 }}>
            How agents use it
          </h2>
          <p className="muted" style={{ fontSize: 14 }}>
            The skill this agent publishes for the orchestrator.
          </p>
          {skills.map((skill) =>
            skill.text ? (
              <Markdown key={skill.name} className="md skill">
                {skillBody(skill.text)}
              </Markdown>
            ) : (
              <p key={skill.name} className="muted">
                The <code>{skill.name}</code> skill can&apos;t be read while the agent is offline.
              </p>
            ),
          )}
        </aside>
      </div>
    </>
  );
}
