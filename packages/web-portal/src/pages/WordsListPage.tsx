import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMasteryLevel, type MasteryLevel, type VocabularyCard } from '@langai/contracts';
import { PortalApiError, portalApi } from '../api/portalApi';
import { usePortal } from '../context/PortalContext';
import { t, type PortalTranslationKey } from '../i18n/portalTranslations';

function masteryLabelKey(level: MasteryLevel): PortalTranslationKey {
  switch (level) {
    case 1:
      return 'masteryLevel1';
    case 2:
      return 'masteryLevel2';
    case 3:
      return 'masteryLevel3';
    case 4:
      return 'masteryLevel4';
  }
}

export function WordsListPage() {
  const { lang, session } = usePortal();

  const [cards, setCards] = useState<VocabularyCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedLang, setSelectedLang] = useState('all');
  const [selectedMastery, setSelectedMastery] = useState<string>('all');

  const fetchCards = useCallback(async () => {
    if (!session) {
      setLoading(false);
      setUnauthorized(true);
      setCards([]);
      return;
    }
    setLoading(true);
    setError(null);
    setUnauthorized(false);
    try {
      const data = await portalApi.getCards();
      setCards(data);
    } catch (err) {
      if (err instanceof PortalApiError && err.status === 401) {
        setUnauthorized(true);
      } else {
        setError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
      }
    } finally {
      setLoading(false);
    }
  }, [lang, session]);

  useEffect(() => {
    void fetchCards();
  }, [fetchCards]);

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const card of cards) {
      if (card.sourceLang) {
        langs.add(card.sourceLang);
      }
    }
    return Array.from(langs).sort();
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return cards.filter((card) => {
      if (selectedLang !== 'all' && card.sourceLang !== selectedLang) {
        return false;
      }
      if (selectedMastery !== 'all') {
        const level = getMasteryLevel(card.fsrsState);
        if (String(level) !== selectedMastery) {
          return false;
        }
      }
      if (q) {
        const haystack = [
          card.word,
          card.lemma,
          card.translation,
          ...(card.acceptedTranslations ?? []),
          ...(card.surfaceForms ?? [])
        ]
          .join(' ')
          .toLocaleLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [cards, search, selectedLang, selectedMastery]);

  return (
    <div>
      <section className="pb-6 portal-rule flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="portal-page-heading">{t(lang, 'wordsTitle')}</h1>
        {!loading && !unauthorized && (
          <span className="font-mono text-[12px] text-[var(--portal-text-secondary)]">
            {filteredCards.length} {t(lang, 'wordsCountSuffix')}
          </span>
        )}
      </section>

      <section className="py-5 portal-rule grid grid-cols-1 sm:grid-cols-12 gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t(lang, 'searchPlaceholder')}
          aria-label={t(lang, 'searchPlaceholder')}
          className="portal-input sm:col-span-6"
        />

        <select
          value={selectedLang}
          onChange={(e) => setSelectedLang(e.target.value)}
          aria-label={t(lang, 'filterAllLanguages')}
          className="portal-select sm:col-span-3"
        >
          <option value="all">{t(lang, 'filterAllLanguages')}</option>
          {availableLanguages.map((code) => (
            <option key={code} value={code}>
              {code.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          value={selectedMastery}
          onChange={(e) => setSelectedMastery(e.target.value)}
          aria-label={t(lang, 'filterAllMastery')}
          className="portal-select sm:col-span-3"
        >
          <option value="all">{t(lang, 'filterAllMastery')}</option>
          <option value="1">{t(lang, 'masteryLevel1')}</option>
          <option value="2">{t(lang, 'masteryLevel2')}</option>
          <option value="3">{t(lang, 'masteryLevel3')}</option>
          <option value="4">{t(lang, 'masteryLevel4')}</option>
        </select>
      </section>

      {loading && (
        <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'loading')}
        </div>
      )}

      {!loading && unauthorized && (
        <div className="py-10 space-y-4">
          <p className="text-[14px] text-[var(--portal-text-secondary)]">
            {t(lang, 'signInRequired')}
          </p>
          <Link to="/login" className="portal-btn portal-btn-primary no-underline hover:no-underline">
            {t(lang, 'goToSignIn')}
          </Link>
        </div>
      )}

      {!loading && !unauthorized && error && (
        <div className="py-10 space-y-3">
          <p className="text-[14px] text-[var(--portal-danger)]">{error}</p>
          <button type="button" onClick={() => void fetchCards()} className="portal-btn">
            {t(lang, 'retry')}
          </button>
        </div>
      )}

      {!loading && !unauthorized && !error && cards.length === 0 && (
        <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'wordsEmpty')}
        </div>
      )}

      {!loading && !unauthorized && !error && cards.length > 0 && filteredCards.length === 0 && (
        <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'wordsEmptyFiltered')}
        </div>
      )}

      {!loading && !unauthorized && !error && filteredCards.length > 0 && (
        <div className="divide-y divide-[var(--portal-border)]">
          <div className="hidden sm:grid sm:grid-cols-12 gap-3 py-2.5 portal-section-label">
            <div className="col-span-4">{t(lang, 'colWord')}</div>
            <div className="col-span-4">{t(lang, 'colTranslation')}</div>
            <div className="col-span-1">{t(lang, 'colLanguage')}</div>
            <div className="col-span-2">{t(lang, 'colMastery')}</div>
            <div className="col-span-1 text-right">{t(lang, 'colEncounters')}</div>
          </div>

          {filteredCards.map((card) => {
            const mastery = getMasteryLevel(card.fsrsState);
            const encountersCount = card.encounters?.length ?? (card.contextSentence ? 1 : 0);

            return (
              <Link
                key={card.id}
                to={`/words/${encodeURIComponent(card.id)}`}
                className="portal-row grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-3 py-3.5 items-baseline no-underline hover:no-underline text-[var(--portal-text)]"
              >
                <div className="sm:col-span-4 flex flex-wrap items-baseline gap-2">
                  <span className="font-serif text-[19px] text-[var(--portal-text)]">
                    {card.lemma || card.word}
                  </span>
                  {card.partOfSpeech && (
                    <span className="italic text-[12px] text-[var(--portal-text-secondary)]">
                      {card.partOfSpeech}
                    </span>
                  )}
                </div>

                <div className="sm:col-span-4 text-[14px] text-[var(--portal-text)]">
                  {card.translation}
                </div>

                <div className="sm:col-span-1 font-mono text-[11px] uppercase text-[var(--portal-text-secondary)]">
                  {card.sourceLang}
                </div>

                <div className="sm:col-span-2 text-[12px] text-[var(--portal-text-secondary)]">
                  {t(lang, masteryLabelKey(mastery))}
                </div>

                <div className="sm:col-span-1 sm:text-right font-mono text-[12px] text-[var(--portal-text-secondary)]">
                  {encountersCount}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
