import type { VocabularyCard } from '@langai/contracts';
import { isSameBaseLang, normalizeLanguageCode } from '../languages';

export type McqOptionKind = 'correct' | 'orthographic' | 'vocab' | 'base';

export interface McqOption {
  text: string;
  isCorrect: boolean;
  kind: McqOptionKind;
}

/**
 * Clickable diacritic / special character palettes per learning language for Level 2 & 3 typing.
 */
export const LANGUAGE_DIACRITICS: Readonly<Record<string, readonly string[]>> = {
  sv: ['å', 'ä', 'ö'],
  de: ['ä', 'ö', 'ü', 'ß'],
  es: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü'],
  fr: ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'ô', 'ù', 'û', 'î', 'ï', 'œ'],
  it: ['à', 'è', 'é', 'ì', 'ò', 'ù'],
  pt: ['á', 'â', 'ã', 'à', 'ç', 'é', 'ê', 'í', 'ó', 'ô', 'õ', 'ú'],
  pl: ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż'],
  tr: ['ç', 'ğ', 'ı', 'ö', 'ş', 'ü'],
  uk: ['є', 'і', 'ї', 'ґ'],
  ru: ['ё', 'ъ', 'ы', 'э']
};

export function getDiacriticsForLanguage(lang: string): readonly string[] {
  const norm = normalizeLanguageCode(lang);
  return LANGUAGE_DIACRITICS[norm] ?? [];
}

/**
 * Compact built-in frequency word bank for every language in SUPPORTED_LANGUAGES,
 * spanning short to long words so MCQ always has 4 realistic options even with 1 saved card.
 */
