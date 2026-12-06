import type { ActiveCueSnapshot, IPlayerAdapter, PlayerPlugin } from '@langai/contracts';
import { getSafeDoc, getSafeWin } from './shared/textTracks';

const registeredAdapters = new Map<string, IPlayerAdapter>();

/**
 * Registers a player-engine adapter into the global registry (idempotent by `adapter.id`).
 */
export function registerPlayerAdapter(adapter: IPlayerAdapter): void {
  registeredAdapters.set(adapter.id, adapter);
}

/**
 * Clears all registered adapters (primarily intended for unit testing).
 */
export function clearRegisteredPlayerAdapters(): void {
  registeredAdapters.clear();
}

/**
 * Returns all registered adapters sorted by descending `priority`.
 */
export function getRegisteredPlayerAdapters(): readonly IPlayerAdapter[] {
  return Array.from(registeredAdapters.values()).sort((a, b) => b.priority - a.priority);
}

/**
 * Detects the highest-priority matching player adapter using DOM/JS signatures only.
 */
export function resolvePlayerAdapter(
  doc?: Document,
  win?: Window,
  adapters: readonly IPlayerAdapter[] = getRegisteredPlayerAdapters()
): IPlayerAdapter | null {
  const safeDoc = getSafeDoc(doc);
  const safeWin = getSafeWin(win);
  if (!safeDoc || !safeWin) return null;

  const sorted = [...adapters].sort((a, b) => b.priority - a.priority);
  for (const adapter of sorted) {
    try {
      if (adapter.detect(safeDoc, safeWin)) {
        return adapter;
      }
    } catch {
      // Ignore probe error from unrelated adapter
    }
  }
  return null;
}

/**
 * Bridges an `IPlayerAdapter` to the legacy/session `PlayerPlugin` interface
 * so `ServicePlugin.players` and `ContentRunner` work uniformly.
 */
export function toPlayerPlugin(adapter: IPlayerAdapter): PlayerPlugin {
  return {
    id: adapter.id,

    detectContainer(root?: ParentNode): HTMLElement | null {
      const safeDoc = getSafeDoc(
        root && typeof (root as Document).createElement === 'function'
          ? (root as Document)
          : undefined
      );
      const safeWin = getSafeWin();
      if (!safeDoc || !safeWin) return null;
      if (!adapter.detect(safeDoc, safeWin)) return null;
      return adapter.getMountContainer(safeDoc);
    },

    findVideo(container: HTMLElement | null, root?: ParentNode): HTMLVideoElement | null {
      const safeDoc = getSafeDoc(
        root && typeof (root as Document).createElement === 'function'
          ? (root as Document)
          : container?.ownerDocument ?? undefined
      );
      return adapter.getVideoElement(safeDoc ?? undefined);
    },

    isControlsHidden(container: HTMLElement): boolean {
      return adapter.isControlsHidden?.(container) ?? false;
    },

    getSubtitleBottomOffset(container: HTMLElement): number {
      return adapter.getSubtitleBottomOffset?.(container) ?? 48;
    },

    suppressNativeCaptions(
      _container: HTMLElement,
      suppress: boolean,
      activeCue?: ActiveCueSnapshot
    ): () => void {
      adapter.setNativeCaptionsHidden(suppress, activeCue);
      if (!suppress) {
        return () => {};
      }
      return () => {
        adapter.setNativeCaptionsHidden(false);
      };
    },

    selectTrackInPage(trackIdOrUrl: string): void {
      void adapter.selectTrack?.(trackIdOrUrl);
    },

    ...(adapter.initMainWorldProbe
      ? { initMainWorldProbe: (ctx) => adapter.initMainWorldProbe!(ctx) }
      : {})
  };
}
