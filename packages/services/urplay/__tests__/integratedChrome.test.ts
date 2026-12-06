import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  URPLAY_CHROME_SUPPRESSION_STYLE_ID,
  urplayPlayerPlugin,
  urplayService
} from '../src/index';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('@langai/service-urplay integrated player chrome', () => {
  it('enables integratedPlayerChrome and orders jwplayer, urplayPlayerPlugin, html5PlayerPlugin', () => {
    expect(urplayService.capabilities.integratedPlayerChrome).toBe(true);
    expect(urplayService.players.map((p) => p.id)).toEqual(['jwplayer', 'urplay-html5', 'html5']);
  });

  it('detects React/HTML5 UR Play container, saves & restores video.controls cleanly', () => {
    const attrs = new Map<string, string>();
    const styles = new Map<string, { id: string; textContent: string; remove: () => void }>();

    const video = {
      isConnected: true,
      controls: true
    } as unknown as HTMLVideoElement;

    const figure = {
      classList: { contains: () => false },
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      hasAttribute: (k: string) => attrs.has(k),
      removeAttribute: (k: string) => attrs.delete(k),
      querySelector: (sel: string) => (sel === 'video' ? video : null),
      querySelectorAll: (sel: string) => (sel === 'video' ? [video] : [])
    };

    const docMock = {
      head: {
        appendChild: (s: { id: string; textContent: string; remove: () => void }) => {
          styles.set(s.id, s);
          return s;
        }
      },
      documentElement: {
        appendChild: (s: { id: string; textContent: string; remove: () => void }) => {
          styles.set(s.id, s);
          return s;
        }
      },
      createElement: () => {
        const s = {
          id: '',
          textContent: '',
          remove: () => {
            styles.delete(s.id);
          }
        };
        return s;
      },
      getElementById: (id: string) => styles.get(id) ?? null,
      querySelector: (sel: string) =>
        sel.includes('data-langai-chrome="integrated"') && attrs.get('data-langai-chrome') === 'integrated'
          ? figure
          : null,
      querySelectorAll: (sel: string) =>
        sel.includes('figure[class*="playerContainer"]') ? [figure] : []
    };

    vi.stubGlobal('document', docMock);

    expect(urplayPlayerPlugin.detectContainer(docMock as unknown as Document)).toBe(figure);
    expect(
      urplayPlayerPlugin.canReplaceChrome?.(
        figure as unknown as HTMLElement,
        new URL('https://urplay.se/program/1')
      )
    ).toBe(true);

    const teardown = urplayPlayerPlugin.suppressNativeChrome?.(
      figure as unknown as HTMLElement,
      true
    );
    expect(figure.getAttribute('data-langai-chrome')).toBe('integrated');
    expect(video.controls).toBe(false);
    expect(styles.has(URPLAY_CHROME_SUPPRESSION_STYLE_ID)).toBe(true);

    teardown?.();
    expect(figure.hasAttribute('data-langai-chrome')).toBe(false);
    expect(video.controls).toBe(true);
    expect(styles.has(URPLAY_CHROME_SUPPRESSION_STYLE_ID)).toBe(false);
  });

  it('suppresses and restores UR Play native textTracks during suppressNativeCaptions', () => {
    const attrs = new Map<string, string>();
    const styles = new Map<string, { id: string; textContent: string; remove: () => void }>();
    const track = { mode: 'showing' as TextTrackMode };
    const video = {
      isConnected: true,
      controls: false,
      textTracks: [track]
    } as unknown as HTMLVideoElement;

    const figure = {
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      hasAttribute: (k: string) => attrs.has(k),
      removeAttribute: (k: string) => attrs.delete(k),
      querySelectorAll: (sel: string) => (sel === 'video' ? [video] : [])
    };

    const docMock = {
      head: {
        appendChild: (s: { id: string; textContent: string; remove: () => void }) => {
          styles.set(s.id, s);
          return s;
        }
      },
      documentElement: {
        appendChild: (s: { id: string; textContent: string; remove: () => void }) => {
          styles.set(s.id, s);
          return s;
        }
      },
      createElement: () => {
        const s = {
          id: '',
          textContent: '',
          remove: () => {
            styles.delete(s.id);
          }
        };
        return s;
      },
      getElementById: (id: string) => styles.get(id) ?? null,
      querySelector: () =>
        attrs.get('data-langai-urplay-captions') === 'suppressed' ? figure : null
    };
    vi.stubGlobal('document', docMock);

    const teardown = urplayPlayerPlugin.suppressNativeCaptions?.(
      figure as unknown as HTMLElement,
      true
    );
    expect(figure.getAttribute('data-langai-urplay-captions')).toBe('suppressed');
    expect(track.mode).toBe('hidden');

    teardown?.();
    expect(figure.hasAttribute('data-langai-urplay-captions')).toBe(false);
    expect(track.mode).toBe('showing');
  });

  it('falls back to tight video container when UR Play uses hashed class names', () => {
    const wrapper = {
      tagName: 'DIV',
      classList: { contains: () => false },
      parentElement: null as unknown as HTMLElement,
      querySelector: () => null,
      closest: () => null,
      getBoundingClientRect: () => ({ width: 800, height: 450 })
    };
    const video = {
      tagName: 'VIDEO',
      isConnected: true,
      parentElement: wrapper,
      closest: () => null,
      getBoundingClientRect: () => ({ width: 800, height: 450 })
    };
    const root = {
      querySelectorAll: (sel: string) => (sel === 'video' ? [video] : [])
    } as unknown as ParentNode;

    expect(urplayPlayerPlugin.detectContainer(root)).toBe(wrapper);
  });

  it('skips .jwplayer containers in urplayPlayerPlugin.detectContainer', () => {
    const jw = {
      classList: { contains: (c: string) => c === 'jwplayer' },
      querySelector: () => ({ isConnected: true })
    };
    const root = {
      querySelectorAll: (sel: string) => (sel === 'video' ? [] : [jw])
    } as unknown as ParentNode;

    expect(urplayPlayerPlugin.detectContainer(root)).toBeNull();
  });
});
