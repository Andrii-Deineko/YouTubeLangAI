import type { UiLanguage } from '@langai/contracts';

export interface UiTranslationStrings {
  // Popup navigation & header
  appTitle: string;
  wordsDue: (words: number, due: number) => string;
  fullscreen: string;
  openFullscreenTrainer: string;
  tallWindow: string;
  openTallWindow: string;
  tabTrainer: string;
  tabVocabulary: string;
  tabSettings: string;
  loadingWorkspace: string;

  // Trainer & Vocabulary
  allSources: string;
  emptyVocabTitle: string;
  emptyVocabDescPrefix: string;
  emptyVocabSaveBtn: string;
  emptyVocabOrPress: string;
  allCaughtUp: string;
  completedReviews: (count: number) => string;
  savedCardsCount: (count: number) => string;
  practiceAllAnyway: string;
  freePractice: string;
  dueQueue: string;
  exitFreePractice: string;
  noContextSentence: string;
  showAnswerSpace: string;
  lemmaLabel: string;
  ratingAgain: string;
  ratingHard: string;
  ratingGood: string;
  ratingEasy: string;
  searchPlaceholder: string;
  filterAll: string;
  filterDue: string;
  filterNew: string;
  filterLearning: string;
  filterReview: string;
  noCardsMatch: string;
  copied: string;
  tgCopy: string;
  csvBtn: string;
  ankiConnectBtn: string;
  telegramBtn: string;
  openSourcePage: string;
  deleteCard: string;
  ankiPermissionDenied: string;
  ankiExportPartial: (added: number, skipped: number, firstError: string) => string;
  ankiExportSuccess: (added: number, skipped: number) => string;
  ankiExportFailed: string;

  // Settings — Platforms & Sites
  platformsAndSites: string;
  universalEngineTitle: string;
  universalEngineDesc: string;
  enabledSitesTitle: string;
  removeSiteBtn: string;
  removeSiteAria: (hostname: string) => string;
  noCustomSitesHint: string;
  removeSiteFailed: (hostname: string) => string;
  builtInBadge: string;
  activeBadge: string;
  disabledBadge: string;
  builtInServiceDesc: string;
  dynamicServiceDesc: (hosts: string) => string;
  servicePermissionDenied: (name: string) => string;
  serviceToggleFailed: (name: string) => string;
  sitePermissionDenied: (host: string) => string;

  // Settings — App Language
  appLanguageTitle: string;
  appLanguageDesc: string;

  // Settings — Mini-Tabs & Group Headings
  subTabGeneral: string;
  subTabStyle: string;
  subTabPlayer: string;
  subTabKeys: string;
  subTabIntegrations: string;
  subTabAppearance: string;
  subTabAiSync: string;
  addLanguageBtn: string;
  removeLanguageAria: (label: string) => string;
  advancedPlaybackTitle: string;
  trainerFiltersBtn: string;
  trainerFiltersLangLabel: string;
  trainerFiltersModeLabel: string;
  trainerFiltersSourceLabel: string;
  livePreviewLabel: string;
  trackSizesTitle: string;
  typographyTitle: string;
  behaviorTogglesTitle: string;
  primaryShort: string;
  transShort: string;
  primaryTrackTitle: string;
  transTrackTitle: string;
  primaryTrackHint: string;
  transTrackHint: string;
  resetTo20px: string;
  resetTo17px: string;

  // Settings — Appearance & Subtitles
  appearanceSubtitles: string;
  colorTheme: string;
  popupScaleTitle: string;
  popupScaleHint: string;
  subtitleFontSize: string;
  standardLabel: string;
  overlayOpacity: string;
  transparentLabel: string;
  solidLabel: string;
  activeListeningTitle: string;
  modeNormal: string;
  modeNormalDesc: string;
  modeBlur: string;
  modeBlurDesc: string;
  modeStealth: string;
  modeStealthDesc: string;
  controlsScaleTitle: string;
  controlsCompact: string;
  controlsStandard: string;
  controlsLarge: string;
  controlsMax: string;
  subtitlePosition: string;
  posCustom: (x: number, y: number) => string;
  posDefault: string;
  resetBtn: string;
  dragHint: string;

  // Settings — Languages & Behavior
  langAndBehavior: string;
  translationDirection: string;
  reverseTag: string;
  smartSwitchTag: string;
  reverseBtn: string;
  reverseBtnTitle: string;
  targetLangLabel: string;
  sourceLangLabel: string;
  secondaryLangLabel: string;
  secondaryLangHint: string;
  toggleOverlay: string;
  toggleDual: string;
  toggleAutoHide: string;
  toggleAltHold: string;
  toggleAutoPauseCue: string;
  togglePauseOnWord: string;
  pauseTimerTitle: string;
  offLabel: string;
  secShort: string;
  secWord: string;

  // Settings — Hotkeys
  hotkeysTitle: string;
  hotkeysResetTitle: string;
  keyConflict: string;
  pressKey: string;
  clearHotkey: string;

  // Settings — Translation Provider
  subtitleTranslationTitle: string;
  subtitleTranslationDesc: string;
  myMemoryEmailLabel: string;
  myMemoryEmailPlaceholder: string;
  deeplKeyPlaceholder: string;
  hideKey: string;
  showKey: string;

  // Settings — LLM BYOK & Anki
  aiProviderTitle: string;
  baseUrlLabel: string;
  apiKeyLabel: string;
  modelLabel: string;
  loadedSuffix: string;
  pickFromList: string;
  enterManually: string;
  notInList: string;
  refreshModels: string;
  chooseBtn: string;
  fallbackModelLabel: string;
  doNotUse: string;
  currentTag: string;
  fallbackPlaceholder: string;
  fallbackHint: string;
  resolvedEndpoint: string;
  testLlmBtn: string;
  llmPermissionDenied: (origin: string) => string;
  ankiAndCache: string;
  ankiUrlLabel: string;
  ankiDeckLabel: string;
  testAnkiBtn: string;
  ankiConnected: (version: number) => string;
  cacheCleared: string;
  clearCacheBtn: string;

  // PlayerControls
  disableExt: string;
  enableExt: string;
  retryNow: string;
  captionRateLimitedTooltip: string;
  translationCooldownTooltip: (sec: number) => string;
  translationUnavailableTooltip: string;
  trackDual: string;
  trackDualDesc: string;
  trackDualTooltip: string;
  trackTransOnly: string;
  trackTransOnlyDesc: string;
  trackTransOnlyTooltip: string;
  trackOrigOnly: string;
  trackOrigOnlyDesc: string;
  trackOrigOnlyTooltip: string;
  translationDirectionTooltip: (src: string, tgt: string) => string;
  sourceLangSelectTooltip: (label: string) => string;
  reverseTranslationTooltip: (src: string, tgt: string) => string;
  targetLangSelectTooltip: (label: string, smart: boolean) => string;
  sourceLangHeader: string;
  targetLangHeader: string;
  listenNormal: string;
  listenNormalDesc: string;
  listenNormalTooltip: string;
  listenBlur: string;
  listenBlurDesc: string;
  listenBlurTooltip: string;
  listenStealth: string;
  listenStealthDesc: string;
  listenStealthTooltip: string;
  autoPauseTimerOnTooltip: (sec: number) => string;
  autoPauseOnTooltip: string;
  autoPauseOffTooltip: string;
  timerOffTitle: string;
  timerOffDesc: string;
  timerManualTitle: string;
  timerManualDesc: string;
  timerSecTitle: (s: number) => string;
  timerSecDesc: (s: number) => string;
  timerCustomTitle: string;
  timerCustomDesc: string;
  pauseManualLabel: string;
  repeatCueTooltip: string;
  fontStyleTooltip: (px: number) => string;
  resetSizePosTooltip: string;
  systemMenuTooltip: string;
  compactBadgeTitle: string;
  overflowBadgeTitle: string;
  detentPullHint: string;
  wordClickPauseTitle: (on: boolean) => string;
  wordClickPauseOnDesc: string;
  wordClickPauseOffDesc: string;
  fontSizeTitle: string;
  transSizeTitle: string;
  fontFamilyTitle: string;
  fontWeightTitle: string;
  weightNormal: string;
  weightBold: string;
  outlineTitle: string;
  outlineNone: string;
  outlineShadow: string;
  outlineStroke: string;
  backdropTitle: string;
  staticBoxTitle: string;
  resetSizeBtn: string;
  resetStyleBtn: string;
  autoPauseCountdown: (s: number) => string;
  resumeNowTitle: string;

  // SubtitleOverlay
  dragTooltip: string;
  lockOnTooltip: string;
  lockOffTooltip: string;
  altOriginalHint: string;
  blurHint: string;
  stealthHint: string;
  retryingTranslation: string;

  // WordPopup
  pronounce: string;
  closeEsc: string;
  translating: string;
  translationError: string;
  extensionUpdatedReload: string;
  emptyWorkerResponse: string;
  subtitleContext: string;
  pronounceSentence: string;
  loadingContextTrans: string;
  aiBreakdownBtn: string;
  connectAiBtn: string;
  analyzingContext: string;
  aiExplanationFailed: string;
  aiMissingKeyTitle: string;
  aiMissingKeyDesc: string;
  aiOverloadedTitle: string;
  aiOverloadedDesc: string;
  aiRateLimitTitle: string;
  aiRateLimitDesc: string;
  configureAi: string;
  retryBtn: string;
  aiBreakdownHeader: string;
  literalLabel: string;
  grammarLabel: string;
  nuanceLabel: string;
  examplesLabel: string;
  popupShortcuts: string;
  savedBtn: string;
  saveWordBtn: string;

