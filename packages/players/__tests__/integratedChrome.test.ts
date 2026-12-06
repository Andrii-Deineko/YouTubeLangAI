import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JW_CHROME_SUPPRESSION_STYLE_ID,
  jwplayerPlugin
} from '../src/plugins/jwplayer';
import {
  PLAYERJS_CHROME_SUPPRESSION_STYLE_ID,
  playerjsPlugin
} from '../src/plugins/playerjs';

interface MockEl {
  id: string;
  tagName: string;
  isConnected: boolean;
  parentElement: MockEl | null;
  children: MockEl[];
  appendChild: (child: MockEl) => MockEl;
  contains: (target: MockEl) => boolean;
  classList: {
    contains: (c: string) => boolean;
    add: (c: string) => void;
    remove: (c: string) => void;
  };
  style: Record<string, string>;
  attrs: Map<string, string>;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  hasAttribute: (k: string) => boolean;
  removeAttribute: (k: string) => void;
  querySelector: (sel: string) => MockEl | null;
  querySelectorAll: (sel: string) => MockEl[];
  getBoundingClientRect: () => { width: number; height: number };
}

function createMockEl(
  tagName: string,
  opts?: { id?: string; classes?: string[]; width?: number; height?: number }
): MockEl {
  const classes = new Set(opts?.classes ?? []);
  const attrs = new Map<string, string>();
  const children: MockEl[] = [];

  const el: MockEl = {
    id: opts?.id ?? '',
    tagName: tagName.toUpperCase(),
    isConnected: true,
    parentElement: null,
    children,
    appendChild: (child: MockEl) => {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    contains: (target: MockEl) => {
      if (target === el) return true;
      return children.some((c) => c.contains(target));
    },
    classList: {
      contains: (c) => classes.has(c),
      add: (c) => {
        classes.add(c);
      },
      remove: (c) => {
        classes.delete(c);
      }
    },
    style: { display: 'block', visibility: 'visible' },
    attrs,
    setAttribute: (k, v) => {
      attrs.set(k, v);
    },
    getAttribute: (k) => attrs.get(k) ?? null,
    hasAttribute: (k) => attrs.has(k),
    removeAttribute: (k) => {
      attrs.delete(k);
    },
    querySelector: (sel) => {
      const targetTag = sel.trim().toUpperCase();
      const walk = (nodes: MockEl[]): MockEl | null => {
        for (const n of nodes) {
          if (n.tagName === targetTag) return n;
          const found = walk(n.children);
          if (found) return found;
        }
        return null;
      };
      return walk(children);
    },
    querySelectorAll: (sel) => {
      const out: MockEl[] = [];
      const walk = (nodes: MockEl[]): void => {
        for (const n of nodes) {
          if (sel === 'iframe' && n.tagName === 'IFRAME') out.push(n);
          if (sel === '[data-langai-pjs-ui]' && n.hasAttribute('data-langai-pjs-ui')) out.push(n);
          walk(n.children);
        }
      };
      walk(children);
      return out;
    },
    getBoundingClientRect: () => ({
      width: opts?.width ?? 640,
      height: opts?.height ?? 360
    })
  };
  return el;
}

function stubStyleDom(containers: MockEl[]) {
  const styles = new Map<string, { id: string; textContent: string; remove: () => void }>();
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
    querySelector: (sel: string) => {
      if (sel.includes('data-langai-chrome="integrated"')) {
        return containers.find((c) => c.getAttribute('data-langai-chrome') === 'integrated') ?? null;
      }
      return null;
    }
  };
  vi.stubGlobal('document', docMock);
  return { styles };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('@langai/players integrated chrome suppression', () => {
  it('playerjsPlugin suppresses UI pjsdiv children without touching video wrapper, and restores cleanly', () => {
    const container = createMockEl('div', { id: 'oframecdnplayer' });
    const videoWrapper = createMockEl('pjsdiv');
    const video = createMockEl('video');
    videoWrapper.children.push(video);
    const uiBar = createMockEl('pjsdiv');
    container.children.push(videoWrapper, uiBar);

    const { styles } = stubStyleDom([container]);

    expect(playerjsPlugin.supportsChromeReplacement).toBe(true);
    expect(
      playerjsPlugin.canReplaceChrome?.(
        container as unknown as HTMLElement,
        new URL('https://hdrezka.ag/watch')
      )
    ).toBe(true);

    const teardown = playerjsPlugin.suppressNativeChrome?.(
      container as unknown as HTMLElement,
      true
    );
    expect(container.getAttribute('data-langai-chrome')).toBe('integrated');
    expect(uiBar.getAttribute('data-langai-pjs-ui')).toBe('true');
    expect(videoWrapper.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(styles.has(PLAYERJS_CHROME_SUPPRESSION_STYLE_ID)).toBe(true);

    teardown?.();
    expect(container.hasAttribute('data-langai-chrome')).toBe(false);
    expect(uiBar.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(styles.has(PLAYERJS_CHROME_SUPPRESSION_STYLE_ID)).toBe(false);
  });

  it('playerjsPlugin suppresses nested UI pjsdiv wrappers along the video ancestor chain', () => {
    const container = createMockEl('div', { id: 'cdnplayer' });
    const oframe = createMockEl('div', { id: 'oframecdnplayer' });
    const outerPjs = createMockEl('pjsdiv');
    const videoBox = createMockEl('pjsdiv');
    const video = createMockEl('video');
    const nestedControls = createMockEl('pjsdiv');
    const hudHost = createMockEl('div', { id: 'langai-hud-root' });

    videoBox.appendChild(video);
    outerPjs.appendChild(videoBox);
    outerPjs.appendChild(nestedControls);
    oframe.appendChild(outerPjs);
    container.appendChild(oframe);
    container.appendChild(hudHost);

    const { styles } = stubStyleDom([container]);

    const teardown = playerjsPlugin.suppressNativeChrome?.(
      container as unknown as HTMLElement,
      true
    );
    expect(nestedControls.getAttribute('data-langai-pjs-ui')).toBe('true');
    expect(videoBox.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(outerPjs.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(oframe.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(hudHost.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(styles.has(PLAYERJS_CHROME_SUPPRESSION_STYLE_ID)).toBe(true);

    teardown?.();
    expect(nestedControls.hasAttribute('data-langai-pjs-ui')).toBe(false);
    expect(styles.has(PLAYERJS_CHROME_SUPPRESSION_STYLE_ID)).toBe(false);
  });

  it('playerjsPlugin blocks chrome replacement when a visible ad iframe overlays the player', () => {
    const container = createMockEl('div', { id: 'oframecdnplayer' });
    const video = createMockEl('video');
    const adIframe = createMockEl('iframe', { width: 640, height: 360 });
    container.children.push(video, adIframe);

    expect(
      playerjsPlugin.canReplaceChrome?.(
        container as unknown as HTMLElement,
        new URL('https://hdrezka.ag/watch')
      )
    ).toBe(false);
  });

  it('jwplayerPlugin rejects ad state and suppresses/restores .jw-controls cleanly', () => {
    const container = createMockEl('div', { classes: ['jwplayer'] });
    const video = createMockEl('video');
    container.children.push(video);

    const { styles } = stubStyleDom([container]);

    expect(jwplayerPlugin.supportsChromeReplacement).toBe(true);
    expect(
      jwplayerPlugin.canReplaceChrome?.(
        container as unknown as HTMLElement,
        new URL('https://urplay.se/program/1')
      )
    ).toBe(true);

    container.classList.add('jw-flag-ads');
    expect(
      jwplayerPlugin.canReplaceChrome?.(
        container as unknown as HTMLElement,
        new URL('https://urplay.se/program/1')
      )
    ).toBe(false);
    container.classList.remove('jw-flag-ads');

    const teardown = jwplayerPlugin.suppressNativeChrome?.(
      container as unknown as HTMLElement,
      true
    );
    expect(container.getAttribute('data-langai-chrome')).toBe('integrated');
    const styleEl = styles.get(JW_CHROME_SUPPRESSION_STYLE_ID);
    expect(styleEl).toBeDefined();
    expect(styleEl?.textContent).toContain(
      '.jwplayer[data-langai-chrome="integrated"]:not(.jw-flag-ads) .jw-controls'
    );

    teardown?.();
    expect(container.hasAttribute('data-langai-chrome')).toBe(false);
    expect(styles.has(JW_CHROME_SUPPRESSION_STYLE_ID)).toBe(false);
  });
});
