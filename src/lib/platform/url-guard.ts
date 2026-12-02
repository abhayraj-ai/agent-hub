import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { Agent } from "undici";

/**
 * Outbound calls to user-supplied endpoints go through this guard: https only,
 * no credentials in the URL, and no private, loopback, link-local or metadata
 * addresses, checked again at connect time so DNS rebinding cannot slip past.
 */
export class UnsafeUrlError extends Error {}

function ipv4Private(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return ipv4Private(ip);
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower.startsWith("::ffff:")) return ipv4Private(lower.slice(7));
    return (
      lower === "::" ||
      lower === "::1" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb") ||
      lower.startsWith("ff")
    );
  }
  return true;
}

export function checkUrlShape(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new UnsafeUrlError("Enter a full URL that starts with https://.");
  }
  if (url.protocol !== "https:") throw new UnsafeUrlError("The URL must use https.");
  if (url.username || url.password) throw new UnsafeUrlError("Put credentials in the auth header, not in the URL.");
  if (url.port && url.port !== "443") throw new UnsafeUrlError("Only the standard https port (443) is allowed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateAddress(host)) throw new UnsafeUrlError("Private and local addresses are not allowed.");
  if (/(^|\.)(localhost|local|internal|localdomain)$/i.test(host)) throw new UnsafeUrlError("Local hostnames are not allowed.");
  return url;
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

function guardedLookup(hostname: string, options: object, callback: LookupCallback) {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some((entry) => isPrivateAddress(entry.address))) {
      return callback(Object.assign(new Error(`${hostname} resolves to a private address`), { code: "EBLOCKED" }), "", 0);
    }
    const wantAll = (options as { all?: boolean }).all;
    if (wantAll) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

let agent: Agent | undefined;

/** An undici dispatcher whose DNS lookups refuse private addresses. */
export function guardedDispatcher(): Agent {
  agent ??= new Agent({
    connect: { lookup: guardedLookup as never, timeout: 10_000 },
    headersTimeout: 60_000,
    bodyTimeout: 60_000,
  });
  return agent;
}

const MAX_BODY = 2_000_000;

/** fetch for user-supplied URLs: guarded DNS, no redirects to other hosts, capped body. */
export async function guardedFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = checkUrlShape(String(input));
  const response = await fetch(url, {
    ...init,
    redirect: "manual",
    // undici-specific option; Node's fetch honours it.
    ...({ dispatcher: guardedDispatcher() } as object),
  });
  if (response.status >= 300 && response.status < 400) {
    throw new UnsafeUrlError("The endpoint redirected. Use the final URL instead.");
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) throw new UnsafeUrlError("The endpoint returned too much data.");
  return response;
}

export async function readCapped(response: Response, max = MAX_BODY): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new UnsafeUrlError("The endpoint returned too much data.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
