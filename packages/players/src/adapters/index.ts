import { youtubeAdapter } from './youtube';
import { playerjsAdapter } from './playerjs';
import { iframeBalancersAdapter } from './iframeBalancers';
import { genericHtml5Adapter } from './genericHtml5';
import {
  clearRegisteredPlayerAdapters,
  getRegisteredPlayerAdapters,
  registerPlayerAdapter,
  resolvePlayerAdapter,
  toPlayerPlugin
} from './registry';

export function registerDefaultPlayerAdapters(): void {
  registerPlayerAdapter(youtubeAdapter);
  registerPlayerAdapter(playerjsAdapter);
  registerPlayerAdapter(iframeBalancersAdapter);
  registerPlayerAdapter(genericHtml5Adapter);
}

export {
  youtubeAdapter,
  playerjsAdapter,
  iframeBalancersAdapter,
  genericHtml5Adapter,
  registerPlayerAdapter,
  clearRegisteredPlayerAdapters,
  getRegisteredPlayerAdapters,
  resolvePlayerAdapter,
  toPlayerPlugin
};

export {
  extractTracksFromVideoElement,
  fetchSubtitleTextInFrame,
  observeVideoElementChanges,
  resolveMountHostContainer
} from './shared/textTracks';
