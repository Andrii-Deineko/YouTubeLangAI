import {
  getChromeStorageGlobal,
  type ChromeStorageChangeLike
} from './chromeGlobal';
import { getDB } from './db';

export const STORAGE_SYNC_CHANNEL_NAME = 'langai_storage_sync';
export const VOCAB_VERSION_KEY = 'langai_vocab_version';

export type StorageSyncBroadcastMessage =
  | {
      type: 'KEY_CHANGED';
      key: string;
      newValue: unknown;
      updatedAt: number;
      senderId?: string;
    }
  | {
      type: 'VOCABULARY_CHANGED';
      updatedAt: number;
      senderId?: string;
    };

export interface KeyValueStorageAdapter {
  readonly mode: 'chrome' | 'web';
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  subscribeKey(key: string, listener: (newValue: unknown) => void): () => void;
  notifyVocabularyChanged(): Promise<void>;
  subscribeVocabularyChanged(listener: () => void): () => void;
}

export function isChromeStorageAvailable(): boolean {
  const chromeApi = getChromeStorageGlobal();
  return Boolean(chromeApi?.storage?.local) && Boolean(chromeApi?.runtime?.id);
}

function isIndexedDBAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function createInstanceSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `kv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// Chrome Extension Adapter (chrome.storage.local + chrome.storage.onChanged)
// ---------------------------------------------------------------------------

const chromeKvAdapter: KeyValueStorageAdapter = {
  mode: 'chrome',

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const local = getChromeStorageGlobal()?.storage?.local;
    if (!local) return undefined;
    const result = await local.get(key);
    return result[key] as T | undefined;
  },

  async set(key: string, value: unknown): Promise<void> {
    const local = getChromeStorageGlobal()?.storage?.local;
    if (!local) return;
    await local.set({ [key]: value });
  },

  async remove(key: string): Promise<void> {
    const local = getChromeStorageGlobal()?.storage?.local;
    if (!local) return;
    await local.remove(key);
  },

  subscribeKey(key: string, listener: (newValue: unknown) => void): () => void {
    try {
      const chromeApi = getChromeStorageGlobal();
      if (!chromeApi?.storage?.onChanged || !chromeApi.runtime?.id) {
        return () => {};
      }
      const chromeListener = (
        changes: Record<string, ChromeStorageChangeLike>,
        areaName: string
      ): void => {
        if (areaName !== 'local') return;
        const change = changes[key];
        if (!change) return;
        listener(change.newValue);
      };
      chromeApi.storage.onChanged.addListener(chromeListener);
      return () => {
        try {
          const currentApi = getChromeStorageGlobal();
          if (currentApi?.storage?.onChanged && currentApi.runtime?.id) {
            currentApi.storage.onChanged.removeListener(chromeListener);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      return () => {};
    }
  },

  async notifyVocabularyChanged(): Promise<void> {
    const local = getChromeStorageGlobal()?.storage?.local;
    if (!local) return;
    await local.set({ [VOCAB_VERSION_KEY]: Date.now() });
  },

  subscribeVocabularyChanged(listener: () => void): () => void {
    try {
      const chromeApi = getChromeStorageGlobal();
      if (!chromeApi?.storage?.onChanged || !chromeApi.runtime?.id) {
        return () => {};
      }
      const chromeListener = (
        changes: Record<string, ChromeStorageChangeLike>,
        areaName: string
      ): void => {
        if (areaName !== 'local') return;
        if (!(VOCAB_VERSION_KEY in changes)) return;
        listener();
      };
      chromeApi.storage.onChanged.addListener(chromeListener);
      return () => {
        try {
          const currentApi = getChromeStorageGlobal();
          if (currentApi?.storage?.onChanged && currentApi.runtime?.id) {
            currentApi.storage.onChanged.removeListener(chromeListener);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      return () => {};
    }
  }
};

// ---------------------------------------------------------------------------
// Web / PWA Adapter (IndexedDB `kv_meta` + BroadcastChannel('langai_storage_sync'))
// ---------------------------------------------------------------------------

const webSenderId = createInstanceSenderId();
const inMemoryKvFallback = new Map<string, unknown>();
const webKeyListeners = new Map<string, Set<(newValue: unknown) => void>>();
const webExternalVocabListeners = new Set<() => void>();
let activeBroadcastChannel: BroadcastChannel | null = null;

function countActiveWebSubscribers(): number {
  let count = webExternalVocabListeners.size;
  for (const set of webKeyListeners.values()) {
    count += set.size;
  }
  return count;
}

function notifyLocalKeyListeners(key: string, newValue: unknown): void {
  const listeners = webKeyListeners.get(key);
  if (!listeners) return;
  for (const fn of Array.from(listeners)) {
    try {
      fn(newValue);
    } catch {
      // ignore listener errors
    }
  }
}

function notifyExternalVocabListeners(): void {
  for (const fn of Array.from(webExternalVocabListeners)) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function handleBroadcastMessage(rawData: unknown): void {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return;
  }
  const msg = rawData as Partial<StorageSyncBroadcastMessage>;
  if (typeof msg.senderId === 'string' && msg.senderId === webSenderId) {
    return;
  }

  if (msg.type === 'KEY_CHANGED' && typeof msg.key === 'string') {
    inMemoryKvFallback.set(msg.key, msg.newValue);
    notifyLocalKeyListeners(msg.key, msg.newValue);
  } else if (msg.type === 'VOCABULARY_CHANGED') {
    notifyExternalVocabListeners();
  }
}

function ensureBroadcastReceiver(): void {
  if (activeBroadcastChannel || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(STORAGE_SYNC_CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      handleBroadcastMessage(event.data);
    };
    (channel as unknown as { unref?: () => void }).unref?.();
    activeBroadcastChannel = channel;
  } catch {
    activeBroadcastChannel = null;
  }
}

function releaseBroadcastReceiverIfIdle(): void {
  if (countActiveWebSubscribers() > 0 || !activeBroadcastChannel) {
    return;
  }
  try {
    activeBroadcastChannel.close();
  } catch {
    // ignore
  }
  activeBroadcastChannel = null;
}

function postStorageBroadcast(message: StorageSyncBroadcastMessage): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    if (activeBroadcastChannel) {
      activeBroadcastChannel.postMessage(message);
      return;
    }
    const transient = new BroadcastChannel(STORAGE_SYNC_CHANNEL_NAME);
    transient.postMessage(message);
    transient.close();
  } catch {
    // ignore BroadcastChannel errors in restricted environments
  }
}

const webKvAdapter: KeyValueStorageAdapter = {
  mode: 'web',

  async get<T = unknown>(key: string): Promise<T | undefined> {
    if (isIndexedDBAvailable()) {
      try {
        const db = await getDB();
        const entry = await db.get('kv_meta', key);
        if (entry !== undefined) {
          inMemoryKvFallback.set(key, entry.value);
          return entry.value as T;
        }
        return undefined;
      } catch {
        return inMemoryKvFallback.get(key) as T | undefined;
      }
    }
    return inMemoryKvFallback.get(key) as T | undefined;
  },

  async set(key: string, value: unknown): Promise<void> {
    const now = Date.now();
    inMemoryKvFallback.set(key, value);
    if (isIndexedDBAvailable()) {
      const db = await getDB();
      await db.put('kv_meta', {
        key,
        value,
        updatedAt: now
      });
    }
    notifyLocalKeyListeners(key, value);
    postStorageBroadcast({
      type: 'KEY_CHANGED',
      key,
      newValue: value,
      updatedAt: now,
      senderId: webSenderId
    });
  },

  async remove(key: string): Promise<void> {
    const now = Date.now();
    inMemoryKvFallback.delete(key);
    if (isIndexedDBAvailable()) {
      const db = await getDB();
      await db.delete('kv_meta', key);
    }
    notifyLocalKeyListeners(key, undefined);
    postStorageBroadcast({
      type: 'KEY_CHANGED',
      key,
      newValue: undefined,
      updatedAt: now,
      senderId: webSenderId
    });
  },

  subscribeKey(key: string, listener: (newValue: unknown) => void): () => void {
    let listeners = webKeyListeners.get(key);
    if (!listeners) {
      listeners = new Set();
      webKeyListeners.set(key, listeners);
    }
    listeners.add(listener);
    ensureBroadcastReceiver();

    return () => {
      const set = webKeyListeners.get(key);
      if (set) {
        set.delete(listener);
        if (set.size === 0) {
          webKeyListeners.delete(key);
        }
      }
      releaseBroadcastReceiverIfIdle();
    };
  },

  async notifyVocabularyChanged(): Promise<void> {
    const now = Date.now();
    inMemoryKvFallback.set(VOCAB_VERSION_KEY, now);
    if (isIndexedDBAvailable()) {
      try {
        const db = await getDB();
        await db.put('kv_meta', {
          key: VOCAB_VERSION_KEY,
          value: now,
          updatedAt: now
        });
      } catch {
        // ignore transient IndexedDB write failure during broadcast
      }
    }
    postStorageBroadcast({
      type: 'VOCABULARY_CHANGED',
      updatedAt: now,
      senderId: webSenderId
    });
  },

  subscribeVocabularyChanged(listener: () => void): () => void {
    webExternalVocabListeners.add(listener);
    ensureBroadcastReceiver();

    return () => {
      webExternalVocabListeners.delete(listener);
      releaseBroadcastReceiverIfIdle();
    };
  }
};

export function getKeyValueStorageAdapter(): KeyValueStorageAdapter {
  return isChromeStorageAvailable() ? chromeKvAdapter : webKvAdapter;
}

export function clearWebKvMemoryFallbackForTesting(): void {
  inMemoryKvFallback.clear();
}

export function resetKeyValueStorageAdapterForTesting(): void {
  inMemoryKvFallback.clear();
  webKeyListeners.clear();
  webExternalVocabListeners.clear();
  if (activeBroadcastChannel) {
    try {
      activeBroadcastChannel.close();
    } catch {
      // ignore
    }
    activeBroadcastChannel = null;
  }
}
