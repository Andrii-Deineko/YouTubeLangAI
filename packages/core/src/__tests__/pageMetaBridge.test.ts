import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PAGE_META_REQUEST_TYPE,
  PAGE_META_RESPONSE_TYPE,
  POST_MESSAGE_SOURCE_ISOLATED
} from '@langai/contracts';
import {
  extractCleanTopPageMeta,
  installTopFrameMetaResponder,
  isGenericIframeTitle,
  requestTopFramePageMeta
} from '../content/pageMetaBridge';

describe('Top-Frame <-> Iframe metadata bridge (LANGAI_GET_PAGE_META)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('identifies generic iframe stub titles vs real titles', () => {
    expect(isGenericIframeTitle('')).toBe(true);
    expect(isGenericIframeTitle('Player')).toBe(true);
    expect(isGenericIframeTitle('embed')).toBe(true);
    expect(isGenericIframeTitle('The Matrix (1999)')).toBe(false);
  });

  it('extracts clean title from og:title / h1 / cleaned document.title', () => {
    const doc = {
      title: 'Dune: Part Two - Watch Online',
      querySelector: vi.fn((selector: string) => {
        if (selector.includes('og:title')) {
          return { content: 'Dune: Part Two' };
        }
        return null;
      })
    } as unknown as Document;
    const win = { location: { href: 'https://cinema.example/dune-2' } } as unknown as Window;

    expect(extractCleanTopPageMeta(doc, win)).toEqual({
      title: 'Dune: Part Two',
      url: 'https://cinema.example/dune-2'
    });
  });

  it('responds to LANGAI_GET_PAGE_META in top frame and resolves metadata in iframe', async () => {
    const topListeners = new Set<(e: MessageEvent) => void>();
    const iframeListeners = new Set<(e: MessageEvent) => void>();

    const topWin = {
      location: { href: 'https://cinema.example/movie/42' },
      addEventListener: (_type: string, fn: (e: MessageEvent) => void) => topListeners.add(fn),
      removeEventListener: (_type: string, fn: (e: MessageEvent) => void) => topListeners.delete(fn),
      postMessage: (data: unknown) => {
        for (const fn of topListeners) {
          fn({
            data,
            origin: 'https://balancer.cdn.example',
            source: iframeWin
          } as unknown as MessageEvent);
        }
      }
    } as unknown as Window & { top: Window };
    topWin.top = topWin;

    const iframeWin = {
      top: topWin,
      parent: topWin,
      location: { href: 'https://balancer.cdn.example/embed/42' },
      addEventListener: (_type: string, fn: (e: MessageEvent) => void) => iframeListeners.add(fn),
      removeEventListener: (_type: string, fn: (e: MessageEvent) => void) =>
        iframeListeners.delete(fn),
      postMessage: (data: unknown) => {
        for (const fn of iframeListeners) {
          fn({
            data,
            origin: 'https://cinema.example',
            source: topWin
          } as unknown as MessageEvent);
        }
      }
    } as unknown as Window;

    const topDoc = {
      title: 'Inception (2010) - Смотреть онлайн',
      querySelector: vi.fn(() => null)
    } as unknown as Document;

    const teardown = installTopFrameMetaResponder(topDoc, topWin);
    const { promise, cancel } = requestTopFramePageMeta(iframeWin, { timeoutMs: 500 });

    const meta = await promise;
    cancel();
    teardown();

    expect(meta).toEqual({
      title: 'Inception (2010)',
      url: 'https://cinema.example/movie/42'
    });
    expect(PAGE_META_REQUEST_TYPE).toBe('LANGAI_GET_PAGE_META');
    expect(PAGE_META_RESPONSE_TYPE).toBe('LANGAI_PAGE_META_RESULT');
    expect(POST_MESSAGE_SOURCE_ISOLATED).toBe('LANGAI_ISOLATED');
  });
});