export const BASE_FREQUENCY_WORDS: Readonly<Record<string, readonly string[]>> = {
  en: [
    'way', 'day', 'time', 'hand', 'part', 'work', 'mind', 'fact', 'point', 'place',
    'world', 'house', 'story', 'water', 'light', 'sound', 'change', 'moment', 'reason',
    'window', 'friend', 'people', 'family', 'answer', 'system', 'matter', 'morning',
    'thought', 'problem', 'country', 'company', 'picture', 'meaning', 'question',
    'decision', 'strength', 'movement', 'remember', 'continue', 'discover', 'important',
    'different', 'something', 'everything', 'experience', 'understand', 'government'
  ],
  sv: [
    'dag', 'tid', 'väg', 'hus', 'ord', 'sak', 'barn', 'hand', 'land', 'stad',
    'fråga', 'tanke', 'plats', 'kväll', 'vatten', 'fönster', 'arbete', 'människa',
    'nyheter', 'familj', 'vänner', 'känna', 'tänka', 'börja', 'stanna', 'förstå',
    'berätta', 'hitta', 'skapa', 'viktig', 'enkelt', 'snabbt', 'mycket', 'alltid',
    'kanske', 'ibland', 'samtidigt', 'berättelse', 'möjlighet', 'upplevelse',
    'samhälle', 'utveckling', 'förändring', 'betydelse', 'kunskap', 'framtid'
  ],
  ru: [
    'дом', 'мир', 'час', 'путь', 'день', 'дело', 'рука', 'слово', 'время', 'место',
    'жизнь', 'город', 'земля', 'книга', 'вечер', 'вопрос', 'ответ', 'работа', 'страна',
    'история', 'причина', 'момент', 'человек', 'решение', 'разговор', 'внимание',
    'движение', 'значение', 'событие', 'открытие', 'понимание', 'возможность',
    'настроение', 'впечатление', 'продолжать', 'вспоминать', 'объяснять'
  ],
  uk: [
    'дім', 'світ', 'час', 'шлях', 'день', 'рука', 'слово', 'місце', 'життя', 'місто',
    'земля', 'книга', 'вечір', 'питання', 'відповідь', 'робота', 'країна', 'історія',
    'причина', 'момент', 'людина', 'рішення', 'розмова', 'увага', 'рух', 'значення',
    'подія', 'відкриття', 'розуміння', 'можливість', 'настрій', 'враження',
    'продовжувати', 'пригадувати', 'пояснювати', 'важливий', 'цікавий'
  ],
  es: [
    'día', 'vez', 'luz', 'casa', 'vida', 'mano', 'agua', 'mundo', 'tiempo', 'forma',
    'parte', 'lugar', 'noche', 'punto', 'gente', 'ciudad', 'camino', 'historia',
    'palabra', 'ventana', 'persona', 'momento', 'trabajo', 'ejemplo', 'sentido',
    'pregunta', 'respuesta', 'problema', 'recuerdo', 'decisión', 'esperanza',
    'diferencia', 'experiencia', 'importante', 'entender', 'descubrir', 'continuar'
  ],
  de: [
    'Tag', 'Weg', 'Zeit', 'Haus', 'Hand', 'Welt', 'Wort', 'Jahr', 'Kind', 'Stadt',
    'Frage', 'Sache', 'Grund', 'Leben', 'Abend', 'Wasser', 'Fenster', 'Arbeit',
    'Freund', 'Familie', 'Antwort', 'Beispiel', 'Gedanke', 'Moment', 'Problem',
    'Geschichte', 'Bedeutung', 'Erfahrung', 'Entscheidung', 'Möglichkeit',
    'Veränderung', 'verstehen', 'erinnern', 'beginnen', 'entdecken', 'wichtig'
  ],
  fr: [
    'jour', 'mot', 'vie', 'main', 'eau', 'lieu', 'nuit', 'temps', 'monde', 'chose',
    'maison', 'place', 'route', 'livre', 'ami', 'ville', 'soir', 'travail', 'moment',
    'raison', 'fenêtre', 'famille', 'réponse', 'question', 'histoire', 'pensée',
    'exemple', 'souvenir', 'décision', 'lumière', 'expérience', 'différence',
    'comprendre', 'continuer', 'découvrir', 'important', 'maintenant'
  ],
  it: [
    'giorno', 'vita', 'mano', 'casa', 'acqua', 'mondo', 'tempo', 'posto', 'notte',
    'parte', 'storia', 'parola', 'strada', 'città', 'amico', 'lavoro', 'momento',
    'ragione', 'finestra', 'famiglia', 'risposta', 'domanda', 'pensiero', 'esempio',
    'ricordo', 'decisione', 'speranza', 'esperienza', 'differenza', 'importante',
    'capire', 'continuare', 'scoprire', 'ricordare', 'sempre', 'subito'
  ],
  pt: [
    'dia', 'vez', 'luz', 'casa', 'vida', 'mão', 'água', 'mundo', 'tempo', 'forma',
    'parte', 'lugar', 'noite', 'gente', 'cidade', 'caminho', 'história', 'palavra',
    'janela', 'pessoa', 'momento', 'trabalho', 'exemplo', 'sentido', 'pergunta',
    'resposta', 'problema', 'lembrança', 'decisão', 'esperança', 'experiência',
    'diferença', 'importante', 'entender', 'descobrir', 'continuar'
  ],
  pl: [
    'dom', 'rok', 'czas', 'dzień', 'ręka', 'świat', 'słowo', 'życie', 'miasto',
    'droga', 'woda', 'okno', 'praca', 'chwila', 'pytanie', 'odpowiedź', 'historia',
    'miejsce', 'rodzina', 'przyjaciel', 'myśl', 'powód', 'przykład', 'decyzja',
    'nadzieja', 'doświadczenie', 'znaczenie', 'możliwość', 'rozumieć', 'pamiętać',
    'ważny', 'szybko', 'zawsze', 'czasami'
  ],
  tr: [
    'gün', 'yol', 'ev', 'el', 'su', 'söz', 'zaman', 'dünya', 'hayat', 'şehir',
    'gece', 'kitap', 'soru', 'cevap', 'iş', 'aile', 'arkadaş', 'pencere', 'hikaye',
    'düşünce', 'sebep', 'örnek', 'karar', 'umut', 'anlam', 'deneyim', 'fark',
    'önemli', 'anlamak', 'hatırlamak', 'devam', 'keşfetmek', 'her zaman'
  ],
  ja: [
    '時間', '世界', '場所', '言葉', '理由', '意味', '経験', '家族', '友達', '仕事',
    '問題', '答え', '気持ち', '記憶', '未来', '変化', '発見', '理解', '大切', '必要',
    '考える', '覚える', '続ける', '見つける', '伝える', '始まる', '変わる', '選ぶ'
  ],
  ko: [
    '시간', '세계', '장소', '말', '이유', '의미', '경험', '가족', '친구', '일',
    '문제', '대답', '마음', '기억', '미래', '변화', '발견', '이해', '중요', '필요',
    '생각하다', '기억하다', '계속하다', '찾다', '전하다', '시작하다', '바꾸다'
  ],
  'zh-CN': [
    '时间', '世界', '地方', '语言', '理由', '意思', '经验', '家庭', '朋友', '工作',
    '问题', '答案', '心情', '记忆', '未来', '变化', '发现', '理解', '重要', '需要',
    '思考', '记住', '继续', '寻找', '表达', '开始', '改变', '选择', '故事', '机会'
  ]
};

