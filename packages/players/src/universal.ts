import {
  POST_MESSAGE_SOURCE_ISOLATED,
  POST_MESSAGE_SOURCE_MAIN,
  type AvailableTrackOption,
  type CapturedTrackPayload,
  type MediaIdentity,
  type PlatformSessionCallbacks,
  type ServicePlugin,
  type SubtitleCue,
  type TrackMetadata
} from '@langai/contracts';
import {
  cleanSubtitleText,
  detectLanguageFromLabel,
  detectLanguageFromLabelAndCues,
  hasNonSubtitleCue,
  isAllowedSubtitleTrackMeta,
  isNonSubtitleCueText,
  isNonSubtitleUrl,
  isSameBaseLang,
  normalizeLanguageCode,
  parseSubtitles,
  tokenizeText
} from '@langai/subtitle-kit';
import {
  matchesLanguagePreference,
  urlsMatchCaptionTrack
} from './probes/networkInterceptor';
import { DEFAULT_PLAYER_PLUGINS, detectActivePlayer } from './resolve';
import { selectHtml5TextTrack } from './shared/dom';

export const UNIVERSAL_SERVICE_ID = 'universal' as const;

interface UniversalSettingsSnapshot {
  nativeLang: string;
  sourceLang: string;
}

const DEFAULT_SNAPSHOT: UniversalSettingsSnapshot = {
  nativeLang: 'uk',
  sourceLang: 'auto'
};

interface ChromeRuntimeLike {
  id?: string;
  lastError?: { message?: string };
  sendMessage?: (
    message: unknown,
    callback: (response: { ok?: boolean; data?: { text?: string }; text?: string } | undefined) => void
  ) => void;
}

interface ChromeStorageLike {
  local?: {
    get?: (keys: string[], cb: (items: Record<string, unknown>) => void) => void;
  };
  onChanged?: {
    addListener?: (
      cb: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void
    ) => void;
    removeListener?: (
      cb: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void
    ) => void;
  };
}

function getChromeLike(): { runtime?: ChromeRuntimeLike; storage?: ChromeStorageLike } | undefined {
  try {
    return (globalThis as { chrome?: { runtime?: ChromeRuntimeLike; storage?: ChromeStorageLike } })
      .chrome;
  } catch {
    return undefined;
  }
}

async function readSettingsSnapshot(): Promise<UniversalSettingsSnapshot> {
  try {
    const localApi = getChromeLike()?.storage?.local;
    if (localApi && typeof localApi.get === 'function') {
      const raw = await new Promise<Record<string, unknown>>((resolve) => {
        try {
          localApi.get?.(['langai_settings'], (items) => resolve(items || {}));
        } catch {
          resolve({});
        }
      });
      const candidate = raw.langai_settings as Record<string, unknown> | undefined;
      if (candidate && typeof candidate === 'object') {
        return {
          nativeLang:
            typeof candidate.nativeLang === 'string' && candidate.nativeLang
              ? candidate.nativeLang
              : 'uk',
          sourceLang:
            typeof candidate.sourceLang === 'string' && candidate.sourceLang
              ? candidate.sourceLang
              : 'auto'
        };
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return { ...DEFAULT_SNAPSHOT };
}

function publishPlayerPrefsToMainWorld(settings: UniversalSettingsSnapshot): void {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.langaiSourceLang = settings.sourceLang || 'auto';
    }
    if (typeof window !== 'undefined' && typeof window.postMessage === 'function') {
      window.postMessage(
        {
          source: POST_MESSAGE_SOURCE_ISOLATED,
          type: 'LANGAI_PLAYER_PREFS',
          payload: {
            sourceLang: settings.sourceLang,
            nativeLang: settings.nativeLang
          }
        },
        '*'
      );
    }
  } catch {
    // Ignore cross-realm publish errors
  }
}

function resolveTrackUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (typeof window === 'undefined') return rawUrl;
  try {
    return new URL(rawUrl, window.location.href).href;
  } catch {
    return rawUrl;
  }
}

async function fetchSubtitleContent(url: string): Promise<string> {
  try {
    const res = await fetch(url);
    if (res.ok) {
      const text = await res.text();
      if (text && text.trim().length > 0) {
        return text;
      }
    }
  } catch {
    // Fall back to Service Worker fetch for CORS-restricted CDN subtitle URLs
  }

  try {
    const runtime = getChromeLike()?.runtime;
    if (runtime?.id && typeof runtime.sendMessage === 'function') {
      return await new Promise<string>((resolve) => {
        try {
          runtime.sendMessage?.(
            {
              type: 'FETCH_SUBTITLE_TEXT',
              payload: { url }
            },
            (response) => {
              const lastErr = getChromeLike()?.runtime?.lastError;
              const resolvedText = response?.data?.text ?? response?.text;
              if (lastErr || !resolvedText) {
                resolve('');
              } else {
                resolve(resolvedText);
              }
            }
          );
        } catch {
          resolve('');
        }
      });
    }
  } catch {
    // Ignore invalidated runtime
  }

  return '';
}

