/**
 * Tools from every capability share one list, so the gateway prefixes each
 * with its capability: `web-research` + `search_web` -> `web_research__search_web`.
 * Capability ids never contain "__", so the first "__" always splits the name.
 * The result matches ^[a-zA-Z0-9_-]{1,64}$, which every major MCP client accepts.
 */
export const SEPARATOR = "__";

export function namespaceOf(capabilityId: string): string {
  return capabilityId.replace(/-/g, "_");
}

export function qualify(capabilityId: string, tool: string): string {
  return `${namespaceOf(capabilityId)}${SEPARATOR}${tool}`;
}

export function splitQualified(name: string): { namespace: string; tool: string } | null {
  const index = name.indexOf(SEPARATOR);
  if (index <= 0) return null;
  const namespace = name.slice(0, index);
  const tool = name.slice(index + SEPARATOR.length);
  if (!tool) return null;
  return { namespace, tool };
}
