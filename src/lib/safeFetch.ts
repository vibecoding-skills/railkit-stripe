import { lookup } from "dns/promises";
import net from "net";

/**
 * Fetch a user-supplied URL without letting it reach internal services (SSRF):
 * only http(s) on default ports, the host must resolve to public IPs, and every
 * redirect hop is re-checked. Used for website lookups and installation checks.
 */
export class BlockedUrlError extends Error {
  constructor(message = "That address can't be reached from Tokentill. Use your public website URL.") {
    super(message);
  }
}

function isPrivateIPv4(ip: string): boolean {
  const [a, b, c] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) || // IETF + TEST-NET-1 only
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast, reserved, broadcast
  );
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) {
    const mapped = v6.slice(7);
    return net.isIPv4(mapped) ? isPrivateIPv4(mapped) : true;
  }
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") || // unique local
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") || // link-local
    v6.startsWith("ff") // multicast
  );
}

export async function assertPublicUrl(raw: string | URL): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError("That doesn't look like a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new BlockedUrlError();
  if (url.port && url.port !== "80" && url.port !== "443") throw new BlockedUrlError();
  if (url.username || url.password) throw new BlockedUrlError();

  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new BlockedUrlError();
    return url;
  }
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") {
    throw new BlockedUrlError();
  }
  let addrs: { address: string }[];
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    throw new BlockedUrlError("We couldn't find that domain.");
  }
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw new BlockedUrlError();
  return url;
}

export async function safeFetch(
  raw: string,
  init: Omit<RequestInit, "redirect"> = {},
  maxRedirects = 4
): Promise<Response> {
  let current = await assertPublicUrl(raw);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(current, { ...init, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      current = await assertPublicUrl(new URL(location, current));
      continue;
    }
    return res;
  }
  throw new BlockedUrlError("Too many redirects.");
}
