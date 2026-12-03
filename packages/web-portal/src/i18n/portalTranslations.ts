import type { UiLanguage } from '@langai/contracts';

export interface PortalTranslations {
  brandTitle: string;
  navWords: string;
  navHistory: string;
  navSettings: string;
  navAdmin: string;
  navSignIn: string;
  navSignOut: string;
  themeLight: string;
  themeDark: string;
  themeToggleLabel: string;
  langToggleLabel: string;

  // Common
  loading: string;
  errorGeneric: string;
  retry: string;
  backToWords: string;
  save: string;
  saving: string;
  saved: string;
  cancel: string;
  noData: string;
  signInRequired: string;
  goToSignIn: string;

  // Login / Register
  loginTitle: string;
  registerTitle: string;
  loginSubtitle: string;
  registerSubtitle: string;
  emailLabel: string;
  loginIdentifierLabel: string;
  passwordLabel: string;
  confirmPasswordLabel: string;
  displayNameLabel: string;
  signInAction: string;
  registerAction: string;
  switchToRegister: string;
  switchToLogin: string;
  googleSectionLabel: string;
  googleAutofillHint: string;
  googleManualTokenToggle: string;
  googleTokenPlaceholder: string;
  googleSignInAction: string;
  generateStrongPassword: string;
  strongPasswordAutoApproved: string;
  passwordStrengthWeak: string;
  passwordStrengthFair: string;
  passwordStrengthGood: string;
  passwordStrengthStrong: string;
  passwordMismatch: string;
  showPassword: string;
  hidePassword: string;
  copyPassword: string;
  copiedPassword: string;
  authErrorInvalid: string;

  // Words List
  wordsTitle: string;
  wordsCountSuffix: string;
  searchPlaceholder: string;
  filterAllLanguages: string;
  filterAllMastery: string;
  masteryLevel1: string;
  masteryLevel2: string;
  masteryLevel3: string;
  masteryLevel4: string;
  wordsEmpty: string;
  wordsEmptyFiltered: string;
  colWord: string;
  colTranslation: string;
  colLanguage: string;
  colMastery: string;
  colEncounters: string;

  // Word Detail
  wordNotFound: string;
  playAudio: string;
  sectionTranslationAndSenses: string;
  userTranslationLabel: string;
  synonymsLabel: string;
  sectionAcademicExamples: string;
  idiomsLabel: string;
  sectionEncounters: string;
  noEncounters: string;
  sectionAiExamples: string;
  generateAiExamples: string;
  generatingAiExamples: string;
  aiQuotaRemainingLabel: string;
  aiExamplesProHint: string;
  noAiExamplesYet: string;
  noAcademicExamples: string;
  sourceFolkets: string;
  sourceKaikki: string;
  sourceWordnet: string;
  sourceKorp: string;
  sourceSeed: string;

  // History
  historyTitle: string;
  historySubtitle: string;
  historyEmpty: string;
  colPlatform: string;
  colVideoTitle: string;
  colTranslated: string;
  colSaved: string;
  colLastWatched: string;
  openVideo: string;

  // Settings
  settingsTitle: string;
  sectionAppearance: string;
  themeLabel: string;
  themeDescription: string;
  languageLabel: string;
  languageDescription: string;
  langUkrainian: string;
  langEnglish: string;
  sectionAccount: string;
  accountEmailLabel: string;
  accountRoleLabel: string;
  accountQuotaLabel: string;
  accountSignedOut: string;
  roleGuest: string;
  roleFree: string;
  rolePro: string;
  roleAdmin: string;

  // Admin
  adminTitle: string;
  adminSubtitle: string;
  adminForbidden: string;
  adminColEmail: string;
  adminColRole: string;
  adminColQuota: string;
  adminColUsed: string;
  adminColAction: string;
  adminUpdateSuccess: string;
  adminEmpty: string;
}

export type PortalTranslationKey = keyof PortalTranslations;

