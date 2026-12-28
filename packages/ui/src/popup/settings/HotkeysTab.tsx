import { useEffect, useRef, useState, type ReactElement } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_KEYBINDINGS,
  type KeybindAction,
  type KeybindingsMap,
  type KeybindValue,
  type UserSettings
} from '@langai/contracts';
import { getUiStrings } from '../../i18n/translations';
import {
  findKeybindConflict,
  formatKeybind,
  getKeybindActionLabels
} from '../../utils/keybinds';
import {
  mutedTextStyle,
  primaryTextStyle,
  sectionCardStyle,
  statusErrorStyle,
  statusWarnStyle
} from './styles';

export interface HotkeysTabProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

export function HotkeysTab({ settings, onUpdateSettings }: HotkeysTabProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);
  const keybindLabels = getKeybindActionLabels(settings.uiLanguage);
  const [recordingAction, setRecordingAction] = useState<KeybindAction | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const pendingModifierRef = useRef<string | null>(null);
  const currentKeybindings: KeybindingsMap = {
    ...DEFAULT_KEYBINDINGS,
    ...(settings.keybindings ?? {})
  };

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  useEffect(() => {
    if (!recordingAction) return;

    const handleKeyDown = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape') {
        pendingModifierRef.current = null;
        setRecordingAction(null);
        return;
      }

      const isModifier =
        e.code === 'AltLeft' ||
        e.code === 'AltRight' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
        e.code === 'MetaLeft' ||
        e.code === 'MetaRight';

      if (isModifier) {
        pendingModifierRef.current = e.code;
        return;
      }

      pendingModifierRef.current = null;
      const newBind: KeybindValue = {
        code: e.code,
        ...(e.ctrlKey ? { ctrl: true } : {}),
        ...(e.altKey ? { alt: true } : {}),
        ...(e.shiftKey ? { shift: true } : {})
      };

      const nextKeybindings: KeybindingsMap = {
        ...currentKeybindings,
        [recordingAction]: newBind
      };
      setRecordingAction(null);
      void onUpdateSettings({ keybindings: nextKeybindings });
    };

    const handleKeyUp = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();

      if (pendingModifierRef.current && e.code === pendingModifierRef.current) {
        const singleModifierCode = pendingModifierRef.current;
        pendingModifierRef.current = null;
        const newBind: KeybindValue = { code: singleModifierCode };
        const nextKeybindings: KeybindingsMap = {
          ...currentKeybindings,
          [recordingAction]: newBind
        };
        setRecordingAction(null);
        void onUpdateSettings({ keybindings: nextKeybindings });
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      pendingModifierRef.current = null;
    };
  }, [recordingAction, currentKeybindings, onUpdateSettings]);

  return (
    <section className="space-y-2 rounded-2xl border p-3.5" style={sectionCardStyle}>
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[0.6875rem] font-semibold uppercase tracking-wider"
          style={mutedTextStyle}
        >
          {t.hotkeysTitle}
        </span>
        {confirmReset ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                void onUpdateSettings({ keybindings: DEFAULT_KEYBINDINGS });
              }}
              style={statusErrorStyle}
              className="flex h-7 items-center gap-1 rounded-lg border px-2 text-[0.6875rem] font-semibold transition cursor-pointer"
            >
              <span>{t.confirmActionBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="ytai-ghost-btn flex h-7 items-center rounded-lg px-2 text-[0.6875rem] transition cursor-pointer"
            >
              {t.cancelBtn}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            title={t.hotkeysResetTitle}
            className="ytai-ghost-btn flex h-7 items-center gap-1 rounded-lg px-2 text-[0.6875rem] transition cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{t.resetBtn}</span>
          </button>
        )}
      </div>

      {/* Screen-reader live region announcing active shortcut recording */}
      <div role="status" aria-live="polite" className="sr-only">
        {recordingAction ? t.recordingKeyAnnouncement(keybindLabels[recordingAction].title) : ''}
      </div>

      <div className="divide-y" style={{ borderColor: 'var(--ytai-border)' }}>
        {(Object.keys(DEFAULT_KEYBINDINGS) as KeybindAction[]).map((action) => {
          const meta = keybindLabels[action];
          const bind = currentKeybindings[action];
          const isRecording = recordingAction === action;
          const conflictAction = findKeybindConflict(action, bind, currentKeybindings);
          const conflictTitle = conflictAction
            ? (keybindLabels[conflictAction]?.title ?? conflictAction)
            : '';

          return (
            <div
              key={action}
              className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0 transition-colors"
              style={{ borderColor: 'var(--ytai-border)' }}
            >
              <div className="flex min-w-0 flex-col pr-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium" style={primaryTextStyle}>
                    {meta.title}
                  </span>
                  {conflictAction && (
                    <span
                      role="status"
                      style={statusWarnStyle}
                      title={t.keyConflictWith(conflictTitle)}
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[0.625rem] font-semibold"
                    >
                      <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                      <span>{t.keyConflictWith(conflictTitle)}</span>
                    </span>
                  )}
                </div>
                <span className="line-clamp-1 text-[0.625rem]" style={mutedTextStyle}>
                  {meta.description}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`${meta.title}: ${
                    isRecording ? t.pressKey : formatKeybind(bind, settings.uiLanguage)
                  }`}
                  onClick={() => setRecordingAction(isRecording ? null : action)}
                  className={`min-w-[5.25rem] h-7 rounded-lg border px-2 text-center font-mono text-[0.6875rem] font-medium transition cursor-pointer ${
                    isRecording
                      ? 'animate-pulse'
                      : bind
                        ? 'ytai-control-btn'
                        : 'border-dashed hover:bg-[rgba(var(--ytai-accent-rgb),0.12)]'
                  }`}
                  style={
                    isRecording
                      ? {
                          borderColor: 'var(--ytai-accent)',
                          backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.2)',
                          color: 'var(--ytai-accent)'
                        }
                      : bind
                        ? { borderColor: 'var(--ytai-border)' }
                        : {
                            borderColor: 'var(--ytai-border)',
                            color: 'var(--ytai-text-muted, var(--ytai-text-secondary))'
                          }
                  }
                >
                  {isRecording ? t.pressKey : formatKeybind(bind, settings.uiLanguage)}
                </button>

                {bind && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextKeybindings: KeybindingsMap = {
                        ...currentKeybindings,
                        [action]: null
                      };
                      void onUpdateSettings({ keybindings: nextKeybindings });
                    }}
                    title={t.clearHotkey}
                    aria-label={`${t.clearHotkey} (${meta.title})`}
                    className="ytai-ghost-btn flex h-7 w-7 items-center justify-center rounded-md transition cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
