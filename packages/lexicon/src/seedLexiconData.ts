import type {
  LexiconEntry,
  LexiconExample,
  LexiconForm,
  LexiconIdiom,
  LexiconSense,
} from '@langai/contracts';
import { buildLexiconEntryId, normalizeLemma } from './normalizer';

const SEED_UPDATED_AT = '2026-01-15T00:00:00.000Z';

interface SeedDraft {
  lang: 'sv' | 'en';
  lemma: string;
  partOfSpeech: string;
  gender?: 'en' | 'ett';
  ipa: string;
  forms: readonly [string, readonly string[]][];
  translations: Record<string, readonly string[]>;
  definition: string;
  synonyms: readonly string[];
  idioms: readonly { expression: string; translation: string; explanation?: string }[];
  examples: readonly { sourceText: string; translationText: string }[];
}

function buildSeedEntry(draft: SeedDraft): LexiconEntry {
  const forms: LexiconForm[] = draft.forms.map(([form, tags]) => ({
    form,
    tags: [...tags],
  }));

  const examples: LexiconExample[] = draft.examples.map((ex, idx) => ({
    id: `seed:${draft.lang}:${normalizeLemma(draft.lemma)}:ex:${idx + 1}`,
    sourceText: ex.sourceText,
    translationText: ex.translationText,
    source: 'seed',
  }));

  const idioms: LexiconIdiom[] = draft.idioms.map((idiom) => ({
    expression: idiom.expression,
    translation: idiom.translation,
    ...(idiom.explanation ? { explanation: idiom.explanation } : {}),
    source: 'seed',
  }));

  const translations: Record<string, string[]> = {};
  for (const [k, vals] of Object.entries(draft.translations)) {
    translations[k] = [...vals];
  }

  const primaryTranslations =
    draft.lang === 'sv' ? [...(draft.translations.en ?? [])] : [...(draft.translations.uk ?? [])];

  const senses: LexiconSense[] = [
    {
      definition: draft.definition,
      translations: primaryTranslations,
      examples,
      synonyms: [...draft.synonyms],
    },
  ];

  return {
    id: buildLexiconEntryId(draft.lang, draft.lemma),
    lang: draft.lang,
    lemma: draft.lemma,
    normalizedLemma: normalizeLemma(draft.lemma),
    partOfSpeech: draft.partOfSpeech,
    ...(draft.gender ? { gender: draft.gender } : {}),
    ipa: draft.ipa,
    forms,
    translations,
    senses,
    synonyms: [...draft.synonyms],
    idioms,
    examples,
    sources: ['seed'],
    updatedAt: SEED_UPDATED_AT,
  };
}

