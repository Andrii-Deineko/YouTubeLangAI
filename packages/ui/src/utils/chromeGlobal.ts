export interface ChromeTabLike {
  id?: number;
  url?: string;
  pendingUrl?: string;
}

export interface ChromeUiGlobalLike {
  runtime?: {
    id?: string;
    lastError?: {
      message?: string;
    };
    sendMessage?: <TRes = unknown>(
      message: unknown,
      responseCallback: (response: TRes | undefined) => void
    ) => void;
  };
  storage?: {
    local?: {
      get: (keys?: string | string[] | null) => Promise<Record<string, unknown>>;
      remove: (keys: string | string[]) => Promise<void>;
    };
    onChanged?: {
      addListener?: (
        callback: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void
      ) => void;
      removeListener?: (
        callback: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void
      ) => void;
    };
  };
  tabs?: {
    create?: (createProperties: { url?: string }) => Promise<unknown>;
    query?: (
      queryInfo: {
        active?: boolean;
        currentWindow?: boolean;
        lastFocusedWindow?: boolean;
        windowType?: 'normal' | 'popup' | 'panel' | 'app' | 'devtools';
      },
      callback: (tabs: ChromeTabLike[]) => void | Promise<void>
    ) => void;
  };
  windows?: {
    create?: (createData: {
      url?: string;
      type?: 'normal' | 'popup' | 'panel';
      width?: number;
      height?: number;
    }) => Promise<unknown>;
  };
  permissions?: {
    contains?: (permissions: { origins?: string[]; permissions?: string[] }) => Promise<boolean>;
    request?: (permissions: { origins?: string[]; permissions?: string[] }) => Promise<boolean>;
  };
}

export function getChromeUiGlobal(): ChromeUiGlobalLike | undefined {
  try {
    return (globalThis as { chrome?: ChromeUiGlobalLike }).chrome;
  } catch {
    return undefined;
  }
}
