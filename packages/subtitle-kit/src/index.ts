export {
  decodeHtmlEntities,
  cleanSubtitleText,
  unescapeString
} from './htmlEntities';

export {
  normalizeWord,
  tokenizeCueText,
  tokenizeText,
  tokenizeCue,
  type TokenizeTextOptions
} from './tokenizer';

export {
  splitTextIntoBalancedSegments,
  splitLongCue,
  splitLongCues
} from './splitter';

export {
  isNonSubtitleCueText,
  hasNonSubtitleCue,
  isNonSubtitleVttContent,
  isNonSubtitleUrl,
  isAllowedSubtitleTrackMeta,
  type TrackFilterMeta,
  type TrackFilterOptions
} from './nonSubtitleFilter';

export {
  parseTimestampToSeconds,
  parseVtt,
  parseSrt,
  isJson3Response,
  parseVttToJson3,
  parseSrv3ToJson3,
  parseLegacyXmlToJson3,
  parseTimedtextToJson3,
  detectAsrTrack,
  parseAsrEvents,
  parseStandardJson3Events,
  parseJson3,
  parseSrv3,
  parseSubtitles,
  type ParseSubtitlesOptions,
  type ParseAsrOptions
} from './parsers';

export {
  SUPPORTED_LANGUAGES,
  LANGUAGE_OPTIONS,
  SOURCE_LANGUAGE_OPTIONS,
  normalizeLanguageCode,
  formatShortLangCode,
  getLanguageLabel,
  isSameLanguage,
  isSameBaseLang,
  resolveLanguagePair,
  detectLanguageFromLabel,
  detectLanguageFromCues,
  detectLanguageFromLabelAndCues,
  extractLangCodeFromUrl,
  type LanguageOption,
  type ResolvedLanguagePair
} from './languages';

export {
  convertSubtitleLnsToPlayerJs,
  parsePlayerJsSubtitleString,
  type PlayerJsTrackInfo
} from './playerjs';

export {
  SubtitleEngine,
  type BatchTranslationInput
} from './SubtitleEngine';

export {
  matchSubtitleTokensWithVocab,
  type MatchedVocabToken
} from './vocabMatcher';

export {
  LANGUAGE_DIACRITICS,
  BASE_FREQUENCY_WORDS,
  getDiacriticsForLanguage,
  hashString,
  generateOrthographicDistractor,
  generateMcqOptions,
  type McqOption,
  type McqOptionKind
} from './trainer/distractors';

export {
  generatePartialWordMask,
  type PartialMaskSlot,
  type PartialWordMask
} from './trainer/partialMask';

export {
  normalizeTrainerAnswer,
  stripDiacritics,
  damerauLevenshtein,
  evaluateTrainerSubmission,
  type TrainerSubmissionVerdict,
  type TypoDiffChar,
  type TrainerEvaluationResult
} from './trainer/evaluator';

export {
  MIN_PLAYBACK_RATE,
  MAX_PLAYBACK_RATE,
  PLAYBACK_RATE_STEP,
  DEFAULT_LEAD_IN_SEC,
  DEFAULT_TAIL_SEC,
  DEFAULT_MIN_GAP_SEC,
  quantizePlaybackRate,
  stepPlaybackRate,
  formatPlaybackRate,
  calculateAdaptivePauseSeconds,
  resolveDynamicPlaybackRate,
  type AdaptivePauseOptions,
  type DynamicPlaybackRateOptions,
  type DynamicPlaybackRateResult
} from './playbackTiming';