  // Vocab v3, Highlighting, Bidirectional Save & 3-Level Trainer
  learningLangsLabel: string;
  learningLangsHint: string;
  toggleHighlightSavedWords: string;
  langFilterMix: string;
  langFilterAll: string;
  masteryNew: string;
  masteryLearning: string;
  masteryFamiliar: string;
  masteryMastered: string;
  savedTranslationBadge: string;
  translateToLearningLang: string;
  otherLanguageOption: string;
  saveToLangBtn: (langCode: string) => string;
  savedToLangBtn: (langCode: string) => string;
  pickEquivalentHint: string;
  trainerModeAuto: string;
  trainerModeLevel1: string;
  trainerModeLevel2: string;
  trainerModeLevel3: string;
  trainerModeClassic: string;
  trainerLevel1Badge: string;
  trainerLevel2Badge: string;
  trainerLevel3Badge: string;
  trainerClassicBadge: string;
  trainerCheckBtn: string;
  trainerHintLetterBtn: string;
  trainerNextCardBtn: string;
  trainerTypeAnswerPlaceholder: string;
  trainerFillMissingPlaceholder: string;
  trainerExactFeedback: string;
  trainerTypoFeedback: string;
  trainerWrongFeedback: string;
  trainerSynonymFeedback: (synonym: string, firstLetter: string) => string;
  trainerAcceptAlternativeBtn: string;
  trainerTryAgainHint: string;
  trainerSynonymsLabel: string;
  trainerRecommendedTag: string;

  // Speed & Adaptive Pause controls
  playbackSpeed: string;
  speedStepDown: string;
  speedStepUp: string;
  speedReset: string;
  cueSlowdown: string;
  cueSlowdownDesc: string;
  basePlaybackRate: string;
  cuePlaybackRate: string;
  adaptivePause: string;
  adaptivePauseDesc: string;
  adaptivePauseMultiplier: string;
  playbackRateFallbackHint: string;
  keybindDecreaseSpeed: string;
  keybindIncreaseSpeed: string;
  keybindResetSpeed: string;

  // QuickWordCard
  quickCardTitle: string;
  openFullLexicon: string;
  pronunciation: string;
  wordForms: string;
  synonymsLabel: string;
  fsrsMetrics: string;
  masteryLevel: string;
  nextReview: string;
  noAcademicEntry: string;
  loadingLexicon: string;

  // Cloud Account & Sync settings
  tabCloud: string;
  cloudAccountTitle: string;
  cloudAccountDesc: string;
  emailLabel: string;
  loginIdentifierLabel: string;
  passwordLabel: string;
  displayNameLabel: string;
  generateStrongPassword: string;
  strongPasswordAutoApproved: string;
  showPassword: string;
  hidePassword: string;
  signIn: string;
  register: string;
  signOut: string;
  syncNow: string;
  syncing: string;
  syncSuccess: string;
  syncFailed: string;
  openWebPortal: string;
  serverUrlLabel: string;
  portalUrlLabel: string;
  accountRole: string;
  aiQuotaLabel: string;
  guestModeDesc: string;

  // Integrated Player Chrome & Player UI Mode
  playerUiModeTitle: string;
  playerUiModeDesc: string;
  playerUiModeAuto: string;
  playerUiModeIntegrated: string;
  playerUiModeOverlay: string;
  playerPlay: string;
  playerPause: string;
  playerReplay: string;
  playerMute: string;
  playerUnmute: string;
  playerVolume: string;
  playerPrevCue: string;
  playerRepeatCue: string;
  playerNextCue: string;
  playerQuality: string;
  playerQualityAuto: string;
  playerPip: string;
  playerExitPip: string;
  playerTheater: string;
  playerExitTheater: string;
  playerFullscreen: string;
  playerExitFullscreen: string;
  playerNativeUi: string;
  playerReturnIntegrated: string;
  playerLive: string;
  playerBuffering: string;
  playerRemainingTimeHint: string;
  playerTimeline: string;

  // Player-First Universal Active Tab Banner
  enableSiteBtn: string;
  enablePlayerOnSite: (hostname: string) => string;
  playerDetectedLabel: (playerName: string) => string;
  playerWaitingLabel: string;
  builtInPlatformActive: (serviceName: string) => string;
  iframeDetectedHint: (iframeHost: string) => string;
  allowIframeBtn: (iframeHost: string) => string;
  toggleSiteDomainLabel: (hostname: string) => string;

  // Wave 2 — Export dropdown, plain-language metrics, onboarding & Trainer help
  exportBtn: string;
  exportMenuLabel: string;
  exportingLabel: string;
  selfHostedServerTitle: string;
  reviewsMetricLabel: string;
  retentionMetricLabel: string;
  difficultyMetricLabel: string;
  daysShort: string;
  emptyLangDeckTitle: (lang: string) => string;
  emptyLangDeckDesc: string;
  switchToMixBtn: string;
  quickStartStep1: string;
  quickStartStep2: string;
  quickStartStep3: string;
  quickStartOpenVideoBtn: string;
  quickStartSettingsBtn: string;
  trainerHelpTitle: string;
  trainerHelpShortcutsHeading: string;
  trainerHelpLevelsHeading: string;
  trainerHelpShortcutReveal: string;
  trainerHelpShortcutRecommend: string;
  trainerHelpShortcutRate: string;
  trainerHelpLevel1Desc: string;
  trainerHelpLevel2Desc: string;
  trainerHelpLevel3Desc: string;

  // Wave 3 — Hardening, a11y, Undo, sort, guards & uk parity
  stateNew: string;
  stateLearning: string;
  stateReview: string;
  stateRelearning: string;
  cardDeletedToast: (word: string) => string;
  undoBtn: string;
  loadWorkspaceError: string;
  saveErrorBanner: string;
  trainerRevealBtn: string;
  trainerUndoBtn: string;
  trainerHelpShortcutUndo: string;
  clearSearchAria: string;
  resetFiltersBtn: string;
  emptyVocabListHint: string;
  sortLabel: string;
  sortNewest: string;
  sortDueFirst: string;
  sortAZ: string;
  confirmActionBtn: string;
  cancelBtn: string;
  signOutLocalNote: string;
  keyConflictWith: (actionTitle: string) => string;
  recordingKeyAnnouncement: (actionTitle: string) => string;
  moreIframes: (count: number) => string;
  checkingSiteStatus: string;
  disableSiteFailed: string;
  minShort: string;
  maxShort: string;
  modelsFetchFailed: string;
  llmConnectFailed: string;
  connectionFailed: string;
  authFailed: string;
  primaryNavLabel: string;
  settingsNavLabel: string;
  sourceFilterNavLabel: string;
  statusFilterNavLabel: string;
}

/**
 * 3-form Ukrainian pluralization:
 *  - 1, 21, 31... (excluding 11) -> one  ("1 слово")
 *  - 2-4, 22-24... (excluding 12-14) -> few ("2 слова")
 *  - 0, 5-20, 25-30... -> many ("5 слів")
 */