function formatSiteBadge(hostname: string): string {
  const clean = hostname.replace(/^www\./i, '').trim();
  return clean || 'Player';
}

export function resolveUniversalMediaIdentity(url: URL, doc: Document): MediaIdentity | null {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  const cleanHost = url.hostname.toLowerCase();
  if (!cleanHost) return null;

  const heading = doc.querySelector('h1')?.textContent?.trim();
  const rawTitle = heading || doc.title?.trim() || formatSiteBadge(cleanHost);
  const cleanTitle = rawTitle.replace(/\s+/g, ' ').trim() || formatSiteBadge(cleanHost);
  const mediaId = `universal:${cleanHost}${url.pathname}${url.search ? url.search.slice(0, 64) : ''}`;

  return {
    mediaId,
    serviceId: UNIVERSAL_SERVICE_ID,
    badgeLabel: formatSiteBadge(cleanHost),
    title: cleanTitle,
    canonicalUrl: url.href
  };
}

interface ExtractedTextTrackResult {
  cues: SubtitleCue[];
  invalid: boolean;
}

function extractCuesFromTextTrack(track: TextTrack): ExtractedTextTrackResult {
  if (!isAllowedSubtitleTrackMeta({ kind: track.kind, label: track.label, id: track.id })) {
    return { cues: [], invalid: true };
  }
  const rawCues = track.cues;
  if (!rawCues || rawCues.length === 0) return { cues: [], invalid: false };
  const cues: SubtitleCue[] = [];
  for (let i = 0; i < rawCues.length; i++) {
    const cue = rawCues[i] as (TextTrackCue & { text?: string }) | undefined;
    if (!cue || typeof cue.text !== 'string') continue;
    const text = cleanSubtitleText(cue.text);
    if (isNonSubtitleCueText(cue.text) || isNonSubtitleCueText(text)) {
      return { cues: [], invalid: true };
    }
    if (!text) continue;
    const startTime = Number.isFinite(cue.startTime) ? cue.startTime : 0;
    const endTime = Number.isFinite(cue.endTime) ? Math.max(startTime + 0.2, cue.endTime) : startTime + 2;
    cues.push({
      id: `html5-${i}-${Math.round(startTime * 1000)}`,
      startTime,
      endTime,
      text,
      tokens: tokenizeText(text)
    });
  }
  return { cues, invalid: false };
}

export class UniversalSessionController {
  private callbacksRef: PlatformSessionCallbacks | null = null;
  private sessionGeneration = 0;
  private availableTracks: AvailableTrackOption[] = [];
  private selectedTrackUrl: string | null = null;
  private userSelectedTrackUrl: string | null = null;
  private lastLoadedTrackSignature = '';
  private currentVideoKey = '';
  private currentMediaSrc = '';
  private lastSubtitleLoadMs = 0;
  private activeNativeTrackUrl: string | null = null;
  private scannedTrackUrls = new Set<string>();
  private invalidTrackUrls = new Set<string>();
  private hookedVideos = new WeakSet<HTMLVideoElement>();

