export interface ChromeStorageChangeLike {
  oldValue?: unknown;
  newValue?: unknown;
}

export type ChromeStorageChangedListener = (
  changes: Record<string, ChromeStorageChangeLike>,
  areaName: string
) => void;

export interface ChromeStorageLocalLike {
  get: (
    keys?: string | string[] | Record<string, unknown> | null
  ) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (keys: string | string[]) => Promise<void>;
}

export interface ChromeStorageGlobalLike {
  runtime?: {
    id?: string;
  };
  storage?: {
    local?: ChromeStorageLocalLike;
    onChanged?: {
      addListener: (callback: ChromeStorageChangedListener) => void;
      removeListener: (callback: ChromeStorageChangedListener) => void;
    };
  };
}

export function getChromeStorageGlobal(): ChromeStorageGlobalLike | undefined {
  try {
    return (globalThis as { chrome?: ChromeStorageGlobalLike }).chrome;
  } catch {
    return undefined;
  }
}