export function hashString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function preserveInitialCase(original: string, mutated: string): string {
  if (!original || !mutated) return mutated;
  const first = original[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return mutated[0].toUpperCase() + mutated.slice(1);
  }
  return mutated;
}

function collectMutationCandidates(word: string, sourceLang: string): string[] {
  const normLang = normalizeLanguageCode(sourceLang);
  const lower = word.toLowerCase();
  const candidates: string[] = [];

  const addCandidate = (raw: string): void => {
    const c = preserveInitialCase(word, raw);
    if (c && c.toLowerCase() !== lower && !candidates.includes(c)) {
      candidates.push(c);
    }
  };

  // Language-specific plausible orthographic rules
  const applySwaps = (pairs: ReadonlyArray<readonly [string, string]>): void => {
    for (const [from, to] of pairs) {
      const idx = lower.indexOf(from);
      if (idx !== -1) {
        addCandidate(lower.slice(0, idx) + to + lower.slice(idx + from.length));
      }
      const revIdx = lower.indexOf(to);
      if (revIdx !== -1) {
        addCandidate(lower.slice(0, revIdx) + from + lower.slice(revIdx + to.length));
      }
    }
  };

  if (normLang === 'sv') {
    applySwaps([
      ['å', 'ä'],
      ['ä', 'ö'],
      ['ö', 'å'],
      ['ck', 'k'],
      ['tt', 't'],
      ['nn', 'n'],
      ['ll', 'l'],
      ['ss', 's'],
      ['dd', 'd'],
      ['rr', 'r'],
      ['mm', 'm'],
      ['a', 'å'],
      ['o', 'ö']
    ]);
  } else if (normLang === 'en') {
    applySwaps([
      ['ea', 'ee'],
      ['ie', 'ei'],
      ['ou', 'ow'],
      ['ph', 'f'],
      ['ll', 'l'],
      ['ss', 's'],
      ['tt', 't'],
      ['nn', 'n'],
      ['rr', 'r'],
      ['pp', 'p'],
      ['c', 'k'],
      ['a', 'e'],
      ['i', 'e']
    ]);
  } else if (normLang === 'de') {
    applySwaps([
      ['ä', 'a'],
      ['ö', 'o'],
      ['ü', 'u'],
      ['ß', 'ss'],
      ['ie', 'ei'],
      ['ch', 'ck'],
      ['tt', 't'],
      ['ll', 'l'],
      ['nn', 'n']
    ]);
  } else if (normLang === 'es' || normLang === 'pt' || normLang === 'fr' || normLang === 'it') {
    applySwaps([
      ['á', 'a'],
      ['é', 'e'],
      ['í', 'i'],
      ['ó', 'o'],
      ['ú', 'u'],
      ['ñ', 'n'],
      ['ç', 'c'],
      ['ll', 'l'],
      ['rr', 'r'],
      ['ss', 's'],
      ['tt', 't'],
      ['b', 'v']
    ]);
  } else if (normLang === 'pl') {
    applySwaps([
      ['ą', 'a'],
      ['ć', 'c'],
      ['ę', 'e'],
      ['ł', 'l'],
      ['ń', 'n'],
      ['ó', 'u'],
      ['ś', 's'],
      ['ź', 'z'],
      ['ż', 'rz'],
      ['ch', 'h']
    ]);
  } else if (normLang === 'tr') {
    applySwaps([
      ['ç', 'c'],
      ['ğ', 'g'],
      ['ı', 'i'],
      ['ö', 'o'],
      ['ş', 's'],
      ['ü', 'u']
    ]);
  } else if (normLang === 'ru' || normLang === 'uk') {
    applySwaps([
      ['о', 'а'],
      ['е', 'и'],
      ['и', 'і'],
      ['є', 'е'],
      ['ї', 'і'],
      ['нн', 'н'],
      ['сс', 'с'],
      ['т', 'д']
    ]);
  }

  // Adjacent letter transposition (for words of length >= 3)
  if (lower.length >= 3) {
    for (let i = 1; i < lower.length - 1; i++) {
      if (lower[i] !== lower[i + 1] && lower[i] !== ' ' && lower[i + 1] !== ' ') {
        addCandidate(
          lower.slice(0, i) + lower[i + 1] + lower[i] + lower.slice(i + 2)
        );
      }
    }
  }

  // Universal single-character edit fallback
  const chars = Array.from(lower);
  if (chars.length >= 2) {
    const vowelCycle = ['a', 'e', 'i', 'o', 'u'];
    for (let i = chars.length - 1; i >= 0; i--) {
      const vIdx = vowelCycle.indexOf(chars[i]);
      if (vIdx !== -1) {
        const nextVowel = vowelCycle[(vIdx + 1) % vowelCycle.length];
        addCandidate(chars.slice(0, i).join('') + nextVowel + chars.slice(i + 1).join(''));
      }
    }
    // Duplicate an inner letter
    const mid = Math.floor(chars.length / 2);
    if (chars[mid] !== ' ') {
      addCandidate(chars.slice(0, mid).join('') + chars[mid] + chars.slice(mid).join(''));
    }
    // Replace last character deterministically if still needed
    const last = chars[chars.length - 1];
    const altChar =
      /[a-z]/.test(last)
        ? String.fromCharCode(((last.charCodeAt(0) - 97 + 1) % 26) + 97)
        : /[а-я]/.test(last)
          ? last === 'а'
            ? 'о'
            : 'а'
          : last === 'a'
            ? 'e'
            : 'a';
    addCandidate(chars.slice(0, -1).join('') + altChar);
  } else if (chars.length === 1) {
    addCandidate(`${lower}${lower}`);
  }

  return candidates;
}