const SWEDISH_SEEDS: readonly SeedDraft[] = [
  {
    lang: 'sv',
    lemma: 'förutsättning',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈføːrʉtˌsɛtnɪŋ/',
    forms: [
      ['en förutsättning', ['singular', 'indefinite']],
      ['förutsättningen', ['singular', 'definite']],
      ['förutsättningar', ['plural', 'indefinite']],
      ['förutsättningarna', ['plural', 'definite']],
    ],
    translations: {
      en: ['prerequisite', 'precondition', 'condition', 'assumption'],
      uk: ['передумова', 'умова', 'припущення'],
    },
    definition: 'A necessary condition, prerequisite, or underlying assumption required for something to occur.',
    synonyms: ['villkor', 'krav', 'antagande', 'grundval'],
    idioms: [
      {
        expression: 'under förutsättning att',
        translation: 'provided that / on the condition that',
        explanation: 'Introduces a necessary condition in formal and academic Swedish.',
      },
      {
        expression: 'skapa goda förutsättningar',
        translation: 'create favorable conditions',
      },
    ],
    examples: [
      {
        sourceText: 'Tillgång till pålitlig data är en grundläggande förutsättning för reproducerbar forskning.',
        translationText: 'Access to reliable data is a fundamental prerequisite for reproducible research.',
      },
      {
        sourceText: 'Studien genomfördes under förutsättning att alla deltagare gav informerat samtycke.',
        translationText: 'The study was conducted on the condition that all participants gave informed consent.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'sammanhang',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/ˈsamːanˌhaŋ/',
    forms: [
      ['ett sammanhang', ['singular', 'indefinite']],
      ['sammanhanget', ['singular', 'definite']],
      ['sammanhang', ['plural', 'indefinite']],
      ['sammanhangen', ['plural', 'definite']],
    ],
    translations: {
      en: ['context', 'connection', 'coherence'],
      uk: ['контекст', 'звʼязок', 'цілісність'],
    },
    definition: 'The circumstances, background, or logical connection in which a statement or event occurs.',
    synonyms: ['kontext', 'samband', 'helhet'],
    idioms: [
      {
        expression: 'rycka ur sitt sammanhang',
        translation: 'take out of context',
      },
      {
        expression: 'i detta sammanhang',
        translation: 'in this context',
      },
    ],
    examples: [
      {
        sourceText: 'Ett citat kan lätt misstolkas om det rycks ur sitt historiska sammanhang.',
        translationText: 'A quotation can easily be misinterpreted if it is taken out of its historical context.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'slutsats',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈslʉːtˌsats/',
    forms: [
      ['en slutsats', ['singular', 'indefinite']],
      ['slutsatsen', ['singular', 'definite']],
      ['slutsatser', ['plural', 'indefinite']],
      ['slutsatserna', ['plural', 'definite']],
    ],
    translations: {
      en: ['conclusion', 'inference', 'deduction'],
      uk: ['висновок', 'умовивід'],
    },
    definition: 'A judgment or decision reached through logical reasoning from evidence.',
    synonyms: ['konklusion', 'resultat', 'följd'],
    idioms: [
      {
        expression: 'dra en slutsats',
        translation: 'draw a conclusion',
      },
      {
        expression: 'dra förhastade slutsatser',
        translation: 'jump to conclusions',
      },
    ],
    examples: [
      {
        sourceText: 'Utifrån det empiriska materialet kan man dra flera viktiga slutsatser.',
        translationText: 'Based on the empirical material, one can draw several important conclusions.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'utveckling',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈʉːtˌvɛklɪŋ/',
    forms: [
      ['en utveckling', ['singular', 'indefinite']],
      ['utvecklingen', ['singular', 'definite']],
      ['utvecklingar', ['plural', 'indefinite']],
      ['utvecklingarna', ['plural', 'definite']],
    ],
    translations: {
      en: ['development', 'evolution', 'progress'],
      uk: ['розвиток', 'еволюція', 'прогрес'],
    },
    definition: 'The process of growing, advancing, or becoming more complex over time.',
    synonyms: ['framsteg', 'förändring', 'tillväxt'],
    idioms: [
      {
        expression: 'vara under utveckling',
        translation: 'be under development',
      },
      {
        expression: 'hållbar utveckling',
        translation: 'sustainable development',
      },
    ],
    examples: [
      {
        sourceText: 'Den snabba tekniska utvecklingen ställer nya krav på utbildningssystemet.',
        translationText: 'Rapid technological development places new demands on the education system.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'kunskap',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈkɵnˌskɑːp/',
    forms: [
      ['en kunskap', ['singular', 'indefinite']],
      ['kunskapen', ['singular', 'definite']],
      ['kunskaper', ['plural', 'indefinite']],
      ['kunskaperna', ['plural', 'definite']],
    ],
    translations: {
      en: ['knowledge', 'understanding', 'expertise'],
      uk: ['знання', 'обізнаність', 'компетентність'],
    },
    definition: 'Facts, information, and skills acquired through experience or education.',
    synonyms: ['vetande', 'insikt', 'lärdom', 'kännedom'],
    idioms: [
      {
        expression: 'inhämta kunskap',
        translation: 'acquire knowledge',
      },
    ],
    examples: [
      {
        sourceText: 'Tvärvetenskapligt samarbete genererar ofta ny kunskap som enskilda discipliner missar.',
        translationText: 'Interdisciplinary collaboration often generates new knowledge that individual disciplines miss.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'erfarenhet',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈæːrfɑːrɛnˌheːt/',
    forms: [
      ['en erfarenhet', ['singular', 'indefinite']],
      ['erfarenheten', ['singular', 'definite']],
      ['erfarenheter', ['plural', 'indefinite']],
      ['erfarenheterna', ['plural', 'definite']],
    ],
    translations: {
      en: ['experience', 'practical knowledge'],
      uk: ['досвід', 'практичні знання'],
    },
    definition: 'Practical contact with and observation of facts or events.',
    synonyms: ['rutin', 'vana', 'upplevelse'],
    idioms: [
      {
        expression: 'av egen erfarenhet',
        translation: 'from personal experience',
      },
    ],
    examples: [
      {
        sourceText: 'Lång erfarenhet av kliniskt arbete stärker forskarens förmåga att tolka resultaten.',
        translationText: 'Long experience in clinical work strengthens the researcher’s ability to interpret the results.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'samhälle',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/ˈsamˌhɛlːɛ/',
    forms: [
      ['ett samhälle', ['singular', 'indefinite']],
      ['samhället', ['singular', 'definite']],
      ['samhällen', ['plural', 'indefinite']],
      ['samhällena', ['plural', 'definite']],
    ],
    translations: {
      en: ['society', 'community'],
      uk: ['суспільство', 'громада'],
    },
    definition: 'An organized group of people living together under shared institutions and laws.',
    synonyms: ['gemenskap', 'stat', 'ort'],
    idioms: [
      {
        expression: 'i dagens samhälle',
        translation: 'in today’s society',
      },
    ],
    examples: [
      {
        sourceText: 'Öppen tillgång till vetenskapliga artiklar gynnar hela samhället.',
        translationText: 'Open access to scholarly articles benefits society as a whole.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'betydelse',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/bɛˈtyːdɛlsɛ/',
    forms: [
      ['en betydelse', ['singular', 'indefinite']],
      ['betydelsen', ['singular', 'definite']],
      ['betydelser', ['plural', 'indefinite']],
      ['betydelserna', ['plural', 'definite']],
    ],
    translations: {
      en: ['meaning', 'significance', 'importance'],
      uk: ['значення', 'важливість', 'сенс'],
    },
    definition: 'The semantic sense of a word or the degree of importance of an event.',
    synonyms: ['innebörd', 'vikt', 'mening'],
    idioms: [
      {
        expression: 'ha stor betydelse för',
        translation: 'be of great importance to',
      },
    ],
    examples: [
      {
        sourceText: 'Faktorn har avgörande betydelse för hur modellen presterar i praktiken.',
        translationText: 'The factor is of decisive importance for how the model performs in practice.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'påverka',
    partOfSpeech: 'verb',
    ipa: '/ˈpoːˌværka/',
    forms: [
      ['påverka', ['infinitive']],
      ['påverkar', ['present']],
      ['påverkade', ['past']],
      ['påverkat', ['supine']],
    ],
    translations: {
      en: ['influence', 'affect', 'impact'],
      uk: ['впливати', 'позначатися'],
    },
    definition: 'To have an effect on the behavior, development, or outcome of something.',
    synonyms: ['inverka', 'influera', 'forma'],
    idioms: [
      {
        expression: 'påverka i hög grad',
        translation: 'influence to a high degree',
      },
    ],
    examples: [
      {
        sourceText: 'Klimatförändringar påverkar den biologiska mångfalden i nordiska ekosystem.',
        translationText: 'Climate change affects biodiversity in Nordic ecosystems.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'undersöka',
    partOfSpeech: 'verb',
    ipa: '/ˈɵndɛrˌsøːka/',
    forms: [
      ['undersöka', ['infinitive']],
      ['undersöker', ['present']],
      ['undersökte', ['past']],
      ['undersökt', ['supine']],
    ],
    translations: {
      en: ['investigate', 'examine', 'study'],
      uk: ['досліджувати', 'вивчати', 'перевіряти'],
    },
    definition: 'To carry out a systematic inquiry or examination to establish facts.',
    synonyms: ['studera', 'granska', 'utforska'],
    idioms: [
      {
        expression: 'undersöka närmare',
        translation: 'examine more closely',
      },
    ],
    examples: [
      {
        sourceText: 'Avhandlingen undersöker hur flerspråkiga elever tillägnar sig facktermer.',
        translationText: 'The dissertation investigates how multilingual students acquire technical terms.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'beskriva',
    partOfSpeech: 'verb',
    ipa: '/bɛˈskriːva/',
    forms: [
      ['beskriva', ['infinitive']],
      ['beskriver', ['present']],
      ['beskrev', ['past']],
      ['beskrivit', ['supine']],
    ],
    translations: {
      en: ['describe', 'depict', 'characterize'],
      uk: ['описувати', 'характеризувати'],
    },
    definition: 'To give a detailed account in words of a phenomenon, process, or object.',
    synonyms: ['skildra', 'redogöra för', 'återge'],
    idioms: [
      {
        expression: 'beskriva i detalj',
        translation: 'describe in detail',
      },
    ],
    examples: [
      {
        sourceText: 'I metodkapitlet beskriver författaren urvalsprocessen steg för steg.',
        translationText: 'In the methodology chapter, the author describes the sampling process step by step.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'jämföra',
    partOfSpeech: 'verb',
    ipa: '/ˈjɛmˌføːra/',
    forms: [
      ['jämföra', ['infinitive']],
      ['jämför', ['present']],
      ['jämförde', ['past']],
      ['jämfört', ['supine']],
    ],
    translations: {
      en: ['compare', 'contrast'],
      uk: ['порівнювати', 'зіставляти'],
    },
    definition: 'To estimate, measure, or note similarities and dissimilarities between two or more items.',
    synonyms: ['likna', 'ställa mot', 'kontrastera'],
    idioms: [
      {
        expression: 'jämfört med',
        translation: 'compared with',
      },
    ],
    examples: [
      {
        sourceText: 'Resultaten jämfördes med en kontrollgrupp som fick standardbehandling.',
        translationText: 'The results were compared with a control group that received standard treatment.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'förklara',
    partOfSpeech: 'verb',
    ipa: '/fœrˈklɑːra/',
    forms: [
      ['förklara', ['infinitive']],
      ['förklarar', ['present']],
      ['förklarade', ['past']],
      ['förklarat', ['supine']],
    ],
    translations: {
      en: ['explain', 'clarify', 'declare'],
      uk: ['пояснювати', 'тлумачити', 'оголошувати'],
    },
    definition: 'To make an idea, situation, or result clear by describing relevant facts or causes.',
    synonyms: ['klargöra', 'utreda', 'motivera'],
    idioms: [
      {
        expression: 'förklara sig',
        translation: 'explain oneself',
      },
    ],
    examples: [
      {
        sourceText: 'Teorin kan delvis förklara varför variationen ökar över tid.',
        translationText: 'The theory can partially explain why variation increases over time.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'tillämpa',
    partOfSpeech: 'verb',
    ipa: '/ˈtɪlˌɛmpa/',
    forms: [
      ['tillämpa', ['infinitive']],
      ['tillämpar', ['present']],
      ['tillämpade', ['past']],
      ['tillämpat', ['supine']],
    ],
    translations: {
      en: ['apply', 'implement', 'put into practice'],
      uk: ['застосовувати', 'впроваджувати'],
    },
    definition: 'To put a theory, rule, or method into practical operation.',
    synonyms: ['använda', 'praktisera', 'omsätta'],
    idioms: [
      {
        expression: 'tillämpa i praktiken',
        translation: 'apply in practice',
      },
    ],
    examples: [
      {
        sourceText: 'Samma statistiska metod kan tillämpas på korpusdata från olika epoker.',
        translationText: 'The same statistical method can be applied to corpus data from different eras.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'överväga',
    partOfSpeech: 'verb',
    ipa: '/ˈøːvɛrˌvɛːɡa/',
    forms: [
      ['överväga', ['infinitive']],
      ['överväger', ['present']],
      ['övervägde', ['past']],
      ['övervägt', ['supine']],
    ],
    translations: {
      en: ['consider', 'weigh', 'contemplate'],
      uk: ['розглядати', 'зважувати', 'обмірковувати'],
    },
    definition: 'To think carefully about alternatives before making a decision.',
    synonyms: ['begrunda', 'fundera på', 'väga'],
    idioms: [
      {
        expression: 'efter noggrant övervägande',
        translation: 'after careful consideration',
      },
    ],
    examples: [
      {
        sourceText: 'Kommittén bör överväga både etiska och ekonomiska aspekter av förslaget.',
        translationText: 'The committee should consider both ethical and economic aspects of the proposal.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'upptäcka',
    partOfSpeech: 'verb',
    ipa: '/ˈɵpˌtɛka/',
    forms: [
      ['upptäcka', ['infinitive']],
      ['upptäcker', ['present']],
      ['upptäckte', ['past']],
      ['upptäckt', ['supine']],
    ],
    translations: {
      en: ['discover', 'detect', 'uncover'],
      uk: ['відкривати', 'виявляти'],
    },
    definition: 'To find unexpectedly or in the course of a systematic search.',
    synonyms: ['finna', 'avslöja', 'märka'],
    idioms: [
      {
        expression: 'göra en upptäckt',
        translation: 'make a discovery',
      },
    ],
    examples: [
      {
        sourceText: 'Genom analysen lyckades forskarna upptäcka ett tidigare okänt mönster.',
        translationText: 'Through the analysis, the researchers managed to discover a previously unknown pattern.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'ansvar',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/ˈanˌsvɑːr/',
    forms: [
      ['ett ansvar', ['singular', 'indefinite']],
      ['ansvaret', ['singular', 'definite']],
    ],
    translations: {
      en: ['responsibility', 'accountability', 'liability'],
      uk: ['відповідальність', 'обовʼязок'],
    },
    definition: 'The state of being accountable for actions, decisions, or duties.',
    synonyms: ['skyldighet', 'plikt', 'åtagande'],
    idioms: [
      {
        expression: 'ta ansvar för',
        translation: 'take responsibility for',
      },
    ],
    examples: [
      {
        sourceText: 'Universitetet har ett tydligt ansvar för att främja akademisk hederlighet.',
        translationText: 'The university has a clear responsibility to promote academic integrity.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'möjlighet',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈmœjlɪɡˌheːt/',
    forms: [
      ['en möjlighet', ['singular', 'indefinite']],
      ['möjligheten', ['singular', 'definite']],
      ['möjligheter', ['plural', 'indefinite']],
      ['möjligheterna', ['plural', 'definite']],
    ],
    translations: {
      en: ['possibility', 'opportunity', 'option'],
      uk: ['можливість', 'нагода', 'варіант'],
    },
    definition: 'A favorable set of circumstances or a feasible course of action.',
    synonyms: ['chans', 'tillfälle', 'alternativ'],
    idioms: [
      {
        expression: 'i mån av möjlighet',
        translation: 'as far as possible',
      },
    ],
    examples: [
      {
        sourceText: 'Digitala arkiv ger forskare möjlighet att studera stora textmängder.',
        translationText: 'Digital archives give researchers the opportunity to study large volumes of text.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'orsak',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈuːrˌsɑːk/',
    forms: [
      ['en orsak', ['singular', 'indefinite']],
      ['orsaken', ['singular', 'definite']],
      ['orsaker', ['plural', 'indefinite']],
      ['orsakerna', ['plural', 'definite']],
    ],
    translations: {
      en: ['cause', 'reason', 'origin'],
      uk: ['причина', 'підстава'],
    },
    definition: 'A person, event, or condition that gives rise to an action or phenomenon.',
    synonyms: ['anledning', 'skäl', 'grund'],
    idioms: [
      {
        expression: 'orsak och verkan',
        translation: 'cause and effect',
      },
    ],
    examples: [
      {
        sourceText: 'Det är viktigt att skilja mellan korrelation och bakomliggande orsak.',
        translationText: 'It is important to distinguish between correlation and underlying cause.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'förhållande',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/fœrˈhɔlːandɛ/',
    forms: [
      ['ett förhållande', ['singular', 'indefinite']],
      ['förhållandet', ['singular', 'definite']],
      ['förhållanden', ['plural', 'indefinite']],
      ['förhållandena', ['plural', 'definite']],
    ],
    translations: {
      en: ['relationship', 'ratio', 'condition', 'circumstance'],
      uk: ['співвідношення', 'умова', 'обставина', 'стосунки'],
    },
    definition: 'The way in which two or more concepts are connected, or prevailing circumstances.',
    synonyms: ['relation', 'omständighet', 'proportion'],
    idioms: [
      {
        expression: 'i förhållande till',
        translation: 'in relation to / relative to',
      },
    ],
    examples: [
      {
        sourceText: 'Experimentet upprepades under kontrollerade förhållanden i laboratoriet.',
        translationText: 'The experiment was repeated under controlled conditions in the laboratory.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'bevis',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/bɛˈviːs/',
    forms: [
      ['ett bevis', ['singular', 'indefinite']],
      ['beviset', ['singular', 'definite']],
      ['bevis', ['plural', 'indefinite']],
      ['bevisen', ['plural', 'definite']],
    ],
    translations: {
      en: ['proof', 'evidence', 'certificate'],
      uk: ['доказ', 'свідчення'],
    },
    definition: 'Available body of facts or logical argument establishing the truth of a proposition.',
    synonyms: ['belägg', 'evidens', 'intyg'],
    idioms: [
      {
        expression: 'lägga fram bevis',
        translation: 'present evidence',
      },
    ],
    examples: [
      {
        sourceText: 'Det saknas fortfarande övertygande bevis för att hypotesen gäller generellt.',
        translationText: 'There is still a lack of convincing evidence that the hypothesis holds generally.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'syfte',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/ˈsʏftɛ/',
    forms: [
      ['ett syfte', ['singular', 'indefinite']],
      ['syftet', ['singular', 'definite']],
      ['syften', ['plural', 'indefinite']],
      ['syftena', ['plural', 'definite']],
    ],
    translations: {
      en: ['purpose', 'aim', 'objective'],
      uk: ['мета', 'призначення', 'ціль'],
    },
    definition: 'The intended goal or reason for which an action or study is carried out.',
    synonyms: ['mål', 'avsikt', 'ändamål'],
    idioms: [
      {
        expression: 'i syfte att',
        translation: 'with the aim of / in order to',
      },
    ],
    examples: [
      {
        sourceText: 'Syftet med denna rapport är att kartlägga språkliga hinder i högre utbildning.',
        translationText: 'The purpose of this report is to map linguistic barriers in higher education.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'tillförlitlig',
    partOfSpeech: 'adj',
    ipa: '/ˈtɪlfœrˌliːtlɪɡ/',
    forms: [
      ['tillförlitlig', ['common', 'singular']],
      ['tillförlitligt', ['neuter', 'singular']],
      ['tillförlitliga', ['plural', 'definite']],
    ],
    translations: {
      en: ['reliable', 'trustworthy', 'dependable'],
      uk: ['надійний', 'достовірний'],
    },
    definition: 'Consistently good in quality or performance and able to be trusted.',
    synonyms: ['pålitlig', 'trovärdig', 'säker'],
    idioms: [
      {
        expression: 'tillförlitlig källa',
        translation: 'reliable source',
      },
    ],
    examples: [
      {
        sourceText: 'En tillförlitlig mätmetod ger samma resultat vid upprepade försök.',
        translationText: 'A reliable measurement method yields the same result in repeated trials.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'väsentlig',
    partOfSpeech: 'adj',
    ipa: '/vɛˈsɛntlɪɡ/',
    forms: [
      ['väsentlig', ['common', 'singular']],
      ['väsentligt', ['neuter', 'singular']],
      ['väsentliga', ['plural', 'definite']],
    ],
    translations: {
      en: ['essential', 'substantial', 'significant'],
      uk: ['істотний', 'суттєвий', 'важливий'],
    },
    definition: 'Of fundamental importance or representing a major part of something.',
    synonyms: ['betydande', 'avgörande', 'central'],
    idioms: [
      {
        expression: 'i allt väsentligt',
        translation: 'in all essentials / essentially',
      },
    ],
    examples: [
      {
        sourceText: 'Det finns en väsentlig skillnad mellan kvalitativ och kvantitativ analys.',
        translationText: 'There is a substantial difference between qualitative and quantitative analysis.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'avgörande',
    partOfSpeech: 'adj',
    ipa: '/ˈɑːvˌjøːrandɛ/',
    forms: [
      ['avgörande', ['indeclinable']],
    ],
    translations: {
      en: ['decisive', 'crucial', 'critical'],
      uk: ['вирішальний', 'ключовий', 'критичний'],
    },
    definition: 'Settling an issue or producing a definite and critical outcome.',
    synonyms: ['utslagsgivande', 'kritisk', 'central'],
    idioms: [
      {
        expression: 'spela en avgörande roll',
        translation: 'play a decisive role',
      },
    ],
    examples: [
      {
        sourceText: 'Tidig återkoppling spelar en avgörande roll för studenters språkutveckling.',
        translationText: 'Early feedback plays a decisive role in students’ language development.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'omfattande',
    partOfSpeech: 'adj',
    ipa: '/ˈɔmˌfatandɛ/',
    forms: [
      ['omfattande', ['indeclinable']],
    ],
    translations: {
      en: ['extensive', 'comprehensive', 'wide-ranging'],
      uk: ['масштабний', 'всебічний', 'обширний'],
    },
    definition: 'Covering a large area, scope, or range of details.',
    synonyms: ['vidsträckt', 'utförlig', 'genomgripande'],
    idioms: [
      {
        expression: 'en omfattande granskning',
        translation: 'a comprehensive review',
      },
    ],
    examples: [
      {
        sourceText: 'Projektet bygger på en omfattande genomgång av nordisk forskningslitteratur.',
        translationText: 'The project is based on an extensive review of Nordic research literature.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'trovärdig',
    partOfSpeech: 'adj',
    ipa: '/ˈtruːˌvæːrdɪɡ/',
    forms: [
      ['trovärdig', ['common', 'singular']],
      ['trovärdigt', ['neuter', 'singular']],
      ['trovärdiga', ['plural', 'definite']],
    ],
    translations: {
      en: ['credible', 'plausible', 'believable'],
      uk: ['переконливий', 'правдоподібний', 'вартий довіри'],
    },
    definition: 'Able to be believed or convincing based on evidence and consistency.',
    synonyms: ['tillförlitlig', 'rimlig', 'övertygande'],
    idioms: [
      {
        expression: 'framstå som trovärdig',
        translation: 'appear credible',
      },
    ],
    examples: [
      {
        sourceText: 'Transparenta metoder gör den vetenskapliga argumentationen mer trovärdig.',
        translationText: 'Transparent methods make the scientific argumentation more credible.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'hållbar',
    partOfSpeech: 'adj',
    ipa: '/ˈhɔlːˌbɑːr/',
    forms: [
      ['hållbar', ['common', 'singular']],
      ['hållbart', ['neuter', 'singular']],
      ['hållbara', ['plural', 'definite']],
    ],
    translations: {
      en: ['sustainable', 'durable', 'tenable'],
      uk: ['сталий', 'довговічний', 'обґрунтований'],
    },
    definition: 'Capable of being maintained over the long term without depleting resources or failing.',
    synonyms: ['uthållig', 'beständig', 'slitstark'],
    idioms: [
      {
        expression: 'långsiktigt hållbar',
        translation: 'sustainable in the long term',
      },
    ],
    examples: [
      {
        sourceText: 'Forskningen söker hållbara lösningar för framtidens energiförsörjning.',
        translationText: 'The research seeks sustainable solutions for future energy supply.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'samband',
    partOfSpeech: 'noun',
    gender: 'ett',
    ipa: '/ˈsamˌband/',
    forms: [
      ['ett samband', ['singular', 'indefinite']],
      ['sambandet', ['singular', 'definite']],
      ['samband', ['plural', 'indefinite']],
      ['sambanden', ['plural', 'definite']],
    ],
    translations: {
      en: ['connection', 'correlation', 'link'],
      uk: ['звʼязок', 'кореляція', 'взаємозвʼязок'],
    },
    definition: 'A logical, causal, or statistical relationship between two or more factors.',
    synonyms: ['koppling', 'sammanhang', 'korrelation'],
    idioms: [
      {
        expression: 'i samband med',
        translation: 'in connection with',
      },
    ],
    examples: [
      {
        sourceText: 'Analysen visade ett tydligt samband mellan läsvana och ordförråd.',
        translationText: 'The analysis showed a clear correlation between reading habits and vocabulary.',
      },
    ],
  },
  {
    lang: 'sv',
    lemma: 'utmaning',
    partOfSpeech: 'noun',
    gender: 'en',
    ipa: '/ˈʉːtˌmɑːnɪŋ/',
    forms: [
      ['en utmaning', ['singular', 'indefinite']],
      ['utmaningen', ['singular', 'definite']],
      ['utmaningar', ['plural', 'indefinite']],
      ['utmaningarna', ['plural', 'definite']],
    ],
    translations: {
      en: ['challenge', 'difficult task'],
      uk: ['виклик', 'складне завдання'],
    },
    definition: 'A demanding task or situation that tests skill, resources, or determination.',
    synonyms: ['svårighet', 'prövning', 'problem'],
    idioms: [
      {
        expression: 'anta en utmaning',
        translation: 'accept a challenge',
      },
    ],
    examples: [
      {
        sourceText: 'Att förena integritet med datadelning är en central utmaning inom medicinsk forskning.',
        translationText: 'Combining privacy with data sharing is a central challenge in medical research.',
      },
    ],
  },
];

const ENGLISH_SEEDS: readonly SeedDraft[] = [
  {
    lang: 'en',
    lemma: 'prerequisite',
    partOfSpeech: 'noun',
    ipa: '/ˌpriːˈrɛkwɪzɪt/',
    forms: [
      ['prerequisite', ['singular']],
      ['prerequisites', ['plural']],
    ],
    translations: {
      uk: ['передумова', 'необхідна умова'],
      sv: ['förutsättning', 'krav'],
    },
    definition: 'A thing that is required as a prior condition for something else to happen or exist.',
    synonyms: ['precondition', 'requirement', 'necessity'],
    idioms: [
      {
        expression: 'a prerequisite for success',
        translation: 'передумова успіху',
      },
    ],
    examples: [
      {
        sourceText: 'Statistical literacy is a prerequisite for evaluating empirical studies critically.',
        translationText: 'Статистична грамотність є передумовою критичної оцінки емпіричних досліджень.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'hypothesis',
    partOfSpeech: 'noun',
    ipa: '/haɪˈpɒθəsɪs/',
    forms: [
      ['hypothesis', ['singular']],
      ['hypotheses', ['plural']],
    ],
    translations: {
      uk: ['гіпотеза', 'припущення'],
      sv: ['hypotes', 'antagande'],
    },
    definition: 'A proposed explanation made on the basis of limited evidence as a starting point for investigation.',
    synonyms: ['assumption', 'proposition', 'theory'],
    idioms: [
      {
        expression: 'test a hypothesis',
        translation: 'перевіряти гіпотезу',
      },
    ],
    examples: [
      {
        sourceText: 'The researchers formulated a falsifiable hypothesis before collecting field data.',
        translationText: 'Дослідники сформулювали спростовну гіпотезу перед збором польових даних.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'evidence',
    partOfSpeech: 'noun',
    ipa: '/ˈɛvɪdəns/',
    forms: [
      ['evidence', ['uncountable']],
    ],
    translations: {
      uk: ['доказ', 'свідчення', 'фактичні дані'],
      sv: ['bevis', 'belägg', 'evidens'],
    },
    definition: 'The available body of facts or information indicating whether a belief or proposition is true.',
    synonyms: ['proof', 'data', 'testimony'],
    idioms: [
      {
        expression: 'in light of the evidence',
        translation: 'у світлі наявних доказів',
      },
    ],
    examples: [
      {
        sourceText: 'Longitudinal trials provide stronger evidence than single cross-sectional surveys.',
        translationText: 'Лонгітюдні дослідження дають переконливіші докази, ніж одноразові зрізові опитування.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'methodology',
    partOfSpeech: 'noun',
    ipa: '/ˌmɛθəˈdɒlədʒi/',
    forms: [
      ['methodology', ['singular']],
      ['methodologies', ['plural']],
    ],
    translations: {
      uk: ['методологія', 'методика'],
      sv: ['metodologi', 'metodik'],
    },
    definition: 'A system of methods and principles used in a particular area of study or research.',
    synonyms: ['approach', 'framework', 'procedure'],
    idioms: [
      {
        expression: 'research methodology',
        translation: 'методологія дослідження',
      },
    ],
    examples: [
      {
        sourceText: 'A transparent methodology allows independent teams to replicate the experiment.',
        translationText: 'Прозора методологія дозволяє незалежним командам відтворити експеримент.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'correlation',
    partOfSpeech: 'noun',
    ipa: '/ˌkɒrəˈleɪʃən/',
    forms: [
      ['correlation', ['singular']],
      ['correlations', ['plural']],
    ],
    translations: {
      uk: ['кореляція', 'взаємозвʼязок'],
      sv: ['korrelation', 'samband'],
    },
    definition: 'A mutual relationship or statistical association between two or more variables.',
    synonyms: ['association', 'connection', 'link'],
    idioms: [
      {
        expression: 'correlation does not imply causation',
        translation: 'кореляція не означає причинності',
      },
    ],
    examples: [
      {
        sourceText: 'The dataset revealed a strong positive correlation between sleep quality and memory retention.',
        translationText: 'Набір даних виявив сильний позитивний звʼязок між якістю сну та збереженням памʼяті.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'inference',
    partOfSpeech: 'noun',
    ipa: '/ˈɪnfərəns/',
    forms: [
      ['inference', ['singular']],
      ['inferences', ['plural']],
    ],
    translations: {
      uk: ['умовивід', 'висновок', 'логічний висновок'],
      sv: ['slutsats', 'slutledning'],
    },
    definition: 'A conclusion reached on the basis of evidence and logical reasoning.',
    synonyms: ['deduction', 'conclusion', 'reasoning'],
    idioms: [
      {
        expression: 'by inference',
        translation: 'шляхом логічного висновку',
      },
    ],
    examples: [
      {
        sourceText: 'Causal inference requires careful control of confounding variables.',
        translationText: 'Причинно-наслідковий висновок вимагає ретельного контролю побічних змінних.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'framework',
    partOfSpeech: 'noun',
    ipa: '/ˈfreɪmwɜːk/',
    forms: [
      ['framework', ['singular']],
      ['frameworks', ['plural']],
    ],
    translations: {
      uk: ['концептуальна основа', 'структура', 'фреймворк'],
      sv: ['ramverk', 'struktur'],
    },
    definition: 'A basic conceptual structure underlying a system, theory, or analytical approach.',
    synonyms: ['structure', 'scaffold', 'model'],
    idioms: [
      {
        expression: 'within the framework of',
        translation: 'у межах концепції / у рамках',
      },
    ],
    examples: [
      {
        sourceText: 'The paper introduces a theoretical framework for modeling bilingual lexical access.',
        translationText: 'Стаття представляє теоретичну основу для моделювання двомовного лексичного доступу.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'paradigm',
    partOfSpeech: 'noun',
    ipa: '/ˈpærədaɪm/',
    forms: [
      ['paradigm', ['singular']],
      ['paradigms', ['plural']],
    ],
    translations: {
      uk: ['парадигма', 'модель', 'зразок'],
      sv: ['paradigm', 'mönster'],
    },
    definition: 'A typical pattern, model, or overarching philosophical framework within a discipline.',
    synonyms: ['model', 'archetype', 'pattern'],
    idioms: [
      {
        expression: 'paradigm shift',
        translation: 'зміна парадигми',
      },
    ],
    examples: [
      {
        sourceText: 'Neural architectures triggered a paradigm shift in computational linguistics.',
        translationText: 'Нейронні архітектури спричинили зміну парадигми в компʼютерній лінгвістиці.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'evaluate',
    partOfSpeech: 'verb',
    ipa: '/ɪˈvæljueɪt/',
    forms: [
      ['evaluate', ['base']],
      ['evaluates', ['third-person', 'singular']],
      ['evaluated', ['past', 'participle']],
      ['evaluating', ['gerund']],
    ],
    translations: {
      uk: ['оцінювати', 'аналізувати'],
      sv: ['utvärdera', 'bedöma'],
    },
    definition: 'To form an idea of the amount, value, or quality of something systematically.',
    synonyms: ['assess', 'appraise', 'judge'],
    idioms: [
      {
        expression: 'evaluate against a benchmark',
        translation: 'оцінювати відносно еталона',
      },
    ],
    examples: [
      {
        sourceText: 'We evaluate each parser on malformed input as well as standard corpora.',
        translationText: 'Ми оцінюємо кожен парсер як на некоректних вхідних даних, так і на стандартних корпусах.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'synthesize',
    partOfSpeech: 'verb',
    ipa: '/ˈsɪnθəsaɪz/',
    forms: [
      ['synthesize', ['base']],
      ['synthesizes', ['third-person', 'singular']],
      ['synthesized', ['past', 'participle']],
      ['synthesizing', ['gerund']],
    ],
    translations: {
      uk: ['синтезувати', 'узагальнювати'],
      sv: ['syntetisera', 'sammanställa'],
    },
    definition: 'To combine separate findings, ideas, or elements into a coherent whole.',
    synonyms: ['integrate', 'combine', 'consolidate'],
    idioms: [
      {
        expression: 'synthesize findings',
        translation: 'узагальнювати результати',
      },
    ],
    examples: [
      {
        sourceText: 'The systematic review synthesizes findings from forty independent clinical trials.',
        translationText: 'Систематичний огляд узагальнює результати сорока незалежних клінічних випробувань.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'substantiate',
    partOfSpeech: 'verb',
    ipa: '/səbˈstænʃieɪt/',
    forms: [
      ['substantiate', ['base']],
      ['substantiates', ['third-person', 'singular']],
      ['substantiated', ['past', 'participle']],
      ['substantiating', ['gerund']],
    ],
    translations: {
      uk: ['обґрунтовувати', 'підтверджувати доказами'],
      sv: ['styrka', 'belägga'],
    },
    definition: 'To provide evidence to prove the truth or validity of a claim.',
    synonyms: ['corroborate', 'verify', 'validate'],
    idioms: [
      {
        expression: 'substantiate a claim',
        translation: 'підтвердити твердження доказами',
      },
    ],
    examples: [
      {
        sourceText: 'Archival manuscripts were used to substantiate the historian’s argument.',
        translationText: 'Архівні рукописи були використані для обґрунтування аргументу історика.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'mitigate',
    partOfSpeech: 'verb',
    ipa: '/ˈmɪtɪɡeɪt/',
    forms: [
      ['mitigate', ['base']],
      ['mitigates', ['third-person', 'singular']],
      ['mitigated', ['past', 'participle']],
      ['mitigating', ['gerund']],
    ],
    translations: {
      uk: ['помʼякшувати', 'зменшувати ризик'],
      sv: ['mildra', 'lindra', 'begränsa'],
    },
    definition: 'To make something harmful, unpleasant, or risky less severe or serious.',
    synonyms: ['alleviate', 'reduce', 'lessen'],
    idioms: [
      {
        expression: 'mitigate the impact of',
        translation: 'помʼякшити вплив',
      },
    ],
    examples: [
      {
        sourceText: 'Double-blind procedures help mitigate observer bias in behavioral experiments.',
        translationText: 'Подвійні сліпі процедури допомагають зменшити упередженість спостерігача в поведінкових експериментах.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'articulate',
    partOfSpeech: 'verb',
    ipa: '/ɑːˈtɪkjʊleɪt/',
    forms: [
      ['articulate', ['base']],
      ['articulates', ['third-person', 'singular']],
      ['articulated', ['past', 'participle']],
      ['articulating', ['gerund']],
    ],
    translations: {
      uk: ['чітко формулювати', 'висловлювати'],
      sv: ['artikulera', 'formulera'],
    },
    definition: 'To express an idea, argument, or feeling fluently and coherently.',
    synonyms: ['express', 'formulate', 'enunciate'],
    idioms: [
      {
        expression: 'clearly articulate',
        translation: 'чітко сформулювати',
      },
    ],
    examples: [
      {
        sourceText: 'The policy brief articulates concrete steps for reducing urban emissions.',
        translationText: 'Аналітична записка чітко формулює конкретні кроки для скорочення міських викидів.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'corroborate',
    partOfSpeech: 'verb',
    ipa: '/kəˈrɒbəreɪt/',
    forms: [
      ['corroborate', ['base']],
      ['corroborates', ['third-person', 'singular']],
      ['corroborated', ['past', 'participle']],
      ['corroborating', ['gerund']],
    ],
    translations: {
      uk: ['підтверджувати', 'підкріплювати'],
      sv: ['bekräfta', 'styrka'],
    },
    definition: 'To confirm or give independent support to a statement, theory, or finding.',
    synonyms: ['confirm', 'verify', 'endorse'],
    idioms: [
      {
        expression: 'corroborate the findings',
        translation: 'підтвердити результати',
      },
    ],
    examples: [
      {
        sourceText: 'Satellite telemetry corroborated the measurements recorded by ground stations.',
        translationText: 'Супутникова телеметрія підтвердила вимірювання, зафіксовані наземними станціями.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'extrapolate',
    partOfSpeech: 'verb',
    ipa: '/ɪkˈstræpəleɪt/',
    forms: [
      ['extrapolate', ['base']],
      ['extrapolates', ['third-person', 'singular']],
      ['extrapolated', ['past', 'participle']],
      ['extrapolating', ['gerund']],
    ],
    translations: {
      uk: ['екстраполювати', 'поширювати висновки'],
      sv: ['extrapolera', 'dra slutsatser utifrån'],
    },
    definition: 'To extend the application of a known trend or method to an unknown situation.',
    synonyms: ['project', 'infer', 'generalize'],
    idioms: [
      {
        expression: 'extrapolate from existing data',
        translation: 'екстраполювати на основі наявних даних',
      },
    ],
    examples: [
      {
        sourceText: 'Analysts should be cautious when extrapolating short-term growth into decade-long forecasts.',
        translationText: 'Аналітикам слід бути обережними, екстраполюючи короткострокове зростання на десятирічні прогнози.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'empirical',
    partOfSpeech: 'adj',
    ipa: '/ɪmˈpɪrɪkəl/',
    forms: [
      ['empirical', ['positive']],
    ],
    translations: {
      uk: ['емпіричний', 'дослідний'],
      sv: ['empirisk'],
    },
    definition: 'Based on, concerned with, or verifiable by observation and experiment rather than theory alone.',
    synonyms: ['observational', 'experimental', 'factual'],
    idioms: [
      {
        expression: 'empirical evidence',
        translation: 'емпіричні докази',
      },
    ],
    examples: [
      {
        sourceText: 'The model’s predictions were tested against empirical observations from three continents.',
        translationText: 'Прогнози моделі перевіряли за емпіричними спостереженнями з трьох континентів.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'coherent',
    partOfSpeech: 'adj',
    ipa: '/kəʊˈhɪərənt/',
    forms: [
      ['coherent', ['positive']],
    ],
    translations: {
      uk: ['послідовний', 'звʼязний', 'логічний'],
      sv: ['sammanhängande', 'koherent'],
    },
    definition: 'Logical, consistent, and forming a unified whole.',
    synonyms: ['logical', 'consistent', 'unified'],
    idioms: [
      {
        expression: 'a coherent argument',
        translation: 'послідовний аргумент',
      },
    ],
    examples: [
      {
        sourceText: 'Each chapter contributes to a coherent narrative about institutional reform.',
        translationText: 'Кожен розділ робить внесок у послідовну оповідь про інституційну реформу.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'ambiguous',
    partOfSpeech: 'adj',
    ipa: '/æmˈbɪɡjuəs/',
    forms: [
      ['ambiguous', ['positive']],
    ],
    translations: {
      uk: ['двозначний', 'неоднозначний'],
      sv: ['tvetydig', 'oklar'],
    },
    definition: 'Open to more than one interpretation; lacking a single clear meaning.',
    synonyms: ['equivocal', 'unclear', 'vague'],
    idioms: [
      {
        expression: 'deliberately ambiguous',
        translation: 'навмисно неоднозначний',
      },
    ],
    examples: [
      {
        sourceText: 'Ambiguous survey questions often reduce the reliability of self-reported responses.',
        translationText: 'Неоднозначні питання анкети часто знижують надійність відповідей респондентів.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'nuance',
    partOfSpeech: 'noun',
    ipa: '/ˈnjuːɑːns/',
    forms: [
      ['nuance', ['singular']],
      ['nuances', ['plural']],
    ],
    translations: {
      uk: ['нюанс', 'відтінок значення'],
      sv: ['nyans', 'skiftning'],
    },
    definition: 'A subtle difference in or shade of meaning, expression, or tone.',
    synonyms: ['subtlety', 'distinction', 'shade'],
    idioms: [
      {
        expression: 'capture the nuances',
        translation: 'передати нюанси',
      },
    ],
    examples: [
      {
        sourceText: 'Literal translation frequently fails to capture the pragmatic nuances of idioms.',
        translationText: 'Дослівний переклад часто не передає прагматичних нюансів ідіом.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'resilient',
    partOfSpeech: 'adj',
    ipa: '/rɪˈzɪljənt/',
    forms: [
      ['resilient', ['positive']],
    ],
    translations: {
      uk: ['стійкий', 'життєстійкий', 'пружний'],
      sv: ['motståndskraftig', 'robust'],
    },
    definition: 'Able to withstand or recover quickly from difficult conditions or disruptions.',
    synonyms: ['robust', 'adaptable', 'hardy'],
    idioms: [
      {
        expression: 'resilient infrastructure',
        translation: 'стійка інфраструктура',
      },
    ],
    examples: [
      {
        sourceText: 'Distributed networks are generally more resilient to single-node failures.',
        translationText: 'Розподілені мережі зазвичай стійкіші до відмов окремих вузлів.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'ubiquitous',
    partOfSpeech: 'adj',
    ipa: '/juːˈbɪkwɪtəs/',
    forms: [
      ['ubiquitous', ['positive']],
    ],
    translations: {
      uk: ['повсюдний', 'всюдисущий'],
      sv: ['allestädes närvarande', 'utbredd'],
    },
    definition: 'Present, appearing, or found everywhere.',
    synonyms: ['omnipresent', 'pervasive', 'widespread'],
    idioms: [
      {
        expression: 'become ubiquitous',
        translation: 'стати повсюдним',
      },
    ],
    examples: [
      {
        sourceText: 'Automated subtitles have become ubiquitous across online educational platforms.',
        translationText: 'Автоматичні субтитри стали повсюдними на освітніх онлайн-платформах.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'pragmatic',
    partOfSpeech: 'adj',
    ipa: '/præɡˈmætɪk/',
    forms: [
      ['pragmatic', ['positive']],
    ],
    translations: {
      uk: ['прагматичний', 'практичний'],
      sv: ['pragmatisk', 'praktisk'],
    },
    definition: 'Dealing with things sensibly and realistically based on practical considerations.',
    synonyms: ['practical', 'realistic', 'sensible'],
    idioms: [
      {
        expression: 'a pragmatic approach',
        translation: 'прагматичний підхід',
      },
    ],
    examples: [
      {
        sourceText: 'The engineering team adopted a pragmatic approach to incremental schema migration.',
        translationText: 'Інженерна команда обрала прагматичний підхід до поступової міграції схеми.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'rigorous',
    partOfSpeech: 'adj',
    ipa: '/ˈrɪɡərəs/',
    forms: [
      ['rigorous', ['positive']],
    ],
    translations: {
      uk: ['суворий', 'ретельний', 'строгий'],
      sv: ['rigorös', 'noggrann', 'sträng'],
    },
    definition: 'Extremely thorough, accurate, and adhering strictly to high methodological standards.',
    synonyms: ['thorough', 'meticulous', 'exacting'],
    idioms: [
      {
        expression: 'rigorous peer review',
        translation: 'ретельне рецензування',
      },
    ],
    examples: [
      {
        sourceText: 'Every dataset undergoes rigorous validation before publication.',
        translationText: 'Кожен набір даних проходить ретельну перевірку перед публікацією.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'discrepancy',
    partOfSpeech: 'noun',
    ipa: '/dɪˈskrɛpənsi/',
    forms: [
      ['discrepancy', ['singular']],
      ['discrepancies', ['plural']],
    ],
    translations: {
      uk: ['розбіжність', 'невідповідність'],
      sv: ['avvikelse', 'skillnad', 'diskrepans'],
    },
    definition: 'An illogical or surprising lack of compatibility or similarity between two or more facts.',
    synonyms: ['inconsistency', 'divergence', 'mismatch'],
    idioms: [
      {
        expression: 'resolve a discrepancy',
        translation: 'усунути розбіжність',
      },
    ],
    examples: [
      {
        sourceText: 'Further auditing was required to explain the discrepancy between the two logs.',
        translationText: 'Знадобився додатковий аудит, щоб пояснити розбіжність між двома журналами.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'consensus',
    partOfSpeech: 'noun',
    ipa: '/kənˈsɛnsəs/',
    forms: [
      ['consensus', ['singular']],
    ],
    translations: {
      uk: ['консенсус', 'загальна згода'],
      sv: ['konsensus', 'enighet'],
    },
    definition: 'General agreement among a group of specialists or stakeholders.',
    synonyms: ['agreement', 'accord', 'unanimity'],
    idioms: [
      {
        expression: 'reach a consensus',
        translation: 'досягти консенсусу',
      },
    ],
    examples: [
      {
        sourceText: 'There is broad scientific consensus regarding the effectiveness of spaced repetition.',
        translationText: 'Існує широкий науковий консенсус щодо ефективності інтервального повторення.',
      },
    ],
  },
  {
    lang: 'en',
    lemma: 'criterion',
    partOfSpeech: 'noun',
    ipa: '/kraɪˈtɪəriən/',
    forms: [
      ['criterion', ['singular']],
      ['criteria', ['plural']],
    ],
    translations: {
      uk: ['критерій', 'мірило'],
      sv: ['kriterium', 'måttstock'],
    },
    definition: 'A principle or standard by which something may be judged or decided.',
    synonyms: ['standard', 'benchmark', 'measure'],
    idioms: [
      {
        expression: 'meet the criteria',
        translation: 'відповідати критеріям',
      },
    ],
    examples: [
      {
        sourceText: 'Reproducibility is a primary criterion for accepting a computational study.',
        translationText: 'Відтворюваність є основним критерієм прийняття обчислювального дослідження.',
      },
    ],
  },
];

export const SEED_LEXICON_ENTRIES: readonly LexiconEntry[] = [
  ...SWEDISH_SEEDS.map(buildSeedEntry),
  ...ENGLISH_SEEDS.map(buildSeedEntry),
];

const SEED_BY_ID = new Map<string, LexiconEntry>();
const SEED_BY_FORM = new Map<string, LexiconEntry>();

for (const entry of SEED_LEXICON_ENTRIES) {
  SEED_BY_ID.set(entry.id, entry);
  for (const formObj of entry.forms) {
    const normalizedForm = normalizeLemma(formObj.form);
    if (!SEED_BY_FORM.has(`${entry.lang}:${normalizedForm}`)) {
      SEED_BY_FORM.set(`${entry.lang}:${normalizedForm}`, entry);
    }
    const strippedArticle = normalizedForm.replace(/^(?:en|ett)\s+/, '');
    if (strippedArticle && !SEED_BY_FORM.has(`${entry.lang}:${strippedArticle}`)) {
      SEED_BY_FORM.set(`${entry.lang}:${strippedArticle}`, entry);
    }
  }
}

export function findSeedLexiconEntry(lang: string, lemma: string): LexiconEntry | null {
  const normalizedLang = lang.trim().toLowerCase();
  const normalized = normalizeLemma(lemma);
  if (!normalizedLang || !normalized) return null;

  const exactId = `${normalizedLang}:${normalized}`;
  const exact = SEED_BY_ID.get(exactId);
  if (exact) return exact;

  return SEED_BY_FORM.get(exactId) ?? null;
}

export function searchSeedLexicon(
  query: string,
  lang?: string,
  limit = 20
): LexiconEntry[] {
  const normalizedQuery = normalizeLemma(query);
  if (!normalizedQuery) return [];

  const normalizedLang = lang?.trim().toLowerCase();
  const maxResults = Math.max(1, limit);

  const scored: { entry: LexiconEntry; score: number }[] = [];

  for (const entry of SEED_LEXICON_ENTRIES) {
    if (normalizedLang && entry.lang !== normalizedLang) {
      continue;
    }

    let score = 0;
    if (entry.normalizedLemma === normalizedQuery) {
      score = 100;
    } else if (entry.normalizedLemma.startsWith(normalizedQuery)) {
      score = 80;
    } else if (entry.normalizedLemma.includes(normalizedQuery)) {
      score = 60;
    } else if (
      entry.forms.some((f) => normalizeLemma(f.form).includes(normalizedQuery))
    ) {
      score = 50;
    } else if (
      entry.synonyms.some((s) => normalizeLemma(s).includes(normalizedQuery))
    ) {
      score = 40;
    } else if (
      Object.values(entry.translations).some((list) =>
        list.some((tr) => normalizeLemma(tr).includes(normalizedQuery))
      )
    ) {
      score = 30;
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.normalizedLemma.localeCompare(b.entry.normalizedLemma);
  });

  return scored.slice(0, maxResults).map((item) => item.entry);
}
