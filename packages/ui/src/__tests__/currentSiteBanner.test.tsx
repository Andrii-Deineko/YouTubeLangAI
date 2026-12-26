// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ActiveTabPlayerStatus,
  RuntimeRequest,
  ServiceDescriptor
} from '@langai/contracts';
import { CurrentSiteBanner } from '../popup/CurrentSiteBanner';
import type { ChromeTabLike } from '../utils/chromeGlobal';

const MOCK_SERVICES: readonly ServiceDescriptor[] = [
  {
    id: 'static-built-in',
    name: 'Static Built-In',
    badgeLabel: 'Static',
    hostMatches: ['*://*.static-video.example/*', '*://static-video.example/*'],
    capabilities: {
      cueSeeking: true,
      nativeTranslatedTrack: true,
      dynamicModule: false
    }
  },
  {
    id: 'optional-legacy',
    name: 'Optional Legacy',
    badgeLabel: 'Optional',
    hostMatches: ['*://*.optional-stream.example/*'],
    capabilities: {
      cueSeeking: true,
      nativeTranslatedTrack: false,
      dynamicModule: true
    }
  }
];

async function flushAsyncEffects(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function createStrictChromeMock(options: {
  currentWindowTabs: ChromeTabLike[];
  normalWindowTabs?: ChromeTabLike[];
  onSendMessage: (request: RuntimeRequest) => unknown;
  onRequestPermission?: (req: { origins?: string[] }) => Promise<boolean>;
}) {
  const querySpy = vi.fn();
  const sendMessageSpy = vi.fn();
  const requestPermissionSpy = vi.fn();

  const tabs = {
    query(
      this: unknown,
      queryInfo: { active?: boolean; currentWindow?: boolean; windowType?: string },
      callback: (tabs: ChromeTabLike[]) => void
    ): void {
      if (this !== tabs) {
        throw new TypeError('Illegal invocation: chrome.tabs.query called without receiver');
      }
      querySpy(queryInfo);
      if (queryInfo.windowType === 'normal') {
        callback(options.normalWindowTabs ?? []);
      } else {
        callback(options.currentWindowTabs);
      }
    }
  };

  const runtime = {
    id: 'test-ext-id',
    lastError: undefined as { message?: string } | undefined,
    sendMessage(
      this: unknown,
      message: RuntimeRequest,
      callback: (res: unknown) => void
    ): void {
      if (this !== runtime) {
        throw new TypeError('Illegal invocation: chrome.runtime.sendMessage called without receiver');
      }
      sendMessageSpy(message);
      callback(options.onSendMessage(message));
    }
  };

  const permissions = {
    async request(this: unknown, req: { origins?: string[] }): Promise<boolean> {
      if (this !== permissions) {
        throw new TypeError('Illegal invocation: chrome.permissions.request called without receiver');
      }
      requestPermissionSpy(req);
      if (options.onRequestPermission) {
        return options.onRequestPermission(req);
      }
      return true;
    }
  };

  return {
    chrome: { tabs, runtime, permissions },
    querySpy,
    sendMessageSpy,
    requestPermissionSpy
  };
}

describe('CurrentSiteBanner', () => {
  let hostEl: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    hostEl = document.createElement('div');
    document.body.appendChild(hostEl);
    root = createRoot(hostEl);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    hostEl.remove();
    vi.unstubAllGlobals();
  });

  it('calls chrome APIs bound to their receiver and enables a generic http(s) site in 1 click', async () => {
    let enabled = false;
    const mock = createStrictChromeMock({
      currentWindowTabs: [{ id: 17, url: 'https://videos.example.org/watch/42' }],
      onSendMessage: (req) => {
        if (req.type === 'GET_ACTIVE_TAB_PLAYER_STATUS') {
          const data: ActiveTabPlayerStatus = {
            hostname: 'videos.example.org',
            originPattern: 'https://videos.example.org/*',
            supported: true,
            builtInIsStatic: false,
            customDomainEnabled: enabled,
            hasPermission: enabled,
            detectedPlayerId: enabled ? 'playerjs' : null,
            detectedPlayerName: enabled ? 'PlayerJS' : null,
            detectedServiceId: enabled ? 'universal' : null,
            crossOriginIframeHosts: []
          };
          return { ok: true, data };
        }
        if (req.type === 'ENABLE_CUSTOM_DOMAIN') {
          enabled = true;
          return { ok: true, data: { domains: [] } };
        }
        if (req.type === 'DISABLE_CUSTOM_DOMAIN') {
          enabled = false;
          return { ok: true, data: { domains: [] } };
        }
        return { ok: true, data: true };
      }
    });

    vi.stubGlobal('chrome', mock.chrome);

    await act(async () => {
      root?.render(<CurrentSiteBanner uiLanguage="en" services={MOCK_SERVICES} />);
    });
    await flushAsyncEffects();

    expect(hostEl.textContent).toContain('videos.example.org');
    expect(hostEl.textContent).not.toContain('Enable on videos.example.org');

    const enableToggle = hostEl.querySelector<HTMLInputElement>('input[type="checkbox"][role="switch"]');
    expect(enableToggle).toBeTruthy();
    expect(enableToggle?.checked).toBe(false);
    expect(enableToggle?.getAttribute('aria-label')).toBe('Enable on videos.example.org');

    await act(async () => {
      enableToggle?.click();
    });
    await flushAsyncEffects();

    expect(mock.requestPermissionSpy).toHaveBeenCalledWith({
      origins: ['https://videos.example.org/*']
    });
    expect(mock.sendMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'ENABLE_CUSTOM_DOMAIN',
        payload: expect.objectContaining({
          hostname: 'videos.example.org',
          originPattern: 'https://videos.example.org/*',
          tabId: 17
        })
      })
    );
    expect(hostEl.textContent).toContain('Player: PlayerJS');
    const toggle = hostEl.querySelector<HTMLInputElement>('input[type="checkbox"][role="switch"]');
    expect(toggle).toBeTruthy();
    expect(toggle?.checked).toBe(true);

    await act(async () => {
      toggle?.click();
    });
    await flushAsyncEffects();

    expect(mock.sendMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'DISABLE_CUSTOM_DOMAIN',
        payload: { hostname: 'videos.example.org' }
      })
    );
    expect(hostEl.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
  });

  it('shows unified switch on a site whose optional legacy module is disabled', async () => {
    const mock = createStrictChromeMock({
      currentWindowTabs: [{ id: 22, url: 'https://watch.optional-stream.example/ep/1' }],
      onSendMessage: () => ({
        ok: true,
        data: {
          hostname: 'watch.optional-stream.example',
          originPattern: 'https://watch.optional-stream.example/*',
          supported: true,
          builtInServiceId: 'optional-legacy',
          builtInServiceName: 'Optional Legacy',
          builtInEnabled: false,
          builtInIsStatic: false,
          customDomainEnabled: false,
          hasPermission: false,
          detectedPlayerId: null,
          detectedPlayerName: null,
          detectedServiceId: null,
          crossOriginIframeHosts: []
        } satisfies ActiveTabPlayerStatus
      })
    });

    vi.stubGlobal('chrome', mock.chrome);

    await act(async () => {
      root?.render(<CurrentSiteBanner uiLanguage="en" services={MOCK_SERVICES} />);
    });
    await flushAsyncEffects();

    expect(hostEl.textContent).toContain('watch.optional-stream.example');
    const toggle = hostEl.querySelector<HTMLInputElement>('input[type="checkbox"][role="switch"]');
    expect(toggle).toBeTruthy();
    expect(toggle?.checked).toBe(false);
  });

  it('hides banner on chrome:// pages and on static built-in services', async () => {
    const chromePageMock = createStrictChromeMock({
      currentWindowTabs: [{ id: 1, url: 'chrome://extensions/' }],
      onSendMessage: () => ({ ok: true, data: { supported: false } })
    });
    vi.stubGlobal('chrome', chromePageMock.chrome);

    await act(async () => {
      root?.render(<CurrentSiteBanner uiLanguage="en" services={MOCK_SERVICES} />);
    });
    await flushAsyncEffects();
    expect(hostEl.textContent).toBe('');

    const staticSiteMock = createStrictChromeMock({
      currentWindowTabs: [{ id: 2, url: 'https://www.static-video.example/watch?v=1' }],
      onSendMessage: () => ({
        ok: true,
        data: {
          hostname: 'www.static-video.example',
          originPattern: 'https://www.static-video.example/*',
          supported: true,
          builtInServiceId: 'static-built-in',
          builtInServiceName: 'Static Built-In',
          builtInEnabled: true,
          builtInIsStatic: true,
          customDomainEnabled: false,
          hasPermission: true,
          detectedPlayerId: null,
          detectedPlayerName: null,
          detectedServiceId: null,
          crossOriginIframeHosts: []
        } satisfies ActiveTabPlayerStatus
      })
    });
    vi.stubGlobal('chrome', staticSiteMock.chrome);

    await act(async () => {
      root?.unmount();
      root = createRoot(hostEl);
      root.render(<CurrentSiteBanner uiLanguage="en" services={MOCK_SERVICES} />);
    });
    await flushAsyncEffects();
    expect(hostEl.textContent).toBe('');
  });

  it('falls back to the normal browser window tab when opened as a detached popup window', async () => {
    const mock = createStrictChromeMock({
      currentWindowTabs: [{ id: 90, url: 'chrome-extension://abc/src/popup/index.html?mode=window' }],
      normalWindowTabs: [{ id: 33, url: 'https://movies.example.net/play' }],
      onSendMessage: () => ({
        ok: true,
        data: {
          hostname: 'movies.example.net',
          originPattern: 'https://movies.example.net/*',
          supported: true,
          builtInIsStatic: false,
          customDomainEnabled: false,
          hasPermission: false,
          detectedPlayerId: null,
          detectedPlayerName: null,
          detectedServiceId: null,
          crossOriginIframeHosts: []
        } satisfies ActiveTabPlayerStatus
      })
    });

    vi.stubGlobal('chrome', mock.chrome);

    await act(async () => {
      root?.render(<CurrentSiteBanner uiLanguage="en" services={MOCK_SERVICES} />);
    });
    await flushAsyncEffects();

    expect(hostEl.textContent).toContain('movies.example.net');
    const toggle = hostEl.querySelector<HTMLInputElement>('input[type="checkbox"][role="switch"]');
    expect(toggle).toBeTruthy();
    expect(toggle?.checked).toBe(false);
  });

  it('renders +{n} more badge when more than 2 cross-origin iframe hosts are detected', async () => {
    const mock = createStrictChromeMock({
      currentWindowTabs: [{ id: 44, url: 'https://cinema.example.org/watch/9' }],
      onSendMessage: () => ({
        ok: true,
        data: {
          hostname: 'cinema.example.org',
          originPattern: 'https://cinema.example.org/*',
          supported: true,
          builtInIsStatic: false,
          customDomainEnabled: true,
          hasPermission: true,
          detectedPlayerId: null,
          detectedPlayerName: null,
          detectedServiceId: null,
          crossOriginIframeHosts: [
            'cdn1.player.example',
            'cdn2.player.example',
            'cdn3.player.example',
            'cdn4.player.example'
          ]
        } satisfies ActiveTabPlayerStatus
      })
    });

    vi.stubGlobal('chrome', mock.chrome);

    await act(async () => {
      root?.render(<CurrentSiteBanner uiLanguage="en" services={MOCK_SERVICES} />);
    });
    await flushAsyncEffects();

    expect(hostEl.textContent).toContain('Allow cdn1.player.example');
    expect(hostEl.textContent).toContain('Allow cdn2.player.example');
    expect(hostEl.textContent).toContain('+2 more');
  });
});
