import { parseManifest, type CapabilityManifest } from "./manifest";

/** Capability ids the hub keeps for itself. */
export const RESERVED_IDS = new Set(["hub", "agent-hub"]);

/** Validates registry entries; throws on the first problem so a bad registry fails the build. */
export function loadRegistry(entries: unknown[]): CapabilityManifest[] {
  const seen = new Set<string>();
  return entries.map((entry, index) => {
    const manifest = parseManifest(entry);
    if (RESERVED_IDS.has(manifest.id)) throw new Error(`registry entry ${index}: id "${manifest.id}" is reserved`);
    const namespace = manifest.id.replace(/-/g, "_");
    if (seen.has(namespace)) throw new Error(`registry entry ${index}: duplicate capability "${manifest.id}"`);
    seen.add(namespace);
    return manifest;
  });
}
