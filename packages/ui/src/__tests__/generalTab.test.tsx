// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type CustomDomainEntry,
  type RuntimeRequest,
  type ServiceDescriptor
} from '@langai/contracts';
import { GeneralTab } from '../popup/settings/GeneralTab';

const MOCK_SERVICES: readonly ServiceDescriptor[] = [
  {
    id: 'core-video',
    name: 'Core Video',
    badgeLabel: 'Core',
    hostMatches: ['*://*.core-video.example/*'],
    capabilities: {
      cueSeeking: true,
      nativeTranslatedTrack: true,
      dynamicModule: false
    }
  }
];

async function flushAsyncEffects(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function createStrictRuntimeMock(initialDomains: CustomDomainEntry[]) {
  let domains = [...initialDomains];
  const sendMessageSpy = vi.fn();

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
      if (message.type === 'GET_ALL_SERVICE_STATUSES') {
        callback({ ok: true, data: {} });
        return;
      }
      if (message.type === 'GET_CUSTOM_DOMAINS') {
        callback({ ok: true, data: domains });
        return;
      }
      if (message.type === 'DISABLE_CUSTOM_DOMAIN') {
        domains = domains.filter((d) => d.hostname !== message.payload.hostname);
        callback({ ok: true, data: { domains, permissionRevoked: true } });
        return;
      }
      callback({ ok: true, data: true });
    }
  };

  return {
    chrome: { runtime },
    sendMessageSpy
  };
}

describe('GeneralTab Platforms & Sites section', () => {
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

  it('renders Platforms & Sites with Built-in card, Universal Player Engine card, and empty custom sites hint', async () => {
    const mock = createStrictRuntimeMock([]);
    vi.stubGlobal('chrome', mock.chrome);

    await act(async () => {
      root?.render(
        <GeneralTab
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          services={MOCK_SERVICES}
          onUpdateSettings={async () => undefined}
        />
      );
    });
    await flushAsyncEffects();

    expect(hostEl.textContent).toContain('Platforms & Sites');
    expect(hostEl.textContent).toContain('Core Video');
    expect(hostEl.textContent).toContain('Built-in');
    expect(hostEl.textContent).toContain('Universal Player Engine');
    expect(hostEl.textContent).toContain('Active');
    expect(hostEl.textContent).toContain('PlayerJS · JW Player · Video.js · Plyr · HTML5');
    expect(hostEl.textContent).toContain('Enabled Sites');
    expect(hostEl.textContent).toContain(
      'No custom sites yet — open any site with video and click Enable above.'
    );
  });

  it('lists enabled custom domains and removes a domain via DISABLE_CUSTOM_DOMAIN', async () => {
    const mock = createStrictRuntimeMock([
      {
        hostname: 'stream.example.org',
        originPattern: 'https://stream.example.org/*',
        enabled: true,
        addedAt: '2026-12-26T10:00:00.000Z'
      },
      {
        hostname: 'cinema.example.net',
        originPattern: 'https://cinema.example.net/*',
        enabled: true,
        addedAt: '2026-12-26T10:05:00.000Z'
      }
    ]);
    vi.stubGlobal('chrome', mock.chrome);

    await act(async () => {
      root?.render(
        <GeneralTab
          settings={{ ...DEFAULT_SETTINGS, uiLanguage: 'en' }}
          services={MOCK_SERVICES}
          onUpdateSettings={async () => undefined}
        />
      );
    });
    await flushAsyncEffects();

    expect(hostEl.textContent).toContain('stream.example.org');
    expect(hostEl.textContent).toContain('cinema.example.net');

    const removeBtn = hostEl.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove stream.example.org"]'
    );
    expect(removeBtn).toBeTruthy();

    await act(async () => {
      removeBtn?.click();
    });
    await flushAsyncEffects();

    expect(mock.sendMessageSpy).toHaveBeenCalledWith({
      type: 'DISABLE_CUSTOM_DOMAIN',
      payload: { hostname: 'stream.example.org' }
    });
    expect(hostEl.textContent).not.toContain('stream.example.org');
    expect(hostEl.textContent).toContain('cinema.example.net');
  });
});
