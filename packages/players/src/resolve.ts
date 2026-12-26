import type { PlayerPlugin } from '@langai/contracts';
import { html5PlayerPlugin } from './plugins/html5';
import { jwplayerPlugin } from './plugins/jwplayer';
import { playerjsPlugin } from './plugins/playerjs';
import { plyrPlugin } from './plugins/plyr';
import { videojsPlugin } from './plugins/videojs';
import { isVideoVisible } from './shared/dom';

export interface ResolvedPlayer {
  plugin: PlayerPlugin;
  container: HTMLElement;
  video: HTMLVideoElement | null;
}

export const PLAYER_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  playerjs: 'PlayerJS',
  jwplayer: 'JW Player',
  videojs: 'Video.js',
  plyr: 'Plyr',
  html5: 'HTML5 Video',
  'youtube-html5': 'YouTube',
  'netflix-cadmium': 'Netflix'
};

export function getPlayerDisplayName(playerId: string | null | undefined): string {
  if (!playerId) return 'HTML5 Video';
  return PLAYER_DISPLAY_NAMES[playerId] ?? playerId;
}

/**
 * Unified Player-First registry ordered by detection priority:
 * 1. PlayerJS
 * 2. JW Player
 * 3. Video.js
 * 4. Plyr
 * 5. Generic HTML5 <video> (always last as fallback)
 */
export const DEFAULT_PLAYER_PLUGINS: readonly PlayerPlugin[] = [
  playerjsPlugin,
  jwplayerPlugin,
  videojsPlugin,
  plyrPlugin,
  html5PlayerPlugin
];

export const PLAYER_REGISTRY: readonly PlayerPlugin[] = DEFAULT_PLAYER_PLUGINS;

/**
 * Resolves the active PlayerPlugin and its container/video from an ordered list of plugins.
 * Prefers the first plugin whose container holds a visible video, falling back to the
 * first plugin with a detected container (with or without a video element yet).
 */
export function resolvePlayerPlugin(
  players: readonly PlayerPlugin[],
  root?: ParentNode
): ResolvedPlayer | null {
  let firstWithVideo: ResolvedPlayer | null = null;
  let firstContainerOnly: ResolvedPlayer | null = null;

  for (const plugin of players) {
    const container = plugin.detectContainer(root);
    if (!container) continue;

    const video = plugin.findVideo(container, root);
    if (video && isVideoVisible(video)) {
      return { plugin, container, video };
    }

    if (video && !firstWithVideo) {
      firstWithVideo = { plugin, container, video };
    } else if (!firstContainerOnly) {
      firstContainerOnly = { plugin, container, video: null };
    }
  }

  return firstWithVideo ?? firstContainerOnly;
}

/**
 * Auto-detects the active player adapter using the default Player-First registry.
 */
export function detectActivePlayer(
  root?: ParentNode,
  players: readonly PlayerPlugin[] = DEFAULT_PLAYER_PLUGINS
): ResolvedPlayer | null {
  return resolvePlayerPlugin(players, root);
}
