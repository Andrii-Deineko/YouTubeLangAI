import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseDebouncedSettingDraftResult {
  draft: string;
  setDraft: (next: string) => void;
  flush: () => Promise<string>;
}

/**
 * Keeps a responsive local input draft, auto-saves after `delayMs` of inactivity,
 * and flushes any unsaved changes immediately on blur or component unmount.
 */
export function useDebouncedSettingDraft(
  externalValue: string,
  onCommit: (cleanValue: string) => Promise<void> | void,
  options?: {
    delayMs?: number;
    normalize?: (raw: string) => string;
  }
): UseDebouncedSettingDraftResult {
  const delayMs = options?.delayMs ?? 400;
  const normalize = options?.normalize ?? ((raw: string) => raw.trim());

  const [draft, setDraftState] = useState(externalValue);
  const draftRef = useRef(externalValue);
  const externalRef = useRef(externalValue);
  const onCommitRef = useRef(onCommit);
  const normalizeRef = useRef(normalize);
  const timerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  onCommitRef.current = onCommit;
  normalizeRef.current = normalize;

  useEffect(() => {
    externalRef.current = externalValue;
    if (!dirtyRef.current) {
      draftRef.current = externalValue;
      setDraftState(externalValue);
    }
  }, [externalValue]);

  const flush = useCallback(async (): Promise<string> => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const normalized = normalizeRef.current(draftRef.current);
    const wasDirty = dirtyRef.current;
    dirtyRef.current = false;
    if (wasDirty && normalized !== normalizeRef.current(externalRef.current)) {
      await onCommitRef.current(normalized);
    }
    return normalized;
  }, []);

  const setDraft = useCallback(
    (next: string): void => {
      draftRef.current = next;
      dirtyRef.current = true;
      setDraftState(next);

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void flush();
      }, delayMs);
    },
    [delayMs, flush]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        const normalized = normalizeRef.current(draftRef.current);
        if (normalized !== normalizeRef.current(externalRef.current)) {
          void onCommitRef.current(normalized);
        }
      }
    };
  }, []);

  return { draft, setDraft, flush };
}
