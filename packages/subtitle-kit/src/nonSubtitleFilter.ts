const SPRITE_COORDS_REGEX = /#xywh=\d+,\d+,\d+,\d+/i;
const IMAGE_ASSET_REGEX = /\.(jpe?g|png|webp|avif|gif)(#xywh=.*|\?.*)?$/i;
const NON_SUBTITLE_TRACK_LABEL_REGEX = /(?:thumbnail|thumb|sprite|storyboard|trickplay|preview)/i;
const NON_SUBTITLE_URL_WORD_REGEX = /(?:thumbnail|thumb|sprite|storyboard|trickplay)/i;
const NON_SUBTITLE_URL_SEGMENT_REGEX =
  /(?:^|[/._\-?&=#])(?:tiles?|bif)(?:$|[/._\-?&=#\d])/i;

export interface TrackFilterMeta {
  kind?: string | null;
  label?: string | null;
  id?: string | null;
}

export interface TrackFilterOptions {
  /**
   * When true, tracks with an empty/omitted `kind` are permitted (e.g. `<track>` elements
   * where HTML defaults omitted `kind` to `subtitles`, or player caption lists without `kind`).
   * Keep false (default) for live `video.textTracks`, which must explicitly be `subtitles` or `captions`.
   */
  allowEmptyKind?: boolean;
  /**
   * When true, `kind === 'text'` is also accepted (used by some JW Player playlists).
   */
  allowTextKind?: boolean;
}

/**
 * Returns true if a single cue text represents a preview/thumbnail sprite coordinate
 * (`#xywh=x,y,w,h`) or consists solely of an image filename/URL (`.jpg`, `.png`, `.webp`, `.avif`, `.gif`).
 */
export function isNonSubtitleCueText(rawText: string): boolean {
  if (!rawText) return false;
  const trimmed = rawText.trim();
  if (!trimmed) return false;

  if (SPRITE_COORDS_REGEX.test(trimmed)) {
    return true;
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return false;

  return lines.every((line) => !/\s/.test(line) && IMAGE_ASSET_REGEX.test(line));
}

/**
 * Returns true if any cue in a cue array matches a preview sprite or image asset cue.
 */
export function hasNonSubtitleCue(
  cues: ReadonlyArray<{ text?: string | null }>
): boolean {
  for (const cue of cues) {
    if (typeof cue?.text === 'string' && isNonSubtitleCueText(cue.text)) {
      return true;
    }
  }
  return false;
}

/**
 * Inspects raw WebVTT/SRT text and returns true if its cue payloads represent
 * thumbnail/sprite coordinates or image filenames rather than real subtitles.
 */
export function isNonSubtitleVttContent(rawText: string): boolean {
  if (!rawText) return false;
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    if (/^(?:NOTE|STYLE|REGION)\b/.test(line)) {
      i++;
      while (i < lines.length && lines[i].trim() !== '') {
        i++;
      }
      i++;
      continue;
    }

    if (line.includes('-->')) {
      i++;
      const payloadLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        if (lines[i].includes('-->')) {
          i--;
          break;
        }
        payloadLines.push(lines[i]);
        i++;
      }
      if (payloadLines.length > 0 && isNonSubtitleCueText(payloadLines.join('\n'))) {
        return true;
      }
    }

    i++;
  }

  return false;
}

/**
 * Returns true if a URL or path matches preview-sprite / thumbnail / trickplay / BIF patterns.
 */
export function isNonSubtitleUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  let inspectTarget = trimmed;
  try {
    const parsed = new URL(trimmed, 'https://example.invalid/');
    inspectTarget = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    // Keep raw string fallback
  }

  return (
    SPRITE_COORDS_REGEX.test(inspectTarget) ||
    NON_SUBTITLE_URL_WORD_REGEX.test(inspectTarget) ||
    NON_SUBTITLE_URL_SEGMENT_REGEX.test(inspectTarget)
  );
}

/**
 * Returns true if a track's `kind`, `label`, and `id` represent a valid subtitle/caption track
 * rather than `metadata`, `chapters`, `descriptions`, or preview/thumbnail tracks.
 */
export function isAllowedSubtitleTrackMeta(
  meta: TrackFilterMeta,
  options?: TrackFilterOptions
): boolean {
  const kind = (meta.kind ?? '').trim().toLowerCase();
  const kindAllowed =
    kind === 'subtitles' ||
    kind === 'captions' ||
    (Boolean(options?.allowTextKind) && kind === 'text') ||
    (Boolean(options?.allowEmptyKind) && kind === '');

  if (!kindAllowed) {
    return false;
  }

  const label = (meta.label ?? '').trim();
  const id = (meta.id ?? '').trim();
  if (
    (label && NON_SUBTITLE_TRACK_LABEL_REGEX.test(label)) ||
    (id && NON_SUBTITLE_TRACK_LABEL_REGEX.test(id))
  ) {
    return false;
  }

  return true;
}
