import "server-only";
import { createHmac } from "node:crypto";
import { getVercelOidcToken } from "@vercel/oidc";
import { capabilityTokenEnv, type CapabilityManifest } from "./manifest";
import { createHttpConnector } from "./gateway/connector";
import { Gateway } from "./gateway/gateway";
import { RateLimiter } from "./gateway/rate-limit";
import { parseTokenList } from "./gateway/tokens";
import { generatedCapabilities } from "@/registry/generated";
import { loadRegistry } from "./registry";

const registry = loadRegistry(generatedCapabilities);
const rateLimiter = new RateLimiter();

export function hubApiTokens(): string[] {
  return parseTokenList(process.env.HUB_API_TOKENS);
}

let gateway: Gateway | undefined;

/**
 * The gateway for this server instance, built once from the registry and
 * server-only environment variables so its tool-list cache survives between
 * requests on a warm instance.
 */
export function hubGateway(): Gateway {
  gateway ??= createHubGateway();
  return gateway;
}

/**
 * HUB_ENDPOINT_OVERRIDES="web-research=http://localhost:3001,trip-planner=https://preview.example.com"
 * points capabilities at local or preview deployments, for development and testing.
 */
export function applyEndpointOverrides(capabilities: CapabilityManifest[], value: string | undefined): CapabilityManifest[] {
  const overrides = new Map(
    parseTokenList(value).map((pair) => {
      const [id, ...url] = pair.split("=");
      return [id.trim(), url.join("=").trim()] as const;
    }),
  );
  return capabilities.map((capability) => {
    const url = overrides.get(capability.id);
    return url ? { ...capability, endpoints: { ...capability.endpoints, production: new URL(url).toString() } } : capability;
  });
}

/**
 * The token the hub presents to a capability: a configured shared token if
 * there is one, otherwise (on Vercel) the hub's own OIDC token, which
 * capabilities trust through CAPABILITY_TRUSTED_CALLERS without a shared secret.
 */
export async function capabilityToken(capability: CapabilityManifest): Promise<string | undefined> {
  const shared = process.env[capabilityTokenEnv(capability.id)]?.trim();
  if (shared) return shared;
  if (!process.env.VERCEL) return undefined;
  try {
    return await getVercelOidcToken();
  } catch {
    return undefined;
  }
}

/**
 * Key for confirmation tokens: HUB_CONFIRMATION_SECRET if set (32+ characters),
 * otherwise derived from the first hub API token so no extra secret is needed.
 */
export function confirmationSecret(env: Record<string, string | undefined> = process.env): string | undefined {
  const explicit = env.HUB_CONFIRMATION_SECRET?.trim();
  if (explicit && explicit.length >= 32) return explicit;
  const [first] = parseTokenList(env.HUB_API_TOKENS);
  return first ? createHmac("sha256", first).update("agent-hub/confirmation/v1").digest("base64url") : undefined;
}

function createHubGateway(): Gateway {
  return new Gateway({
    capabilities: applyEndpointOverrides(registry, process.env.HUB_ENDPOINT_OVERRIDES),
    connector: createHttpConnector(capabilityToken),
    confirmationSecret: confirmationSecret(),
    disabled: new Set(parseTokenList(process.env.HUB_DISABLED_CAPABILITIES)),
    rateLimiter,
  });
}

export function hubRegistry() {
  return registry;
}