export const PORTAL_TRANSLATIONS: Record<UiLanguage, PortalTranslations> = {
  en: {
    brandTitle: 'LangAI Lexicon',
    navWords: 'Words',
    navHistory: 'History',
    navSettings: 'Settings',
    navAdmin: 'Admin',
    navSignIn: 'Sign in',
    navSignOut: 'Sign out',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeToggleLabel: 'Toggle color theme',
    langToggleLabel: 'Switch interface language',

    loading: 'Loading...',
    errorGeneric: 'Unable to load data. Please try again.',
    retry: 'Retry',
    backToWords: 'Back to word index',
    save: 'Save',
    saving: 'Saving...',
    saved: 'Saved',
    cancel: 'Cancel',
    noData: 'No data available.',
    signInRequired: 'Sign in to access your synchronized vocabulary and watch history.',
    goToSignIn: 'Go to sign in',

    loginTitle: 'Sign in',
    registerTitle: 'Create account',
    loginSubtitle: 'Access your personal lexicon and recorded media encounters.',
    registerSubtitle: 'Register an account to synchronize vocabulary across devices.',
    emailLabel: 'Email address',
    loginIdentifierLabel: 'Email or username',
    passwordLabel: 'Password',
    confirmPasswordLabel: 'Confirm password',
    displayNameLabel: 'Display name (optional)',
    signInAction: 'Sign in',
    registerAction: 'Create account',
    switchToRegister: 'No account yet? Create one',
    switchToLogin: 'Already have an account? Sign in',
    googleSectionLabel: 'Google authentication & autofill',
    googleAutofillHint: 'Sign in or register directly with your Google account.',
    googleManualTokenToggle: 'Use manual Google ID token',
    googleTokenPlaceholder: 'Google ID token',
    googleSignInAction: 'Continue with Google',
    generateStrongPassword: 'Suggest strong password',
    strongPasswordAutoApproved: 'Strong password auto-approved',
    passwordStrengthWeak: 'Weak',
    passwordStrengthFair: 'Fair',
    passwordStrengthGood: 'Good',
    passwordStrengthStrong: 'Strong',
    passwordMismatch: 'Passwords do not match.',
    showPassword: 'Show',
    hidePassword: 'Hide',
    copyPassword: 'Copy',
    copiedPassword: 'Copied',
    authErrorInvalid: 'Authentication failed. Check your credentials and try again.',

    wordsTitle: 'Word Index',
    wordsCountSuffix: 'entries',
    searchPlaceholder: 'Search word, lemma, or translation...',
    filterAllLanguages: 'All languages',
    filterAllMastery: 'All mastery levels',
    masteryLevel1: '1 · New',
    masteryLevel2: '2 · Learning',
    masteryLevel3: '3 · Familiar',
    masteryLevel4: '4 · Mastered',
    wordsEmpty: 'No vocabulary entries recorded yet.',
    wordsEmptyFiltered: 'No entries match the current filter.',
    colWord: 'Headword',
    colTranslation: 'Translation',
    colLanguage: 'Language',
    colMastery: 'Mastery',
    colEncounters: 'Encounters',

    wordNotFound: 'Lexicon entry was not found.',
    playAudio: 'Pronounce word',
    sectionTranslationAndSenses: 'Translation & Senses',
    userTranslationLabel: 'Saved translation',
    synonymsLabel: 'Synonyms',
    sectionAcademicExamples: 'Academic Examples & Idioms',
    idiomsLabel: 'Idioms & fixed expressions',
    sectionEncounters: 'Recorded Video Encounters',
    noEncounters: 'No video encounters recorded for this headword.',
    sectionAiExamples: 'Alternative Sentences (AI)',
    generateAiExamples: 'Generate',
    generatingAiExamples: 'Generating...',
    aiQuotaRemainingLabel: 'Monthly quota remaining',
    aiExamplesProHint: 'Alternative AI-generated sentences are available on the Pro plan.',
    noAiExamplesYet: 'No alternative sentences generated yet.',
    noAcademicExamples: 'No corpus or dictionary examples available for this entry.',
    sourceFolkets: 'Folkets lexikon',
    sourceKaikki: 'Kaikki',
    sourceWordnet: 'WordNet',
    sourceKorp: 'Språkbanken SUC3',
    sourceSeed: 'Lexicon',

    historyTitle: 'Watch History',
    historySubtitle: 'Videos where words were translated or saved into your lexicon.',
    historyEmpty: 'No watch history recorded yet.',
    colPlatform: 'Platform',
    colVideoTitle: 'Title',
    colTranslated: 'Translated',
    colSaved: 'Saved',
    colLastWatched: 'Last watched',
    openVideo: 'Open',

    settingsTitle: 'Settings',
    sectionAppearance: 'Appearance & Language',
    themeLabel: 'Editorial theme',
    themeDescription: 'Switch between Svenska.se Light and Editorial Charcoal Dark.',
    languageLabel: 'Interface language',
    languageDescription: 'Choose the display language for the portal.',
    langUkrainian: 'Українська',
    langEnglish: 'English',
    sectionAccount: 'Account & Quota',
    accountEmailLabel: 'Email',
    accountRoleLabel: 'Plan / Role',
    accountQuotaLabel: 'Monthly AI quota',
    accountSignedOut: 'You are not signed in.',
    roleGuest: 'Guest',
    roleFree: 'Free',
    rolePro: 'Pro',
    roleAdmin: 'Administrator',

    adminTitle: 'Administration',
    adminSubtitle: 'Manage user roles and monthly AI generation quotas.',
    adminForbidden: 'Administrator privileges are required to view this page.',
    adminColEmail: 'User',
    adminColRole: 'Role',
    adminColQuota: 'Monthly quota',
    adminColUsed: 'Used',
    adminColAction: 'Action',
    adminUpdateSuccess: 'Updated',
    adminEmpty: 'No users found.'
  },
  uk: {
    brandTitle: 'LangAI Lexicon',
    navWords: 'Слова',
    navHistory: 'Історія',
    navSettings: 'Налаштування',
    navAdmin: 'Адмін',
    navSignIn: 'Увійти',
    navSignOut: 'Вийти',
    themeLight: 'Світла',
    themeDark: 'Темна',
    themeToggleLabel: 'Змінити тему оформлення',
    langToggleLabel: 'Змінити мову інтерфейсу',

    loading: 'Завантаження...',
    errorGeneric: 'Не вдалося завантажити дані. Спробуйте ще раз.',
    retry: 'Повторити',
    backToWords: 'Назад до словника',
    save: 'Зберегти',
    saving: 'Збереження...',
    saved: 'Збережено',
    cancel: 'Скасувати',
    noData: 'Дані відсутні.',
    signInRequired: 'Увійдіть, щоб переглядати синхронізований словник та історію перегляду.',
    goToSignIn: 'Перейти до входу',

    loginTitle: 'Вхід',
    registerTitle: 'Реєстрація',
    loginSubtitle: 'Доступ до особистого словника та зафіксованих появ слів у відео.',
    registerSubtitle: 'Створіть обліковий запис для синхронізації словника між пристроями.',
    emailLabel: 'Електронна пошта',
    loginIdentifierLabel: 'Електронна пошта або логін',
    passwordLabel: 'Пароль',
    confirmPasswordLabel: 'Підтвердження пароля',
    displayNameLabel: "Ім'я (необов'язково)",
    signInAction: 'Увійти',
    registerAction: 'Створити обліковий запис',
    switchToRegister: 'Немає облікового запису? Зареєструватися',
    switchToLogin: 'Вже є обліковий запис? Увійти',
    googleSectionLabel: 'Автентифікація та автозаповнення Google',
    googleAutofillHint: 'Увійдіть або зареєструйтеся безпосередньо через обліковий запис Google.',
    googleManualTokenToggle: 'Ввести Google ID токен вручну',
    googleTokenPlaceholder: 'Google ID токен',
    googleSignInAction: 'Продовжити з Google',
    generateStrongPassword: 'Запропонувати надійний пароль',
    strongPasswordAutoApproved: 'Надійний пароль автоматично підтверджено',
    passwordStrengthWeak: 'Слабкий',
    passwordStrengthFair: 'Середній',
    passwordStrengthGood: 'Добрий',
    passwordStrengthStrong: 'Надійний',
    passwordMismatch: 'Паролі не співпадають.',
    showPassword: 'Показати',
    hidePassword: 'Сховати',
    copyPassword: 'Копіювати',
    copiedPassword: 'Скопійовано',
    authErrorInvalid: 'Помилка автентифікації. Перевірте облікові дані та спробуйте знову.',

    wordsTitle: 'Реєстр слів',
    wordsCountSuffix: 'записів',
    searchPlaceholder: 'Пошук слова, леми або перекладу...',
    filterAllLanguages: 'Усі мови',
    filterAllMastery: 'Усі рівні засвоєння',
    masteryLevel1: '1 · Нове',
    masteryLevel2: '2 · Вивчається',
    masteryLevel3: '3 · Знайоме',
    masteryLevel4: '4 · Засвоєне',
    wordsEmpty: 'У словнику ще немає збережених записів.',
    wordsEmptyFiltered: 'За поточним фільтром записів не знайдено.',
    colWord: 'Заголовне слово',
    colTranslation: 'Переклад',
    colLanguage: 'Мова',
    colMastery: 'Рівень',
    colEncounters: 'Появи',

    wordNotFound: 'Словникову статтю не знайдено.',
    playAudio: 'Вимовити слово',
    sectionTranslationAndSenses: 'Переклад і значення',
    userTranslationLabel: 'Збережений переклад',
    synonymsLabel: 'Синоніми',
    sectionAcademicExamples: 'Академічні приклади та ідіоми',
    idiomsLabel: 'Ідіоми та сталі вирази',
    sectionEncounters: 'Зафіксовані появи у відео',
    noEncounters: 'Для цього слова ще не зафіксовано появ у відео.',
    sectionAiExamples: 'Альтернативні речення (AI)',
    generateAiExamples: 'Згенерувати',
    generatingAiExamples: 'Генерація...',
    aiQuotaRemainingLabel: 'Залишок місячної квоти',
    aiExamplesProHint: 'Альтернативні речення від AI доступні на тарифі Pro.',
    noAiExamplesYet: 'Альтернативні речення ще не згенеровано.',
    noAcademicExamples: 'Для цієї статті немає словникових чи корпусних прикладів.',
    sourceFolkets: 'Folkets lexikon',
    sourceKaikki: 'Kaikki',
    sourceWordnet: 'WordNet',
    sourceKorp: 'Språkbanken SUC3',
    sourceSeed: 'Словник',

    historyTitle: 'Історія перегляду',
    historySubtitle: 'Відео, у яких перекладалися або зберігалися слова до словника.',
    historyEmpty: 'Історія перегляду порожня.',
    colPlatform: 'Платформа',
    colVideoTitle: 'Назва',
    colTranslated: 'Перекладено',
    colSaved: 'Збережено',
    colLastWatched: 'Останній перегляд',
    openVideo: 'Відкрити',

    settingsTitle: 'Налаштування',
    sectionAppearance: 'Оформлення та мова',
    themeLabel: 'Редакційна тема',
    themeDescription: 'Перемикання між Svenska.se Light та Editorial Charcoal Dark.',
    languageLabel: 'Мова інтерфейсу',
    languageDescription: 'Оберіть мову відображення порталу.',
    langUkrainian: 'Українська',
    langEnglish: 'English',
    sectionAccount: 'Обліковий запис і квота',
    accountEmailLabel: 'Електронна пошта',
    accountRoleLabel: 'Тариф / Роль',
    accountQuotaLabel: 'Місячна AI-квота',
    accountSignedOut: 'Ви не увійшли в обліковий запис.',
    roleGuest: 'Гість',
    roleFree: 'Базовий',
    rolePro: 'Pro',
    roleAdmin: 'Адміністратор',

    adminTitle: 'Адміністрування',
    adminSubtitle: 'Керування ролями користувачів та місячними квотами генерації AI.',
    adminForbidden: 'Для перегляду цієї сторінки потрібні права адміністратора.',
    adminColEmail: 'Користувач',
    adminColRole: 'Роль',
    adminColQuota: 'Місячна квота',
    adminColUsed: 'Використано',
    adminColAction: 'Дія',
    adminUpdateSuccess: 'Оновлено',
    adminEmpty: 'Користувачів не знайдено.'
  }
};

export function t(lang: UiLanguage, key: PortalTranslationKey): string {
  return PORTAL_TRANSLATIONS[lang][key];
}
