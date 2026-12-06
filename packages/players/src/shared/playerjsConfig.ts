import { convertSubtitleLnsToPlayerJs, unescapeString } from '@langai/subtitle-kit';
import { extractSubtitleStringFromObject } from '../probes/networkInterceptor';

export interface PlayerJsWindowGlobals extends Window {
  Playerjs?: unknown;
  CDNPlayerInfo?: Record<string, unknown>;
  playerjsSubtitle?: string;
}

/**
 * Extracts PlayerJS subtitle config strings (`subtitle` and `subtitle_lns`) from a single
 * inline `<script>` body.
 */
export function extractPlayerJsSubtitleFromScriptText(content: string): string {
  if (
    !content ||
    (!content.includes('subtitle') &&
      !content.includes('initCDN') &&
      !content.includes('Playerjs'))
  ) {
    return '';
  }

  const parts: string[] = [];
  const subMatch = content.match(/(?:["']subtitle["']|\bsubtitle)\s*:\s*["']([^"']+)["']/);
  if (subMatch?.[1]) {
    parts.push(unescapeString(subMatch[1]));
  }

  const lnsMatch = content.match(/(?:["']subtitle_lns["']|\bsubtitle_lns)\s*:\s*(\{[^}]+\})/);
  if (lnsMatch?.[1]) {
    try {
      const parsed = JSON.parse(unescapeString(lnsMatch[1])) as Record<string, string>;
      const converted = convertSubtitleLnsToPlayerJs(parsed);
      if (converted) {
        parts.push(converted);
      }
    } catch {
      // Ignore malformed inline subtitle_lns JSON
    }
  }

  return parts.filter(Boolean).join(',');
}

/**
 * Collects a PlayerJS subtitle string from global window objects (`CDNPlayerInfo`,
 * `playerjsSubtitle`) and inline `<script>` elements.
 */
export function collectPlayerJsManifestFromPage(doc: Document, win: Window): string {
  const pjsWin = win as PlayerJsWindowGlobals;
  const candidates: string[] = [];

  if (pjsWin.CDNPlayerInfo && typeof pjsWin.CDNPlayerInfo === 'object') {
    const extracted = extractSubtitleStringFromObject(pjsWin.CDNPlayerInfo);
    if (extracted) candidates.push(extracted);
  }

  if (typeof pjsWin.playerjsSubtitle === 'string' && pjsWin.playerjsSubtitle.trim()) {
    candidates.push(unescapeString(pjsWin.playerjsSubtitle.trim()));
  }

  const scripts = Array.from(doc.querySelectorAll<HTMLScriptElement>('script:not([src])'));
  for (const script of scripts) {
    const extracted = extractPlayerJsSubtitleFromScriptText(script.textContent || '');
    if (extracted) candidates.push(extracted);
  }

  return candidates.filter(Boolean).join(',');
}
