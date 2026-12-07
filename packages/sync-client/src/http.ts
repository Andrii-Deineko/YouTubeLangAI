export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly body?: unknown;

  constructor(message: string, status: number, code?: string, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function normalizeServerUrl(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, '');
}

export function resolveFetch(fetchFn?: typeof fetch): typeof fetch {
  if (fetchFn) {
    return fetchFn;
  }
  return (...args: Parameters<typeof fetch>) => globalThis.fetch(...args);
}

export async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function extractErrorDetails(body: unknown, fallback: string): {
  message: string;
  code?: string;
} {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    const rawMessage = record.message ?? record.error;
    const message = typeof rawMessage === 'string' && rawMessage.trim() ? rawMessage : fallback;
    const code = typeof record.code === 'string' ? record.code : undefined;
    return { message, code };
  }
  if (typeof body === 'string' && body.trim()) {
    return { message: body };
  }
  return { message: fallback };
}

export async function assertOkJson<T>(response: Response, fallbackMessage: string): Promise<T> {
  const body = await readJsonSafe(response);
  if (!response.ok) {
    const { message, code } = extractErrorDetails(
      body,
      `${fallbackMessage} (HTTP ${response.status})`
    );
    throw new ApiError(message, response.status, code, body);
  }
  return body as T;
}
