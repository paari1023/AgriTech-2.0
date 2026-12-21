export type ApiErrorBody = {
  error?: string;
  code?: string;
  [key: string]: unknown;
};

const DEFAULT_TIMEOUT_MS = 15_000;

const DEFAULT_MESSAGES: Record<number, string> = {
  400: 'Please check the information you entered.',
  401: 'Your session has expired. Please log in again.',
  403: 'You do not have permission to do that.',
  404: 'We could not find what you requested.',
  408: 'The request timed out. Please try again.',
  409: 'That request conflicts with an existing record.',
  429: 'Too many requests. Please wait a moment and try again.',
  502: 'The server could not complete the request. Please try again.',
  503: 'This service is not available yet.',
};

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    message: string,
    options: { code?: string; details?: unknown; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options.code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export type ApiRequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  timeoutMs?: number;
};

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

export async function apiRequest<T>(
  path: string,
  {
    body,
    headers: initialHeaders,
    signal: callerSignal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    ...init
  }: ApiRequestOptions = {},
): Promise<T> {
  if (!path.startsWith('/api/')) {
    throw new Error('API requests must be same-origin and start with /api/.');
  }

  const headers = new Headers(initialHeaders);
  let requestBody: BodyInit | undefined;

  if (body !== undefined && body !== null) {
    if (body instanceof FormData) {
      requestBody = body;
    } else if (typeof body === 'string' || body instanceof Blob) {
      requestBody = body;
    } else {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      requestBody = JSON.stringify(body);
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      const abortErr = new Error('The request was cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      body: requestBody,
      headers,
      credentials: 'same-origin',
      cache: init.cache ?? 'no-store',
      signal: controller.signal,
    });
  } catch (problem) {
    if (timedOut) {
      throw new ApiError(408, DEFAULT_MESSAGES[408]!);
    }
    if (callerSignal?.aborted || isAbortError(problem)) {
      const abortErr = new Error('The request was cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    throw new ApiError(0, 'Unable to reach the server. Check your connection and try again.');
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
  }

  const text = await response.text();
  let data: unknown;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const errorBody =
      data && typeof data === 'object' && !Array.isArray(data) ? (data as ApiErrorBody) : undefined;
    throw new ApiError(
      response.status,
      errorBody?.error ||
        DEFAULT_MESSAGES[response.status] ||
        'Something went wrong. Please try again.',
      {
        code: errorBody?.code,
        details: data,
        retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
      },
    );
  }

  return data as T;
}

export const api = {
  get: <T>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, options),
  post: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'DELETE', body }),
};
