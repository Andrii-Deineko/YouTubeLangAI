export interface ServerConfig {
  port: number;
  host: string;
  databaseUrl?: string;
  jwtSecret: string;
  accessTokenTtlSec: number;
  refreshTokenTtlDays: number;
  googleClientId?: string;
  s3Endpoint?: string;
  s3Bucket?: string;
  s3AccessKey?: string;
  s3SecretKey?: string;
  s3Region: string;
  openaiApiKey?: string;
  openaiBaseUrl: string;
  openaiModel: string;
  latestExtensionVersion: string;
  extensionReleaseUrl?: string;
  serverVersion: string;
  corsOrigin: string;
  seedTestAdmin: boolean;
  testAdminEmail: string;
  testAdminPassword: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function optionalEnv(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export const DEFAULT_DEV_JWT_SECRET = 'langai-dev-jwt-secret-change-me';

export function loadConfig(
  overrides: Partial<ServerConfig> = {},
  env: Record<string, string | undefined> = process.env
): ServerConfig {
  const isProduction = env.NODE_ENV === 'production';
  const base: ServerConfig = {
    port: parsePositiveInt(env.PORT, 4000),
    host: optionalEnv(env.HOST) ?? '0.0.0.0',
    databaseUrl: optionalEnv(env.DATABASE_URL),
    jwtSecret: optionalEnv(env.JWT_SECRET) ?? DEFAULT_DEV_JWT_SECRET,
    accessTokenTtlSec: parsePositiveInt(env.ACCESS_TOKEN_TTL_SEC, 3600),
    refreshTokenTtlDays: parsePositiveInt(env.REFRESH_TOKEN_TTL_DAYS, 30),
    googleClientId: optionalEnv(env.GOOGLE_CLIENT_ID),
    s3Endpoint: optionalEnv(env.S3_ENDPOINT),
    s3Bucket: optionalEnv(env.S3_BUCKET),
    s3AccessKey: optionalEnv(env.S3_ACCESS_KEY),
    s3SecretKey: optionalEnv(env.S3_SECRET_KEY),
    s3Region: optionalEnv(env.S3_REGION) ?? 'auto',
    openaiApiKey: optionalEnv(env.OPENAI_API_KEY),
    openaiBaseUrl: optionalEnv(env.OPENAI_BASE_URL) ?? 'https://api.openai.com/v1',
    openaiModel: optionalEnv(env.OPENAI_MODEL) ?? 'gpt-4o-mini',
    latestExtensionVersion: optionalEnv(env.LATEST_EXTENSION_VERSION) ?? '2.1.0',
    extensionReleaseUrl: optionalEnv(env.EXTENSION_RELEASE_URL),
    serverVersion: optionalEnv(env.SERVER_VERSION) ?? '2.0.0',
    corsOrigin: optionalEnv(env.CORS_ORIGIN) ?? '*',
    seedTestAdmin: !isProduction && env.SEED_TEST_ADMIN === 'true',
    testAdminEmail: (optionalEnv(env.TEST_ADMIN_LOGIN) ?? 'admin').toLowerCase(),
    testAdminPassword: optionalEnv(env.TEST_ADMIN_PASSWORD) ?? 'admin'
  };

  return {
    ...base,
    ...overrides
  };
}