/**
 * Generates a deterministic plausible orthographic distractor for `word`
 * that does not collide with `word` or any entry in `forbidden`.
 */
export function generateOrthographicDistractor(
  word: string,
  sourceLang: string,
  forbidden: ReadonlySet<string>,
  seed = ''
): string {
  const clean = word.trim();
  if (!clean) return '—';

  const candidates = collectMutationCandidates(clean, sourceLang).filter(
    (c) => !forbidden.has(c.toLowerCase())
  );

  if (candidates.length > 0) {
    const idx = hashString(`${clean}:${sourceLang}:${seed}`) % candidates.length;
    return candidates[idx];
  }

  // Guaranteed non-colliding fallback
  for (const suffix of ['s', 'e', 'n', 'r', 't']) {
    const fallback = `${clean}${suffix}`;
    if (!forbidden.has(fallback.toLowerCase())) {
      return fallback;
    }
  }
  return `${clean}x`;
}

function getCardTranslationsSet(card: VocabularyCard): Set<string> {
  const set = new Set<string>();
  const add = (val?: string | null): void => {
    if (!val) return;
    for (const part of val.split(/[,;/]/)) {
      const clean = part.trim().toLowerCase();
      if (clean) set.add(clean);
    }
  };
  add(card.translation);
  add(card.aiExplanation?.contextualTranslation);
  for (const tr of card.acceptedTranslations ?? []) {
    add(tr);
  }
  return set;
}

function hasTranslationOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

/**
 * Generates 4 deterministically ordered Multiple Choice options for Level 1 Trainer:
 * 1. Correct card word
 * 2. Language-aware orthographic distractor
 * 3. User vocabulary distractor (same language, close length, non-synonym, different translation)
 * 4. Built-in frequency distractor (also fills slot 3 if user has too few cards)
 */
export function generateMcqOptions(
  card: VocabularyCard,
  userCards: readonly VocabularyCard[],
  roundSeed = ''
): McqOption[] {
  const correctWord = card.word.trim();
  const sourceLang = normalizeLanguageCode(card.sourceLang || 'en');
  const forbidden = new Set<string>([correctWord.toLowerCase()]);
  if (card.lemma) forbidden.add(card.lemma.trim().toLowerCase());
  if (card.normalizedLemma) forbidden.add(card.normalizedLemma.trim().toLowerCase());
  for (const syn of card.synonyms ?? []) {
    if (syn.trim()) forbidden.add(syn.trim().toLowerCase());
  }

  const options: McqOption[] = [{ text: correctWord, isCorrect: true, kind: 'correct' }];

  // 2. Orthographic distractor
  const ortho = generateOrthographicDistractor(correctWord, sourceLang, forbidden, `${card.id}:${roundSeed}`);
  forbidden.add(ortho.toLowerCase());
  options.push({ text: ortho, isCorrect: false, kind: 'orthographic' });

  // 3. User vocabulary distractor
  const targetTranslations = getCardTranslationsSet(card);
  const targetLen = correctWord.length;
  const vocabCandidates = userCards
    .filter((other) => {
      if (other.id === card.id) return false;
      if (!isSameBaseLang(other.sourceLang, sourceLang)) return false;
      const otherWord = other.word.trim();
      if (!otherWord || forbidden.has(otherWord.toLowerCase())) return false;
      if (hasTranslationOverlap(targetTranslations, getCardTranslationsSet(other))) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const diffA = Math.abs(a.word.trim().length - targetLen);
      const diffB = Math.abs(b.word.trim().length - targetLen);
      if (diffA !== diffB) return diffA - diffB;
      return (
        hashString(`${a.id}:${roundSeed}`) - hashString(`${b.id}:${roundSeed}`)
      );
    });

  if (vocabCandidates.length > 0) {
    const picked = vocabCandidates[0].word.trim();
    forbidden.add(picked.toLowerCase());
    options.push({ text: picked, isCorrect: false, kind: 'vocab' });
  }

  // 4. Built-in base frequency distractor(s) until we have 4 options
  const bank = BASE_FREQUENCY_WORDS[sourceLang] ?? BASE_FREQUENCY_WORDS.en;
  const sortedBank = bank
    .filter((w) => !forbidden.has(w.toLowerCase()))
    .sort((a, b) => {
      const diffA = Math.abs(a.length - targetLen);
      const diffB = Math.abs(b.length - targetLen);
      if (diffA !== diffB) return diffA - diffB;
      return (
        hashString(`${a}:${card.id}:${roundSeed}`) -
        hashString(`${b}:${card.id}:${roundSeed}`)
      );
    });

  for (const word of sortedBank) {
    if (options.length >= 4) break;
    if (forbidden.has(word.toLowerCase())) continue;
    forbidden.add(word.toLowerCase());
    options.push({ text: word, isCorrect: false, kind: 'base' });
  }

  // Fallback if bank was somehow exhausted
  let extraIdx = 1;
  while (options.length < 4) {
    const extra = generateOrthographicDistractor(
      correctWord,
      sourceLang,
      forbidden,
      `${card.id}:${roundSeed}:extra:${extraIdx++}`
    );
    forbidden.add(extra.toLowerCase());
    options.push({ text: extra, isCorrect: false, kind: 'base' });
  }

  // Deterministic Fisher-Yates shuffle
  const shuffled = [...options];
  let state = hashString(`${card.id}:${correctWord}:${roundSeed}`) || 1;
  for (let i = shuffled.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  return shuffled;
}
