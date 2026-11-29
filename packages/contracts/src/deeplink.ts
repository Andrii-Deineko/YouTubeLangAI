import type { MediaIdentity } from './plugins';

export const LANGAI_DEEP_LINK_PARAM = 'langai_t' as const;

/**
 * Appends `#langai_t=<sec>` to an http(s) URL, replacing any existing `langai_t` hash marker.
 */
export function appendDeepLinkTimestamp(rawUrl: string, timestampSec: number): string {
  const sec = Math.max(0, Math.floor(timestampSec));
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return rawUrl;
    }
    parsed.hash = `${LANGAI_DEEP_LINK_PARAM}=${sec}`;
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Builds a watch URL pointing to `timestampSec`:
 * uses `identity.buildTimestampUrl` when provided by the ServicePlugin,
 * otherwise appends `#langai_t=<sec>` to `identity.canonicalUrl`.
 */
export function buildTimestampDeepLinkUrl(
  identity: Pick<MediaIdentity, 'canonicalUrl' | 'buildTimestampUrl'>,
  timestampSec: number
): string {
  const sec = Math.max(0, Math.floor(timestampSec));
  if (typeof identity.buildTimestampUrl === 'function') {
    try {
      const built = identity.buildTimestampUrl(sec);
      if (built && built.trim()) {
        return built.trim();
      }
    } catch {
      // Fallback to hash deep link
    }
  }
  return appendDeepLinkTimestamp(identity.canonicalUrl, sec);
}

/**
 * Extracts a non-negative integer timestamp from a full URL or hash string containing `langai_t=<sec>`.
 */
export function extractDeepLinkTimestamp(rawUrlOrHash: string): number | null {
  if (!rawUrlOrHash || !rawUrlOrHash.trim()) return null;
  let hashPart = rawUrlOrHash.trim();
  if (hashPart.includes('://')) {
    try {
      hashPart = new URL(hashPart).hash;
    } catch {
      const hashIdx = hashPart.indexOf('#');
      hashPart = hashIdx >= 0 ? hashPart.slice(hashIdx) : '';
    }
  }
  if (!hashPart) return null;
  const stripped = hashPart.startsWith('#') ? hashPart.slice(1) : hashPart;
  const match = stripped.match(
    new RegExp(`(?:^|&)${LANGAI_DEEP_LINK_PARAM}=(\\d+)(?:&|$)`, 'i')
  );
  if (!match?.[1]) return null;
  const sec = Number.parseInt(match[1], 10);
  if (!Number.isFinite(sec) || sec < 0) return null;
  return sec;
}

/**
 * Strips the hash fragment from an http(s) URL for deduplication keys.
 */
export function stripUrlHash(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    const idx = rawUrl.indexOf('#');
    return idx >= 0 ? rawUrl.slice(0, idx) : rawUrl;
  }
}
