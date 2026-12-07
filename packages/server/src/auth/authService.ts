import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { AuthSession, AuthUser, UserRole } from '@langai/contracts';
import type { ServerConfig } from '../config';
import { toPublicAuthUser, type ServerRepository, type StoredUser } from '../db/repository';

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
  emailVerified?: boolean;
}

export type GoogleTokenVerifier = (idToken: string) => Promise<GoogleProfile | null>;

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtAccessPayload;
    user: JwtAccessPayload;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

export function createDefaultGoogleTokenVerifier(expectedClientId?: string): GoogleTokenVerifier {
  return async (idToken: string): Promise<GoogleProfile | null> => {
    const url = new URL('https://oauth2.googleapis.com/tokeninfo');
    url.searchParams.set('id_token', idToken);

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
      aud?: string;
      email_verified?: string | boolean;
    };

    if (!data.sub || !data.email) {
      return null;
    }
    if (expectedClientId && data.aud && data.aud !== expectedClientId) {
      return null;
    }
    return {
      sub: data.sub,
      email: data.email.trim().toLowerCase(),
      displayName: data.name,
      avatarUrl: data.picture,
      emailVerified: data.email_verified === true || data.email_verified === 'true'
    };
  };
}

export class AuthService {
  private readonly repository: ServerRepository;
  private readonly config: ServerConfig;
  private readonly verifyGoogleTokenFn: GoogleTokenVerifier;

  constructor(
    repository: ServerRepository,
    config: ServerConfig,
    googleTokenVerifier?: GoogleTokenVerifier
  ) {
    this.repository = repository;
    this.config = config;
    this.verifyGoogleTokenFn =
      googleTokenVerifier ?? createDefaultGoogleTokenVerifier(config.googleClientId);
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async verifyGoogleIdToken(idToken: string): Promise<GoogleProfile | null> {
    return this.verifyGoogleTokenFn(idToken);
  }

  async issueSession(fastify: FastifyInstance, user: StoredUser): Promise<AuthSession> {
    const publicUser = toPublicAuthUser(user);
    const payload: JwtAccessPayload = {
      sub: publicUser.id,
      email: publicUser.email,
      role: publicUser.role
    };

    const accessToken = fastify.jwt.sign(payload, {
      expiresIn: this.config.accessTokenTtlSec
    });

    const rawRefreshToken = generateRefreshToken();
    const now = Date.now();
    const accessExpiresAt = new Date(now + this.config.accessTokenTtlSec * 1000).toISOString();
    const refreshExpiresAt = new Date(
      now + this.config.refreshTokenTtlDays * 24 * 60 * 60 * 1000
    ).toISOString();

    await this.repository.createRefreshToken({
      id: crypto.randomUUID(),
      userId: publicUser.id,
      tokenHash: hashRefreshToken(rawRefreshToken),
      expiresAt: refreshExpiresAt,
      revokedAt: null,
      createdAt: new Date(now).toISOString()
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresAt: accessExpiresAt,
      user: publicUser
    };
  }

  async rotateRefreshToken(
    fastify: FastifyInstance,
    rawRefreshToken: string
  ): Promise<AuthSession | null> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing = await this.repository.findRefreshTokenByHash(tokenHash);
    if (!existing) {
      return null;
    }
    if (existing.revokedAt) {
      return null;
    }
    if (Date.parse(existing.expiresAt) <= Date.now()) {
      await this.repository.revokeRefreshToken(existing.id);
      return null;
    }

    const user = await this.repository.findUserById(existing.userId);
    if (!user) {
      await this.repository.revokeRefreshToken(existing.id);
      return null;
    }

    await this.repository.revokeRefreshToken(existing.id);
    return this.issueSession(fastify, user);
  }

  async revokeRefreshToken(rawRefreshToken: string): Promise<boolean> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing = await this.repository.findRefreshTokenByHash(tokenHash);
    if (!existing) {
      return false;
    }
    await this.repository.revokeRefreshToken(existing.id);
    return true;
  }

  private async authenticateRequest(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<AuthUser | null> {
    try {
      await request.jwtVerify();
    } catch {
      await reply.code(401).send({ error: 'Unauthorized' });
      return null;
    }

    const sub = request.user?.sub;
    if (!sub) {
      await reply.code(401).send({ error: 'Unauthorized' });
      return null;
    }

    const storedUser = await this.repository.findUserById(sub);
    if (!storedUser) {
      await reply.code(401).send({ error: 'Unauthorized' });
      return null;
    }

    const publicUser = toPublicAuthUser(storedUser);
    request.authUser = publicUser;
    return publicUser;
  }

  readonly requireAuth: preHandlerHookHandler = async (
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> => {
    await this.authenticateRequest(request, reply);
  };

  requireRoles(roles: readonly UserRole[]): preHandlerHookHandler {
    return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
      const user = request.authUser ?? (await this.authenticateRequest(request, reply));
      if (reply.sent || !user) {
        return;
      }
      if (!roles.includes(user.role)) {
        await reply.code(403).send({
          error: 'Forbidden',
          requiredRoles: roles,
          currentRole: user.role
        });
        return;
      }
    };
  }
}
