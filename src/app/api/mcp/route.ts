import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearerMatches } from "@/lib/gateway/tokens";
import { createHubMcpServer } from "@/lib/gateway/mcp-server";
import { hubApiTokens, hubGateway } from "@/lib/hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function jsonError(status: number, message: string, headers: Record<string, string> = {}) {
  return Response.json({ jsonrpc: "2.0", error: { code: -32001, message }, id: null }, { status, headers });
}

export async function POST(request: Request): Promise<Response> {
  const tokens = hubApiTokens();
  if (tokens.length === 0) return jsonError(503, "The hub is not configured: HUB_API_TOKENS is empty.");
  if (!bearerMatches(request.headers.get("authorization"), tokens)) {
    return jsonError(401, "Missing or invalid bearer token.", { "WWW-Authenticate": 'Bearer realm="agent-hub"' });
  }

  const server = createHubMcpServer(hubGateway());
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    void server.close();
  }
}

/** Stateless server: no standalone SSE stream and no sessions to delete. */
export function GET(): Response {
  return jsonError(405, "Method not allowed: this server is stateless and only accepts POST.", { Allow: "POST" });
}

export const DELETE = GET;
