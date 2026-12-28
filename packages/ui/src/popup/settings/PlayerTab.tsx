import { useId, useState, type ReactElement } from 'react';
import { ChevronDown, Eye, EyeOff, Ghost, Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { PlayerUiMode, UserSettings } from '@langai/contracts';
import {
  MAX_PLAYBACK_RATE,
  MIN_PLAYBACK_RATE,
  PLAYBACK_RATE_STEP,
  formatPlaybackRate,
  quantizePlaybackRate,
  stepPlaybackRate
} from '@langai/subtitle-kit';
import { getUiStrings } from '../../i18n/translations';
import {
  LANGUAGE_OPTIONS,
  SOURCE_LANGUAGE_OPTIONS,
  formatShortLangCode,
  resolveLanguagePair
} from '../../utils/languages';
import { MarqueeText } from '../MarqueeText';
import { ToggleSwitch } from '../ToggleSwitch';
import {
  accentBtnStyle,
  activePillStyle,
  mutedTextStyle,
  primaryTextStyle,
  sectionCardStyle,
  segmentedTrackStyle,
  statusSuccessStyle
} from './styles';
import { useDebouncedSettingDraft } from './useDebouncedSettingDraft';

export interface PlayerTabProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

export function PlayerTab({ settings, onUpdateSettings }: PlayerTabProps): ReactElement {
  const t = getUiStrings(settings.uiLanguage);
  const [showDeepLKey, setShowDeepLKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const targetLangId = useId();
  const sourceLangId = useId();
  const secondaryLangId = useId();
  const speedSliderId = useId();
  const adaptiveSliderId = useId();
  const baseSpeedSliderId = useId();
  const cueSpeedSliderId = useId();

  const deepLKeyState = useDebouncedSettingDraft(settings.deeplApiKey, (clean) =>
    onUpdateSettings({ deeplApiKey: clean })
  );
  const myMemoryEmailState = useDebouncedSettingDraft(settings.myMemoryEmail, (clean) =>
    onUpdateSettings({ myMemoryEmail: clean })
  );

  const currentLangPair = resolveLanguagePair(settings);
  const currentLearningLangs = settings.learningLangs?.length ? settings.learningLangs : ['en', 'sv'];
  const selectedLearningOptions = currentLearningLangs
    .map((code) => LANGUAGE_OPTIONS.find((opt) => opt.code === code) ?? { code, label: formatShortLangCode(code) });
  const unselectedLearningOptions = LANGUAGE_OPTIONS.filter(
    (opt) => !currentLearningLangs.includes(opt.code)
  );
  const advancedActiveCount =
    (settings.adaptivePauseEnabled ? 1 : 0) + (settings.cueSlowdownEnabled ? 1 : 0);
  const dualSubtitlesEnabled = settings.subtitleTrackMode !== 'original';
  const currentPlaybackRate = quantizePlaybackRate(settings.playbackRate ?? 1.0);
  const currentBaseRate = quantizePlaybackRate(settings.basePlaybackRate ?? 1.0);
  const currentCueRate = quantizePlaybackRate(settings.cuePlaybackRate ?? 0.75);
  const currentAdaptiveMultiplier = Number.isFinite(settings.adaptivePauseMultiplier)
    ? Math.min(2.0, Math.max(0.5, Math.round(settings.adaptivePauseMultiplier * 10) / 10))
    : 1.0;
  const adaptiveMinSec = Number.isFinite(settings.adaptivePauseMinSec)
    ? settings.adaptivePauseMinSec
    : 0.5;
  const adaptiveMaxSec = Number.isFinite(settings.adaptivePauseMaxSec)
    ? settings.adaptivePauseMaxSec
    : 8.0;
  const speedPresets = [0.6, 0.75, 0.85, 1.0, 1.25, 1.5] as const;

  return (
    <>
      {/* Languages + Translation Provider */}
      <section className="space-y-2.5 rounded-2xl border p-3.5" style={sectionCardStyle}>
        <div
          className="flex items-center justify-between gap-2 border-b pb-2.5"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          <div className="min-w-0">
            <div className="text-[0.625rem] uppercase tracking-wider" style={mutedTextStyle}>
              {t.translationDirection}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-bold">
              <span style={{ color: 'var(--ytai-accent)' }}>
                [{formatShortLangCode(currentLangPair.effectiveSource)}]
              </span>
              <span style={primaryTextStyle}>⇄</span>
              <span style={{ color: 'var(--ytai-accent)' }}>
                [{formatShortLangCode(currentLangPair.effectiveTarget)}]
              </span>
              {currentLangPair.isReversed && (
                <span
                  className="rounded px-1.5 py-0.5 text-[0.625rem] font-semibold"
                  style={activePillStyle}
                >
                  {t.reverseTag}
                </span>
              )}
              {currentLangPair.isSmartSwitched && (
                <span
                  className="rounded border px-1.5 py-0.5 text-[0.625rem] font-semibold"
                  style={statusSuccessStyle}
                >
                  {t.smartSwitchTag}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            title={t.reverseBtnTitle}
            onClick={() => void onUpdateSettings({ reversePair: !settings.reversePair })}
            style={{
              backgroundColor: 'rgba(var(--ytai-accent-rgb), 0.16)',
              borderColor: 'var(--ytai-accent)',
              color: 'var(--ytai-accent)'
            }}
            className="flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
          >
            <span>⇄</span>
            <span>{t.reverseBtn}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor={targetLangId}
              className="mb-1 block text-[0.6875rem]"
              style={mutedTextStyle}
            >
              {t.targetLangLabel}
            </label>
            <select
              id={targetLangId}
              value={settings.nativeLang}
              onChange={(e) => void onUpdateSettings({ nativeLang: e.target.value })}
              style={{
                backgroundColor: 'rgb(var(--ytai-bg-rgb))',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-primary)'
              }}
              className="w-full rounded-xl border px-2.5 py-1.5 text-xs cursor-pointer"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={sourceLangId}
              className="mb-1 block text-[0.6875rem]"
              style={mutedTextStyle}
            >
              {t.sourceLangLabel}
            </label>
            <select
              id={sourceLangId}
              value={settings.sourceLang || 'auto'}
              onChange={(e) => void onUpdateSettings({ sourceLang: e.target.value })}
              style={{
                backgroundColor: 'rgb(var(--ytai-bg-rgb))',
                borderColor: 'var(--ytai-border)',
                color: 'var(--ytai-text-primary)'
              }}
              className="w-full rounded-xl border px-2.5 py-1.5 text-xs cursor-pointer"
            >
              {SOURCE_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor={secondaryLangId}
            className="mb-1 block text-[0.6875rem]"
            style={mutedTextStyle}
          >
            {t.secondaryLangLabel}
          </label>
          <select
            id={secondaryLangId}
            value={settings.secondaryLang || (settings.nativeLang === 'en' ? 'uk' : 'en')}
            onChange={(e) => void onUpdateSettings({ secondaryLang: e.target.value })}
            style={{
              backgroundColor: 'rgb(var(--ytai-bg-rgb))',
              borderColor: 'var(--ytai-border)',
              color: 'var(--ytai-text-primary)'
            }}
            className="w-full rounded-xl border px-2.5 py-1.5 text-xs cursor-pointer"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[0.625rem] leading-tight" style={mutedTextStyle}>
            {t.secondaryLangHint}
          </p>
        </div>

        {/* Learning Languages (selected chips + Add language picker) */}
        <div
          className="space-y-1.5 border-t pt-2.5"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          <div className="text-[0.6875rem] font-medium" style={mutedTextStyle}>
            {t.learningLangsLabel}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedLearningOptions.map((opt) => (
              <span
                key={opt.code}
                style={activePillStyle}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 font-mono text-[0.6875rem] font-bold"
              >
                <span>{formatShortLangCode(opt.code)}</span>
                {selectedLearningOptions.length > 1 && (
                  <button
                    type="button"
                    aria-label={t.removeLanguageAria(opt.label)}
                    title={t.removeLanguageAria(opt.label)}
                    onClick={() => {
                      const next = currentLearningLangs.filter((c) => c !== opt.code);
                      if (next.length > 0) {
                        void onUpdateSettings({ learningLangs: next });
                      }
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded transition hover:bg-black/20 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}

            {unselectedLearningOptions.length > 0 && (
              <select
                value=""
                aria-label={t.addLanguageBtn}
                onChange={(e) => {
                  const code = e.target.value;
                  if (!code || currentLearningLangs.includes(code)) return;
                  void onUpdateSettings({ learningLangs: [...currentLearningLangs, code] });
                }}
                style={{
                  backgroundColor: 'var(--ytai-control-bg)',
                  borderColor: 'var(--ytai-border)',
                  color: 'var(--ytai-text-primary)'
                }}
                className="h-7 rounded-lg border px-2 text-[0.6875rem] font-medium cursor-pointer"
              >
                <option value="">{t.addLanguageBtn}</option>
                {unselectedLearningOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {formatShortLangCode(opt.code)} · {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="text-[0.625rem] leading-tight" style={mutedTextStyle}>
            {t.learningLangsHint}
          </p>
        </div>

        {/* Translation Provider */}
        <div
          className="space-y-2 border-t pt-2.5"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          <div className="text-[0.6875rem] font-medium" style={mutedTextStyle}>
            {t.subtitleTranslationTitle}
          </div>
          <div
            className="grid grid-cols-4 gap-1 rounded-xl border p-0.5"
            style={segmentedTrackStyle}
          >
            {(
              [
                { id: 'googleDict' as const, label: 'Google Dict' },
                { id: 'google' as const, label: 'Google' },
                { id: 'mymemory' as const, label: 'MyMemory' },
                { id: 'deepl' as const, label: 'DeepL' }
              ] as const
            ).map((p) => {
              const active = settings.translationProvider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void onUpdateSettings({ translationProvider: p.id })}
                  style={active ? accentBtnStyle : mutedTextStyle}
                  className="ytai-marquee-btn flex h-7 min-w-0 items-center justify-center rounded-lg px-1.5 text-[0.625rem] font-semibold transition cursor-pointer hover:opacity-90"
                >
                  <MarqueeText>{p.label}</MarqueeText>
                </button>
              );
            })}
          </div>

          {settings.translationProvider === 'mymemory' && (
            <input
              type="email"
              aria-label={t.myMemoryEmailLabel}
              value={myMemoryEmailState.draft}
              onChange={(event) => myMemoryEmailState.setDraft(event.target.value)}
              onBlur={() => void myMemoryEmailState.flush()}
              placeholder={t.myMemoryEmailPlaceholder}
              className="ytai-input w-full rounded-xl border px-3 py-1.5 text-xs transition"
            />
          )}

          {settings.translationProvider === 'deepl' && (
            <div className="relative">
              <input
                type={showDeepLKey ? 'text' : 'password'}
                aria-label={t.deeplKeyPlaceholder}
                value={deepLKeyState.draft}
                onChange={(event) => deepLKeyState.setDraft(event.target.value)}
                onBlur={() => void deepLKeyState.flush()}
                placeholder={t.deeplKeyPlaceholder}
                className="ytai-input w-full rounded-xl border px-3 py-1.5 pr-9 text-xs transition"
              />
              <button
                type="button"
                aria-label={showDeepLKey ? t.hideKey : t.showKey}
                onClick={() => setShowDeepLKey((value) => !value)}
                className="ytai-ghost-btn absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded cursor-pointer"
                title={showDeepLKey ? t.hideKey : t.showKey}
              >
                {showDeepLKey ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Active Listening & Auto-Pause Timer */}
      <section className="space-y-2.5 rounded-2xl border p-3.5" style={sectionCardStyle}>
        <div>
          <div className="mb-1.5 text-[0.6875rem] font-medium" style={mutedTextStyle}>
            {t.activeListeningTitle}
          </div>
          <div
            className="grid grid-cols-3 gap-1 rounded-xl border p-1"
            style={segmentedTrackStyle}
          >
            {[
              { id: 'off' as const, label: t.modeNormal, icon: Eye },
              { id: 'blur' as const, label: t.modeBlur, icon: EyeOff },
              { id: 'hidden' as const, label: t.modeStealth, icon: Ghost }
            ].map((mode) => {
              const active = settings.activeListeningMode === mode.id;
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void onUpdateSettings({ activeListeningMode: mode.id })}
                  style={active ? activePillStyle : mutedTextStyle}
                  className={`flex h-7 items-center justify-center gap-1.5 rounded-lg text-[0.6875rem] transition cursor-pointer ${
                    active ? 'font-semibold shadow-sm' : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            className="mb-1.5 flex items-center justify-between text-[0.6875rem]"
            style={mutedTextStyle}
          >
            <span>{t.pauseTimerTitle}</span>
            <span className="font-mono font-semibold" style={primaryTextStyle}>
              {!settings.autoPauseAfterCue
                ? t.offLabel
                : settings.pauseTimerSeconds > 0
                  ? `${settings.pauseTimerSeconds}${t.secShort}`
                  : t.pauseManualLabel}
            </span>
          </div>
          <div
            className="grid grid-cols-5 gap-1 rounded-xl border p-1"
            style={segmentedTrackStyle}
          >
            {[
              { id: 'off', label: t.offLabel, autoPause: false, val: 0 },
              { id: 'manual', label: t.pauseManualLabel, autoPause: true, val: 0 },
              { id: '1.5', label: `1.5${t.secShort}`, autoPause: true, val: 1.5 },
              { id: '3', label: `3${t.secShort}`, autoPause: true, val: 3 },
              { id: '5', label: `5${t.secShort}`, autoPause: true, val: 5 }
            ].map((opt) => {
              const active = opt.autoPause
                ? Boolean(settings.autoPauseAfterCue) &&
                  Math.abs((settings.pauseTimerSeconds ?? 0) - opt.val) < 0.05
                : !settings.autoPauseAfterCue;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    void onUpdateSettings({
                      autoPauseAfterCue: opt.autoPause,
                      ...(opt.autoPause ? { pauseTimerSeconds: opt.val } : {})
                    })
                  }
                  style={active ? activePillStyle : mutedTextStyle}
                  className={`flex h-7 items-center justify-center rounded-lg text-[0.6875rem] transition cursor-pointer ${
                    active ? 'font-semibold shadow-sm' : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Playback Speed */}
      <section className="space-y-2.5 rounded-2xl border p-3.5" style={sectionCardStyle}>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={speedSliderId}
            className="text-[0.6875rem] font-semibold uppercase tracking-wider"
            style={mutedTextStyle}
          >
            {t.playbackSpeed}
          </label>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--ytai-accent)' }}>
              {formatPlaybackRate(currentPlaybackRate)}
            </span>
            <button
              type="button"
              title={t.speedReset}
              aria-label={t.speedReset}
              onClick={() => void onUpdateSettings({ playbackRate: 1.0 })}
              className="ytai-ghost-btn flex h-7 items-center gap-1 rounded-lg px-2 text-[0.625rem] transition cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t.resetBtn}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            title={t.speedStepDown}
            aria-label={t.speedStepDown}
            disabled={currentPlaybackRate <= MIN_PLAYBACK_RATE}
            onClick={() =>
              void onUpdateSettings({
                playbackRate: stepPlaybackRate(currentPlaybackRate, -1)
              })
            }
            style={{ borderColor: 'var(--ytai-border)' }}
            className="ytai-control-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-35 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            id={speedSliderId}
            type="range"
            min={MIN_PLAYBACK_RATE}
            max={MAX_PLAYBACK_RATE}
            step={PLAYBACK_RATE_STEP}
            value={currentPlaybackRate}
            onChange={(e) =>
              void onUpdateSettings({
                playbackRate: quantizePlaybackRate(Number.parseFloat(e.target.value))
              })
            }
            className="ytai-range min-w-0 flex-1 cursor-pointer"
          />
          <button
            type="button"
            title={t.speedStepUp}
            aria-label={t.speedStepUp}
            disabled={currentPlaybackRate >= MAX_PLAYBACK_RATE}
            onClick={() =>
              void onUpdateSettings({
                playbackRate: stepPlaybackRate(currentPlaybackRate, 1)
              })
            }
            style={{ borderColor: 'var(--ytai-border)' }}
            className="ytai-control-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-35 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          className="grid grid-cols-6 gap-1 rounded-xl border p-1"
          style={segmentedTrackStyle}
        >
          {speedPresets.map((preset) => {
            const active = Math.abs(currentPlaybackRate - preset) < 0.001;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => void onUpdateSettings({ playbackRate: preset })}
                style={active ? activePillStyle : mutedTextStyle}
                className={`h-7 rounded-lg font-mono text-[0.625rem] transition cursor-pointer ${
                  active ? 'font-bold shadow-sm' : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                }`}
              >
                {preset.toFixed(2)}
              </button>
            );
          })}
        </div>

        {/* Collapsible Advanced Playback (Adaptive Pause + Cue Slowdown) */}
        <div
          className="border-t pt-2"
          style={{ borderColor: 'var(--ytai-border)' }}
        >
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="flex h-7 w-full items-center justify-between gap-2 rounded-lg px-1 text-left transition hover:bg-[rgba(var(--ytai-accent-rgb),0.08)] cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <span className="text-[0.6875rem] font-semibold" style={primaryTextStyle}>
                {t.advancedPlaybackTitle}
              </span>
              {advancedActiveCount > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 font-mono text-[0.625rem] font-bold leading-none"
                  style={activePillStyle}
                >
                  {advancedActiveCount}
                </span>
              )}
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                advancedOpen ? 'rotate-180' : ''
              }`}
              style={mutedTextStyle}
            />
          </button>

          {advancedOpen && (
            <div className="mt-2 divide-y" style={{ borderColor: 'var(--ytai-border)' }}>
              {/* Adaptive Pause Timer */}
              <div className="space-y-2 py-2 first:pt-1" style={{ borderColor: 'var(--ytai-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[0.6875rem] font-medium" style={primaryTextStyle}>
                      {t.adaptivePause}
                    </div>
                    <p className="text-[0.625rem] leading-tight" style={mutedTextStyle}>
                      {t.adaptivePauseDesc}
                    </p>
                  </div>
                  <ToggleSwitch
                    ariaLabel={t.adaptivePause}
                    checked={Boolean(settings.adaptivePauseEnabled)}
                    onChange={(checked) => void onUpdateSettings({ adaptivePauseEnabled: checked })}
                  />
                </div>

                {settings.adaptivePauseEnabled && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[0.6875rem]">
                      <label htmlFor={adaptiveSliderId} style={mutedTextStyle}>
                        {t.adaptivePauseMultiplier}
                      </label>
                      <span className="font-mono font-semibold" style={{ color: 'var(--ytai-accent)' }}>
                        {currentAdaptiveMultiplier.toFixed(1)}×
                      </span>
                    </div>
                    <input
                      id={adaptiveSliderId}
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={currentAdaptiveMultiplier}
                      onChange={(e) =>
                        void onUpdateSettings({
                          adaptivePauseMultiplier:
                            Math.round(Number.parseFloat(e.target.value) * 10) / 10
                        })
                      }
                      className="ytai-range w-full cursor-pointer"
                    />
                    <div
                      className="flex items-center justify-between font-mono text-[0.625rem]"
                      style={mutedTextStyle}
                    >
                      <span>
                        {t.minShort} {adaptiveMinSec}
                        {t.secShort}
                      </span>
                      <span>
                        {t.maxShort} {adaptiveMaxSec}
                        {t.secShort}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Cue Slowdown */}
              <div className="space-y-2 pt-2.5" style={{ borderColor: 'var(--ytai-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[0.6875rem] font-medium" style={primaryTextStyle}>
                      {t.cueSlowdown}
                    </div>
                    <p className="text-[0.625rem] leading-tight" style={mutedTextStyle}>
                      {t.cueSlowdownDesc}
                    </p>
                  </div>
                  <ToggleSwitch
                    ariaLabel={t.cueSlowdown}
                    checked={Boolean(settings.cueSlowdownEnabled)}
                    onChange={(checked) => void onUpdateSettings({ cueSlowdownEnabled: checked })}
                  />
                </div>

                {settings.cueSlowdownEnabled && (
                  <div className="space-y-2 pt-1">
                    {/* Base speed */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[0.6875rem]">
                        <label htmlFor={baseSpeedSliderId} style={mutedTextStyle}>
                          {t.basePlaybackRate}
                        </label>
                        <span className="font-mono font-semibold" style={primaryTextStyle}>
                          {formatPlaybackRate(currentBaseRate)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`${t.basePlaybackRate} -0.05×`}
                          disabled={currentBaseRate <= MIN_PLAYBACK_RATE}
                          onClick={() =>
                            void onUpdateSettings({
                              basePlaybackRate: stepPlaybackRate(currentBaseRate, -1)
                            })
                          }
                          style={{ borderColor: 'var(--ytai-border)' }}
                          className="ytai-control-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          id={baseSpeedSliderId}
                          type="range"
                          min={MIN_PLAYBACK_RATE}
                          max={MAX_PLAYBACK_RATE}
                          step={PLAYBACK_RATE_STEP}
                          value={currentBaseRate}
                          onChange={(e) =>
                            void onUpdateSettings({
                              basePlaybackRate: quantizePlaybackRate(Number.parseFloat(e.target.value))
                            })
                          }
                          className="ytai-range min-w-0 flex-1 cursor-pointer"
                        />
                        <button
                          type="button"
                          aria-label={`${t.basePlaybackRate} +0.05×`}
                          disabled={currentBaseRate >= MAX_PLAYBACK_RATE}
                          onClick={() =>
                            void onUpdateSettings({
                              basePlaybackRate: stepPlaybackRate(currentBaseRate, 1)
                            })
                          }
                          style={{ borderColor: 'var(--ytai-border)' }}
                          className="ytai-control-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Cue speed */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[0.6875rem]">
                        <label htmlFor={cueSpeedSliderId} style={mutedTextStyle}>
                          {t.cuePlaybackRate}
                        </label>
                        <span
                          className="font-mono font-semibold"
                          style={{ color: 'var(--ytai-accent)' }}
                        >
                          {formatPlaybackRate(currentCueRate)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`${t.cuePlaybackRate} -0.05×`}
                          disabled={currentCueRate <= MIN_PLAYBACK_RATE}
                          onClick={() =>
                            void onUpdateSettings({
                              cuePlaybackRate: stepPlaybackRate(currentCueRate, -1)
                            })
                          }
                          style={{ borderColor: 'var(--ytai-border)' }}
                          className="ytai-control-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          id={cueSpeedSliderId}
                          type="range"
                          min={MIN_PLAYBACK_RATE}
                          max={MAX_PLAYBACK_RATE}
                          step={PLAYBACK_RATE_STEP}
                          value={currentCueRate}
                          onChange={(e) =>
                            void onUpdateSettings({
                              cuePlaybackRate: quantizePlaybackRate(Number.parseFloat(e.target.value))
                            })
                          }
                          className="ytai-range min-w-0 flex-1 cursor-pointer"
                        />
                        <button
                          type="button"
                          aria-label={`${t.cuePlaybackRate} +0.05×`}
                          disabled={currentCueRate >= MAX_PLAYBACK_RATE}
                          onClick={() =>
                            void onUpdateSettings({
                              cuePlaybackRate: stepPlaybackRate(currentCueRate, 1)
                            })
                          }
                          style={{ borderColor: 'var(--ytai-border)' }}
                          className="ytai-control-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Player Interface Mode */}
      <section className="space-y-2 rounded-2xl border p-3.5" style={sectionCardStyle}>
        <div>
          <div className="text-[0.6875rem] font-semibold uppercase tracking-wider" style={mutedTextStyle}>
            {t.playerUiModeTitle}
          </div>
          <p className="mt-0.5 text-[0.625rem] leading-tight" style={mutedTextStyle}>
            {t.playerUiModeDesc}
          </p>
        </div>
        <div
          className="grid grid-cols-3 gap-1 rounded-xl border p-1"
          style={segmentedTrackStyle}
        >
          {(
            [
              { id: 'auto' as PlayerUiMode, label: t.playerUiModeAuto },
              { id: 'integrated' as PlayerUiMode, label: t.playerUiModeIntegrated },
              { id: 'overlay' as PlayerUiMode, label: t.playerUiModeOverlay }
            ] as const
          ).map((mode) => {
            const active = (settings.playerUiMode ?? 'auto') === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => void onUpdateSettings({ playerUiMode: mode.id })}
                style={active ? activePillStyle : mutedTextStyle}
                className={`ytai-marquee-btn flex h-7 min-w-0 items-center justify-center rounded-lg px-1.5 text-[0.625rem] transition cursor-pointer ${
                  active ? 'font-semibold shadow-sm' : 'hover:bg-[rgba(var(--ytai-accent-rgb),0.14)]'
                }`}
              >
                <MarqueeText>{mode.label}</MarqueeText>
              </button>
            );
          })}
        </div>
      </section>

      {/* Player Behavior Switches (flat single-container list with dividers) */}
      <section className="rounded-2xl border px-3.5 py-2.5" style={sectionCardStyle}>
        <div
          className="mb-1 text-[0.6875rem] font-semibold uppercase tracking-wider"
          style={mutedTextStyle}
        >
          {t.behaviorTogglesTitle}
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--ytai-border)' }}>
          <div
            className="flex items-center justify-between gap-2 py-2 first:pt-1"
            style={{ borderColor: 'var(--ytai-border)' }}
          >
            <span className="text-[0.6875rem]" style={primaryTextStyle}>
              {t.toggleOverlay}
            </span>
            <ToggleSwitch
              ariaLabel={t.toggleOverlay}
              checked={Boolean(settings.enabled)}
              onChange={(checked) => void onUpdateSettings({ enabled: checked })}
            />
          </div>

          <div
            className="flex items-center justify-between gap-2 py-2"
            style={{ borderColor: 'var(--ytai-border)' }}
          >
            <span className="text-[0.6875rem]" style={primaryTextStyle}>
              {t.toggleDual}
            </span>
            <ToggleSwitch
              ariaLabel={t.toggleDual}
              checked={dualSubtitlesEnabled}
              onChange={(checked) =>
                void onUpdateSettings({ subtitleTrackMode: checked ? 'dual' : 'original' })
              }
            />
          </div>

          {(
            [
              { key: 'highlightSavedWords' as const, label: t.toggleHighlightSavedWords },
              { key: 'autoHideControls' as const, label: t.toggleAutoHide },
              { key: 'pauseOnAltHold' as const, label: t.toggleAltHold },
              { key: 'autoPauseOnWordClick' as const, label: t.togglePauseOnWord }
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-2 py-2 last:pb-0"
              style={{ borderColor: 'var(--ytai-border)' }}
            >
              <span className="text-[0.6875rem]" style={primaryTextStyle}>
                {item.label}
              </span>
              <ToggleSwitch
                ariaLabel={item.label}
                checked={Boolean(settings[item.key])}
                onChange={(checked) => void onUpdateSettings({ [item.key]: checked })}
              />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
