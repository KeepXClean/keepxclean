const textEncoder = new TextEncoder();

function parseIpv4Octets(input: string): [number, number, number, number] | null {
  const parts = input.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) return null;
    octets.push(value);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function expandIpv6Groups(input: string): number[] | null {
  const zoneIdx = input.indexOf('%');
  const clean = zoneIdx >= 0 ? input.slice(0, zoneIdx) : input;
  if (!clean.includes(':')) return null;

  const doubleColonParts = clean.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (segment: string, allowTrailingIpv4: boolean): number[] | null => {
    if (segment === '') return [];
    const tokens = segment.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (allowTrailingIpv4 && i === tokens.length - 1 && token.includes('.')) {
        const v4 = parseIpv4Octets(token);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
        continue;
      }
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      out.push(Number.parseInt(token, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSegment(doubleColonParts[0]!, true);
    return groups && groups.length === 8 ? groups : null;
  }

  const head = parseSegment(doubleColonParts[0]!, false);
  const tail = parseSegment(doubleColonParts[1]!, true);
  if (!head || !tail) return null;
  const missing = 8 - (head.length + tail.length);
  if (missing < 1) return null;
  return [...head, ...new Array<number>(missing).fill(0), ...tail];
}

/**
 * Normalizes a client IP into a canonical anti-Sybil network bucket:
 * - IPv4 (including IPv4-mapped IPv6 `::ffff:a.b.c.d`): exact canonical IPv4 (`v4:a.b.c.d`)
 * - IPv6: `/48` prefix (`v6:xxxx:xxxx:xxxx::/48`) to prevent trivial host-bit rotation
 * - Non-IP / local fallback: `raw:<lowercased>`
 */
export function normalizeIpToNetworkBucket(rawIp: string): string {
  let trimmed = rawIp.trim().toLowerCase();
  if (!trimmed) return 'raw:local';

  // Strip optional RFC 3986 brackets around IPv6 (with optional :port)
  if (trimmed.startsWith('[')) {
    const closing = trimmed.indexOf(']');
    if (closing > 1) {
      trimmed = trimmed.slice(1, closing);
    }
  } else {
    // Strip optional IPv4 :port when exactly one colon is present
    const firstColon = trimmed.indexOf(':');
    if (firstColon > 0 && trimmed.indexOf(':', firstColon + 1) === -1) {
      const maybeHost = trimmed.slice(0, firstColon);
      const maybePort = trimmed.slice(firstColon + 1);
      if (/^\d{1,5}$/.test(maybePort) && parseIpv4Octets(maybeHost)) {
        trimmed = maybeHost;
      }
    }
  }

  const ipv4 = parseIpv4Octets(trimmed);
  if (ipv4) {
    return `v4:${ipv4[0]}.${ipv4[1]}.${ipv4[2]}.${ipv4[3]}`;
  }

  const ipv6 = expandIpv6Groups(trimmed);
  if (ipv6) {
    // Canonicalize IPv4-mapped IPv6 (::ffff:0:0/96) to IPv4 so attackers cannot
    // submit a duplicate vote by switching between v4 and v4-mapped v6 notation.
    if (
      ipv6[0] === 0 &&
      ipv6[1] === 0 &&
      ipv6[2] === 0 &&
      ipv6[3] === 0 &&
      ipv6[4] === 0 &&
      ipv6[5] === 0xffff
    ) {
      const a = (ipv6[6]! >>> 8) & 0xff;
      const b = ipv6[6]! & 0xff;
      const c = (ipv6[7]! >>> 8) & 0xff;
      const d = ipv6[7]! & 0xff;
      return `v4:${a}.${b}.${c}.${d}`;
    }
    const g0 = ipv6[0]!.toString(16).padStart(4, '0');
    const g1 = ipv6[1]!.toString(16).padStart(4, '0');
    const g2 = ipv6[2]!.toString(16).padStart(4, '0');
    return `v6:${g0}:${g1}:${g2}::/48`;
  }

  return `raw:${trimmed.slice(0, 64)}`;
}

/**
 * Computes a non-reversible, salted 128-bit SHA-256 hex digest of the normalized
 * network bucket so raw client IP addresses are never stored in D1.
 */
export async function computeReporterNetHash(
  rawIp: string,
  salt: string
): Promise<string> {
  const bucket = normalizeIpToNetworkBucket(rawIp);
  const data = textEncoder.encode(`kxc-net-v1:${salt}:${bucket}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Extracts Cloudflare's edge-verified Autonomous System Number (`request.cf.asn`).
 * Never trusts client-supplied HTTP headers.
 */
export function extractTrustedAsn(request: Request): number | null {
  const cf = (request as Request & { cf?: { asn?: unknown } }).cf;
  const rawAsn = cf?.asn;
  if (
    typeof rawAsn === 'number' &&
    Number.isInteger(rawAsn) &&
    rawAsn > 0 &&
    rawAsn <= 4_294_967_295
  ) {
    return rawAsn;
  }
  return null;
}
