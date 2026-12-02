import type {
  LexiconEntry,
  LexiconExample,
  LexiconForm,
  LexiconSense,
} from '@langai/contracts';
import {
  buildLexiconEntryId,
  mergeLexiconEntries,
  normalizeLemma,
} from './normalizer';

interface KaikkiSound {
  ipa?: unknown;
  mp3_url?: unknown;
  ogg_url?: unknown;
}

interface KaikkiForm {
  form?: unknown;
  tags?: unknown;
}

interface KaikkiExample {
  text?: unknown;
  english?: unknown;
  translation?: unknown;
}

interface KaikkiSynonym {
  word?: unknown;
}

interface KaikkiSense {
  glosses?: unknown;
  raw_glosses?: unknown;
  examples?: unknown;
  synonyms?: unknown;
  tags?: unknown;
}

interface KaikkiTranslation {
  code?: unknown;
  lang_code?: unknown;
  word?: unknown;
}

interface KaikkiHeadTemplate {
  name?: unknown;
  expansion?: unknown;
  args?: unknown;
}

interface KaikkiRecord {
  word?: unknown;
  lang_code?: unknown;
  lang?: unknown;
  pos?: unknown;
  sounds?: unknown;
  forms?: unknown;
  senses?: unknown;
  synonyms?: unknown;
  translations?: unknown;
  head_templates?: unknown;
}

const IGNORED_FORM_TAGS = new Set([
  'table-tags',
  'inflection-template',
  'class',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const str = asNonEmptyString(item);
    if (str) result.push(str);
  }
  return result;
}

function extractGenderFromTags(tags: readonly string[]): string | undefined {
  for (const rawTag of tags) {
    const tag = rawTag.toLowerCase();
    if (tag === 'common' || tag === 'common-gender' || tag === 'utrum') {
      return 'en';
    }
    if (tag === 'neuter' || tag === 'neuter-gender' || tag === 'neutrum') {
      return 'ett';
    }
  }
  return undefined;
}

function extractGenderFromHeadTemplates(
  headTemplates: unknown,
  lang: string
): string | undefined {
  if (!Array.isArray(headTemplates)) return undefined;
  for (const rawTemplate of headTemplates) {
    if (!isRecord(rawTemplate)) continue;
    const tpl = rawTemplate as KaikkiHeadTemplate;

    if (isRecord(tpl.args)) {
      for (const val of Object.values(tpl.args)) {
        const str = asNonEmptyString(val)?.toLowerCase();
        if (!str) continue;
        if (str === 'common' || (lang === 'sv' && str === 'c')) return 'en';
        if (str === 'neuter' || (lang === 'sv' && str === 'n')) return 'ett';
      }
    }

    const expansion = asNonEmptyString(tpl.expansion)?.toLowerCase();
    if (expansion) {
      if (/\bcommon\b/.test(expansion) || /\ben\s+\S+/.test(expansion)) {
        return 'en';
      }
      if (/\bneuter\b/.test(expansion) || /\bett\s+\S+/.test(expansion)) {
        return 'ett';
      }
    }
  }
  return undefined;
}

