export { ApiError } from './http';
export { AuthClient } from './authClient';
export type { AuthClientOptions } from './authClient';
export { mergeVocabularyCards, mergeWordEntry } from './cardMerge';
export { SyncEngine } from './syncEngine';
export type { SyncEngineOptions, SyncStorageAdapter } from './syncEngine';
export { WatchSessionTracker } from './watchSessionTracker';
export type { WatchSessionInput, WatchSessionTrackerOptions } from './watchSessionTracker';
export { LexiconApiClient } from './lexiconClient';
export type {
  LexiconApiClientOptions,
  ProAiExamplesRequest,
  ProAiExamplesResponse
} from './lexiconClient';
