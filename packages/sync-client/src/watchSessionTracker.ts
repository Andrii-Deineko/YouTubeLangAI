import type { WatchHistoryItem } from '@langai/contracts';

export interface WatchSessionInput {
  videoId: string;
  videoTitle: string;
  source: string;
  sourceLabel?: string;
  sourceUrl?: string;
  sourceLang?: string;
  nativeLang?: string;
}

export interface WatchSessionTrackerOptions {
  onPersist: (item: WatchHistoryItem) => Promise<void> | void;
  now?: () => string;
  initialHistory?: readonly WatchHistoryItem[];
}

export class WatchSessionTracker {
  private readonly onPersist: (item: WatchHistoryItem) => Promise<void> | void;
  private readonly now: () => string;
  private readonly transientSessions = new Map<string, WatchSessionInput>();
  private readonly persistedSessions = new Map<string, WatchHistoryItem>();

  constructor(options: WatchSessionTrackerOptions) {
    this.onPersist = options.onPersist;
    this.now = options.now ?? (() => new Date().toISOString());

    if (options.initialHistory) {
      for (const item of options.initialHistory) {
        if (item.translatedWordsCount > 0 || item.savedCardsCount > 0) {
          this.persistedSessions.set(item.videoId, { ...item });
        }
      }
    }
  }

  /**
   * Records transient session metadata in memory only.
   * NEVER persists to watch history until a word is translated or a card is saved.
   */
  startSession(input: WatchSessionInput): void {
    this.transientSessions.set(input.videoId, { ...input });
  }

  async recordWordTranslated(input: WatchSessionInput): Promise<WatchHistoryItem> {
    return this.recordInteraction(input, 'translate');
  }

  async recordCardSaved(input: WatchSessionInput): Promise<WatchHistoryItem> {
    return this.recordInteraction(input, 'save');
  }

  getSession(videoId: string): WatchHistoryItem | null {
    const item = this.persistedSessions.get(videoId);
    if (!item || (item.translatedWordsCount === 0 && item.savedCardsCount === 0)) {
      return null;
    }
    return { ...item };
  }

  private async recordInteraction(
    input: WatchSessionInput,
    kind: 'translate' | 'save'
  ): Promise<WatchHistoryItem> {
    const timestamp = this.now();
    const transient = this.transientSessions.get(input.videoId);
    const existing = this.persistedSessions.get(input.videoId);

    const mergedMeta: WatchSessionInput = {
      videoId: input.videoId,
      videoTitle: input.videoTitle.trim()
        ? input.videoTitle
        : transient?.videoTitle ?? existing?.videoTitle ?? '',
      source: input.source || transient?.source || existing?.source || '',
      sourceLabel: input.sourceLabel ?? transient?.sourceLabel ?? existing?.sourceLabel,
      sourceUrl: input.sourceUrl ?? transient?.sourceUrl ?? existing?.sourceUrl,
      sourceLang: input.sourceLang ?? transient?.sourceLang ?? existing?.sourceLang,
      nativeLang: input.nativeLang ?? transient?.nativeLang ?? existing?.nativeLang
    };

    const nextItem: WatchHistoryItem = {
      id: existing?.id ?? `${mergedMeta.source}:${mergedMeta.videoId}`,
      videoId: mergedMeta.videoId,
      videoTitle: mergedMeta.videoTitle,
      source: mergedMeta.source,
      sourceLabel: mergedMeta.sourceLabel,
      sourceUrl: mergedMeta.sourceUrl,
      sourceLang: mergedMeta.sourceLang,
      nativeLang: mergedMeta.nativeLang,
      translatedWordsCount:
        (existing?.translatedWordsCount ?? 0) + (kind === 'translate' ? 1 : 0),
      savedCardsCount: (existing?.savedCardsCount ?? 0) + (kind === 'save' ? 1 : 0),
      lastWatchedAt: timestamp,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp
    };

    this.persistedSessions.set(input.videoId, nextItem);
    await this.onPersist({ ...nextItem });
    return { ...nextItem };
  }
}
