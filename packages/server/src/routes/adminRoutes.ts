import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LexiconEntry } from '@langai/contracts';
import type { AuthService } from '../auth/authService';
import type { ServerRepository } from '../db/repository';

const userRoleSchema = z.enum(['guest', 'free', 'pro', 'admin']);

const userIdParamsSchema = z.object({
  userId: z.string().min(1).max(200)
});

const patchUserBodySchema = z
  .object({
    role: userRoleSchema.optional(),
    aiMonthlyQuota: z.number().int().min(0).max(1_000_000).optional()
  })
  .refine((data) => data.role !== undefined || data.aiMonthlyQuota !== undefined, {
    message: 'At least one field (role or aiMonthlyQuota) must be provided'
  });

const lexiconSourceSchema = z.enum(['folkets', 'kaikki', 'wordnet', 'korp', 'seed']);

const lexiconFormSchema = z.object({
  form: z.string().min(1),
  tags: z.array(z.string())
});

const lexiconExampleSchema = z.object({
  id: z.string().optional(),
  sourceText: z.string().min(1),
  translationText: z.string().optional(),
  source: lexiconSourceSchema,
  corpus: z.string().optional()
});

const lexiconIdiomSchema = z.object({
  expression: z.string().min(1),
  translation: z.string().optional(),
  explanation: z.string().optional(),
  source: lexiconSourceSchema
});

const lexiconSenseSchema = z.object({
  definition: z.string(),
  translations: z.array(z.string()),
  examples: z.array(lexiconExampleSchema),
  synonyms: z.array(z.string()).optional()
});

const lexiconEntrySchema: z.ZodType<LexiconEntry> = z.object({
  id: z.string().min(1),
  lang: z.string().min(2).max(12),
  lemma: z.string().min(1),
  normalizedLemma: z.string().min(1),
  partOfSpeech: z.string().optional(),
  gender: z.string().optional(),
  ipa: z.string().optional(),
  audioUrl: z.string().optional(),
  forms: z.array(lexiconFormSchema),
  translations: z.record(z.string(), z.array(z.string())),
  senses: z.array(lexiconSenseSchema),
  synonyms: z.array(z.string()),
  idioms: z.array(lexiconIdiomSchema),
  examples: z.array(lexiconExampleSchema),
  sources: z.array(lexiconSourceSchema),
  updatedAt: z.string()
});

const importLexiconBodySchema = z.union([
  z.array(lexiconEntrySchema).min(1).max(10_000),
  z.object({
    entries: z.array(lexiconEntrySchema).min(1).max(10_000)
  })
]);

const patchVersionMetaBodySchema = z
  .object({
    latestExtensionVersion: z.string().trim().min(1).max(40).optional(),
    releaseUrl: z.string().url().nullable().optional()
  })
  .refine(
    (data) => data.latestExtensionVersion !== undefined || data.releaseUrl !== undefined,
    { message: 'At least one field (latestExtensionVersion or releaseUrl) must be provided' }
  );

export interface AdminRoutesDeps {
  repository: ServerRepository;
  authService: AuthService;
}

export async function registerAdminRoutes(
  fastify: FastifyInstance,
  deps: AdminRoutesDeps
): Promise<void> {
  const { repository, authService } = deps;
  const adminAccess = [authService.requireAuth, authService.requireRoles(['admin'])];

  fastify.get('/health', async (_request, reply) => {
    return reply.code(200).send({
      status: 'ok',
      time: new Date().toISOString()
    });
  });

  fastify.get('/api/v1/meta/version', async (_request, reply) => {
    const meta = await repository.getAppVersionMeta();
    return reply.code(200).send(meta);
  });

  fastify.get('/api/v1/admin/users', { preHandler: adminAccess }, async (_request, reply) => {
    const users = await repository.listUsers();
    return reply.code(200).send(users);
  });

  fastify.patch(
    '/api/v1/admin/users/:userId',
    { preHandler: adminAccess },
    async (request, reply) => {
      const paramsParsed = userIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({
          error: 'Invalid user ID',
          details: paramsParsed.error.flatten()
        });
      }

      const bodyParsed = patchUserBodySchema.safeParse(request.body);
      if (!bodyParsed.success) {
        return reply.code(400).send({
          error: 'Validation failed',
          details: bodyParsed.error.flatten()
        });
      }

      const updated = await repository.updateUser(paramsParsed.data.userId, {
        role: bodyParsed.data.role,
        aiMonthlyQuota: bodyParsed.data.aiMonthlyQuota
      });
      if (!updated) {
        return reply.code(404).send({ error: 'User not found' });
      }

      return reply.code(200).send({
        id: updated.id,
        email: updated.email,
        displayName: updated.displayName,
        avatarUrl: updated.avatarUrl,
        role: updated.role,
        aiMonthlyQuota: updated.aiMonthlyQuota,
        aiMonthlyUsed: updated.aiMonthlyUsed,
        createdAt: updated.createdAt
      });
    }
  );

  fastify.post(
    '/api/v1/admin/lexicon/import',
    { preHandler: adminAccess },
    async (request, reply) => {
      const parsed = importLexiconBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Validation failed',
          details: parsed.error.flatten()
        });
      }

      const entries = Array.isArray(parsed.data) ? parsed.data : parsed.data.entries;
      const imported = await repository.upsertLexiconEntries(entries);
      return reply.code(200).send({ imported });
    }
  );

  fastify.patch(
    '/api/v1/admin/meta/version',
    { preHandler: adminAccess },
    async (request, reply) => {
      const parsed = patchVersionMetaBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Validation failed',
          details: parsed.error.flatten()
        });
      }

      const updated = await repository.updateAppVersionMeta({
        latestExtensionVersion: parsed.data.latestExtensionVersion,
        releaseUrl: parsed.data.releaseUrl
      });
      return reply.code(200).send(updated);
    }
  );
}
