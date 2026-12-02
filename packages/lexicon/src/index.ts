export {
  normalizeLemma,
  buildLexiconEntryId,
  mergeLexiconEntries,
} from './normalizer';

export {
  parseFolketsXml,
  parseFolketsStream,
} from './folketsParser';

export {
  parseKaikkiJsonlLine,
  parseKaikkiJsonl,
} from './kaikkiParser';

export {
  parseWordnetJson,
} from './wordnetParser';

export {
  fetchKorpExamples,
  escapeCqpValue,
  joinKorpTokens,
  type KorpClientOptions,
} from './korpClient';

export {
  SEED_LEXICON_ENTRIES,
  findSeedLexiconEntry,
  searchSeedLexicon,
} from './seedLexiconData';
