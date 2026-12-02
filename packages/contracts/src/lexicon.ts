export type LexiconSource = 'folkets' | 'kaikki' | 'wordnet' | 'korp' | 'seed';

export interface LexiconForm {
  form: string;
  tags: string[];
}

export interface LexiconExample {
  id?: string;
  sourceText: string;
  translationText?: string;
  source: LexiconSource;
  corpus?: string;
}

export interface LexiconIdiom {
  expression: string;
  translation?: string;
  explanation?: string;
  source: LexiconSource;
}

export interface LexiconSense {
  definition: string;
  translations: string[];
  examples: LexiconExample[];
  synonyms?: string[];
}

export interface LexiconEntry {
  id: string;
  lang: string;
  lemma: string;
  normalizedLemma: string;
  partOfSpeech?: string;
  gender?: string;
  ipa?: string;
  audioUrl?: string;
  forms: LexiconForm[];
  translations: Record<string, string[]>;
  senses: LexiconSense[];
  synonyms: string[];
  idioms: LexiconIdiom[];
  examples: LexiconExample[];
  sources: LexiconSource[];
  updatedAt: string;
}
