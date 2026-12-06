import {
  PAGE_META_REQUEST_TYPE,
  PAGE_META_RESPONSE_TYPE,
  POST_MESSAGE_SOURCE_ISOLATED,
  type PageMetaRequestMessage,
  type PageMetaResponseMessage,
  type TopFramePageMeta
} from '@langai/contracts';

const GENERIC_IFRAME_TITLE_RE = /^(?:player|embed|video|iframe|watch|stream|cdn|loading\.{0,3})$/i;
const TITLE_SUFFIX_NOISE_RE = /\s*[-|–—]\s*(?:watch\s*online|смотреть\s*онлайн|онлайн\s*в\s*хорошем\s*качестве).*$/i;

export function isGenericIframeTitle(title: string | undefined | null): boolean {
  const clean = (title ?? '').trim();
  if (!clean) return true;
  return GENERIC_IFRAME_TITLE_RE.test(clean);
}

export function extractCleanTopPageMeta(doc: Document, win: Window): TopFramePageMeta {
  const ogTitle = doc
    .querySelector<HTMLMetaElement>('meta[property="og:title"], meta[name="og:title"]')
    ?.content?.trim();
  const h1Title = doc.querySelector<HTMLElement>('h1')?.textContent?.trim();
  const rawDocTitle = (doc.title ?? '').trim();

  const candidate = ogTitle || h1Title || rawDocTitle;
  const cleanTitle = candidate.replace(TITLE_SUFFIX_NOISE_RE, '').trim() || rawDocTitle || 'Video';

  return {
    title: cleanTitle,
    url: win.location?.href ?? ''
  };
}

export function isTopFrame(win: Window): boolean {
  try {
    return win === win.top;
  } catch {
    return false;
  }
}

/**
 * Installs a `window.postMessage` responder in the top frame that replies to
 * `LANGAI_GET_PAGE_META` requests from embedded player iframes.
 */
export function installTopFrameMetaResponder(doc: Document, win: Window): () => void {
  if (!isTopFrame(win)) {
    return () => {};
  }

  const handleMessage = (event: MessageEvent): void => {
    if (!event.data || typeof event.data !== 'object') return;
    const msg = event.data as Partial<PageMetaRequestMessage>;
    if (msg.type !== PAGE_META_REQUEST_TYPE || typeof msg.requestId !== 'string') return;
    if (!event.source || typeof (event.source as Window).postMessage !== 'function') return;

    const response: PageMetaResponseMessage = {
      source: POST_MESSAGE_SOURCE_ISOLATED,
      type: PAGE_META_RESPONSE_TYPE,
      requestId: msg.requestId,
      payload: extractCleanTopPageMeta(doc, win)
    };

    try {
      const targetOrigin =
        event.origin && event.origin !== 'null' ? event.origin : '*';
      (event.source as Window).postMessage(response, targetOrigin);
    } catch {
      try {
        (event.source as Window).postMessage(response, '*');
      } catch {
        // Ignore cross-origin postMessage error
      }
    }
  };

  win.addEventListener('message', handleMessage);
  return () => {
    win.removeEventListener('message', handleMessage);
  };
}

/**
 * Requests clean movie/episode title and canonical page URL from `window.top`
 * when running inside a cross-origin player `<iframe>`.
 */
export function requestTopFramePageMeta(
  win: Window,
  options: { timeoutMs?: number; onUpdate?: (meta: TopFramePageMeta) => void } = {}
): { promise: Promise<TopFramePageMeta | null>; cancel: () => void } {
  if (isTopFrame(win)) {
    return {
      promise: Promise.resolve(null),
      cancel: () => {}
    };
  }

  const requestId = `langai-meta-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const timeoutMs = options.timeoutMs ?? 600;

  let cancelled = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let retryTimerId: ReturnType<typeof setTimeout> | null = null;
  let resolved = false;
  let listener: ((event: MessageEvent) => void) | null = null;

  const cleanup = (): void => {
    cancelled = true;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (retryTimerId !== null) {
      clearTimeout(retryTimerId);
      retryTimerId = null;
    }
    if (listener) {
      win.removeEventListener('message', listener);
      listener = null;
    }
  };

  const postRequest = (): void => {
    const req: PageMetaRequestMessage = {
      source: POST_MESSAGE_SOURCE_ISOLATED,
      type: PAGE_META_REQUEST_TYPE,
      requestId
    };
    try {
      win.top?.postMessage(req, '*');
    } catch {
      // Ignore postMessage failure
    }
    try {
      if (win.parent && win.parent !== win.top) {
        win.parent.postMessage(req, '*');
      }
    } catch {
      // Ignore parent postMessage failure
    }
  };

  const promise = new Promise<TopFramePageMeta | null>((resolve) => {
    listener = (event: MessageEvent): void => {
      if (cancelled || !event.data || typeof event.data !== 'object') return;
      const msg = event.data as Partial<PageMetaResponseMessage>;
      if (msg.type !== PAGE_META_RESPONSE_TYPE || msg.requestId !== requestId) return;
      if (!msg.payload || typeof msg.payload.title !== 'string') return;

      const meta: TopFramePageMeta = {
        title: msg.payload.title,
        url: typeof msg.payload.url === 'string' ? msg.payload.url : ''
      };
      options.onUpdate?.(meta);
      if (!resolved) {
        resolved = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        resolve(meta);
      }
    };

    win.addEventListener('message', listener);
    postRequest();
    // Retry once in case top-frame script finished initializing slightly after iframe
    retryTimerId = setTimeout(() => {
      if (!cancelled && !resolved) {
        postRequest();
      }
    }, 800);

    timerId = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve(null);
      }
    }, timeoutMs);
  });

  return { promise, cancel: cleanup };
}
