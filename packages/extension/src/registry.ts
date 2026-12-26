import type { ServiceDescriptor, ServicePlugin } from '@langai/contracts';
import { youtubeService } from '@langai/service-youtube';

export const REGISTERED_SERVICES: readonly ServicePlugin[] = [
  youtubeService
];

export const SERVICE_DESCRIPTORS: readonly ServiceDescriptor[] = REGISTERED_SERVICES.map(
  ({
    id,
    name,
    badgeLabel,
    defaultSourceLang,
    hostMatches,
    playerIframeMatches,
    capabilities
  }) => ({
    id,
    name,
    badgeLabel,
    defaultSourceLang,
    hostMatches,
    playerIframeMatches,
    capabilities
  })
);
