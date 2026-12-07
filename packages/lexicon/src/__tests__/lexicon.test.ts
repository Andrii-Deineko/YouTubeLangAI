import { describe, expect, it, vi } from 'vitest';
import type { LexiconEntry } from '@langai/contracts';
import {
  SEED_LEXICON_ENTRIES,
  buildLexiconEntryId,
  fetchKorpExamples,
  findSeedLexiconEntry,
  mergeLexiconEntries,
  normalizeLemma,
  parseFolketsStream,
  parseFolketsXml,
  parseKaikkiJsonl,
  parseKaikkiJsonlLine,
  parseWordnetJson,
  searchSeedLexicon,
} from '../index';

describe('normalizer & mergeLexiconEntries', () => {
  it('normalizes lemmas with NFKC, trim, lowercase, and whitespace collapse', () => {
    expect(normalizeLemma('  Förut\u00A0\u00A0sättning  ')).toBe('förut sättning');
    expect(normalizeLemma('  HYPOTHESIS \t\n ')).toBe('hypothesis');
    expect(buildLexiconEntryId('SV', '  Förutsättning  ')).toBe('sv:förutsättning');
  });

  it('merges lexicon entries while deduplicating collections and preserving best metadata', () => {
    const base: LexiconEntry = {
      id: 'sv:förutsättning',
      lang: 'sv',
      lemma: 'förutsättning',
      normalizedLemma: 'förutsättning',
      partOfSpeech: 'noun',
      ipa: 'føːrʉtˌsɛtnɪŋ',
      forms: [
        { form: 'förutsättningen', tags: ['singular'] },
        { form: 'förutsättningar', tags: ['plural'] },
      ],
      translations: { en: ['prerequisite', 'condition'] },
      senses: [
        {
          definition: 'A required precondition',
          translations: ['prerequisite'],
          examples: [
            {
              sourceText: 'Det är en förutsättning.',
              source: 'folkets',
            },
          ],
          synonyms: ['villkor'],
        },
      ],
      synonyms: ['villkor'],
      idioms: [
        {
          expression: 'under förutsättning att',
          source: 'folkets',
        },
      ],
      examples: [
        {
          sourceText: 'Det är en förutsättning.',
          source: 'folkets',
        },
      ],
      sources: ['folkets'],
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const incoming: LexiconEntry = {
      id: 'sv:förutsättning',
      lang: 'sv',
      lemma: 'förutsättning',
      normalizedLemma: 'förutsättning',
      gender: 'en',
      ipa: '/ˈføːrʉtˌsɛtnɪŋ/',
      audioUrl: 'https://upload.wikimedia.org/example/forutsattning.mp3',
      forms: [
        { form: 'förutsättningen', tags: ['definite'] },
        { form: 'förutsättningarna', tags: ['plural', 'definite'] },
      ],
      translations: {
        en: ['Prerequisite', 'assumption'],
        uk: ['передумова'],
      },
      senses: [
        {
          definition: 'A required precondition',
          translations: ['precondition'],
          examples: [
            {
              sourceText: 'Det är en förutsättning.',
              translationText: 'It is a prerequisite.',
              source: 'kaikki',
            },
          ],
          synonyms: ['krav'],
        },
      ],
      synonyms: ['Villkor', 'krav'],
      idioms: [
        {
          expression: 'under förutsättning att',
          translation: 'provided that',
          source: 'kaikki',
        },
      ],
      examples: [
        {
          sourceText: 'Det är en förutsättning.',
          translationText: 'It is a prerequisite.',
          source: 'kaikki',
        },
      ],
      sources: ['kaikki'],
      updatedAt: '2026-02-01T00:00:00.000Z',
    };

    const merged = mergeLexiconEntries(base, incoming);
    expect(merged.gender).toBe('en');
    expect(merged.ipa).toBe('/ˈføːrʉtˌsɛtnɪŋ/');
    expect(merged.audioUrl).toBe('https://upload.wikimedia.org/example/forutsattning.mp3');
    expect(merged.partOfSpeech).toBe('noun');
    expect(merged.forms).toHaveLength(3);
    const defForm = merged.forms.find((f) => f.form === 'förutsättningen');
    expect(defForm?.tags).toEqual(['singular', 'definite']);
    expect(merged.translations.en).toEqual(['prerequisite', 'condition', 'assumption']);
    expect(merged.translations.uk).toEqual(['передумова']);
    expect(merged.synonyms).toEqual(['villkor', 'krav']);
    expect(merged.idioms).toHaveLength(1);
    expect(merged.idioms[0]?.translation).toBe('provided that');
    expect(merged.examples).toHaveLength(1);
    expect(merged.examples[0]?.translationText).toBe('It is a prerequisite.');
    expect(merged.sources).toEqual(['folkets', 'kaikki']);
    expect(merged.updatedAt).toBe('2026-02-01T00:00:00.000Z');
  });
});

describe('folketsParser', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<dictionary>
  <word value="förutsättning" class="nn" lang="sv">
    <phonetic value="ˈføːrʉtˌsɛtnɪŋ"/>
    <translation value="prerequisite"/>
    <translation value="condition"/>
    <paradigm>
      <inflection value="en förutsättning"/>
      <inflection value="förutsättningen"/>
      <inflection value="förutsättningar"/>
    </paradigm>
    <synonym value="villkor"/>
    <idiom value="under förutsättning att">
      <translation value="provided that"/>
    </idiom>
    <example value="Det är en viktig förutsättning.">
      <translation value="It is an important prerequisite."/>
    </example>
  </word>
  <word value="undersöka" class="vb" lang="sv">
    <phonetic value="ˈɵndɛrˌsøːka"/>
    <translation value="investigate"/>
    <paradigm>
      <inflection value="undersöker"/>
      <inflection value="undersökte"/>
    </paradigm>
  </word>
</dictionary>`;

  it('parses Folkets XML document into LexiconEntry array', () => {
    const entries = parseFolketsXml(sampleXml);
    expect(entries).toHaveLength(2);

    const first = entries[0];
    expect(first?.id).toBe('sv:förutsättning');
    expect(first?.partOfSpeech).toBe('noun');
    expect(first?.gender).toBe('en');
    expect(first?.ipa).toBe('/ˈføːrʉtˌsɛtnɪŋ/');
    expect(first?.translations.en).toEqual(['prerequisite', 'condition']);
    expect(first?.forms.map((f) => f.form)).toEqual([
      'en förutsättning',
      'förutsättningen',
      'förutsättningar',
    ]);
    expect(first?.synonyms).toEqual(['villkor']);
    expect(first?.idioms).toEqual([
      {
        expression: 'under förutsättning att',
        translation: 'provided that',
        source: 'folkets',
      },
    ]);
    expect(first?.examples).toEqual([
      {
        sourceText: 'Det är en viktig förutsättning.',
        translationText: 'It is an important prerequisite.',
        source: 'folkets',
      },
    ]);
    expect(first?.sources).toEqual(['folkets']);
  });

  it('streams Folkets XML across arbitrarily split chunks', async () => {
    async function* chunkedXml(): AsyncGenerator<string> {
      const chunkSize = 23;
      for (let i = 0; i < sampleXml.length; i += chunkSize) {
        yield sampleXml.slice(i, i + chunkSize);
      }
    }

    const streamed: LexiconEntry[] = [];
    for await (const entry of parseFolketsStream(chunkedXml())) {
      streamed.push(entry);
    }

    expect(streamed).toHaveLength(2);
    expect(streamed[0]?.id).toBe('sv:förutsättning');
    expect(streamed[1]?.id).toBe('sv:undersöka');
    expect(streamed[1]?.partOfSpeech).toBe('verb');
  });
});

describe('kaikkiParser', () => {
  it('parses a Kaikki JSONL line with IPA, audioUrl, forms, gender, and senses', () => {
    const line = JSON.stringify({
      word: 'sammanhang',
      lang_code: 'sv',
      pos: 'noun',
      head_templates: [{ name: 'sv-noun', args: { '1': 'n' }, expansion: 'sammanhang n' }],
      sounds: [
        { ipa: '/ˈsamːanˌhaŋ/' },
        { ogg_url: 'https://example.org/sammanhang.ogg', mp3_url: 'https://example.org/sammanhang.mp3' },
      ],
      forms: [
        { form: 'sammanhanget', tags: ['definite', 'singular', 'neuter'] },
        { form: 'declension-template', tags: ['table-tags'] },
      ],
      senses: [
        {
          glosses: ['context', 'connection'],
          examples: [
            {
              text: 'Se ordet i sitt sammanhang.',
              english: 'See the word in its context.',
            },
          ],
          synonyms: [{ word: 'kontext' }],
        },
      ],
    });

    const entry = parseKaikkiJsonlLine(line);
    expect(entry).not.toBeNull();
    expect(entry?.id).toBe('sv:sammanhang');
    expect(entry?.gender).toBe('ett');
    expect(entry?.ipa).toBe('/ˈsamːanˌhaŋ/');
    expect(entry?.audioUrl).toBe('https://example.org/sammanhang.mp3');
    expect(entry?.forms).toEqual([
      { form: 'sammanhanget', tags: ['definite', 'singular', 'neuter'] },
    ]);
    expect(entry?.senses).toHaveLength(1);
    expect(entry?.senses[0]?.definition).toBe('context');
    expect(entry?.examples[0]?.translationText).toBe('See the word in its context.');
    expect(entry?.synonyms).toEqual(['kontext']);
    expect(entry?.translations.en).toEqual(['context', 'connection']);
    expect(entry?.sources).toEqual(['kaikki']);
  });

  it('merges duplicate lemmas across multiple Kaikki JSONL lines and skips invalid lines', () => {
    const jsonl = [
      'not valid json',
      JSON.stringify({
        word: 'bevis',
        lang_code: 'sv',
        pos: 'noun',
        sounds: [{ ipa: '/bɛˈviːs/' }],
        senses: [{ glosses: ['proof'] }],
      }),
      JSON.stringify({
        word: 'bevis',
        lang_code: 'sv',
        pos: 'noun',
        sounds: [{ ogg_url: 'https://example.org/bevis.ogg' }],
        senses: [{ glosses: ['evidence'] }],
      }),
    ].join('\n');

    const entries = parseKaikkiJsonl(jsonl);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.ipa).toBe('/bɛˈviːs/');
    expect(entries[0]?.audioUrl).toBe('https://example.org/bevis.ogg');
    expect(entries[0]?.senses).toHaveLength(2);
  });
});

describe('wordnetParser', () => {
  it('parses Open English WordNet JSON array and JSONL formats', () => {
    const jsonArray = JSON.stringify([
      {
        lemma: 'empirical',
        pos: 'a',
        definitions: ['derived from experiment and observation rather than theory'],
        synonyms: ['observational', 'experimental'],
        examples: ['an empirical basis for an ethical theory'],
      },
    ]);

    const arrayEntries = parseWordnetJson(jsonArray);
    expect(arrayEntries).toHaveLength(1);
    expect(arrayEntries[0]?.id).toBe('en:empirical');
    expect(arrayEntries[0]?.lang).toBe('en');
    expect(arrayEntries[0]?.partOfSpeech).toBe('adj');
    expect(arrayEntries[0]?.sources).toEqual(['wordnet']);
    expect(arrayEntries[0]?.synonyms).toEqual(['observational', 'experimental']);
    expect(arrayEntries[0]?.examples[0]?.sourceText).toBe('an empirical basis for an ethical theory');

    const jsonl = [
      JSON.stringify({
        lemma: 'hypothesis',
        pos: 'n',
        definitions: ['a tentative insight into the natural world'],
        synonyms: ['possibility', 'theory'],
        examples: ['the experiment confirmed the hypothesis'],
      }),
      JSON.stringify({
        lemma: 'evaluate',
        pos: 'v',
        definitions: ['form a critical opinion of'],
        synonyms: ['assess'],
        examples: ['evaluate the performance of the algorithm'],
      }),
    ].join('\n');

    const jsonlEntries = parseWordnetJson(jsonl);
    expect(jsonlEntries).toHaveLength(2);
    expect(jsonlEntries.map((e) => e.id)).toEqual(['en:hypothesis', 'en:evaluate']);
  });
});

describe('korpClient', () => {
  it('queries Korp SUC3 corpus and formats punctuated sentences cleanly', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          kwic: [
            {
              tokens: [
                { word: 'En' },
                { word: 'viktig' },
                { word: 'förutsättning' },
                { word: ',' },
                { word: 'menar' },
                { word: 'hon' },
                { word: ',' },
                { word: 'är' },
                { word: 'tillit' },
                { word: '.' },
              ],
            },
            {
              tokens: [
                { word: 'Studien' },
                { word: '(' },
                { word: '2024' },
                { word: ')' },
                { word: 'bekräftar' },
                { word: 'detta' },
                { word: '.' },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const examples = await fetchKorpExamples('förutsättning', {
      limit: 5,
      fetchFn: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(String(mockFetch.mock.calls[0]?.[0] ?? ''));
    expect(calledUrl.origin + calledUrl.pathname).toBe(
      'https://ws.spraakbanken.gu.se/ws/korp/v8/query'
    );
    expect(calledUrl.searchParams.get('corpus')).toBe('SUC3');
    expect(calledUrl.searchParams.get('cqp')).toBe('[lemma contains "förutsättning"]');

    expect(examples).toEqual([
      {
        sourceText: 'En viktig förutsättning, menar hon, är tillit.',
        source: 'korp',
        corpus: 'SUC3',
      },
      {
        sourceText: 'Studien (2024) bekräftar detta.',
        source: 'korp',
        corpus: 'SUC3',
      },
    ]);
  });

  it('returns empty array on HTTP error or empty lemma', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Service Unavailable', { status: 503 })
    );

    expect(await fetchKorpExamples('   ', { fetchFn: mockFetch })).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();

    expect(await fetchKorpExamples('samhälle', { fetchFn: mockFetch })).toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('seedLexiconData', () => {
  it('contains at least 55 rich entries covering 30+ Swedish and 25+ English lemmas', () => {
    expect(SEED_LEXICON_ENTRIES.length).toBeGreaterThanOrEqual(55);

    const svEntries = SEED_LEXICON_ENTRIES.filter((e) => e.lang === 'sv');
    const enEntries = SEED_LEXICON_ENTRIES.filter((e) => e.lang === 'en');

    expect(svEntries.length).toBeGreaterThanOrEqual(30);
    expect(enEntries.length).toBeGreaterThanOrEqual(25);

    for (const entry of SEED_LEXICON_ENTRIES) {
      expect(entry.ipa).toBeTruthy();
      expect(entry.partOfSpeech).toBeTruthy();
      expect(entry.forms.length).toBeGreaterThan(0);
      expect(entry.senses.length).toBeGreaterThan(0);
      expect(entry.examples.length).toBeGreaterThan(0);
      expect(entry.sources).toContain('seed');
      if (entry.lang === 'sv') {
        expect(entry.translations.en?.length).toBeGreaterThan(0);
        expect(entry.translations.uk?.length).toBeGreaterThan(0);
      } else {
        expect(entry.translations.uk?.length).toBeGreaterThan(0);
        expect(entry.translations.sv?.length).toBeGreaterThan(0);
      }
    }
  });

  it('includes förutsättning with full Swedish forms, IPA, idioms, and examples', () => {
    const entry = findSeedLexiconEntry('sv', 'förutsättning');
    expect(entry).not.toBeNull();
    expect(entry?.gender).toBe('en');
    expect(entry?.ipa).toBeTruthy();
    expect(entry?.forms.map((f) => f.form)).toEqual([
      'en förutsättning',
      'förutsättningen',
      'förutsättningar',
      'förutsättningarna',
    ]);
    expect(entry?.idioms.length).toBeGreaterThan(0);
    expect(entry?.examples.length).toBeGreaterThan(0);

    // Also supports lookup by inflected form
    expect(findSeedLexiconEntry('sv', 'förutsättningarna')?.id).toBe('sv:förutsättning');
  });

  it('supports lookup and search for both Swedish and English entries', () => {
    const enEntry = findSeedLexiconEntry('en', 'Hypothesis');
    expect(enEntry?.id).toBe('en:hypothesis');
    expect(enEntry?.translations.uk).toContain('гіпотеза');

    const svSearch = searchSeedLexicon('förutsätt', 'sv');
    expect(svSearch[0]?.id).toBe('sv:förutsättning');

    const enSearch = searchSeedLexicon('empirical', 'en');
    expect(enSearch[0]?.id).toBe('en:empirical');

    const translationSearch = searchSeedLexicon('передумова');
    expect(translationSearch.length).toBeGreaterThanOrEqual(2);
  });
});
