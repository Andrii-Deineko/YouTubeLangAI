import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import type { LexiconEntry } from '@langai/contracts';
import { fetchKorpExamples, SEED_LEXICON_ENTRIES } from '@langai/lexicon';
import { AuthService, type GoogleTokenVerifier } from './auth/authService';
import { DEFAULT_DEV_JWT_SECRET, loadConfig, type ServerConfig } from './config';
import { createRepository, type ServerRepository } from './db/repository';
import { registerAdminRoutes } from './routes/adminRoutes';
import { registerAiRoutes, type AiExamplesProvider } from './routes/aiRoutes';
import { registerAuthRoutes } from './routes/authRoutes';
import { registerLexiconRoutes, type KorpExamplesFetcher } from './routes/lexiconRoutes';
import { registerSyncRoutes } from './routes/syncRoutes';
import { createMediaStorage, type MediaStorage } from './storage/mediaStorage';

export interface BuildServerOptions {
  config?: Partial<ServerConfig>;
  repository?: ServerRepository;
  mediaStorage?: MediaStorage;
  initialLexiconEntries?: readonly LexiconEntry[];
  googleTokenVerifier?: GoogleTokenVerifier;
  korpExamplesFetcher?: KorpExamplesFetcher;
  aiExamplesProvider?: AiExamplesProvider;
  logger?: boolean;
}

export interface LangAiServerContext {
  config: ServerConfig;
  repository: ServerRepository;
  mediaStorage: MediaStorage;
  authService: AuthService;
}

export async function buildServer(
  options: BuildServerOptions = {}
): Promise<FastifyInstance> {
  const isProduction = process.env.NODE_ENV === 'production';
  const config = loadConfig(options.config);

  if (isProduction) {
    if (!config.jwtSecret.trim() || config.jwtSecret === DEFAULT_DEV_JWT_SECRET) {
      throw new Error('JWT_SECRET must be explicitly configured in production');
    }
  }

  const parsedCorsOrigins = config.corsOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (isProduction) {
    if (
      config.corsOrigin.trim() === '*' ||
      parsedCorsOrigins.length === 0 ||
      parsedCorsOrigins.includes('*')
    ) {
      throw new Error(
        'CORS_ORIGIN must specify an explicit list of allowed origins in production'
      );
    }
  }

  const corsOriginOption =
    !isProduction && config.corsOrigin.trim() === '*' ? true : parsedCorsOrigins;

  const ownsRepository = !options.repository;
  const repository =
    options.repository ??
    createRepository(config.databaseUrl, options.initialLexiconEntries ?? SEED_LEXICON_ENTRIES, {
      latestExtensionVersion: config.latestExtensionVersion,
      serverVersion: config.serverVersion,
      releaseUrl: config.extensionReleaseUrl
    });

  const mediaStorage = options.mediaStorage ?? createMediaStorage(config);
  const authService = new AuthService(repository, config, options.googleTokenVerifier);

  if (repository.init) {
    await repository.init();
  }

  if (!isProduction && config.seedTestAdmin && config.testAdminEmail && config.testAdminPassword) {
    const existingAdmin = await repository.findUserByEmail(config.testAdminEmail);
    if (!existingAdmin) {
      const passwordHash = await authService.hashPassword(config.testAdminPassword);
      await repository.createUser({
        email: config.testAdminEmail,
        passwordHash,
        displayName: 'Administrator',
        role: 'admin',
        aiMonthlyQuota: 10000
      });
    }
  }

  const fastify = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 10 * 1024 * 1024
  });

  await fastify.register(cors, {
    origin: corsOriginOption,
    credentials: true
  });

  await fastify.register(cookie);

  await fastify.register(jwt, {
    secret: config.jwtSecret
  });

  await registerAuthRoutes(fastify, { repository, authService });
  await registerSyncRoutes(fastify, { repository, authService, mediaStorage });
  await registerLexiconRoutes(fastify, {
    repository,
    authService,
    korpExamplesFetcher:
      options.korpExamplesFetcher ??
      ((_lang: string, lemma: string) => fetchKorpExamples(lemma, { corpus: 'SUC3', limit: 6 }))
  });
  await registerAiRoutes(fastify, {
    repository,
    authService,
    config,
    aiExamplesProvider: options.aiExamplesProvider
  });
  await registerAdminRoutes(fastify, { repository, authService });

  if (ownsRepository && repository.close) {
    const closeRepo = repository.close.bind(repository);
    fastify.addHook('onClose', async () => {
      await closeRepo();
    });
  }

  return fastify;
}
