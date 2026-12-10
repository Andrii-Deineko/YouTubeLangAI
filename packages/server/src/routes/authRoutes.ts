import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthService } from '../auth/authService';
import type { ServerRepository } from '../db/repository';

const registerBodySchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(1).max(120).optional()
});

const loginBodySchema = z.object({
  email: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(200)
});

const googleBodySchema = z.object({
  idToken: z.string().min(1)
});

const refreshBodySchema = z.object({
  refreshToken: z.string().min(1)
});

const logoutBodySchema = z.object({
  refreshToken: z.string().min(1)
});

export interface AuthRoutesDeps {
  repository: ServerRepository;
  authService: AuthService;
}

export async function registerAuthRoutes(
  fastify: FastifyInstance,
  deps: AuthRoutesDeps
): Promise<void> {
  const { repository, authService } = deps;

  fastify.post('/api/v1/auth/register', async (request, reply) => {
    const parsed = registerBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await repository.findUserByEmail(email);
    if (existing) {
      return reply.code(409).send({ error: 'An account with this email already exists' });
    }

    const passwordHash = await authService.hashPassword(parsed.data.password);
    const user = await repository.createUser({
      email,
      passwordHash,
      displayName: parsed.data.displayName,
      role: 'free'
    });

    const session = await authService.issueSession(fastify, user);
    return reply.code(201).send(session);
  });

  fastify.post('/api/v1/auth/login', async (request, reply) => {
    const parsed = loginBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await repository.findUserByEmail(email);
    if (!user || !user.passwordHash) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }

    const valid = await authService.verifyPassword(user.passwordHash, parsed.data.password);
    if (!valid) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }

    const session = await authService.issueSession(fastify, user);
    return reply.code(200).send(session);
  });

  fastify.post('/api/v1/auth/google', async (request, reply) => {
    const parsed = googleBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const profile = await authService.verifyGoogleIdToken(parsed.data.idToken);
    if (!profile) {
      return reply.code(401).send({ error: 'Invalid Google ID token' });
    }

    let user = await repository.findUserByGoogleSub(profile.sub);
    if (!user) {
      const byEmail = await repository.findUserByEmail(profile.email);
      if (byEmail) {
        if (!profile.emailVerified) {
          return reply
            .code(403)
            .send({ error: 'Google account email must be verified to link with an existing account' });
        }
        user =
          (await repository.updateUser(byEmail.id, {
            googleSub: profile.sub,
            displayName: byEmail.displayName ?? profile.displayName,
            avatarUrl: byEmail.avatarUrl ?? profile.avatarUrl
          })) ?? byEmail;
      } else {
        user = await repository.createUser({
          email: profile.email,
          googleSub: profile.sub,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          role: 'free'
        });
      }
    }

    const session = await authService.issueSession(fastify, user);
    return reply.code(200).send(session);
  });

  fastify.post('/api/v1/auth/refresh', async (request, reply) => {
    const parsed = refreshBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const session = await authService.rotateRefreshToken(fastify, parsed.data.refreshToken);
    if (!session) {
      return reply.code(401).send({ error: 'Invalid or expired refresh token' });
    }

    return reply.code(200).send(session);
  });

  fastify.post('/api/v1/auth/logout', async (request, reply) => {
    const parsed = logoutBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    await authService.revokeRefreshToken(parsed.data.refreshToken);
    return reply.code(200).send({ ok: true });
  });

  fastify.get(
    '/api/v1/auth/me',
    { preHandler: [authService.requireAuth] },
    async (request, reply) => {
      return reply.code(200).send(request.authUser);
    }
  );
}
