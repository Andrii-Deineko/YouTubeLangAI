import { pathToFileURL } from 'node:url';
import { buildServer } from './app';
import { loadConfig } from './config';

export { buildServer, type BuildServerOptions, type LangAiServerContext } from './app';
export { loadConfig, type ServerConfig } from './config';
export {
  AuthService,
  createDefaultGoogleTokenVerifier,
  generateRefreshToken,
  hashRefreshToken,
  type GoogleProfile,
  type GoogleTokenVerifier,
  type JwtAccessPayload
} from './auth/authService';
export {
  createRepository,
  DEFAULT_SEED_LEXICON_ENTRIES,
  InMemoryRepository,
  isMeaningfulWatchHistoryItem,
  normalizeLemma,
  PostgresRepository,
  toPublicAuthUser,
  type CardPullPage,
  type CreateUserInput,
  type HistoryPullPage,
  type KorpCacheEntry,
  type RefreshTokenRecord,
  type ServerRepository,
  type StoredUser,
  type UpdateAppVersionMetaInput,
  type UpdateUserInput
} from './db/repository';
export * as schema from './db/schema';
export {
  createMediaStorage,
  InMemoryMediaStorage,
  S3MediaStorage,
  type MediaObject,
  type MediaStorage,
  type S3MediaStorageOptions
} from './storage/mediaStorage';
export type { AiExamplesProvider, AiExamplesRequest } from './routes/aiRoutes';
export type { KorpExamplesFetcher } from './routes/lexiconRoutes';

async function startIfMain(): Promise<void> {
  const entryUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
  if (import.meta.url !== entryUrl) {
    return;
  }

  const config = loadConfig();
  const app = await buildServer({ config, logger: true });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: config.host });
}

void startIfMain();
