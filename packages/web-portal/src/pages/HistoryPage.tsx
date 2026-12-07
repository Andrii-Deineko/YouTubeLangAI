import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import type { WatchHistoryItem } from '@langai/contracts';
import { PortalApiError, portalApi } from '../api/portalApi';
import { usePortal } from '../context/PortalContext';
import { t } from '../i18n/portalTranslations';
import { formatEditorialDate } from '../utils/formatters';

export function HistoryPage() {
  const { lang, session } = usePortal();

  const [items, setItems] = useState<WatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!session) {
      setLoading(false);
      setUnauthorized(true);
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    setUnauthorized(false);
    try {
      const data = await portalApi.getHistory();
      setItems(data);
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
    void loadHistory();
  }, [loadHistory]);

  return (
    <div>
      <section className="pb-6 portal-rule">
        <h1 className="portal-page-heading">{t(lang, 'historyTitle')}</h1>
        <p className="mt-2 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'historySubtitle')}
        </p>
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
          <button type="button" onClick={() => void loadHistory()} className="portal-btn">
            {t(lang, 'retry')}
          </button>
        </div>
      )}

      {!loading && !unauthorized && !error && items.length === 0 && (
        <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'historyEmpty')}
        </div>
      )}

      {!loading && !unauthorized && !error && items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="portal-rule">
                <th className="py-3 pr-4 portal-section-label font-semibold">
                  {t(lang, 'colPlatform')}
                </th>
                <th className="py-3 pr-4 portal-section-label font-semibold">
                  {t(lang, 'colVideoTitle')}
                </th>
                <th className="py-3 pr-4 portal-section-label font-semibold text-right">
                  {t(lang, 'colTranslated')}
                </th>
                <th className="py-3 pr-4 portal-section-label font-semibold text-right">
                  {t(lang, 'colSaved')}
                </th>
                <th className="py-3 portal-section-label font-semibold text-right">
                  {t(lang, 'colLastWatched')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--portal-border)]">
              {items.map((item) => (
                <tr key={item.id} className="portal-row">
                  <td className="py-3.5 pr-4 text-[12px] uppercase tracking-[0.06em] text-[var(--portal-text-secondary)] whitespace-nowrap">
                    {item.sourceLabel || item.source}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px]">
                    {item.sourceUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[var(--portal-text)] hover:text-[var(--portal-accent)]"
                      >
                        <span>{item.videoTitle}</span>
                        <ExternalLink size={12} strokeWidth={1.75} className="shrink-0 opacity-70" />
                      </a>
                    ) : (
                      <span>{item.videoTitle}</span>
                    )}
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-[13px] text-right text-[var(--portal-text-secondary)]">
                    {item.translatedWordsCount}
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-[13px] text-right text-[var(--portal-text)]">
                    {item.savedCardsCount}
                  </td>
                  <td className="py-3.5 font-mono text-[12px] text-right text-[var(--portal-text-secondary)] whitespace-nowrap">
                    {formatEditorialDate(item.lastWatchedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
