const MAX_DOMAIN_CACHE_ENTRIES = 2000;
const validDomainRuleCache = new Map<string, string | null>();
const hostnameCache = new Map<string, string | null>();

export const FREE_TEXT_URL_EXTRACT_RE =
  /https?:\/\/[^\s"'<>“”‘’，。；！？、：（）【】「」『』《》«»〔〕]+/gi;

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DOMAIN_TLD_RE = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;
const DOUBLE_TRAILING_DOT_RE = /[.。\uFF0E\uFF61]{2}$/;
const EXPLICIT_NON_HTTP_SCHEME_RE =
  /^(?:mailto|javascript|data|vbscript|file|blob|ftp|ftps|tel|about|ws|wss|chrome|edge|moz-extension|view-source|intent|sms|urn|magnet|geo|sip|sips|xmpp|irc|ircs|ssh|git|svn|news|nntp):/i;

export const SCHEMELESS_HOST_PORT_RE =
  /^[^/?#\\:@.]+\.[^/?#\\:@]+:\d+(?:[/?#\\]|$)/;
export const SCHEMELESS_USERINFO_HOST_RE =
  /^[^/?#\\@:]+:[^/?#\\@]*@[^/?#\\:@.]+\.[^/?#\\:@]+(?:[:/?#\\]|$)/;

export function hasNonAscii(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 0x7f) return true;
  }
  return false;
}

/**
 * Normalizes a user-supplied domain rule (strips scheme, auth, port, path, query, fragment, leading `*./www.`, trailing dots, and converts IDN to ASCII punycode).
 */
export function normalizeDomainRule(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (!s) return '';
  if (EXPLICIT_NON_HTTP_SCHEME_RE.test(s)) {
    return '';
  }
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/\//, '');
  const cut = s.search(/[/?#\\]/);
  if (cut !== -1) s = s.slice(0, cut);
  const atIdx = s.lastIndexOf('@');
  if (atIdx !== -1) s = s.slice(atIdx + 1);
  if (!s.startsWith('[')) {
    const colonIdx = s.indexOf(':');
    if (colonIdx !== -1) s = s.slice(0, colonIdx);
  }
  s = s.replace(/^(?:\*\.)+/, '').replace(/^\.+/, '');
  if (DOUBLE_TRAILING_DOT_RE.test(s)) {
    return s;
  }
  if (hasNonAscii(s)) {
    try {
      const parsed = new URL(`https://${s}`);
      if (
        parsed.pathname !== '/' ||
        parsed.search ||
        parsed.hash ||
        parsed.port ||
        parsed.username ||
        parsed.password
      ) {
        return s;
      }
      s = parsed.hostname.toLowerCase();
    } catch {
      return s;
    }
  }
  s = s.replace(/\.$/, '');
  if (s.endsWith('.')) {
    return s;
  }
  if (s.startsWith('www.') && s.indexOf('.', 4) > 4) {
    s = s.slice(4);
  }
  return s;
}

/**
 * Validates a normalized hostname rule (requires >= 2 DNS labels, valid ASCII/punycode TLD, rejects IPs/localhost/wildcards).
 */
export function isValidDomainRule(domain: string): boolean {
  if (!domain || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) return false;
  }
  return DOMAIN_TLD_RE.test(labels[labels.length - 1]!);
}

export function getValidNormalizedDomain(rawDomain: string): string | null {
  if (validDomainRuleCache.has(rawDomain)) {
    return validDomainRuleCache.get(rawDomain) ?? null;
  }
  const normalized = normalizeDomainRule(rawDomain);
  const valid = isValidDomainRule(normalized) ? normalized : null;
  if (validDomainRuleCache.size >= MAX_DOMAIN_CACHE_ENTRIES) {
    const oldestKey = validDomainRuleCache.keys().next().value;
    if (oldestKey !== undefined) {
      validDomainRuleCache.delete(oldestKey);
    }
  }
  validDomainRuleCache.set(rawDomain, valid);
  return valid;
}

/**
 * Extracts lowercase hostname (without trailing dot) from an http(s) or scheme-less URL.
 * Rejects non-http(s) schemes (javascript:, mailto:, data:, etc.) and malformed double trailing dots.
 */
export function extractHostnameFromUrl(rawUrl: string): string | null {
  if (hostnameCache.has(rawUrl)) {
    return hostnameCache.get(rawUrl) ?? null;
  }
  const trimmed = rawUrl.trim();
  let result: string | null = null;
  if (trimmed && !/\s/.test(trimmed)) {
    let candidate: string | null = null;
    if (/^https?:\/\//i.test(trimmed)) {
      candidate = trimmed;
    } else if (/^\/\//.test(trimmed)) {
      candidate = `https:${trimmed}`;
    } else if (
      /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ||
      EXPLICIT_NON_HTTP_SCHEME_RE.test(trimmed)
    ) {
      candidate = null;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      if (
        SCHEMELESS_HOST_PORT_RE.test(trimmed) ||
        SCHEMELESS_USERINFO_HOST_RE.test(trimmed)
      ) {
        candidate = `https://${trimmed}`;
      }
    } else if (trimmed.includes('.')) {
      candidate = `https://${trimmed}`;
    }
    if (candidate) {
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
          result = host && !host.endsWith('.') ? host : null;
        }
      } catch {
        result = null;
      }
    }
  }
  if (hostnameCache.size >= MAX_DOMAIN_CACHE_ENTRIES) {
    const oldestKey = hostnameCache.keys().next().value;
    if (oldestKey !== undefined) {
      hostnameCache.delete(oldestKey);
    }
  }
  hostnameCache.set(rawUrl, result);
  return result;
}