export function pluralizeUk(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export const UI_TRANSLATIONS: Record<UiLanguage, UiTranslationStrings> = {
  en: {
    // Popup navigation & header
    appTitle: 'YouTube Lang AI',
    wordsDue: (words: number, due: number) =>
      `${words} ${words === 1 ? 'word' : 'words'} · ${due} due for review`,
    fullscreen: 'Fullscreen',
    openFullscreenTrainer: 'Open fullscreen trainer',
    tallWindow: 'Tall',
    openTallWindow: 'Open in a taller resizable floating window',
    tabTrainer: 'Trainer',
    tabVocabulary: 'Vocabulary',
    tabSettings: 'Settings',
    loadingWorkspace: 'Loading workspace...',

    // Trainer & Vocabulary
    allSources: 'All sources',
    emptyVocabTitle: 'Your vocabulary is empty',
    emptyVocabDescPrefix: 'Open any video with subtitles, click on unfamiliar words, and press',
    emptyVocabSaveBtn: 'Save word',
    emptyVocabOrPress: 'or press',
    allCaughtUp: 'All caught up!',
    completedReviews: (count: number) =>
      `Completed ${count} review${count === 1 ? '' : 's'} this session. `,
    savedCardsCount: (count: number) =>
      `You have ${count} saved card${count === 1 ? '' : 's'} in this deck.`,
    practiceAllAnyway: 'Practice all cards anyway',
    freePractice: 'Free Practice',
    dueQueue: 'Due Queue',
    exitFreePractice: 'Exit Free Practice',
    noContextSentence: 'No context sentence recorded.',
    showAnswerSpace: 'Show answer (Space)',
    lemmaLabel: 'Lemma:',
    ratingAgain: 'Again',
    ratingHard: 'Hard',
    ratingGood: 'Good',
    ratingEasy: 'Easy',
    searchPlaceholder: 'Search...',
    filterAll: 'All',
    filterDue: 'Due',
    filterNew: 'New',
    filterLearning: 'Learning',
    filterReview: 'Review',
    noCardsMatch: 'No vocabulary cards match your filter.',
    copied: 'Copied',
    tgCopy: 'TG Copy',
    csvBtn: 'CSV (UTF-8)',
    ankiConnectBtn: 'AnkiConnect',
    telegramBtn: 'Telegram',
    openSourcePage: 'Open video page',
    deleteCard: 'Delete card',
    ankiPermissionDenied: 'Permission for local AnkiConnect host was denied.',
    ankiExportPartial: (added: number, skipped: number, firstError: string) =>
      `Added ${added}, skipped ${skipped}, errors: ${firstError}`,
    ankiExportSuccess: (added: number, skipped: number) =>
      `Anki export complete: ${added} added, ${skipped} duplicates skipped.`,
    ankiExportFailed: 'AnkiConnect export failed',

    // Settings — Platforms & Sites
    platformsAndSites: 'Platforms & Sites',
    universalEngineTitle: 'Universal Player Engine',
    universalEngineDesc: 'PlayerJS · JW Player · Video.js · Plyr · HTML5',
    enabledSitesTitle: 'Enabled Sites',
    removeSiteBtn: 'Remove',
    removeSiteAria: (hostname: string) => `Remove ${hostname}`,
    noCustomSitesHint: 'No custom sites yet — open any site with video and click Enable above.',
    removeSiteFailed: (hostname: string) => `Failed to remove ${hostname}`,
    builtInBadge: 'Built-in',
    activeBadge: 'Active',
    disabledBadge: 'Disabled',
    builtInServiceDesc: 'Built-in core platform module',
    dynamicServiceDesc: (hosts: string) =>
      hosts ? `Optional module (${hosts})` : 'Optional dynamic platform module',
    servicePermissionDenied: (name: string) => `Host permission is required for ${name}`,
    serviceToggleFailed: (name: string) => `Failed to toggle ${name}`,
    sitePermissionDenied: (host: string) => `Access to ${host} was denied`,

    // Settings — App Language
    appLanguageTitle: 'App Language',
    appLanguageDesc: 'Interface language (system logs always remain in English)',

    // Settings — Mini-Tabs & Group Headings
    subTabGeneral: 'General',
    subTabStyle: 'Style',
    subTabPlayer: 'Player',
    subTabKeys: 'Hotkeys',
    subTabIntegrations: 'AI · Anki',
    subTabAppearance: 'Style & Keys',
    subTabAiSync: 'AI & Sync',
    addLanguageBtn: '+ Add language',
    removeLanguageAria: (label: string) => `Remove ${label}`,
    advancedPlaybackTitle: 'Advanced playback',
    trainerFiltersBtn: 'Filters',
    trainerFiltersLangLabel: 'Deck language',
    trainerFiltersModeLabel: 'Review mode',
    trainerFiltersSourceLabel: 'Platform source',
    livePreviewLabel: 'Live Preview',
    trackSizesTitle: 'Track Sizes (px)',
    typographyTitle: 'Typography & Backdrop',
    behaviorTogglesTitle: 'Player Behavior',
    primaryShort: 'Orig',
    transShort: 'Trns',
    primaryTrackTitle: 'Original',
    transTrackTitle: 'Translation',
    primaryTrackHint: 'Primary subtitle size (12–56px). Click number to reset to 20px.',
    transTrackHint: 'Translation size (12–48px). Click number to reset to 17px.',
    resetTo20px: 'Reset to 20px',
    resetTo17px: 'Reset to 17px',

    // Settings — Appearance & Subtitles
    appearanceSubtitles: 'Appearance & Subtitles',
    colorTheme: 'Color Theme',
    popupScaleTitle: 'Widget Zoom',
    popupScaleHint: 'Scales popup text and window independently of browser font size',
    subtitleFontSize: 'Subtitle Font Size',
    standardLabel: 'Standard',
    overlayOpacity: 'Subtitle Backdrop Opacity',
    transparentLabel: 'Transparent',
    solidLabel: 'Solid',
    activeListeningTitle: 'Active Listening Mode',
    modeNormal: 'Normal',
    modeNormalDesc: 'Always visible',
    modeBlur: 'Blur',
    modeBlurDesc: 'Hover or Alt',
    modeStealth: 'Stealth',
    modeStealthDesc: 'Hold Alt only',
    controlsScaleTitle: 'Player Controls Size',
    controlsCompact: 'Compact (S · 85%)',
    controlsStandard: 'Standard (M · 100%)',
    controlsLarge: 'Large (L · 125%)',
    controlsMax: 'Max (XL · 150%)',
    subtitlePosition: 'Subtitle Position',
    posCustom: (x: number, y: number) => `Custom (${x}%, ${y}%)`,
    posDefault: 'Bottom center (default)',
    resetBtn: 'Reset',
    dragHint: 'Drag subtitle box',

    // Settings — Languages & Behavior
    langAndBehavior: 'Languages & Player Behavior',
    translationDirection: 'Translation Direction',
    reverseTag: 'Reversed',
    smartSwitchTag: 'Smart',
    reverseBtn: 'Reverse',
    reverseBtnTitle: 'Swap translation direction back and forth',
    targetLangLabel: 'Target Language (Native)',
    sourceLangLabel: 'Video Source Language',
    secondaryLangLabel: 'Secondary Language (Auto-Reverse)',
    secondaryLangHint:
      'If the subtitle track matches your target language, translation automatically switches to the secondary language.',
    toggleOverlay: 'Enable subtitles and player toolbar (Overlay)',
    toggleDual: 'Show dual (translated) subtitles',
    toggleAutoHide: 'Auto-hide toolbar when inactive',
    toggleAltHold: 'Auto-pause while holding Alt (resume on release)',
    toggleAutoPauseCue: 'Auto-pause at the end of every subtitle cue',
    togglePauseOnWord: 'Pause playback when clicking a word',
    pauseTimerTitle: 'Auto-Pause Resume Timer',
    offLabel: 'Off',
    secShort: 's',
    secWord: 'sec',

    // Settings — Hotkeys
    hotkeysTitle: 'Keyboard Shortcuts',
    hotkeysResetTitle: 'Reset all keyboard shortcuts to default',
    keyConflict: 'Key conflict',
    pressKey: 'Press a key...',
    clearHotkey: 'Clear shortcut',

    // Settings — Translation Provider
    subtitleTranslationTitle: 'Subtitle Translation',
    subtitleTranslationDesc: 'Shared provider across all video platforms',
    myMemoryEmailLabel: 'Contact email — optional',
    myMemoryEmailPlaceholder: 'Email for 50,000 chars/day quota',
    deeplKeyPlaceholder: 'Enter DeepL API Free key',
    hideKey: 'Hide key',
    showKey: 'Show key',

    // Settings — LLM BYOK & Anki
    aiProviderTitle: 'AI Provider (BYOK)',
    baseUrlLabel: 'OpenAI-Compatible Base URL',
    apiKeyLabel: 'API Key',
    modelLabel: 'Model',
    loadedSuffix: 'loaded',
    pickFromList: 'Pick from list',
    enterManually: 'Enter manually',
    notInList: 'not in list',
    refreshModels: 'Refresh models list (GET /models)',
    chooseBtn: 'Select',
    fallbackModelLabel: 'Backup Model',
    doNotUse: 'Do not use',
    currentTag: 'current',
    fallbackPlaceholder: 'Optional (e.g. gemini-3.8-flash-lite / gpt-4o)',
    fallbackHint:
      'Used automatically if the primary model is temporarily busy or rate-limited.',
    resolvedEndpoint: 'Resolved endpoint:',
    testLlmBtn: 'Test LLM Connection',
    llmPermissionDenied: (origin: string) => `Host permission for ${origin} was denied.`,
    ankiAndCache: 'AnkiConnect & Cache',
    ankiUrlLabel: 'AnkiConnect URL',
    ankiDeckLabel: 'Deck Name',
    testAnkiBtn: 'Test AnkiConnect',
    ankiConnected: (version: number) => `Connected · AnkiConnect v${version}`,
    cacheCleared: 'Cache Cleared ✓',
    clearCacheBtn: 'Clear Translation Cache',

    // PlayerControls
    disableExt: 'Disable Lang AI',
    enableExt: 'Enable Lang AI',
    retryNow: 'Retry',
    captionRateLimitedTooltip: 'HTTP 429: Caption request rate limit. Cache active, retries paused.',
    translationCooldownTooltip: (sec: number) =>
      `Temporary translator rate limit · auto-retry in ${sec}s (click to retry now)`,
    translationUnavailableTooltip: 'Translation temporarily unavailable · click to retry',
    trackDual: 'Dual Subtitles',
    trackDualDesc: 'Original text with translation on the second line',
    trackDualTooltip: 'Dual subtitles (Original + Translation) · Click: translation only',
    trackTransOnly: 'Translation Only',
    trackTransOnlyDesc: 'Translated line only (hold Alt to reveal original for word lookup)',
    trackTransOnlyTooltip: 'Translation only (Alt reveals original) · Click: original only',
    trackOrigOnly: 'Original Only',
    trackOrigOnlyDesc: 'Original subtitle track without translation',
    trackOrigOnlyTooltip: 'Original only · Click: dual subtitles',
    translationDirectionTooltip: (src: string, tgt: string) =>
      `Translation direction: [${src}] ⇄ [${tgt}]`,
    sourceLangSelectTooltip: (label: string) => `Source language: ${label} (click to choose)`,
    reverseTranslationTooltip: (src: string, tgt: string) =>
      `Reverse translation direction ([${src}] ⇄ [${tgt}])`,
    targetLangSelectTooltip: (label: string, smart: boolean) =>
      `Target language: ${label}${smart ? ' (smart auto-switch)' : ''} (click to choose)`,
    sourceLangHeader: 'Source Language',
    targetLangHeader: 'Target Language',
    listenNormal: 'Normal Mode',
    listenNormalDesc: 'Subtitles are always visible on screen.',
    listenNormalTooltip: 'Normal mode: Subtitles visible (click to enable Active Listening)',
    listenBlur: 'Active Listening (Blur)',
    listenBlurDesc: 'Text is blurred for ear training; reveals on hover or holding Alt.',
    listenBlurTooltip: 'Active Listening: Blur (click to switch to Stealth)',
    listenStealth: 'Stealth Mode (Alt Only)',
    listenStealthDesc: 'Subtitles stay hidden and appear only while holding Alt.',
    listenStealthTooltip: 'Stealth mode: Hidden until Alt (click to turn off)',
    autoPauseTimerOnTooltip: (sec: number) =>
      `Auto-pause enabled with ${sec}s resume timer (click to disable, hover for timer)`,
    autoPauseOnTooltip: 'Auto-pause enabled (click to disable, hover for timer)',
    autoPauseOffTooltip: 'Auto-pause at end of subtitle (click to enable, hover for timer)',
    timerOffTitle: 'Auto-pause off',
    timerOffDesc: 'Continuous playback without pausing at subtitle end.',
    timerManualTitle: 'Manual auto-pause (no timer)',
    timerManualDesc: 'Pauses at the end of every subtitle until you resume manually.',
    timerSecTitle: (s: number) => `Auto-pause with ${s}s timer`,
    timerSecDesc: (s: number) => `Pauses at subtitle end and resumes automatically after ${s}s.`,
    timerCustomTitle: 'Custom timer delay',
    timerCustomDesc: 'Enter delay from 0.5 to 300s (e.g. 1.5, 2.5) and press Enter or ✓.',
    pauseManualLabel: 'Manual',
    repeatCueTooltip: 'Repeat current subtitle',
    fontStyleTooltip: (px: number) => `Subtitle font size: ${px}px (hover to adjust)`,
    resetSizePosTooltip: 'Reset subtitle size and position to default',
    systemMenuTooltip: 'System info, logs & settings (hover for status, click to open Settings)',
    compactBadgeTitle: 'Compact mode · font auto-scaled to fit box',
    overflowBadgeTitle: 'Overflow · scroll inside box or drag bigger to restore font',
    detentPullHint: 'Hold to unlock compact size…',
    wordClickPauseTitle: (on: boolean) => `Pause on word click: ${on ? 'On' : 'Off'}`,
    wordClickPauseOnDesc: 'Video pauses when you click a word. Click to disable.',
    wordClickPauseOffDesc: 'Video keeps playing when you click a word. Click to enable.',
    fontSizeTitle: 'Subtitle Size',
    transSizeTitle: 'Translation Size',
    fontFamilyTitle: 'Font',
    fontWeightTitle: 'Weight',
    weightNormal: 'Regular',
    weightBold: 'Bold',
    outlineTitle: 'Outline',
    outlineNone: 'None',
    outlineShadow: 'Shadow',
    outlineStroke: 'Stroke',
    backdropTitle: 'Backdrop',
    staticBoxTitle: 'Static Box',
    resetSizeBtn: 'Reset size',
    resetStyleBtn: 'Reset style',
    autoPauseCountdown: (s: number) => `Auto-pause: ${s}s...`,
    resumeNowTitle: 'Resume playback now',

    // SubtitleOverlay
    dragTooltip: 'Drag to move · Double-click to reset to center',
    lockOnTooltip: 'Static box enabled (click to switch to adaptive size)',
    lockOffTooltip: 'Adaptive size (click to lock box size)',
    altOriginalHint: 'Original (Alt) · Click a word to save',
    blurHint: 'Active Listening · Hover or hold Alt to reveal',
    stealthHint: 'Stealth Mode · Alt held',
    retryingTranslation: 'Retrying translation…',

    // WordPopup
    pronounce: 'Pronounce',
    closeEsc: 'Close (Esc)',
    translating: 'Translating...',
    translationError: 'Translation error',
    extensionUpdatedReload: 'Extension was updated — please reload the page (F5)',
    emptyWorkerResponse: 'Empty response from background service worker',
    subtitleContext: 'Subtitle Context',
    pronounceSentence: 'Pronounce full sentence',
    loadingContextTrans: 'Loading context translation...',
    aiBreakdownBtn: 'AI Context Breakdown',
    connectAiBtn: 'Connect AI (Gemini / Ollama)',
    analyzingContext: 'Analyzing scene context with AI...',
    aiExplanationFailed: 'AI explanation failed',
    aiMissingKeyTitle: 'API key is not configured.',
    aiMissingKeyDesc: 'Connect an AI provider in extension settings.',
    aiOverloadedTitle: 'Model server temporarily overloaded (503).',
    aiOverloadedDesc: 'Please try again in a few seconds.',
    aiRateLimitTitle: 'Rate limit exceeded (429).',
    aiRateLimitDesc: 'Please wait a moment and try again.',
    configureAi: 'Configure AI',
    retryBtn: 'Retry',
    aiBreakdownHeader: 'AI Breakdown',
    literalLabel: 'Literal:',
    grammarLabel: 'Grammar:',
    nuanceLabel: 'Nuance:',
    examplesLabel: 'Examples',
    popupShortcuts: 'S save · R repeat · Esc',
    savedBtn: 'Saved',
    saveWordBtn: 'Save word',

    // Vocab v3, Highlighting, Bidirectional Save & 3-Level Trainer
    learningLangsLabel: 'Learning languages',
    learningLangsHint: 'Shown as quick pills when saving native words and in the Trainer selector.',
    toggleHighlightSavedWords: 'Highlight saved words in subtitles by mastery level',
    langFilterMix: 'Mix (all languages)',
    langFilterAll: 'All langs',
    masteryNew: 'New',
    masteryLearning: 'Learning',
    masteryFamiliar: 'Familiar',
    masteryMastered: 'Mastered',
    savedTranslationBadge: 'Saved:',
    translateToLearningLang: 'Learn in:',
    otherLanguageOption: 'More…',
    saveToLangBtn: (langCode: string) => `Save to ${langCode}`,
    savedToLangBtn: (langCode: string) => `Saved (${langCode})`,
    pickEquivalentHint: 'Click an equivalent to choose the saved word:',
    trainerModeAuto: 'Auto',
    trainerModeLevel1: 'Level 1',
    trainerModeLevel2: 'Level 2',
    trainerModeLevel3: 'Level 3',
    trainerModeClassic: 'Classic',
    trainerLevel1Badge: 'L1 · Choice',
    trainerLevel2Badge: 'L2 · Letters',
    trainerLevel3Badge: 'L3 · Recall',
    trainerClassicBadge: 'Classic Flip',
    trainerCheckBtn: 'Check',
    trainerHintLetterBtn: '+1 letter',
    trainerNextCardBtn: 'Next (Enter)',
    trainerTypeAnswerPlaceholder: 'Type the word or phrase…',
    trainerFillMissingPlaceholder: 'Type missing letters…',
    trainerExactFeedback: 'Correct!',
    trainerTypoFeedback: 'Almost right (minor typo) — Hard recommended',
    trainerWrongFeedback: 'Not quite — scheduled again in this session',
    trainerSynonymFeedback: (synonym: string, firstLetter: string) =>
      `“${synonym}” is a valid synonym! Try the saved word starting with “${firstLetter}…”.`,
    trainerAcceptAlternativeBtn: 'Accept alternative',
    trainerTryAgainHint: 'Free retry — no penalty',
    trainerSynonymsLabel: 'Synonyms:',
    trainerRecommendedTag: 'rec',

    // Speed & Adaptive Pause controls
    playbackSpeed: 'Playback Speed',
    speedStepDown: 'Decrease speed (-0.05×)',
    speedStepUp: 'Increase speed (+0.05×)',
    speedReset: 'Reset speed (1.00×)',
    cueSlowdown: 'Cue Slowdown',
    cueSlowdownDesc: 'Automatically slow down during subtitle cues and return to base speed in gaps',
    basePlaybackRate: 'Base speed',
    cuePlaybackRate: 'Cue speed',
    adaptivePause: 'Adaptive Pause Timer',
    adaptivePauseDesc: 'Scale auto-pause duration based on subtitle length',
    adaptivePauseMultiplier: 'Duration multiplier',
    playbackRateFallbackHint: 'Player restricts rate changes — adaptive auto-pause fallback active',
    keybindDecreaseSpeed: 'Decrease playback speed',
    keybindIncreaseSpeed: 'Increase playback speed',
    keybindResetSpeed: 'Reset playback speed',

    // QuickWordCard
    quickCardTitle: 'Quick Word Card',
    openFullLexicon: 'Open full lexicon entry',
    pronunciation: 'Pronunciation',
    wordForms: 'Forms',
    synonymsLabel: 'Synonyms',
    fsrsMetrics: 'Memory',
    masteryLevel: 'LVL',
    nextReview: 'Next review',
    noAcademicEntry: 'Offline or no lexicon entry found',
    loadingLexicon: 'Loading lexicon...',

    // Cloud Account & Sync settings
    tabCloud: 'Cloud',
    cloudAccountTitle: 'Cloud Account & Sync',
    cloudAccountDesc: 'Sign in to sync vocabulary cards, watch history, and access the academic lexicon',
    emailLabel: 'Email',
    loginIdentifierLabel: 'Email or username',
    passwordLabel: 'Password',
    displayNameLabel: 'Display Name (optional)',
    generateStrongPassword: 'Suggest strong password',
    strongPasswordAutoApproved: 'Strong password auto-approved',
    showPassword: 'Show',
    hidePassword: 'Hide',
    signIn: 'Sign In',
    register: 'Register',
    signOut: 'Sign Out',
    syncNow: 'Sync Now',
    syncing: 'Syncing...',
    syncSuccess: 'Sync completed',
    syncFailed: 'Sync failed',
    openWebPortal: 'Open Web Portal',
    serverUrlLabel: 'Backend Server URL',
    portalUrlLabel: 'Web Portal URL',
    accountRole: 'Plan',
    aiQuotaLabel: 'Monthly AI Quota',
    guestModeDesc: 'Guest mode — cards are stored locally on this device only.',

    // Integrated Player Chrome & Player UI Mode
    playerUiModeTitle: 'Player Interface Mode',
    playerUiModeDesc: 'Replace native controls on supported platforms with automatic fallback',
    playerUiModeAuto: 'Auto (Recommended)',
    playerUiModeIntegrated: 'Integrated Player',
    playerUiModeOverlay: 'Classic Overlay',
    playerPlay: 'Play (Space / K)',
    playerPause: 'Pause (Space / K)',
    playerReplay: 'Replay',
    playerMute: 'Mute (M)',
    playerUnmute: 'Unmute (M)',
    playerVolume: 'Volume',
    playerPrevCue: 'Previous subtitle cue',
    playerRepeatCue: 'Repeat current subtitle cue',
    playerNextCue: 'Next subtitle cue',
    playerQuality: 'Video Quality',
    playerQualityAuto: 'Auto',
    playerPip: 'Picture-in-Picture',
    playerExitPip: 'Exit Picture-in-Picture',
    playerTheater: 'Theater Mode',
    playerExitTheater: 'Default View',
    playerFullscreen: 'Fullscreen (F)',
    playerExitFullscreen: 'Exit Fullscreen (F)',
    playerNativeUi: 'Show Native Player UI',
    playerReturnIntegrated: 'Return to LangAI Player',
    playerLive: 'LIVE',
    playerBuffering: 'Buffering...',
    playerRemainingTimeHint: 'Click to toggle remaining time',
    playerTimeline: 'Timeline',

    // Player-First Universal Active Tab Banner
    enableSiteBtn: 'Enable',
    enablePlayerOnSite: (hostname: string) => `Enable on ${hostname}`,
    playerDetectedLabel: (playerName: string) => `Player: ${playerName}`,
    playerWaitingLabel: 'Active · waiting for video player',
    builtInPlatformActive: (serviceName: string) => `${serviceName} active`,
    iframeDetectedHint: (iframeHost: string) =>
      `Embedded video player found on ${iframeHost}`,
    allowIframeBtn: (iframeHost: string) => `Allow ${iframeHost}`,
    toggleSiteDomainLabel: (hostname: string) => `Toggle universal player on ${hostname}`,

    // Wave 2 — Export dropdown, plain-language metrics, onboarding & Trainer help
    exportBtn: 'Export',
    exportMenuLabel: 'Export vocabulary',
    exportingLabel: 'Exporting...',
    selfHostedServerTitle: 'Self-hosted server (Advanced)',
    reviewsMetricLabel: 'reviews',
    retentionMetricLabel: 'retention',
    difficultyMetricLabel: 'difficulty',
    daysShort: 'd',
    emptyLangDeckTitle: (lang: string) => `No cards in ${lang} yet`,
    emptyLangDeckDesc: 'Switch back to all languages or save words while watching in this language.',
    switchToMixBtn: 'Switch to Mix',
    quickStartStep1: 'Open any video with subtitles',
    quickStartStep2: 'Click an unfamiliar word or phrase to inspect it',
    quickStartStep3: 'Save with S to build your spaced-repetition queue',
    quickStartOpenVideoBtn: 'Open YouTube',
    quickStartSettingsBtn: 'Set languages',
    trainerHelpTitle: 'Trainer guide',
    trainerHelpShortcutsHeading: 'Keyboard shortcuts',
    trainerHelpLevelsHeading: 'Mastery stages (Auto)',
    trainerHelpShortcutReveal: 'Reveal answer',
    trainerHelpShortcutRecommend: 'Accept recommended rating',
    trainerHelpShortcutRate: 'Rate Again / Hard / Good / Easy',
    trainerHelpLevel1Desc: 'L1 · Recognition (multiple choice)',
    trainerHelpLevel2Desc: 'L2 · Partial recall (first & last letters)',
    trainerHelpLevel3Desc: 'L3 · Active recall (full word)',

    // Wave 3 — Hardening, a11y, Undo, sort, guards & uk parity
    stateNew: 'New',
    stateLearning: 'Learning',
    stateReview: 'Review',
    stateRelearning: 'Relearning',
    cardDeletedToast: (word: string) => `Deleted “${word}”`,
    undoBtn: 'Undo',
    loadWorkspaceError: 'Could not load your workspace from local storage.',
    saveErrorBanner: 'Could not save changes. Please try again.',
    trainerRevealBtn: 'Reveal',
    trainerUndoBtn: 'Undo',
    trainerHelpShortcutUndo: 'Undo last graded card',
    clearSearchAria: 'Clear search',
    resetFiltersBtn: 'Reset filters',
    emptyVocabListHint: 'Save words while watching videos to build your personal field notebook.',
    sortLabel: 'Sort cards',
    sortNewest: 'Newest',
    sortDueFirst: 'Due first',
    sortAZ: 'A–Z',
    confirmActionBtn: 'Confirm',
    cancelBtn: 'Cancel',
    signOutLocalNote: 'Your saved vocabulary stays on this device.',
    keyConflictWith: (actionTitle: string) => `Conflicts with: ${actionTitle}`,
    recordingKeyAnnouncement: (actionTitle: string) =>
      `Recording shortcut for ${actionTitle}. Press a key or Escape to cancel.`,
    moreIframes: (count: number) => `+${count} more`,
    checkingSiteStatus: 'Checking active tab…',
    disableSiteFailed: 'Failed to disable site',
    minShort: 'min',
    maxShort: 'max',
    modelsFetchFailed: 'Failed to load available models',
    llmConnectFailed: 'LLM connection failed',
    connectionFailed: 'Connection failed',
    authFailed: 'Authentication failed',
    primaryNavLabel: 'Primary sections',
    settingsNavLabel: 'Settings sections',
    sourceFilterNavLabel: 'Platform sources',
    statusFilterNavLabel: 'Vocabulary status'
  },
  uk: {
    // Popup navigation & header
    appTitle: 'YouTube Lang AI',
    wordsDue: (words: number, due: number) =>
      `${words} ${pluralizeUk(words, 'слово', 'слова', 'слів')} · ${due} на повторення`,
    fullscreen: 'На весь екран',
    openFullscreenTrainer: 'Відкрити тренажер на весь екран',
    tallWindow: 'Високе вікно',
    openTallWindow: 'Відкрити у вищому плаваючому вікні зі зміною розміру',
    tabTrainer: 'Тренажер',
    tabVocabulary: 'Словник',
    tabSettings: 'Налаштування',
    loadingWorkspace: 'Завантаження...',

    // Trainer & Vocabulary
    allSources: 'Усі джерела',
    emptyVocabTitle: 'Ваш словник порожній',
    emptyVocabDescPrefix:
      'Відкрийте будь-яке відео із субтитрами, натисніть на незнайоме слово та тисніть',
    emptyVocabSaveBtn: 'У словник',
    emptyVocabOrPress: 'або натисніть',
    allCaughtUp: 'Усе повторено!',
    completedReviews: (count: number) =>
      `Пройдено ${count} ${pluralizeUk(count, 'повторення', 'повторення', 'повторень')} за сесію. `,
    savedCardsCount: (count: number) =>
      `У цій колоді ${count} ${pluralizeUk(count, 'збережена картка', 'збережені картки', 'збережених карток')}.`,
    practiceAllAnyway: 'Повторити всі картки',
    freePractice: 'Вільна практика',
    dueQueue: 'Черга повторення',
    exitFreePractice: 'Вийти з вільної практики',
    noContextSentence: 'Контекстне речення не збережено.',
    showAnswerSpace: 'Показати відповідь (Space)',
    lemmaLabel: 'Лема:',
    ratingAgain: 'Знову',
    ratingHard: 'Важко',
    ratingGood: 'Добре',
    ratingEasy: 'Легко',
    searchPlaceholder: 'Пошук...',
    filterAll: 'Усі',
    filterDue: 'До повтору',
    filterNew: 'Нові',
    filterLearning: 'Вивчаються',
    filterReview: 'Повторення',
    noCardsMatch: 'Немає карток за вашим фільтром.',
    copied: 'Скопійовано',
    tgCopy: 'TG Копія',
    csvBtn: 'CSV (UTF-8)',
    ankiConnectBtn: 'AnkiConnect',
    telegramBtn: 'Telegram',
    openSourcePage: 'Відкрити сторінку відео',
    deleteCard: 'Видалити картку',
    ankiPermissionDenied: 'Дозвіл для локального хоста AnkiConnect відхилено.',
    ankiExportPartial: (added: number, skipped: number, firstError: string) =>
      `Додано ${added}, пропущено ${skipped}, помилки: ${firstError}`,
    ankiExportSuccess: (added: number, skipped: number) =>
      `Експорт до Anki завершено: додано ${added}, пропущено дублікатів ${skipped}.`,
    ankiExportFailed: 'Помилка експорту AnkiConnect',

    // Settings — Platforms & Sites
    platformsAndSites: 'Платформи та сайти',
    universalEngineTitle: 'Universal Player Engine',
    universalEngineDesc: 'PlayerJS · JW Player · Video.js · Plyr · HTML5',
    enabledSitesTitle: 'Підключені сайти',
    removeSiteBtn: 'Видалити',
    removeSiteAria: (hostname: string) => `Видалити ${hostname}`,
    noCustomSitesHint:
      'Ще немає підключених сайтів — відкрийте будь-який сайт із відео та натисніть «Увімкнути» зверху.',
    removeSiteFailed: (hostname: string) => `Не вдалося видалити ${hostname}`,
    builtInBadge: 'Вбудовано',
    activeBadge: 'Активний',
    disabledBadge: 'Вимкнено',
    builtInServiceDesc: 'Вбудований базовий модуль платформи',
    dynamicServiceDesc: (hosts: string) =>
      hosts ? `Додатковий модуль (${hosts})` : 'Додатковий динамічний модуль',
    servicePermissionDenied: (name: string) => `Потрібен дозвіл доступу до сайту для ${name}`,
    serviceToggleFailed: (name: string) => `Не вдалося перемкнути модуль ${name}`,
    sitePermissionDenied: (host: string) => `Доступ до ${host} відхилено`,

    // Settings — App Language
    appLanguageTitle: 'Мова застосунку',
    appLanguageDesc: 'Мова інтерфейсу (системні логи завжди англійською)',

    // Settings — Mini-Tabs & Group Headings
    subTabGeneral: 'Загальні',
    subTabStyle: 'Стиль',
    subTabPlayer: 'Плеєр',
    subTabKeys: 'Клавіші',
    subTabIntegrations: 'AI · Anki',
    subTabAppearance: 'Стиль і клавіші',
    subTabAiSync: 'AI і хмара',
    addLanguageBtn: '+ Додати мову',
    removeLanguageAria: (label: string) => `Видалити ${label}`,
    advancedPlaybackTitle: 'Розширене відтворення',
    trainerFiltersBtn: 'Фільтри',
    trainerFiltersLangLabel: 'Мова колоди',
    trainerFiltersModeLabel: 'Режим тренування',
    trainerFiltersSourceLabel: 'Джерело',
    livePreviewLabel: 'Живий перегляд',
    trackSizesTitle: 'Розмір доріжок (px)',
    typographyTitle: 'Типографіка та підкладка',
    behaviorTogglesTitle: 'Поведінка плеєра',
    primaryShort: 'Ориг',
    transShort: 'Пер.',
    primaryTrackTitle: 'Оригінал',
    transTrackTitle: 'Переклад',
    primaryTrackHint: 'Розмір основної доріжки (12–56px). Клік по числу — скинути на 20px.',
    transTrackHint: 'Розмір перекладу (12–48px). Клік по числу — скинути на 17px.',
    resetTo20px: 'Скинути на 20px',
    resetTo17px: 'Скинути на 17px',

    // Settings — Appearance & Subtitles
    appearanceSubtitles: 'Оформлення та субтитри',
    colorTheme: 'Кольорова тема',
    popupScaleTitle: 'Масштаб віджета',
    popupScaleHint: 'Масштабує вікно й текст незалежно від шрифту браузера',
    subtitleFontSize: 'Розмір шрифту субтитрів',
    standardLabel: 'Стандарт',
    overlayOpacity: 'Прозорість підкладки субтитрів',
    transparentLabel: 'Прозорий',
    solidLabel: 'Щільний',
    activeListeningTitle: 'Режим тренування слуху (Active Listening)',
    modeNormal: 'Звичайний',
    modeNormalDesc: 'Завжди видимі',
    modeBlur: 'Розмиття',
    modeBlurDesc: 'Наведення або Alt',
    modeStealth: 'Прихований',
    modeStealthDesc: 'Лише клавіша Alt',
    controlsScaleTitle: 'Розмір верхньої панелі',
    controlsCompact: 'Компактний (S · 85%)',
    controlsStandard: 'Стандартний (M · 100%)',
    controlsLarge: 'Великий (L · 125%)',
    controlsMax: 'Максимальний (XL · 150%)',
    subtitlePosition: 'Позиція субтитрів',
    posCustom: (x: number, y: number) => `Зміщено (${x}%, ${y}%)`,
    posDefault: 'По центру знизу (за замовчуванням)',
    resetBtn: 'Скинути',
    dragHint: 'Перетягуйте мишею',

    // Settings — Languages & Behavior
    langAndBehavior: 'Мови та керування плеєром',
    translationDirection: 'Напрямок перекладу',
    reverseTag: 'Реверс',
    smartSwitchTag: 'Розумний',
    reverseBtn: 'Реверс',
    reverseBtnTitle: 'Поміняти напрямок перекладу місцями',
    targetLangLabel: 'Цільова мова (Рідна)',
    sourceLangLabel: 'Мова оригіналу відео',
    secondaryLangLabel: 'Додаткова мова (для авто-реверсу)',
    secondaryLangHint:
      'Якщо мова субтитрів збігається з цільовою, переклад автоматично перемикається на додаткову мову.',
    toggleOverlay: 'Увімкнути субтитри та панель плеєра (Overlay)',
    toggleDual: 'Показувати подвійні (перекладені) субтитри',
    toggleAutoHide: 'Автоприховування панелі при бездіяльності',
    toggleAltHold: 'Автопауза при утриманні Alt (продовження при відпусканні)',
    toggleAutoPauseCue: 'Автопауза в кінці кожної репліки субтитрів',
    togglePauseOnWord: 'Пауза при кліку на слово (для перекладу)',
    pauseTimerTitle: 'Таймер зняття автопаузи',
    offLabel: 'Вимк',
    secShort: 'с',
    secWord: 'сек',

    // Settings — Hotkeys
    hotkeysTitle: 'Гарячі клавіші',
    hotkeysResetTitle: 'Скинути всі гарячі клавіші за замовчуванням',
    keyConflict: 'Конфлікт клавіш',
    pressKey: 'Натисніть клавішу...',
    clearHotkey: 'Очистити клавішу',

    // Settings — Translation Provider
    subtitleTranslationTitle: 'Переклад субтитрів',
    subtitleTranslationDesc: 'Спільний провайдер для всіх відеоплатформ',
    myMemoryEmailLabel: 'Контактний email — необовʼязково',
    myMemoryEmailPlaceholder: 'Email для ліміту 50 000 символів/день',
    deeplKeyPlaceholder: 'Введіть ключ DeepL API Free',
    hideKey: 'Сховати ключ',
    showKey: 'Показати ключ',

    // Settings — LLM BYOK & Anki
    aiProviderTitle: 'AI Провайдер (BYOK)',
    baseUrlLabel: 'OpenAI-сумісний Base URL',
    apiKeyLabel: 'API-ключ',
    modelLabel: 'Модель',
    loadedSuffix: 'завантажено',
    pickFromList: 'Обрати зі списку',
    enterManually: 'Ввести вручну',
    notInList: 'немає у списку',
    refreshModels: 'Оновити список моделей (GET /models)',
    chooseBtn: 'Обрати',
    fallbackModelLabel: 'Резервна модель',
    doNotUse: 'Не використовувати',
    currentTag: 'поточна',
    fallbackPlaceholder: 'Опціонально (напр. gemini-3.8-flash-lite / gpt-4o)',
    fallbackHint:
      'Використовується автоматично, якщо основна модель тимчасово перевантажена.',
    resolvedEndpoint: 'Кінцевий URL:',
    testLlmBtn: 'Перевірити підключення LLM',
    llmPermissionDenied: (origin: string) => `Дозвіл доступу до хоста ${origin} відхилено.`,
    ankiAndCache: 'AnkiConnect та кеш',
    ankiUrlLabel: 'AnkiConnect URL',
    ankiDeckLabel: 'Назва колоди',
    testAnkiBtn: 'Перевірити AnkiConnect',
    ankiConnected: (version: number) => `Підключено · AnkiConnect v${version}`,
    cacheCleared: 'Кеш очищено ✓',
    clearCacheBtn: 'Очистити кеш перекладів',

    // PlayerControls
    disableExt: 'Вимкнути Lang AI',
    enableExt: 'Увімкнути Lang AI',
    retryNow: 'Повтор',
    captionRateLimitedTooltip:
      'HTTP 429: Ліміт запитів субтитрів. Кеш активний, повторні запити призупинено.',
    translationCooldownTooltip: (sec: number) =>
      `Тимчасовий ліміт перекладача · автоповтор через ${sec}с (клік — повторити зараз)`,
    translationUnavailableTooltip: 'Переклад тимчасово недоступний · клік — повторити',
    trackDual: 'Подвійні субтитри',
    trackDualDesc: 'Оригінальний текст і переклад другим рядком',
    trackDualTooltip: 'Подвійні субтитри (Оригінал + Переклад) · Клік: лише переклад',
    trackTransOnly: 'Лише переклад',
    trackTransOnlyDesc: 'Тільки перекладений рядок (оригінал по Alt для розбору слів)',
    trackTransOnlyTooltip: 'Лише переклад (оригінал по Alt) · Клік: лише оригінал',
    trackOrigOnly: 'Лише оригінал',
    trackOrigOnlyDesc: 'Тільки оригінальна доріжка без перекладу',
    trackOrigOnlyTooltip: 'Лише оригінал · Клік: подвійні субтитри',
    translationDirectionTooltip: (src: string, tgt: string) =>
      `Напрямок перекладу: [${src}] ⇄ [${tgt}]`,
    sourceLangSelectTooltip: (label: string) => `Мова оригіналу: ${label} (натисніть для вибору)`,
    reverseTranslationTooltip: (src: string, tgt: string) =>
      `Зворотний переклад ([${src}] ⇄ [${tgt}])`,
    targetLangSelectTooltip: (label: string, smart: boolean) =>
      `Цільова мова перекладу: ${label}${smart ? ' (розумне автоперемикання)' : ''} (натисніть для вибору)`,
    sourceLangHeader: 'Мова оригіналу (Source)',
    targetLangHeader: 'Мова перекладу (Target)',
    listenNormal: 'Звичайний режим',
    listenNormalDesc: 'Субтитри завжди відображаються на екрані.',
    listenNormalTooltip: 'Звичайний режим: Субтитри видимі (клік — увімкнути Active Listening)',
    listenBlur: 'Active Listening (Розмиття)',
    listenBlurDesc: 'Текст розмито для тренування слуху; проявляється при наведенні або Alt.',
    listenBlurTooltip: 'Active Listening: Розмиття (клік — перемкнути на Stealth)',
    listenStealth: 'Stealth-режим (Лише по Alt)',
    listenStealthDesc: 'Субтитри приховані й зʼявляються лише при утриманні клавіші Alt.',
    listenStealthTooltip: 'Stealth-режим: Сховано до Alt (клік — вимкнути)',
    autoPauseTimerOnTooltip: (sec: number) =>
      `Автопауза увімкнена з таймером ${sec}с (клік — вимкнути, наведіть для таймера)`,
    autoPauseOnTooltip: 'Автопауза субтитрів увімкнена (клік — вимкнути, наведіть для таймера)',
    autoPauseOffTooltip: 'Автопауза в кінці субтитрів (клік — увімкнути, наведіть для таймера)',
    timerOffTitle: 'Автопауза вимкнена',
    timerOffDesc: 'Безперервне відтворення без зупинок у кінці субтитрів.',
    timerManualTitle: 'Примусова автопауза (без таймера)',
    timerManualDesc: 'Ставить на паузу в кінці кожної репліки до ручного продовження.',
    timerSecTitle: (s: number) => `Автопауза з таймером ${s}с`,
    timerSecDesc: (s: number) => `Зупиняє в кінці репліки та продовжує через ${s}с.`,
    timerCustomTitle: 'Власний час таймера',
    timerCustomDesc: 'Введіть затримку від 0.5 до 300с (напр. 1.5, 2.5) і натисніть Enter або ✓.',
    pauseManualLabel: 'Ручна',
    repeatCueTooltip: 'Повторити поточну фразу',
    fontStyleTooltip: (px: number) => `Розмір шрифту субтитрів: ${px}px (наведіть для налаштування)`,
    resetSizePosTooltip: 'Скинути розмір і позицію субтитрів за замовчуванням',
    systemMenuTooltip:
      'Системна інформація, логи та налаштування (наведіть для статусу, клік — Налаштування)',
    compactBadgeTitle: 'Компактний режим · шрифт масштабовано під вікно',
    overflowBadgeTitle: 'Переповнення · прокрутіть текст або розширте вікно',
    detentPullHint: 'Утримуйте, щоб розблокувати компактний розмір…',
    wordClickPauseTitle: (on: boolean) => `Пауза при кліку по слову: ${on ? 'Увімк' : 'Вимк'}`,
    wordClickPauseOnDesc: 'Відео ставиться на паузу при кліку на слово. Натисніть, щоб вимкнути.',
    wordClickPauseOffDesc: 'Відео продовжує грати при кліку на слово. Натисніть, щоб увімкнути.',
    fontSizeTitle: 'Розмір субтитрів',
    transSizeTitle: 'Розмір перекладу',
    fontFamilyTitle: 'Шрифт',
    fontWeightTitle: 'Накреслення',
    weightNormal: 'Звичайний',
    weightBold: 'Жирний',
    outlineTitle: 'Обведення',
    outlineNone: 'Немає',
    outlineShadow: 'Тінь',
    outlineStroke: 'Контур',
    backdropTitle: 'Підкладка',
    staticBoxTitle: 'Статичне вікно',
    resetSizeBtn: 'Скинути розмір',
    resetStyleBtn: 'Скинути стиль',
    autoPauseCountdown: (s: number) => `Автопауза: ${s}с...`,
    resumeNowTitle: 'Продовжити відтворення зараз',

    // SubtitleOverlay
    dragTooltip: 'Перетягніть для зміщення · Подвійний клік для скидання по центру',
    lockOnTooltip: 'Статичне вікно увімкнено (клік — адаптивний розмір)',
    lockOffTooltip: 'Адаптивний розмір (клік — зафіксувати розмір вікна)',
    altOriginalHint: 'Оригінал (Alt) · Клікніть слово для збереження',
    blurHint: 'Active Listening · Наведіть або затисніть Alt',
    stealthHint: 'Stealth-режим · Alt затиснуто',
    retryingTranslation: 'Повтор перекладу…',

    // WordPopup
    pronounce: 'Озвучити',
    closeEsc: 'Закрити (Esc)',
    translating: 'Переклад...',
    translationError: 'Помилка перекладу',
    extensionUpdatedReload: 'Розширення було оновлено — перезавантажте сторінку (F5)',
    emptyWorkerResponse: 'Порожня відповідь від фонового сервісу',
    subtitleContext: 'Контекст субтитра',
    pronounceSentence: 'Озвучити речення повністю',
    loadingContextTrans: 'Завантаження перекладу контексту...',
    aiBreakdownBtn: 'AI Контекстний розбір',
    connectAiBtn: 'Підключити AI (Gemini / Ollama)',
    analyzingContext: 'AI аналізує контекст сцени...',
    aiExplanationFailed: 'Не вдалося отримати розбір AI',
    aiMissingKeyTitle: 'Не налаштований API-ключ.',
    aiMissingKeyDesc: 'Підключіть AI у налаштуваннях розширення.',
    aiOverloadedTitle: 'Сервер моделі тимчасово перевантажений (503).',
    aiOverloadedDesc: 'Спробуйте ще раз через кілька секунд.',
    aiRateLimitTitle: 'Перевищено ліміт запитів (429).',
    aiRateLimitDesc: 'Зачекайте трохи та повторіть спробу.',
    configureAi: 'Налаштувати AI',
    retryBtn: 'Повторити',
    aiBreakdownHeader: 'AI Розбір',
    literalLabel: 'Дослівно:',
    grammarLabel: 'Граматика:',
    nuanceLabel: 'Нюанс:',
    examplesLabel: 'Приклади',
    popupShortcuts: 'S зберегти · R повтор · Esc',
    savedBtn: 'Збережено',
    saveWordBtn: 'У словник',

    // Vocab v3, Highlighting, Bidirectional Save & 3-Level Trainer
    learningLangsLabel: 'Мови вивчення',
    learningLangsHint:
      'Відображаються швидкими кнопками при збереженні рідних слів і в селекторі тренажера.',
    toggleHighlightSavedWords: 'Підсвічувати збережені слова в субтитрах за рівнем памʼяті',
    langFilterMix: 'Мікс (усі мови)',
    langFilterAll: 'Усі мови',
    masteryNew: 'Нове',
    masteryLearning: 'Вивчається',
    masteryFamiliar: 'Знайоме',
    masteryMastered: 'Вивчено',
    savedTranslationBadge: 'У словнику:',
    translateToLearningLang: 'Вчити на:',
    otherLanguageOption: 'Інша…',
    saveToLangBtn: (langCode: string) => `У словник (${langCode})`,
    savedToLangBtn: (langCode: string) => `Збережено (${langCode})`,
    pickEquivalentHint: 'Клікніть варіант, щоб обрати точний еквівалент:',
    trainerModeAuto: 'Авто',
    trainerModeLevel1: 'Рівень 1',
    trainerModeLevel2: 'Рівень 2',
    trainerModeLevel3: 'Рівень 3',
    trainerModeClassic: 'Класика',
    trainerLevel1Badge: 'Р1 · Вибір',
    trainerLevel2Badge: 'Р2 · Літери',
    trainerLevel3Badge: 'Р3 · Введення',
    trainerClassicBadge: 'Картка',
    trainerCheckBtn: 'Перевірити',
    trainerHintLetterBtn: '+1 літера',
    trainerNextCardBtn: 'Далі (Enter)',
    trainerTypeAnswerPlaceholder: 'Введіть слово або фразу…',
    trainerFillMissingPlaceholder: 'Заповніть пропущені літери…',
    trainerExactFeedback: 'Правильно!',
    trainerTypoFeedback: 'Майже правильно (одрук) — рекомендовано «Важко»',
    trainerWrongFeedback: 'Неточно — картку додано ще раз у цю сесію',
    trainerSynonymFeedback: (synonym: string, firstLetter: string) =>
      `«${synonym}» — правильний синонім! Спробуйте збережене слово на літеру «${firstLetter}…».`,
    trainerAcceptAlternativeBtn: 'Прийняти альтернативу',
    trainerTryAgainHint: 'Безкоштовна повторна спроба',
    trainerSynonymsLabel: 'Синоніми:',
    trainerRecommendedTag: 'рек',

    // Speed & Adaptive Pause controls
    playbackSpeed: 'Швидкість відтворення',
    speedStepDown: 'Зменшити швидкість (-0.05×)',
    speedStepUp: 'Збільшити швидкість (+0.05×)',
    speedReset: 'Скинути швидкість (1.00×)',
    cueSlowdown: 'Уповільнення на репліках',
    cueSlowdownDesc: 'Автоматично сповільнює відео під час субтитрів і повертає базову швидкість у паузах',
    basePlaybackRate: 'Базова швидкість',
    cuePlaybackRate: 'Швидкість репліки',
    adaptivePause: 'Адаптивний таймер паузи',
    adaptivePauseDesc: 'Розраховує тривалість автопаузи залежно від довжини субтитра',
    adaptivePauseMultiplier: 'Множник тривалості',
    playbackRateFallbackHint: 'Плеєр обмежує зміну швидкості — активний адаптивний автопауз',
    keybindDecreaseSpeed: 'Зменшити швидкість відтворення',
    keybindIncreaseSpeed: 'Збільшити швидкість відтворення',
    keybindResetSpeed: 'Скинути швидкість відтворення',

    // QuickWordCard
    quickCardTitle: 'Швидка картка слова',
    openFullLexicon: 'Повна стаття словника',
    pronunciation: 'Вимова',
    wordForms: 'Форми',
    synonymsLabel: 'Синоніми',
    fsrsMetrics: 'Памʼять',
    masteryLevel: 'РІВ',
    nextReview: 'Наступний повтор',
    noAcademicEntry: 'Офлайн або статтю словника не знайдено',
    loadingLexicon: 'Завантаження словника...',

    // Cloud Account & Sync settings
    tabCloud: 'Хмара',
    cloudAccountTitle: 'Хмарний акаунт і синхронізація',
    cloudAccountDesc: 'Увійдіть для синхронізації словника, історії перегляду та доступу до академічного словника',
    emailLabel: 'Електронна пошта',
    loginIdentifierLabel: 'Електронна пошта або логін',
    passwordLabel: 'Пароль',
    displayNameLabel: 'Імʼя (необовʼязково)',
    generateStrongPassword: 'Запропонувати надійний пароль',
    strongPasswordAutoApproved: 'Надійний пароль автоматично підтверджено',
    showPassword: 'Показати',
    hidePassword: 'Сховати',
    signIn: 'Увійти',
    register: 'Реєстрація',
    signOut: 'Вийти',
    syncNow: 'Синхронізувати',
    syncing: 'Синхронізація...',
    syncSuccess: 'Синхронізацію завершено',
    syncFailed: 'Помилка синхронізації',
    openWebPortal: 'Відкрити вебпортал',
    serverUrlLabel: 'URL бекенд-сервера',
    portalUrlLabel: 'URL вебпорталу',
    accountRole: 'Тариф',
    aiQuotaLabel: 'Місячний ліміт AI',
    guestModeDesc: 'Гостьовий режим — картки зберігаються лише локально на цьому пристрої.',

    // Integrated Player Chrome & Player UI Mode
    playerUiModeTitle: 'Режим інтерфейсу плеєра',
    playerUiModeDesc: 'Замінює нативні елементи керування на підтримуваних платформах з автофолбеком',
    playerUiModeAuto: 'Авто (Рекомендовано)',
    playerUiModeIntegrated: 'Вбудований плеєр',
    playerUiModeOverlay: 'Класичний оверлей',
    playerPlay: 'Відтворити (Space / K)',
    playerPause: 'Пауза (Space / K)',
    playerReplay: 'Повторити відео',
    playerMute: 'Вимкнути звук (M)',
    playerUnmute: 'Увімкнути звук (M)',
    playerVolume: 'Гучність',
    playerPrevCue: 'Попередня репліка',
    playerRepeatCue: 'Повторити поточну репліку',
    playerNextCue: 'Наступна репліка',
    playerQuality: 'Якість відео',
    playerQualityAuto: 'Авто',
    playerPip: 'Картинка в картинці',
    playerExitPip: 'Вийти з картинки в картинці',
    playerTheater: 'Режим кінотеатру',
    playerExitTheater: 'Звичайний вигляд',
    playerFullscreen: 'На весь екран (F)',
    playerExitFullscreen: 'Вийти з повноекранного режиму (F)',
    playerNativeUi: 'Показати нативний плеєр',
    playerReturnIntegrated: 'Повернутися в плеєр LangAI',
    playerLive: 'LIVE',
    playerBuffering: 'Буферизація...',
    playerRemainingTimeHint: 'Натисніть, щоб перемкнути залишок часу',
    playerTimeline: 'Шкала часу',

    // Player-First Universal Active Tab Banner
    enableSiteBtn: 'Увімкнути',
    enablePlayerOnSite: (hostname: string) => `Увімкнути плеєр на ${hostname}`,
    playerDetectedLabel: (playerName: string) => `Плеєр: ${playerName}`,
    playerWaitingLabel: 'Активно · очікування відеоплеєра',
    builtInPlatformActive: (serviceName: string) => `Активний модуль: ${serviceName}`,
    iframeDetectedHint: (iframeHost: string) =>
      `Знайдено вбудований відеоплеєр на ${iframeHost}`,
    allowIframeBtn: (iframeHost: string) => `Дозволити ${iframeHost}`,
    toggleSiteDomainLabel: (hostname: string) => `Перемкнути універсальний плеєр на ${hostname}`,

    // Wave 2 — Export dropdown, plain-language metrics, onboarding & Trainer help
    exportBtn: 'Експорт',
    exportMenuLabel: 'Експорт словника',
    exportingLabel: 'Експорт...',
    selfHostedServerTitle: 'Власний сервер (Додатково)',
    reviewsMetricLabel: 'повторень',
    retentionMetricLabel: 'стійкість',
    difficultyMetricLabel: 'складність',
    daysShort: 'д',
    emptyLangDeckTitle: (lang: string) => `Ще немає карток для «${lang}»`,
    emptyLangDeckDesc: 'Перемкніться на всі мови або збережіть слова під час перегляду цією мовою.',
    switchToMixBtn: 'Показати всі мови',
    quickStartStep1: 'Відкрийте будь-яке відео із субтитрами',
    quickStartStep2: 'Клікніть по незнайомому слову чи фразі для перекладу',
    quickStartStep3: 'Натисніть S, щоб додати слово в чергу повторень',
    quickStartOpenVideoBtn: 'Відкрити YouTube',
    quickStartSettingsBtn: 'Налаштувати мови',
    trainerHelpTitle: 'Довідка тренажера',
    trainerHelpShortcutsHeading: 'Клавіші керування',
    trainerHelpLevelsHeading: 'Рівні засвоєння (Авто)',
    trainerHelpShortcutReveal: 'Показати відповідь',
    trainerHelpShortcutRecommend: 'Прийняти рекомендовану оцінку',
    trainerHelpShortcutRate: 'Оцінити: Знову / Важко / Добре / Легко',
    trainerHelpLevel1Desc: 'L1 · Впізнавання (вибір із 4 варіантів)',
    trainerHelpLevel2Desc: 'L2 · Частковий ввід (перша й остання літери)',
    trainerHelpLevel3Desc: 'L3 · Активне пригадування (повне слово)',

    // Wave 3 — Hardening, a11y, Undo, sort, guards & uk parity
    stateNew: 'Нове',
    stateLearning: 'Вивчається',
    stateReview: 'Повторення',
    stateRelearning: 'Повторне вивчення',
    cardDeletedToast: (word: string) => `Видалено «${word}»`,
    undoBtn: 'Скасувати',
    loadWorkspaceError: 'Не вдалося завантажити дані з локального сховища.',
    saveErrorBanner: 'Не вдалося зберегти зміни. Спробуйте ще раз.',
    trainerRevealBtn: 'Показати',
    trainerUndoBtn: 'Назад',
    trainerHelpShortcutUndo: 'Скасувати останню оцінку',
    clearSearchAria: 'Очистити пошук',
    resetFiltersBtn: 'Скинути фільтри',
    emptyVocabListHint: 'Зберігайте слова під час перегляду відео, щоб наповнити свій словник.',
    sortLabel: 'Сортування карток',
    sortNewest: 'Найновіші',
    sortDueFirst: 'Спочатку до повтору',
    sortAZ: 'А–Я',
    confirmActionBtn: 'Підтвердити',
    cancelBtn: 'Скасувати',
    signOutLocalNote: 'Збережений словник залишиться на цьому пристрої.',
    keyConflictWith: (actionTitle: string) => `Конфлікт із: ${actionTitle}`,
    recordingKeyAnnouncement: (actionTitle: string) =>
      `Запис клавіші для «${actionTitle}». Натисніть клавішу або Escape для скасування.`,
    moreIframes: (count: number) => `ще +${count}`,
    checkingSiteStatus: 'Перевірка активної вкладки…',
    disableSiteFailed: 'Не вдалося вимкнути сайт',
    minShort: 'мін',
    maxShort: 'макс',
    modelsFetchFailed: 'Не вдалося завантажити список моделей',
    llmConnectFailed: 'Помилка підключення до LLM',
    connectionFailed: 'Помилка підключення',
    authFailed: 'Помилка автентифікації',
    primaryNavLabel: 'Основні розділи',
    settingsNavLabel: 'Розділи налаштувань',
    sourceFilterNavLabel: 'Джерела платформ',
    statusFilterNavLabel: 'Статус словника'
  }
};

export function getUiStrings(lang?: UiLanguage): UiTranslationStrings {
  return lang === 'uk' ? UI_TRANSLATIONS.uk : UI_TRANSLATIONS.en;
}

export function getLocalizedCardStateLabel(state: number, lang?: UiLanguage): string {
  const t = getUiStrings(lang);
  switch (state) {
    case 0:
      return t.stateNew;
    case 1:
      return t.stateLearning;
    case 2:
      return t.stateReview;
    case 3:
      return t.stateRelearning;
    default:
      return t.stateNew;
  }
}
