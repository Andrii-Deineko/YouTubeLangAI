import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  getTierCapabilities,
  type LexiconExample,
  type ProAiExampleItem,
  type WordPagePayload
} from '@langai/contracts';
import type { AuthService } from '../auth/authService';
import type { ServerRepository } from '../db/repository';

export type KorpExamplesFetcher = (
  lang: string,
  lemma: string
) => Promise<LexiconExample[]>;

const lexiconLookupParamsSchema = z.object({
  lang: z.string().min(2).max(12),
  lemma: z.string().min(1).max(120)
});

const lexiconSearchQuerySchema = z.object({
  q: z.string().min(1).max(120),
  lang: z.string().min(2).max(12).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

const wordCardParamsSchema = z.object({
  cardId: z.string().min(1).max(200)
});

export interface LexiconRoutesDeps {
  repository: ServerRepository;
  authService: AuthService;
  korpExamplesFetcher?: KorpExamplesFetcher;
}

export async function registerLexiconRoutes(
  fastify: FastifyInstance,
  deps: LexiconRoutesDeps
): Promise<void> {
  const { repository, authService, korpExamplesFetcher } = deps;

  fastify.get('/api/v1/lexicon/search', async (request, reply) => {
    const parsed = lexiconSearchQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const entries = await repository.searchLexicon(
      parsed.data.q,
      parsed.data.lang,
      parsed.data.limit ?? 20
    );
    return reply.code(200).send(entries);
  });

  fastify.get('/api/v1/lexicon/:lang/:lemma', async (request, reply) => {
    const parsed = lexiconLookupParamsSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten()
      });
    }

    const entry = await repository.getLexiconEntry(parsed.data.lang, parsed.data.lemma);
    if (!entry) {
      return reply.code(404).send({ error: 'Lexicon entry not found' });
    }
    return reply.code(200).send(entry);
  });

  fastify.get(
    '/api/v1/words/:cardId',
    { preHandler: [authService.requireAuth] },
    async (request, reply) => {
      const parsed = wordCardParamsSchema.safeParse(request.params);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Validation failed',
          details: parsed.error.flatten()
        });
      }

      const user = request.authUser;
      if (!user) {
        return reply.code(401).send({ error: 'Unauthorized' });
      }

      const card = await repository.getUserCardById(user.id, parsed.data.cardId);
      if (!card) {
        return reply.code(404).send({ error: 'Vocabulary card not found' });
      }

      const lookupLemma = card.normalizedLemma || card.lemma || card.word;
      const lexicon = await repository.getLexiconEntry(card.sourceLang, lookupLemma);

      let korpExamples: LexiconExample[] = [];
      const cachedKorp = await repository.getKorpCache(card.sourceLang, lookupLemma);
      if (cachedKorp) {
        korpExamples = cachedKorp.examples;
      } else if (korpExamplesFetcher) {
        try {
          const fetched = await korpExamplesFetcher(card.sourceLang, lookupLemma);
          if (fetched.length > 0) {
            await repository.setKorpCache(card.sourceLang, lookupLemma, fetched);
          }
          korpExamples = fetched;
        } catch {
          korpExamples = [];
        }
      }

      const aiExamples: ProAiExampleItem[] = (card.aiExplanation?.examples ?? []).map((item) => ({
        level: 'B1',
        source: item.source,
        translation: item.translation
      }));

      const capabilities = getTierCapabilities(user.role);
      const aiQuotaRemaining = Math.max(0, user.aiMonthlyQuota - user.aiMonthlyUsed);
      const canGenerateAiExamples = capabilities.proAiExamples && aiQuotaRemaining > 0;

      const payload: WordPagePayload = {
        card,
        lexicon,
        korpExamples,
        aiExamples,
        canGenerateAiExamples,
        aiQuotaRemaining: capabilities.proAiExamples ? aiQuotaRemaining : 0
      };

      return reply.code(200).send(payload);
    }
  );
}
