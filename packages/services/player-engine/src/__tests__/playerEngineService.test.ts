import { describe, expect, it } from 'vitest';
import { playerEngineService } from '../index';

describe('@langai/service-player-engine', () => {
  it('is decoupled from hardcoded domain/mirror lists and configures allFrames: true', () => {
    expect(playerEngineService.id).toBe('player-engine');
    expect(playerEngineService.allFrames).toBe(true);
    expect(playerEngineService.hostMatches).toEqual([]);
    expect(playerEngineService.capabilities.dynamicModule).toBe(true);
    expect(playerEngineService.players.length).toBeGreaterThanOrEqual(4);
    expect(playerEngineService.players[playerEngineService.players.length - 1]?.id).toBe(
      'html5'
    );
  });

  it('matches any http/https origin without domain whitelists', () => {
    expect(playerEngineService.matchesUrl(new URL('https://any-cinema.example/watch'), [])).toBe(
      true
    );
    expect(playerEngineService.matchesUrl(new URL('https://kodik.info/video/1'), ['any-cinema.example'])).toBe(
      true
    );
    expect(playerEngineService.matchesUrl(new URL('chrome://extensions'), [])).toBe(false);
  });

  it('resolves clean media identity from document metadata', () => {
    const doc = {
      title: 'Blade Runner 2049 - Watch Online',
      querySelector: () => null
    } as unknown as Document;
    const identity = playerEngineService.resolveMediaIdentity(
      new URL('https://cinema.example/blade-runner'),
      doc
    );
    expect(identity).toEqual({
      mediaId: 'player:cinema.example/blade-runner',
      serviceId: 'player-engine',
      badgeLabel: 'Player',
      title: 'Blade Runner 2049',
      canonicalUrl: 'https://cinema.example/blade-runner'
    });
  });
});
