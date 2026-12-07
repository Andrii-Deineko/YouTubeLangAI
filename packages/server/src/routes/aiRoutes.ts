import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ProAiExampleItem } from '@langai/contracts';
import type { AuthService } from '../auth/authService';
import type { ServerConfig } from '../config';
import type { ServerRepository } from '../db/repository';

export interface AiExamplesRequest {
  word: string;
  lemma?: string;
  sourceLang: string;
  nativeLang: string;
  partOfSpeech?: string;
  count: number;
}

export type AiExamplesProvider = (req: AiExamplesRequest) => Promise<ProAiExampleItem[]>;

const aiExamplesBodySchema = z.object({
  word: z.string().trim().min(1).max(120),
  lemma: z.string().trim().min(1).max(120).optional(),
  sourceLang: z.string().trim().min(2).max(12),
  nativeLang: z.string().trim().min(2).max(12),
  partOfSpeech: z.string().trim().min(1).max(40).optional(),
  count: z.number().int().min(1).max(6).default(3)
});

const openAiExampleItemSchema = z.object({
  level: z.string().min(1),
  source: z.string().min(1),
  translation: z.string().min(1),
  note: z.string().optional()
});

const openAiResponseSchema = z.object({
  examples: z.array(openAiExampleItemSchema).min(1)
});

function buildFallbackAcademicExamples(req: AiExamplesRequest): ProAiExampleItem[] {
  const target = req.lemma || req.word;
  const templates: readonly ProAiExampleItem[] = [
    {
      level: 'A2',
      source: `I everyday speech, people often use "${target}" in clear, direct sentences.`,
      translation: `[${req.nativeLang}] Everyday usage example for "${target}" (${req.sourceLang}).`,
      note: 'High-frequency everyday register.'
    },
    {
      level: 'B1',
      source: `During the discussion, the speaker chose "${target}" to express the nuance accurately.`,
      translation: `[${req.nativeLang}] Conversational context highlighting "${target}".`,
      note: 'Natural spoken context.'
    },
    {
      level: 'B2',
      source: `In formal writing, "${target}" frequently appears alongside structured qualifiers.`,
      translation: `[${req.nativeLang}] Academic and editorial usage of "${target}".`,
      note: req.partOfSpeech ? `Part of speech: ${req.partOfSpeech}.` : 'Structured register.'
    },
    {
      level: 'C1',
      source: `Subtle shifts in tone emerge when "${target}" is placed at the start of the clause.`,
      translation: `[${req.nativeLang}] Advanced stylistic placement of "${target}".`,
      note: 'Advanced syntax.'
    }
  ];
  return templates.slice(0, req.count).map((item) => ({ ...item }));
}

async function fetchOpenAiExamples(
  config: ServerConfig,
  req: AiExamplesRequest
): Promise<ProAiExampleItem[]> {
  if (!config.openaiApiKey) {
    return buildFallbackAcademicExamples(req);
  }

  const baseUrl = config.openaiBaseUrl.replace(/\/+$/, '');
  const prompt = [
    `Generate ${req.count} graded example sentences (CEFR levels A2, B1, B2) for the ${req.sourceLang} word "${req.lemma || req.word}"`,
    req.partOfSpeech ? `(${req.partOfSpeech})` : '',
    `with natural translations into ${req.nativeLang}.`,
    'Return strict JSON: {"examples":[{"level":"A2","source":"...","translation":"...","note":"..."}]}'
  ]
    .filter(Boolean)
    .join(' ');

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openaiApiKey}`
    },
    body: JSON.stringify({
      model: config.openaiModel,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a concise lexicographer returning valid JSON only.'
        },
        {
          role: 'user',
          content: prompt
        }
      ]
    })
  });

  if (!response.ok) {
    return buildFallbackAcademicExamples(req);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    return buildFallbackAcademicExamples(req);
  }

  try {
    const parsed = openAiResponseSchema.safeParse(JSON.parse(content));
    if (!parsed.success) {
      return buildFallbackAcademicExamples(req);
    }
    return parsed.data.examples.slice(0, req.count);
  } catch {
    return buildFallbackAcademicExamples(req);
  }
}

export interface AiRoutesDeps {
  repository: ServerRepository;
  authService: AuthService;
  config: ServerConfig;
  aiExamplesProvider?: AiExamplesProvider;
}

export async function registerAiRoutes(
  fastify: FastifyInstance,
  deps: AiRoutesDeps
): Promise<void> {
  const { repository, authService, config, aiExamplesProvider } = deps;
  const proAccess = [authService.requireAuth, authService.requireRoles(['pro', 'admin'])];

  fastify.post('/api/v1/ai/examples', { preHandler: proAccess }, async (request, reply) => {
    const parsed = aiExamplesBodySchema.safeParse(request.body);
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

    if (user.aiMonthlyUsed >= user.aiMonthlyQuota) {
      return reply.code(429).send({
        error: 'Monthly AI quota exceeded',
        quotaRemaining: 0
      });
    }

    const reqPayload: AiExamplesRequest = {
      word: parsed.data.word,
      lemma: parsed.data.lemma,
      sourceLang: parsed.data.sourceLang,
      nativeLang: parsed.data.nativeLang,
      partOfSpeech: parsed.data.partOfSpeech,
      count: parsed.data.count
    };

    const examples = aiExamplesProvider
      ? await aiExamplesProvider(reqPayload)
      : await fetchOpenAiExamples(config, reqPayload);

    const updatedUser = await repository.incrementAiUsage(user.id, 1);
    const used = updatedUser ? updatedUser.aiMonthlyUsed : user.aiMonthlyUsed + 1;
    const quota = updatedUser ? updatedUser.aiMonthlyQuota : user.aiMonthlyQuota;
    const quotaRemaining = Math.max(0, quota - used);

    return reply.code(200).send({
      examples,
      quotaRemaining
    });
  });
}
