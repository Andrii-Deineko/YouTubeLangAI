import { XMLParser } from 'fast-xml-parser';
import type {
  LexiconEntry,
  LexiconExample,
  LexiconForm,
  LexiconIdiom,
  LexiconSense,
} from '@langai/contracts';
import {
  buildLexiconEntryId,
  mergeLexiconEntries,
  normalizeLemma,
} from './normalizer';

const REPEATABLE_TAGS = new Set([
  'word',
  'phonetic',
  'translation',
  'paradigm',
  'inflection',
  'synonym',
  'idiom',
  'example',
  'definition',
  'explanation',
  'see',
]);

const FOLKETS_POS_MAP: Record<string, string> = {
  nn: 'noun',
  vb: 'verb',
  jj: 'adj',
  ab: 'adv',
  pn: 'pron',
  pp: 'prep',
  kn: 'conj',
  sn: 'conj',
  in: 'intj',
  rg: 'num',
  ro: 'num',
  pm: 'propn',
  abbrev: 'abbrev',
};

interface FolketsValueNode {
  '@_value'?: string;
  '@_comment'?: string;
  translation?: FolketsValueNode[];
}

interface FolketsParadigmNode {
  inflection?: FolketsValueNode[];
}

interface FolketsWordNode {
  '@_value'?: string;
  '@_class'?: string;
  '@_lang'?: string;
  '@_comment'?: string;
  phonetic?: FolketsValueNode[];
  translation?: FolketsValueNode[];
  definition?: FolketsValueNode[];
  explanation?: FolketsValueNode[];
  paradigm?: FolketsParadigmNode[];
  synonym?: FolketsValueNode[];
  idiom?: FolketsValueNode[];
  example?: FolketsValueNode[];
}

interface FolketsParsedDocument {
  dictionary?: {
    word?: FolketsWordNode[];
  };
  word?: FolketsWordNode[];
}

function createFolketsXmlParser(): XMLParser {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: true,
    parseTagValue: false,
    parseAttributeValue: false,
    isArray: (tagName: string): boolean => REPEATABLE_TAGS.has(tagName),
  });
}

function mapFolketsPos(rawClass?: string): string | undefined {
  const cleaned = rawClass?.trim().toLowerCase();
  if (!cleaned) return undefined;
  return FOLKETS_POS_MAP[cleaned] ?? cleaned;
}

function inferSwedishGender(
  lang: string,
  pos: string | undefined,
  forms: readonly LexiconForm[]
): string | undefined {
  if (lang !== 'sv' || pos !== 'noun') return undefined;
  for (const item of forms) {
    const lower = item.form.trim().toLowerCase();
    if (lower.startsWith('en ')) return 'en';
    if (lower.startsWith('ett ')) return 'ett';
  }
  return undefined;
}

function convertWordNode(node: FolketsWordNode, updatedAt: string): LexiconEntry | null {
  const lemma = node['@_value']?.trim();
  if (!lemma) return null;

  const lang = (node['@_lang']?.trim().toLowerCase() || 'sv');
  const targetLang = lang === 'sv' ? 'en' : 'sv';
  const partOfSpeech = mapFolketsPos(node['@_class']);

  const ipaRaw = node.phonetic?.find((p) => Boolean(p['@_value']?.trim()))?.['@_value']?.trim();
  const ipa = ipaRaw
    ? ipaRaw.startsWith('/') || ipaRaw.startsWith('[')
      ? ipaRaw
      : `/${ipaRaw}/`
    : undefined;

  const forms: LexiconForm[] = [];
  for (const paradigm of node.paradigm ?? []) {
    for (const infl of paradigm.inflection ?? []) {
      const value = infl['@_value']?.trim();
      if (!value) continue;
      forms.push({ form: value, tags: ['inflection'] });
    }
  }

  const gender = inferSwedishGender(lang, partOfSpeech, forms);

  const translationValues: string[] = [];
  for (const tr of node.translation ?? []) {
    const value = tr['@_value']?.trim();
    if (value) translationValues.push(value);
  }

  const synonyms: string[] = [];
  for (const syn of node.synonym ?? []) {
    const value = syn['@_value']?.trim();
    if (value) synonyms.push(value);
  }

  const idioms: LexiconIdiom[] = [];
  for (const idiomNode of node.idiom ?? []) {
    const expression = idiomNode['@_value']?.trim();
    if (!expression) continue;
    const idiomTranslation = idiomNode.translation
      ?.map((t) => t['@_value']?.trim())
      .filter((v): v is string => Boolean(v))
      .join('; ');
    idioms.push({
      expression,
      ...(idiomTranslation ? { translation: idiomTranslation } : {}),
      source: 'folkets',
    });
  }

  const examples: LexiconExample[] = [];
  for (const exampleNode of node.example ?? []) {
    const sourceText = exampleNode['@_value']?.trim();
    if (!sourceText) continue;
    const translationText = exampleNode.translation
      ?.map((t) => t['@_value']?.trim())
      .filter((v): v is string => Boolean(v))
      .join('; ');
    examples.push({
      sourceText,
      ...(translationText ? { translationText } : {}),
      source: 'folkets',
    });
  }

  const senses: LexiconSense[] = [];
  const definitions = [
    ...(node.definition ?? []),
    ...(node.explanation ?? []),
  ]
    .map((d) => d['@_value']?.trim())
    .filter((v): v is string => Boolean(v));

  if (definitions.length > 0) {
    for (const def of definitions) {
      senses.push({
        definition: def,
        translations: translationValues,
        examples,
        ...(synonyms.length > 0 ? { synonyms } : {}),
      });
    }
  } else if (translationValues.length > 0) {
    senses.push({
      definition: translationValues.join('; '),
      translations: translationValues,
      examples,
      ...(synonyms.length > 0 ? { synonyms } : {}),
    });
  }

  const translations: Record<string, string[]> =
    translationValues.length > 0 ? { [targetLang]: translationValues } : {};

  return {
    id: buildLexiconEntryId(lang, lemma),
    lang,
    lemma,
    normalizedLemma: normalizeLemma(lemma),
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(gender ? { gender } : {}),
    ...(ipa ? { ipa } : {}),
    forms,
    translations,
    senses,
    synonyms,
    idioms,
    examples,
    sources: ['folkets'],
    updatedAt,
  };
}

