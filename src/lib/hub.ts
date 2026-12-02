import "server-only";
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

function createHubGateway(): Gateway {
  const confirmationSecret = process.env.HUB_CONFIRMATION_SECRET;
  return new Gateway({
    capabilities: applyEndpointOverrides(registry, process.env.HUB_ENDPOINT_OVERRIDES),
    connector: createHttpConnector((capability) => process.env[capabilityTokenEnv(capability.id)]?.trim() || undefined),
    confirmationSecret: confirmationSecret && confirmationSecret.length >= 32 ? confirmationSecret : undefined,
    disabled: new Set(parseTokenList(process.env.HUB_DISABLED_CAPABILITIES)),
    rateLimiter,
  });
}

export function hubRegistry() {
  return registry;
}
