// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@langai/contracts';
import { PlayerControls } from '../hud/PlayerControls';

describe('PlayerControls HUD stability — focus trap, Space & mouseleave/autohide', () => {
  let playerContainer: HTMLDivElement;
  let hostEl: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    playerContainer = document.createElement('div');
    const video = document.createElement('video');
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    playerContainer.appendChild(video);

    hostEl = document.createElement('div');
    playerContainer.appendChild(hostEl);
    document.body.appendChild(playerContainer);
    root = createRoot(hostEl);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    playerContainer.remove();
    vi.restoreAllMocks();
  });

  it('blurs Lang AI button after click so subsequent Space presses never toggle the extension off', async () => {
    const onUpdateSettings = vi.fn();

    await act(async () => {
      root?.render(
        <PlayerControls
          settings={{ ...DEFAULT_SETTINGS, enabled: true, uiLanguage: 'en' }}
          playerContainer={playerContainer}
          isControlsHidden={false}
          trackMeta={null}
          cueCount={10}
          onUpdateSettings={onUpdateSettings}
          onRepeatCue={() => undefined}
        />
      );
    });

    const powerBtn = Array.from(hostEl.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Lang AI')
    );
    expect(powerBtn).toBeTruthy();

    await act(async () => {
      powerBtn?.focus();
      expect(document.activeElement).toBe(powerBtn);
      powerBtn?.click();
    });

    // Click toggles once and immediately releases focus so Space won't re-activate it
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(powerBtn);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
    });
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);
  });

  it('does not disable or unmount on mouseleave / autohide and reliably wakes on mousemove over the player', async () => {
    const onUpdateSettings = vi.fn();

    await act(async () => {
      root?.render(
        <PlayerControls
          settings={{ ...DEFAULT_SETTINGS, enabled: true, autoHideControls: true, uiLanguage: 'en' }}
          playerContainer={playerContainer}
          isControlsHidden={true}
          trackMeta={null}
          cueCount={10}
          onUpdateSettings={onUpdateSettings}
          onRepeatCue={() => undefined}
        />
      );
    });

    const getToolbar = (): HTMLDivElement | null =>
      hostEl.querySelector<HTMLDivElement>('div.rounded-3xl');

    // Initially hidden when player has .ytp-autohide (isControlsHidden = true)
    expect(getToolbar()).toBeTruthy();
    expect(getToolbar()?.className).toContain('opacity-0');

    // Pointer leaves window -> never disables settings or unmounts HUD
    await act(async () => {
      document.documentElement.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      window.dispatchEvent(new Event('blur'));
    });

    expect(onUpdateSettings).not.toHaveBeenCalled();
    expect(getToolbar()).toBeTruthy();

    // Moving mouse back inside the player wakes the toolbar even if isControlsHidden is still true
    await act(async () => {
      playerContainer.dispatchEvent(
        new MouseEvent('mousemove', { clientX: 120, clientY: 80, bubbles: true })
      );
    });

    expect(getToolbar()?.className).toContain('opacity-100');
    expect(getToolbar()?.className).toContain('pointer-events-auto');
  });
});