/**
 * Matches a hostname strictly against an exact root domain or its subdomains (never arbitrary substring matches).
 */
export function matchesDomainRule(host: string, ruleDomain: string): boolean {
  if (!host || /[/?#\\@:\s]/.test(host) || DOUBLE_TRAILING_DOT_RE.test(host)) {
    return false;
  }
  let h = host.toLowerCase();
  if (hasNonAscii(h)) {
    try {
      const parsed = new URL(`https://${h}`);
      if (
        parsed.pathname !== '/' ||
        parsed.search ||
        parsed.hash ||
        parsed.port ||
        parsed.username ||
        parsed.password
      ) {
        return false;
      }
      h = parsed.hostname.toLowerCase();
    } catch {
      return false;
    }
  }
  h = h.replace(/\.$/, '');
  const d = getValidNormalizedDomain(ruleDomain);
  if (!h || h.startsWith('.') || h.endsWith('.') || h.includes('..') || !d) {
    return false;
  }
  return h === d || h.endsWith(`.${d}`);
}

function isTrailingAsciiUrlPunct(code: number): boolean {
  return (
    code === 46 || // .
    code === 44 || // ,
    code === 59 || // ;
    code === 58 || // :
    code === 33 || // !
    code === 63 || // ?
    code === 41 || // )
    code === 93 // ]
  );
}

export function extractFreeTextUrls(raw: string): string[] {
  if (!raw || !raw.includes('://')) return [];
  const matches = raw.match(FREE_TEXT_URL_EXTRACT_RE);
  if (!matches) return [];
  const out: string[] = [];
  for (let i = 0; i < matches.length; i++) {
    const rawMatch = matches[i]!;
    let end = rawMatch.length;
    while (end > 0 && isTrailingAsciiUrlPunct(rawMatch.charCodeAt(end - 1))) {
      end--;
    }
    if (end > 8) {
      out.push(end === rawMatch.length ? rawMatch : rawMatch.slice(0, end));
    }
  }
  return out;
}

export function extractCandidateHosts(
  urlList: string[],
  bioUrlList: string[]
): Array<{ host: string; scope: 'url' | 'bio' }> {
  if (urlList.length === 0 && bioUrlList.length === 0) return [];
  const hosts: Array<{ host: string; scope: 'url' | 'bio' }> = [];
  const seen = new Set<string>();
  for (let i = 0; i < urlList.length; i++) {
    const host = extractHostnameFromUrl(urlList[i]!);
    if (host && !seen.has(`u:${host}`)) {
      seen.add(`u:${host}`);
      hosts.push({ host, scope: 'url' });
    }
  }
  for (let i = 0; i < bioUrlList.length; i++) {
    const host = extractHostnameFromUrl(bioUrlList[i]!);
    if (host && !seen.has(`b:${host}`)) {
      seen.add(`b:${host}`);
      hosts.push({ host, scope: 'bio' });
    }
  }
  return hosts;
}
