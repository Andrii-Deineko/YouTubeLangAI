import type {
  LexiconEntry,
  LexiconExample,
  LexiconForm,
  LexiconIdiom,
  LexiconSense,
  LexiconSource,
} from '@langai/contracts';

export function normalizeLemma(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function buildLexiconEntryId(lang: string, lemma: string): string {
  return `${lang.trim().toLowerCase()}:${normalizeLemma(lemma)}`;
}

function dedupeStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const key = normalizeLemma(cleaned);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function mergeForms(base: readonly LexiconForm[], incoming: readonly LexiconForm[]): LexiconForm[] {
  const map = new Map<string, LexiconForm>();
  for (const item of [...base, ...incoming]) {
    const form = item.form.trim();
    if (!form) continue;
    const key = normalizeLemma(form);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        form,
        tags: dedupeStrings(item.tags),
      });
    } else {
      existing.tags = dedupeStrings([...existing.tags, ...item.tags]);
    }
  }
  return Array.from(map.values());
}

function mergeTranslations(
  base: Record<string, string[]>,
  incoming: Record<string, string[]>
): Record<string, string[]> {
  const merged: Record<string, string[]> = {};
  const langs = new Set([...Object.keys(base), ...Object.keys(incoming)]);
  for (const lang of langs) {
    const normalizedLang = lang.trim().toLowerCase();
    if (!normalizedLang) continue;
    const combined = dedupeStrings([
      ...(merged[normalizedLang] ?? []),
      ...(base[lang] ?? []),
      ...(incoming[lang] ?? []),
    ]);
    if (combined.length > 0) {
      merged[normalizedLang] = combined;
    }
  }
  return merged;
}

function mergeExamples(
  base: readonly LexiconExample[],
  incoming: readonly LexiconExample[]
): LexiconExample[] {
  const map = new Map<string, LexiconExample>();
  for (const ex of [...base, ...incoming]) {
    const sourceText = ex.sourceText.trim();
    if (!sourceText) continue;
    const key = normalizeLemma(sourceText);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        ...(ex.id ? { id: ex.id } : {}),
        sourceText,
        ...(ex.translationText?.trim() ? { translationText: ex.translationText.trim() } : {}),
        source: ex.source,
        ...(ex.corpus?.trim() ? { corpus: ex.corpus.trim() } : {}),
      });
    } else {
      if (!existing.id && ex.id) existing.id = ex.id;
      if (!existing.translationText && ex.translationText?.trim()) {
        existing.translationText = ex.translationText.trim();
      }
      if (!existing.corpus && ex.corpus?.trim()) {
        existing.corpus = ex.corpus.trim();
      }
    }
  }
  return Array.from(map.values());
}

function mergeIdioms(
  base: readonly LexiconIdiom[],
  incoming: readonly LexiconIdiom[]
): LexiconIdiom[] {
  const map = new Map<string, LexiconIdiom>();
  for (const idiom of [...base, ...incoming]) {
    const expression = idiom.expression.trim();
    if (!expression) continue;
    const key = normalizeLemma(expression);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        expression,
        ...(idiom.translation?.trim() ? { translation: idiom.translation.trim() } : {}),
        ...(idiom.explanation?.trim() ? { explanation: idiom.explanation.trim() } : {}),
        source: idiom.source,
      });
    } else {
      if (!existing.translation && idiom.translation?.trim()) {
        existing.translation = idiom.translation.trim();
      }
      if (!existing.explanation && idiom.explanation?.trim()) {
        existing.explanation = idiom.explanation.trim();
      }
    }
  }
  return Array.from(map.values());
}

function mergeSenses(
  base: readonly LexiconSense[],
  incoming: readonly LexiconSense[]
): LexiconSense[] {
  const map = new Map<string, LexiconSense>();
  for (const sense of [...base, ...incoming]) {
    const definition = sense.definition.trim();
    if (!definition) continue;
    const key = normalizeLemma(definition);
    const existing = map.get(key);
    if (!existing) {
      const synonyms = sense.synonyms ? dedupeStrings(sense.synonyms) : undefined;
      map.set(key, {
        definition,
        translations: dedupeStrings(sense.translations),
        examples: mergeExamples([], sense.examples),
        ...(synonyms && synonyms.length > 0 ? { synonyms } : {}),
      });
    } else {
      existing.translations = dedupeStrings([...existing.translations, ...sense.translations]);
      existing.examples = mergeExamples(existing.examples, sense.examples);
      const mergedSynonyms = dedupeStrings([
        ...(existing.synonyms ?? []),
        ...(sense.synonyms ?? []),
      ]);
      if (mergedSynonyms.length > 0) {
        existing.synonyms = mergedSynonyms;
      }
    }
  }
  return Array.from(map.values());
}

function mergeSources(
  base: readonly LexiconSource[],
  incoming: readonly LexiconSource[]
): LexiconSource[] {
  const seen = new Set<LexiconSource>();
  const result: LexiconSource[] = [];
  for (const source of [...base, ...incoming]) {
    if (seen.has(source)) continue;
    seen.add(source);
    result.push(source);
  }
  return result;
}

function pickBestIpa(base?: string, incoming?: string): string | undefined {
  const a = base?.trim();
  const b = incoming?.trim();
  if (!a) return b || undefined;
  if (!b) return a;
  const aFormatted = a.startsWith('/') || a.startsWith('[');
  const bFormatted = b.startsWith('/') || b.startsWith('[');
  if (!aFormatted && bFormatted) return b;
  return a;
}

function pickBestString(base?: string, incoming?: string): string | undefined {
  const a = base?.trim();
  if (a) return a;
  const b = incoming?.trim();
  return b || undefined;
}

function pickLatestTimestamp(base: string, incoming: string): string {
  const a = Date.parse(base);
  const b = Date.parse(incoming);
  if (Number.isNaN(a) && Number.isNaN(b)) {
    return new Date().toISOString();
  }
  if (Number.isNaN(a)) return incoming;
  if (Number.isNaN(b)) return base;
  return b >= a ? incoming : base;
}

export function mergeLexiconEntries(base: LexiconEntry, incoming: LexiconEntry): LexiconEntry {
  const lang = base.lang.trim().toLowerCase() || incoming.lang.trim().toLowerCase();
  const lemma = base.lemma.trim() || incoming.lemma.trim();
  const normalizedLemma = normalizeLemma(lemma);
  const id = buildLexiconEntryId(lang, lemma);

  const partOfSpeech = pickBestString(base.partOfSpeech, incoming.partOfSpeech);
  const gender = pickBestString(base.gender, incoming.gender);
  const ipa = pickBestIpa(base.ipa, incoming.ipa);
  const audioUrl = pickBestString(base.audioUrl, incoming.audioUrl);

  return {
    id,
    lang,
    lemma,
    normalizedLemma,
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(gender ? { gender } : {}),
    ...(ipa ? { ipa } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    forms: mergeForms(base.forms, incoming.forms),
    translations: mergeTranslations(base.translations, incoming.translations),
    senses: mergeSenses(base.senses, incoming.senses),
    synonyms: dedupeStrings([...base.synonyms, ...incoming.synonyms]),
    idioms: mergeIdioms(base.idioms, incoming.idioms),
    examples: mergeExamples(base.examples, incoming.examples),
    sources: mergeSources(base.sources, incoming.sources),
    updatedAt: pickLatestTimestamp(base.updatedAt, incoming.updatedAt),
  };
}