export function parseFolketsXml(xml: string): LexiconEntry[] {
  const trimmed = xml.trim();
  if (!trimmed) return [];

  const parser = createFolketsXmlParser();
  const parsed = parser.parse(trimmed) as FolketsParsedDocument;
  const wordNodes = parsed.dictionary?.word ?? parsed.word ?? [];
  if (!Array.isArray(wordNodes) || wordNodes.length === 0) return [];

  const updatedAt = new Date().toISOString();
  const mergedById = new Map<string, LexiconEntry>();

  for (const node of wordNodes) {
    const entry = convertWordNode(node, updatedAt);
    if (!entry) continue;
    const existing = mergedById.get(entry.id);
    mergedById.set(entry.id, existing ? mergeLexiconEntries(existing, entry) : entry);
  }

  return Array.from(mergedById.values());
}

const WORD_TAG_OPEN_REGEX = /<word(?:\s|>|\/)/;

function extractNextWordElement(
  buffer: string
): { element: string; rest: string } | null {
  const openMatch = WORD_TAG_OPEN_REGEX.exec(buffer);
  if (!openMatch || openMatch.index === undefined) {
    return null;
  }

  const startIdx = openMatch.index;
  const openTagEnd = buffer.indexOf('>', startIdx);
  if (openTagEnd === -1) {
    return null;
  }

  // Handle self-closing <word .../>
  if (buffer[openTagEnd - 1] === '/') {
    return {
      element: buffer.slice(startIdx, openTagEnd + 1),
      rest: buffer.slice(openTagEnd + 1),
    };
  }

  const closeTag = '</word>';
  const closeIdx = buffer.indexOf(closeTag, openTagEnd + 1);
  if (closeIdx === -1) {
    return null;
  }

  const endIdx = closeIdx + closeTag.length;
  return {
    element: buffer.slice(startIdx, endIdx),
    rest: buffer.slice(endIdx),
  };
}

export async function* parseFolketsStream(
  chunks: AsyncIterable<string>
): AsyncGenerator<LexiconEntry> {
  const parser = createFolketsXmlParser();
  let buffer = '';

  for await (const chunk of chunks) {
    buffer += chunk;

    while (true) {
      const extracted = extractNextWordElement(buffer);
      if (!extracted) {
        // Prevent unbounded buffer growth before the first <word> tag
        const lastLt = buffer.lastIndexOf('<');
        if (!WORD_TAG_OPEN_REGEX.test(buffer) && lastLt > 0 && buffer.length > 4096) {
          buffer = buffer.slice(lastLt);
        }
        break;
      }

      buffer = extracted.rest;
      const parsed = parser.parse(extracted.element) as FolketsParsedDocument;
      const wordNodes = parsed.word ?? [];
      const updatedAt = new Date().toISOString();

      for (const node of wordNodes) {
        const entry = convertWordNode(node, updatedAt);
        if (entry) {
          yield entry;
        }
      }
    }
  }
}