export function parseKaikkiJsonlLine(line: string): LexiconEntry | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) return null;
  const record = parsed as KaikkiRecord;

  const lemma = asNonEmptyString(record.word);
  if (!lemma) return null;

  const rawLang = asNonEmptyString(record.lang_code) ?? asNonEmptyString(record.lang);
  if (!rawLang) return null;
  const lang = rawLang.toLowerCase();

  const partOfSpeech = asNonEmptyString(record.pos)?.toLowerCase();

  let ipa: string | undefined;
  let audioUrl: string | undefined;

  if (Array.isArray(record.sounds)) {
    for (const rawSound of record.sounds) {
      if (!isRecord(rawSound)) continue;
      const sound = rawSound as KaikkiSound;
      if (!ipa) {
        ipa = asNonEmptyString(sound.ipa);
      }
      if (!audioUrl) {
        audioUrl = asNonEmptyString(sound.mp3_url) ?? asNonEmptyString(sound.ogg_url);
      } else if (!audioUrl.endsWith('.mp3')) {
        const mp3 = asNonEmptyString(sound.mp3_url);
        if (mp3) audioUrl = mp3;
      }
    }
  }

  const forms: LexiconForm[] = [];
  let gender: string | undefined;

  if (Array.isArray(record.forms)) {
    for (const rawForm of record.forms) {
      if (!isRecord(rawForm)) continue;
      const formObj = rawForm as KaikkiForm;
      const form = asNonEmptyString(formObj.form);
      if (!form) continue;
      const tags = asStringArray(formObj.tags);
      if (tags.some((t) => IGNORED_FORM_TAGS.has(t.toLowerCase()))) {
        continue;
      }
      if (!gender) {
        gender = extractGenderFromTags(tags);
      }
      forms.push({ form, tags });
    }
  }

  const senses: LexiconSense[] = [];
  const allExamples: LexiconExample[] = [];
  const allSynonyms: string[] = [];
  const translations: Record<string, string[]> = {};

  if (Array.isArray(record.senses)) {
    for (const rawSense of record.senses) {
      if (!isRecord(rawSense)) continue;
      const senseObj = rawSense as KaikkiSense;

      const senseTags = asStringArray(senseObj.tags);
      if (!gender) {
        gender = extractGenderFromTags(senseTags);
      }

      const glosses = asStringArray(senseObj.glosses);
      const rawGlosses = asStringArray(senseObj.raw_glosses);
      const effectiveGlosses = glosses.length > 0 ? glosses : rawGlosses;
      const definition = effectiveGlosses[0];

      const senseExamples: LexiconExample[] = [];
      if (Array.isArray(senseObj.examples)) {
        for (const rawEx of senseObj.examples) {
          if (!isRecord(rawEx)) continue;
          const exObj = rawEx as KaikkiExample;
          const sourceText = asNonEmptyString(exObj.text);
          if (!sourceText) continue;
          const translationText =
            asNonEmptyString(exObj.english) ?? asNonEmptyString(exObj.translation);
          const example: LexiconExample = {
            sourceText,
            ...(translationText ? { translationText } : {}),
            source: 'kaikki',
          };
          senseExamples.push(example);
          allExamples.push(example);
        }
      }

      const senseSynonyms: string[] = [];
      if (Array.isArray(senseObj.synonyms)) {
        for (const rawSyn of senseObj.synonyms) {
          if (!isRecord(rawSyn)) continue;
          const synWord = asNonEmptyString((rawSyn as KaikkiSynonym).word);
          if (synWord) {
            senseSynonyms.push(synWord);
            allSynonyms.push(synWord);
          }
        }
      }

      if (definition) {
        const senseTranslations = lang !== 'en' ? effectiveGlosses : [];
        if (lang !== 'en' && effectiveGlosses.length > 0) {
          translations.en = [...(translations.en ?? []), ...effectiveGlosses];
        }
        senses.push({
          definition,
          translations: senseTranslations,
          examples: senseExamples,
          ...(senseSynonyms.length > 0 ? { synonyms: senseSynonyms } : {}),
        });
      }
    }
  }

  if (Array.isArray(record.synonyms)) {
    for (const rawSyn of record.synonyms) {
      if (!isRecord(rawSyn)) continue;
      const synWord = asNonEmptyString((rawSyn as KaikkiSynonym).word);
      if (synWord) allSynonyms.push(synWord);
    }
  }

  if (Array.isArray(record.translations)) {
    for (const rawTr of record.translations) {
      if (!isRecord(rawTr)) continue;
      const tr = rawTr as KaikkiTranslation;
      const code = (
        asNonEmptyString(tr.lang_code) ?? asNonEmptyString(tr.code)
      )?.toLowerCase();
      const word = asNonEmptyString(tr.word);
      if (code && word) {
        translations[code] = [...(translations[code] ?? []), word];
      }
    }
  }

  if (!gender) {
    gender = extractGenderFromHeadTemplates(record.head_templates, lang);
  }

  return {
    id: buildLexiconEntryId(lang, lemma),
    lang,
    lemma,
    normalizedLemma: normalizeLemma(lemma),
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(gender ? { gender } : {}),
    ...(ipa ? { ipa } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    forms,
    translations,
    senses,
    synonyms: allSynonyms,
    idioms: [],
    examples: allExamples,
    sources: ['kaikki'],
    updatedAt: new Date().toISOString(),
  };
}

export function parseKaikkiJsonl(jsonl: string): LexiconEntry[] {
  const mergedById = new Map<string, LexiconEntry>();
  const lines = jsonl.split(/\r?\n/);

  for (const line of lines) {
    const entry = parseKaikkiJsonlLine(line);
    if (!entry) continue;
    const existing = mergedById.get(entry.id);
    mergedById.set(entry.id, existing ? mergeLexiconEntries(existing, entry) : entry);
  }

  return Array.from(mergedById.values());
}
