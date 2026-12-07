import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, UserRole } from '@langai/contracts';
import { portalApi } from '../api/portalApi';
import { usePortal } from '../context/PortalContext';
import { t } from '../i18n/portalTranslations';

interface EditableUserRow {
  role: UserRole;
  aiMonthlyQuota: number;
  saving: boolean;
  savedNotice: boolean;
}

const ALL_ROLES: readonly UserRole[] = ['guest', 'free', 'pro', 'admin'];

export function AdminPage() {
  const { lang, user } = usePortal();

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [edits, setEdits] = useState<Record<string, EditableUserRow>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await portalApi.getAdminUsers();
      setUsers(list);
      const initialEdits: Record<string, EditableUserRow> = {};
      for (const item of list) {
        initialEdits[item.id] = {
          role: item.role,
          aiMonthlyQuota: item.aiMonthlyQuota,
          saving: false,
          savedNotice: false
        };
      }
      setEdits(initialEdits);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, lang]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleSaveRow = async (userId: string): Promise<void> => {
    const row = edits[userId];
    if (!row) {
      return;
    }
    setEdits((prev) => ({
      ...prev,
      [userId]: { ...row, saving: true, savedNotice: false }
    }));
    setError(null);

    try {
      const updated = await portalApi.updateAdminUser(userId, {
        role: row.role,
        aiMonthlyQuota: row.aiMonthlyQuota
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      setEdits((prev) => ({
        ...prev,
        [userId]: {
          role: updated.role,
          aiMonthlyQuota: updated.aiMonthlyQuota,
          saving: false,
          savedNotice: true
        }
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, 'errorGeneric'));
      setEdits((prev) => ({
        ...prev,
        [userId]: { ...row, saving: false, savedNotice: false }
      }));
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <section className="pb-6 portal-rule">
          <h1 className="portal-page-heading">{t(lang, 'adminTitle')}</h1>
        </section>
        <p className="py-8 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'adminForbidden')}
        </p>
      </div>
    );
  }

  return (
    <div>
      <section className="pb-6 portal-rule">
        <h1 className="portal-page-heading">{t(lang, 'adminTitle')}</h1>
        <p className="mt-2 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'adminSubtitle')}
        </p>
      </section>

      {error && (
        <div
          role="alert"
          className="mt-5 py-3 px-4 border border-[var(--portal-danger)] text-[13px] text-[var(--portal-danger)]"
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'loading')}
        </div>
      )}

      {!loading && users.length === 0 && (
        <div className="py-10 text-[14px] text-[var(--portal-text-secondary)]">
          {t(lang, 'adminEmpty')}
        </div>
      )}

      {!loading && users.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="portal-rule">
                <th className="py-3 pr-4 portal-section-label font-semibold">
                  {t(lang, 'adminColEmail')}
                </th>
                <th className="py-3 pr-4 portal-section-label font-semibold">
                  {t(lang, 'adminColRole')}
                </th>
                <th className="py-3 pr-4 portal-section-label font-semibold">
                  {t(lang, 'adminColQuota')}
                </th>
                <th className="py-3 pr-4 portal-section-label font-semibold text-right">
                  {t(lang, 'adminColUsed')}
                </th>
                <th className="py-3 portal-section-label font-semibold text-right">
                  {t(lang, 'adminColAction')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--portal-border)]">
              {users.map((item) => {
                const row = edits[item.id] ?? {
                  role: item.role,
                  aiMonthlyQuota: item.aiMonthlyQuota,
                  saving: false,
                  savedNotice: false
                };

                return (
                  <tr key={item.id} className="portal-row">
                    <td className="py-3 pr-4 text-[13px]">
                      <div className="font-mono text-[var(--portal-text)]">{item.email}</div>
                      {item.displayName && (
                        <div className="text-[12px] text-[var(--portal-text-secondary)]">
                          {item.displayName}
                        </div>
                      )}
                    </td>

                    <td className="py-3 pr-4">
                      <select
                        value={row.role}
                        aria-label={`${t(lang, 'adminColRole')} ${item.email}`}
                        onChange={(e) => {
                          const nextRole = e.target.value as UserRole;
                          setEdits((prev) => ({
                            ...prev,
                            [item.id]: { ...row, role: nextRole, savedNotice: false }
                          }));
                        }}
                        className="portal-select py-1.5 text-[13px]"
                      >
                        {ALL_ROLES.map((roleOption) => (
                          <option key={roleOption} value={roleOption}>
                            {roleOption}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3 pr-4">
                      <input
                        type="number"
                        min={0}
                        step={10}
                        aria-label={`${t(lang, 'adminColQuota')} ${item.email}`}
                        value={row.aiMonthlyQuota}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          const nextQuota = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
                          setEdits((prev) => ({
                            ...prev,
                            [item.id]: { ...row, aiMonthlyQuota: nextQuota, savedNotice: false }
                          }));
                        }}
                        className="portal-input py-1.5 w-28 font-mono text-[13px]"
                      />
                    </td>

                    <td className="py-3 pr-4 text-right font-mono text-[13px] text-[var(--portal-text-secondary)]">
                      {item.aiMonthlyUsed}
                    </td>

                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={row.saving}
                        onClick={() => void handleSaveRow(item.id)}
                        className="portal-btn py-1 px-3 text-[12px]"
                      >
                        {row.saving
                          ? t(lang, 'saving')
                          : row.savedNotice
                            ? t(lang, 'adminUpdateSuccess')
                            : t(lang, 'save')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