  private resolveVideoId(): string {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return 'universal:unknown';
    }
    try {
      const identity = resolveUniversalMediaIdentity(new URL(window.location.href), document);
      return identity?.mediaId ?? `universal:${window.location.hostname}${window.location.pathname}`;
    } catch {
      return `universal:${window.location.hostname}${window.location.pathname}`;
    }
  }

  private findActiveVideo(): HTMLVideoElement | null {
    if (typeof document === 'undefined') return null;
    return detectActivePlayer(document)?.video ?? null;
  }

  private buildAvailableTrackOptions(): AvailableTrackOption[] | undefined {
    if (this.availableTracks.length === 0) return undefined;
    return this.availableTracks.map((t) => ({
      label: t.label,
      language: t.language || 'auto',
      url: t.url,
      active: t.url === this.selectedTrackUrl
    }));
  }

  private markTrackInvalid(trackUrl: string): void {
    if (!trackUrl) return;
    this.invalidTrackUrls.add(trackUrl);
    this.availableTracks = this.availableTracks.filter(
      (t) => t.url !== trackUrl && !urlsMatchCaptionTrack(t.url, trackUrl)
    );
    if (this.selectedTrackUrl && urlsMatchCaptionTrack(this.selectedTrackUrl, trackUrl)) {
      this.selectedTrackUrl = null;
    }
    if (this.activeNativeTrackUrl && urlsMatchCaptionTrack(this.activeNativeTrackUrl, trackUrl)) {
      this.activeNativeTrackUrl = null;
    }
  }

  private normalizeIncomingTracks(tracks: readonly AvailableTrackOption[]): AvailableTrackOption[] {
    const seen = new Set<string>();
    const out: AvailableTrackOption[] = [];
    for (const tr of tracks) {
      const resolvedUrl = tr.url.startsWith('texttrack:') ? tr.url : resolveTrackUrl(tr.url);
      if (!resolvedUrl || seen.has(resolvedUrl)) continue;
      if (this.invalidTrackUrls.has(resolvedUrl)) continue;
      if (!resolvedUrl.startsWith('texttrack:') && isNonSubtitleUrl(resolvedUrl)) continue;
      if (!isAllowedSubtitleTrackMeta({ label: tr.label }, { allowEmptyKind: true })) continue;
      seen.add(resolvedUrl);
      out.push({
        label: tr.label || tr.language || 'Subtitles',
        language: tr.language || detectLanguageFromLabel(tr.label || resolvedUrl) || 'auto',
        url: resolvedUrl,
        active: tr.active
      });
    }
    return out;
  }

  private chooseBestTrack(
    tracks: readonly AvailableTrackOption[],
    settings: UniversalSettingsSnapshot
  ): AvailableTrackOption {
    // 1. Explicit manual track choice from LangAI HUD
    if (this.userSelectedTrackUrl) {
      const manual = tracks.find((t) => urlsMatchCaptionTrack(t.url, this.userSelectedTrackUrl));
      if (manual) return manual;
    }

    // 2. Currently active track reported by the video player
    const activeFromPlayer = tracks.find((t) => t.active);
    if (activeFromPlayer) return activeFromPlayer;

    // 3. User's configured source language (e.g. 'en', 'eng', 'English')
    const preferredLang =
      settings.sourceLang && settings.sourceLang !== 'auto'
        ? normalizeLanguageCode(settings.sourceLang)
        : '';
    const nativeLang = normalizeLanguageCode(settings.nativeLang || 'uk');

    if (preferredLang) {
      const exact = tracks.find((t) => matchesLanguagePreference(t, preferredLang));
      if (exact) return exact;
    }

    // 4. Multi-language fallback: prefer English over arbitrary alphabetical tracks (e.g. Arabic)
    if (tracks.length > 1 && nativeLang !== 'en') {
      const english = tracks.find((t) => matchesLanguagePreference(t, 'en'));
      if (english) return english;
    }

    // 5. First foreign track (different from user's native language)
    const foreign = tracks.find(
      (t) => t.language && t.language !== 'auto' && !isSameBaseLang(t.language, nativeLang)
    );
    if (foreign) return foreign;

    return tracks[0];
  }

  private emitCuesToRunner(
    callbacks: PlatformSessionCallbacks,
    cues: SubtitleCue[],
    options: {
      url?: string;
      label: string;
      detectedLang: string;
      source: string;
      resetPrimaryCues?: boolean;
    }
  ): void {
    const videoId = this.resolveVideoId();
    const signature = `${videoId}::${options.url ?? ''}::${cues.length}::${cues[0]?.text ?? ''}::${cues[cues.length - 1]?.text ?? ''}`;
    if (signature === this.lastLoadedTrackSignature && !options.resetPrimaryCues) {
      return;
    }
    this.lastLoadedTrackSignature = signature;

    if (options.url) {
      const matched = this.availableTracks.find((t) => t.url === options.url);
      if (matched) {
        this.selectedTrackUrl = matched.url;
      }
    }
    this.lastSubtitleLoadMs = Date.now();

    const available = this.buildAvailableTrackOptions();
    const meta: TrackMetadata = {
      id: `universal-track-${Date.now()}`,
      videoId,
      lang: options.detectedLang,
      language: options.detectedLang,
      label: options.label,
      source: options.source,
      url: options.url,
      availableTracks: available
    };

    callbacks.onTracksLoaded({
      primaryCues: cues,
      primaryMeta: meta,
      availableTracks: available,
      ...(options.resetPrimaryCues ? { resetPrimaryCues: true } : {})
    });
    callbacks.onLog?.(
      'info',
      `Loaded subtitles (${options.source}): ${options.detectedLang.toUpperCase()} · ${cues.length} cues`
    );
  }

  selectTrack(trackUrl: string): void {
    if (!trackUrl || !this.callbacksRef) return;
    const resolvedTarget = trackUrl.startsWith('texttrack:') ? trackUrl : resolveTrackUrl(trackUrl);
    const target =
      this.availableTracks.find((t) => t.url === resolvedTarget || t.url === trackUrl) ?? null;
    if (!target) {
      if (typeof document !== 'undefined') {
        selectHtml5TextTrack(document.querySelectorAll('video'), trackUrl);
      }
      return;
    }

    this.userSelectedTrackUrl = target.url;
    const callbacks = this.callbacksRef;
    const requestGen = this.sessionGeneration;

    if (target.url.startsWith('texttrack:')) {
      if (typeof document !== 'undefined') {
        const indexStr = target.url.slice('texttrack:'.length);
        const idx = Number.parseInt(indexStr, 10);
        const video = this.findActiveVideo();
        const textTrack = video?.textTracks?.[idx];
        if (
          textTrack &&
          isAllowedSubtitleTrackMeta({
            kind: textTrack.kind,
            label: textTrack.label,
            id: textTrack.id
          })
        ) {
          for (let i = 0; i < (video?.textTracks?.length ?? 0); i++) {
            const tr = video.textTracks[i];
            if (tr && isAllowedSubtitleTrackMeta({ kind: tr.kind, label: tr.label, id: tr.id })) {
              tr.mode = i === idx ? 'hidden' : 'disabled';
            }
          }
          const extracted = extractCuesFromTextTrack(textTrack);
          if (extracted.invalid) {
            this.markTrackInvalid(target.url);
          } else if (extracted.cues.length > 0) {
            const detectedLang =
              detectLanguageFromLabel(textTrack.language || textTrack.label) ||
              detectLanguageFromLabelAndCues(textTrack.label, extracted.cues, 'en');
            this.selectedTrackUrl = target.url;
            this.emitCuesToRunner(callbacks, extracted.cues, {
              url: target.url,
              label: target.label,
              detectedLang,
              source: 'texttrack',
              resetPrimaryCues: true
            });
          }
        }
      }
      return;
    }

    void (async () => {
      try {
        callbacks.onLog?.(
          'info',
          `Switching subtitle track: ${(target.language || 'auto').toUpperCase()}`
        );
        const text = await fetchSubtitleContent(target.url);
        if (requestGen !== this.sessionGeneration || !text) return;
        const cues = parseSubtitles(text);
        if (cues.length === 0) {
          this.markTrackInvalid(target.url);
          return;
        }

        const detectedLang =
          detectLanguageFromLabel(target.language !== 'auto' ? target.language : target.label) ||
          detectLanguageFromLabelAndCues(`${target.label} ${target.url}`, cues, 'en');

        this.selectedTrackUrl = target.url;
        this.emitCuesToRunner(callbacks, cues, {
          url: target.url,
          label: target.label,
          detectedLang,
          source: 'native',
          resetPrimaryCues: true
        });
      } catch {
        callbacks.onLog?.(
          'error',
          `Failed to load track ${(target.language || 'auto').toUpperCase()}`
        );
      }
    })();
  }

  init(callbacks: PlatformSessionCallbacks): () => void {
    this.callbacksRef = callbacks;
    this.currentVideoKey = this.resolveVideoId();

    const resetSessionTracks = (emitEmpty: boolean): void => {
      this.sessionGeneration += 1;
      this.availableTracks = [];
      this.selectedTrackUrl = null;
      this.userSelectedTrackUrl = null;
      this.activeNativeTrackUrl = null;
      this.lastLoadedTrackSignature = '';
      this.scannedTrackUrls.clear();
      this.invalidTrackUrls.clear();
      if (emitEmpty) {
        callbacks.onTracksLoaded({
          primaryCues: [],
          primaryMeta: undefined,
          availableTracks: []
        });
      }
    };

    const checkUrlChanged = (): void => {
      const nextKey = this.resolveVideoId();
      if (nextKey !== this.currentVideoKey) {
        this.currentVideoKey = nextKey;
        this.currentMediaSrc = '';
        resetSessionTracks(true);
        return;
      }

      const video = this.findActiveVideo();
      const nextSrc = video?.currentSrc || video?.src || '';
      if (nextSrc) {
        if (
          this.currentMediaSrc &&
          nextSrc !== this.currentMediaSrc &&
          Date.now() - this.lastSubtitleLoadMs > 1500
        ) {
          this.currentMediaSrc = nextSrc;
          resetSessionTracks(true);
          return;
        }
        this.currentMediaSrc = nextSrc;
      }
    };

    const scanNativeHtml5Tracks = async (): Promise<void> => {
      if (typeof document === 'undefined') return;
      const requestGen = this.sessionGeneration;
      const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video'));
      if (videos.length === 0) return;

      const discovered: AvailableTrackOption[] = [];
      interface LiveTextTrackEntry {
        track: TextTrack;
        url: string;
        label: string;
        lang: string;
        isShowing: boolean;
        cues: SubtitleCue[];
      }
      const liveTextTracks: LiveTextTrackEntry[] = [];
      let showingDomTrack: AvailableTrackOption | null = null;

      for (const video of videos) {
        if (!this.hookedVideos.has(video)) {
          this.hookedVideos.add(video);
          try {
            video.textTracks?.addEventListener?.('addtrack', () => {
              void scanNativeHtml5Tracks();
            });
            video.textTracks?.addEventListener?.('change', () => {
              void scanNativeHtml5Tracks();
            });
          } catch {
            // Ignore textTrack event binding errors
          }
        }

        // 1. Inspect <track src="..."> elements (prefer mode === 'showing')
        const trackEls = Array.from(video.querySelectorAll<HTMLTrackElement>('track'));
        for (const el of trackEls) {
          const kind = (el.kind || el.getAttribute('kind') || '').trim().toLowerCase();
          if (
            !isAllowedSubtitleTrackMeta(
              { kind, label: el.label, id: el.id },
              { allowEmptyKind: true }
            )
          ) {
            continue;
          }
          const rawSrc = el.src || el.getAttribute('src') || '';
          const url = resolveTrackUrl(rawSrc);
          if (!url || isNonSubtitleUrl(url) || this.invalidTrackUrls.has(url)) continue;
          const label = el.label || el.srclang || 'Subtitles';
          const lang =
            (el.srclang ? detectLanguageFromLabel(el.srclang) : '') ||
            detectLanguageFromLabel(label) ||
            'auto';
          const isShowing = el.track?.mode === 'showing';
          const existing = discovered.find((d) => d.url === url);
          if (existing) {
            if (isShowing) existing.active = true;
          } else {
            const option: AvailableTrackOption = { label, language: lang, url, active: isShowing };
            discovered.push(option);
            if (isShowing && !showingDomTrack) {
              showingDomTrack = option;
            }
          }
        }

        // 2. Inspect live video.textTracks (strictly subtitles/captions, prioritize mode === 'showing')
        if (video.textTracks && video.textTracks.length > 0) {
          for (let i = 0; i < video.textTracks.length; i++) {
            const tr = video.textTracks[i];
            if (!tr) continue;
            if (!isAllowedSubtitleTrackMeta({ kind: tr.kind, label: tr.label, id: tr.id })) {
              continue;
            }

            const pseudoUrl = `texttrack:${i}`;
            if (this.invalidTrackUrls.has(pseudoUrl)) continue;
            const extracted = extractCuesFromTextTrack(tr);
            if (extracted.invalid) {
              this.markTrackInvalid(pseudoUrl);
              continue;
            }

            const label = tr.label || tr.language || `Track ${i + 1}`;
            const lang =
              (tr.language ? detectLanguageFromLabel(tr.language) : '') ||
              detectLanguageFromLabel(label) ||
              'auto';
            const isShowing = tr.mode === 'showing';

            liveTextTracks.push({
              track: tr,
              url: pseudoUrl,
              label,
              lang,
              isShowing,
              cues: extracted.cues
            });

            if (extracted.cues.length > 0 || isShowing) {
              const existing = discovered.find((d) => d.url === pseudoUrl);
              if (existing) {
                if (isShowing) existing.active = true;
              } else {
                discovered.push({ label, language: lang, url: pseudoUrl, active: isShowing });
              }
            }
          }
        }
      }

      if (discovered.length > 0) {
        const merged = this.normalizeIncomingTracks([...this.availableTracks, ...discovered]);
        this.availableTracks = merged;
      }

      // Priority A: Active `mode === 'showing'` HTML5 TextTrack with live cues
      const showingLiveEntry = liveTextTracks.find((e) => e.isShowing && e.cues.length > 0);
      if (showingLiveEntry) {
        const isSwitch =
          Boolean(this.activeNativeTrackUrl) && this.activeNativeTrackUrl !== showingLiveEntry.url;
        if (!this.lastLoadedTrackSignature || isSwitch) {
          const detectedLang =
            detectLanguageFromLabel(showingLiveEntry.track.language || showingLiveEntry.track.label) ||
            detectLanguageFromLabelAndCues(
              showingLiveEntry.track.label || '',
              showingLiveEntry.cues,
              'en'
            );
          this.activeNativeTrackUrl = showingLiveEntry.url;
          this.selectedTrackUrl = showingLiveEntry.url;
          if (isSwitch) this.userSelectedTrackUrl = null;
          this.emitCuesToRunner(callbacks, showingLiveEntry.cues, {
            url: showingLiveEntry.url,
            label: showingLiveEntry.label,
            detectedLang,
            source: 'texttrack',
            resetPrimaryCues: isSwitch
          });
          return;
        }
      }

      // Priority B: Active `mode === 'showing'` <track src="..."> element
      if (showingDomTrack) {
        const isSwitch =
          Boolean(this.activeNativeTrackUrl) &&
          !urlsMatchCaptionTrack(this.activeNativeTrackUrl, showingDomTrack.url);
        if (!this.lastLoadedTrackSignature || isSwitch) {
          const rawText = await fetchSubtitleContent(showingDomTrack.url);
          if (requestGen !== this.sessionGeneration) return;
          if (rawText) {
            const cues = parseSubtitles(rawText);
            if (cues.length > 0) {
              const detectedLang =
                (showingDomTrack.language !== 'auto'
                  ? detectLanguageFromLabel(showingDomTrack.language)
                  : '') ||
                detectLanguageFromLabelAndCues(
                  `${showingDomTrack.label} ${showingDomTrack.url}`,
                  cues,
                  'en'
                );
              this.activeNativeTrackUrl = showingDomTrack.url;
              this.selectedTrackUrl = showingDomTrack.url;
              if (isSwitch) this.userSelectedTrackUrl = null;
                this.emitCuesToRunner(callbacks, cues, {
                url: showingDomTrack.url,
                label: showingDomTrack.label,
                detectedLang,
                source: 'track',
                resetPrimaryCues: isSwitch
              });
              return;
            }
            this.markTrackInvalid(showingDomTrack.url);
          }
        }
      }

      // Fallback: if nothing is loaded yet and no showing track was ready, pick best by user sourceLang
      if (!this.lastLoadedTrackSignature) {
        const settings = await readSettingsSnapshot();
        if (requestGen !== this.sessionGeneration) return;

        let remainingUrlTracks = discovered.filter(
          (d) =>
            !d.url.startsWith('texttrack:') &&
            !this.scannedTrackUrls.has(d.url) &&
            !this.invalidTrackUrls.has(d.url)
        );
        while (remainingUrlTracks.length > 0) {
          const chosen = this.chooseBestTrack(remainingUrlTracks, settings);
          remainingUrlTracks = remainingUrlTracks.filter((t) => t.url !== chosen.url);
          this.scannedTrackUrls.add(chosen.url);
          const rawText = await fetchSubtitleContent(chosen.url);
          if (requestGen !== this.sessionGeneration) return;
          if (!rawText) continue;
          const cues = parseSubtitles(rawText);
          if (cues.length > 0) {
            const detectedLang =
              (chosen.language !== 'auto' ? detectLanguageFromLabel(chosen.language) : '') ||
              detectLanguageFromLabelAndCues(`${chosen.label} ${chosen.url}`, cues, 'en');
            this.activeNativeTrackUrl = chosen.url;
            this.selectedTrackUrl = chosen.url;
            this.emitCuesToRunner(callbacks, cues, {
              url: chosen.url,
              label: chosen.label,
              detectedLang,
              source: 'track'
            });
            return;
          }
          this.markTrackInvalid(chosen.url);
        }

        let remainingLiveTracks = liveTextTracks.filter((e) => !this.invalidTrackUrls.has(e.url));
        while (remainingLiveTracks.length > 0) {
          const trackOptions: AvailableTrackOption[] = remainingLiveTracks.map((e) => ({
            label: e.label,
            language: e.lang,
            url: e.url,
            active: e.isShowing
          }));
          const bestOption = this.chooseBestTrack(trackOptions, settings);
          const chosenEntry =
            remainingLiveTracks.find((e) => e.url === bestOption.url) ?? remainingLiveTracks[0];
          remainingLiveTracks = remainingLiveTracks.filter((e) => e.url !== chosenEntry?.url);
          if (!chosenEntry) break;

          if (chosenEntry.track.mode === 'disabled' && chosenEntry.cues.length === 0) {
            try {
              chosenEntry.track.mode = 'hidden';
            } catch {
              // Ignore read-only mode
            }
          }
          const extracted =
            chosenEntry.cues.length > 0
              ? { cues: chosenEntry.cues, invalid: false }
              : extractCuesFromTextTrack(chosenEntry.track);
          if (extracted.invalid) {
            this.markTrackInvalid(chosenEntry.url);
            continue;
          }
          if (extracted.cues.length > 0) {
            const detectedLang =
              detectLanguageFromLabel(chosenEntry.track.language || chosenEntry.track.label) ||
              detectLanguageFromLabelAndCues(chosenEntry.track.label || '', extracted.cues, 'en');
            this.activeNativeTrackUrl = chosenEntry.url;
            this.selectedTrackUrl = chosenEntry.url;
            this.emitCuesToRunner(callbacks, extracted.cues, {
              url: chosenEntry.url,
              label: chosenEntry.label || 'HTML5 Subtitles',
              detectedLang,
              source: 'texttrack'
            });
            return;
          }
        }
      }
    };

    const handleCapturedPayload = async (payload: CapturedTrackPayload): Promise<void> => {
      checkUrlChanged();
      const requestGen = this.sessionGeneration;

      const incomingAvailable = payload.availableTracks ?? payload.primaryMeta?.availableTracks;
      if (
        payload.resetPrimaryCues &&
        (!payload.primaryCues || payload.primaryCues.length === 0) &&
        (!incomingAvailable || incomingAvailable.length === 0)
      ) {
        resetSessionTracks(true);
        return;
      }

      if (incomingAvailable && incomingAvailable.length > 0) {
        const normalized = this.normalizeIncomingTracks(incomingAvailable);
        if (normalized.length > 0) {
          this.availableTracks = normalized;
          if (!payload.primaryCues || payload.primaryCues.length === 0) {
            const settings = await readSettingsSnapshot();
            if (requestGen !== this.sessionGeneration) return;
            let remaining = [...normalized];
            while (remaining.length > 0) {
              const chosen = this.chooseBestTrack(remaining, settings);
              remaining = remaining.filter((t) => t.url !== chosen.url);
              const rawText = await fetchSubtitleContent(chosen.url);
              if (requestGen !== this.sessionGeneration) return;
              if (!rawText) continue;
              const cues = parseSubtitles(rawText);
              if (cues.length > 0) {
                const detectedLang =
                  (chosen.language !== 'auto' ? detectLanguageFromLabel(chosen.language) : '') ||
                  detectLanguageFromLabelAndCues(`${chosen.label} ${chosen.url}`, cues, 'en');
                this.selectedTrackUrl = chosen.url;
                this.emitCuesToRunner(callbacks, cues, {
                  url: chosen.url,
                  label: chosen.label,
                  detectedLang,
                  source: payload.primaryMeta?.source || 'universal',
                  resetPrimaryCues: payload.resetPrimaryCues
                });
                return;
              }
              this.markTrackInvalid(chosen.url);
            }
            return;
          }
        }
      }

      if (payload.primaryCues && payload.primaryCues.length > 0) {
        const meta = payload.primaryMeta;
        const source = meta?.source || 'network';
        const trackUrl = meta?.url ? resolveTrackUrl(meta.url) : undefined;

        if (
          (trackUrl && (isNonSubtitleUrl(trackUrl) || this.invalidTrackUrls.has(trackUrl))) ||
          hasNonSubtitleCue(payload.primaryCues)
        ) {
          if (trackUrl) {
            this.markTrackInvalid(trackUrl);
          }
          return;
        }

        // Guard against stray network .vtt/.srt responses overwriting the player's active track
        if (source === 'fetch' || source === 'xhr' || source === 'network') {
          const activeExpectedUrl =
            this.selectedTrackUrl ||
            this.availableTracks.find((t) => t.active)?.url ||
            null;
          if (activeExpectedUrl && trackUrl && !urlsMatchCaptionTrack(trackUrl, activeExpectedUrl)) {
            return;
          }
        }

        if (payload.resetPrimaryCues && trackUrl) {
          this.userSelectedTrackUrl = null;
          this.selectedTrackUrl = trackUrl;
        }

        const label = meta?.label || 'Subtitles';
        const explicitRaw = meta?.lang || meta?.language || '';
        const explicitLang = explicitRaw ? detectLanguageFromLabel(explicitRaw) : '';
        const detectedLang =
          explicitLang ||
          detectLanguageFromLabelAndCues(
            trackUrl ? `${label} ${trackUrl}` : label,
            payload.primaryCues,
            'en'
          );

        this.emitCuesToRunner(callbacks, payload.primaryCues, {
          url: trackUrl,
          label,
          detectedLang,
          source,
          resetPrimaryCues: payload.resetPrimaryCues
        });
        return;
      }

      if (payload.primaryMeta?.url) {
        const trackUrl = resolveTrackUrl(payload.primaryMeta.url);
        if (isNonSubtitleUrl(trackUrl) || this.invalidTrackUrls.has(trackUrl)) return;
        const text = await fetchSubtitleContent(trackUrl);
        if (requestGen !== this.sessionGeneration || !text) return;
        const cues = parseSubtitles(text);
        if (cues.length === 0) {
          this.markTrackInvalid(trackUrl);
          return;
        }

        const label = payload.primaryMeta.label || 'Subtitles';
        const explicitRaw = payload.primaryMeta.lang || payload.primaryMeta.language || '';
        const explicitLang = explicitRaw ? detectLanguageFromLabel(explicitRaw) : '';
        const detectedLang =
          explicitLang || detectLanguageFromLabelAndCues(`${label} ${trackUrl}`, cues, 'en');

        this.emitCuesToRunner(callbacks, cues, {
          url: trackUrl,
          label,
          detectedLang,
          source: payload.primaryMeta.source || 'network',
          resetPrimaryCues: payload.resetPrimaryCues
        });
      }
    };

    const handleMessage = (event: MessageEvent): void => {
      if (typeof window === 'undefined' || event.source !== window || !event.data) return;
      if (typeof event.data !== 'object') return;
      const msg = event.data as {
        source?: unknown;
        type?: unknown;
        serviceId?: unknown;
        payload?: unknown;
      };
      if (msg.source !== POST_MESSAGE_SOURCE_MAIN) return;
      if (typeof msg.serviceId === 'string' && msg.serviceId !== UNIVERSAL_SERVICE_ID) return;

      if (msg.type === 'LANGAI_MAIN_LOG' && msg.payload && typeof msg.payload === 'object') {
        const logPayload = msg.payload as { level?: unknown; message?: unknown };
        if (typeof logPayload.message === 'string') {
          const level: 'info' | 'warn' | 'error' =
            logPayload.level === 'warn' || logPayload.level === 'error'
              ? logPayload.level
              : 'info';
          callbacks.onLog?.(level, logPayload.message);
        }
        return;
      }

      if (msg.type === 'LANGAI_TRACKS_CAPTURED' && msg.payload && typeof msg.payload === 'object') {
        void handleCapturedPayload(msg.payload as CapturedTrackPayload);
      }
    };

    const handleMediaEvent = (event: Event): void => {
      if (event.target instanceof HTMLVideoElement) {
        void scanNativeHtml5Tracks();
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('popstate', checkUrlChanged);
    document.addEventListener('loadedmetadata', handleMediaEvent, true);
    document.addEventListener('play', handleMediaEvent, true);

    let mutationTimer: number | null = null;
    const observer =
      typeof MutationObserver !== 'undefined' && document.documentElement
        ? new MutationObserver(() => {
            if (mutationTimer !== null) return;
            mutationTimer = window.setTimeout(() => {
              mutationTimer = null;
              void scanNativeHtml5Tracks();
            }, 350);
          })
        : null;
    observer?.observe(document.documentElement, { childList: true, subtree: true });

    const pollId = window.setInterval(() => {
      checkUrlChanged();
      void scanNativeHtml5Tracks();
    }, 1500);

    const syncPrefsToMainWorld = (): void => {
      void readSettingsSnapshot().then((snapshot) => {
        publishPlayerPrefsToMainWorld(snapshot);
      });
    };
    syncPrefsToMainWorld();

    const handleStorageChanged = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string
    ): void => {
      if (areaName !== 'local' || !changes.langai_settings) return;
      syncPrefsToMainWorld();
    };
    const storageOnChanged = getChromeLike()?.storage?.onChanged;
    if (storageOnChanged && typeof storageOnChanged.addListener === 'function') {
      try {
        storageOnChanged.addListener(handleStorageChanged);
      } catch {
        // Ignore storage change listener error
      }
    }

    // Ensure MAIN-world universal interceptor is injected in this frame if not already running
    try {
      const runtime = getChromeLike()?.runtime;
      if (runtime?.id && typeof runtime.sendMessage === 'function') {
        runtime.sendMessage(
          { type: 'INJECT_MAIN_INTERCEPTOR', payload: { serviceId: UNIVERSAL_SERVICE_ID } },
          () => {
            try {
              void getChromeLike()?.runtime?.lastError;
            } catch {
              // Ignore invalidated context
            }
          }
        );
      }
    } catch {
      // Ignore messaging failure
    }

    void scanNativeHtml5Tracks();

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('popstate', checkUrlChanged);
      document.removeEventListener('loadedmetadata', handleMediaEvent, true);
      document.removeEventListener('play', handleMediaEvent, true);
      if (storageOnChanged && typeof storageOnChanged.removeListener === 'function') {
        try {
          storageOnChanged.removeListener(handleStorageChanged);
        } catch {
          // Ignore listener removal error
        }
      }
      observer?.disconnect();
      if (mutationTimer !== null) {
        window.clearTimeout(mutationTimer);
      }
      window.clearInterval(pollId);
      this.callbacksRef = null;
    };
  }
}

export function createUniversalPlayerService(): ServicePlugin {
  const session = new UniversalSessionController();

  return {
    id: UNIVERSAL_SERVICE_ID,
    name: 'Universal Player',
    badgeLabel: 'Player',
    hostMatches: [],
    capabilities: {
      cueSeeking: true,
      nativeTranslatedTrack: false,
      dynamicModule: true,
      integratedPlayerChrome: false
    },
    needsMainWorldInterceptor: true,
    allFrames: true,
    players: DEFAULT_PLAYER_PLUGINS,

    matchesUrl(url: URL, _frameChainHosts: readonly string[]): boolean {
      return (
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        Boolean(url.hostname && url.hostname.trim())
      );
    },

    resolveMediaIdentity: resolveUniversalMediaIdentity,

    initIsolatedSession(callbacks: PlatformSessionCallbacks): () => void {
      return session.init(callbacks);
    },

    selectTrack(trackIdOrUrl: string): void {
      session.selectTrack(trackIdOrUrl);
    }
  };
}

export const universalPlayerService: ServicePlugin = createUniversalPlayerService();
