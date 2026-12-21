import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, isAbortError } from '@/lib/api';

type MockResponseInit = {
  ok?: boolean;
  status?: number;
  body?: string;
  headers?: Record<string, string>;
};

function mockResponse({ ok = true, status = 200, body = '', headers = {} }: MockResponseInit) {
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return {
    ok,
    status,
    text: async () => body,
    headers: { get: (name: string) => normalized[name.toLowerCase()] ?? null },
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('apiRequest', () => {
  it('rejects paths that are not same-origin API routes', async () => {
    await expect(apiRequest('https://example.com/api/auth/me')).rejects.toThrow(
      'API requests must be same-origin and start with /api/.',
    );
  });

  it('sends cookies with same-origin credentials and JSON bodies', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ body: '{"ok":true}' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiRequest<{ ok: boolean }>('/api/auth/login', {
      method: 'POST',
      body: { mobile: '+94771234567', password: 'a-long-password' },
    });

    expect(result).toEqual({ ok: true });
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/api/auth/login');
    expect(init.credentials).toBe('same-origin');
    expect(init.cache).toBe('no-store');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      mobile: '+94771234567',
      password: 'a-long-password',
    });
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('uses the backend error message and code when a request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse({
          ok: false,
          status: 409,
          body: '{"error":"An account already exists.","code":"identity/conflict"}',
        }),
      ),
    );

    await expect(apiRequest('/api/auth/register', { method: 'POST' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'An account already exists.',
      code: 'identity/conflict',
    });
  });

  it('falls back to a friendly message for status codes without a body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse({ ok: false, status: 503 })));
    await expect(apiRequest('/api/farmer')).rejects.toMatchObject({
      status: 503,
      message: 'This service is not available yet.',
    });
  });

  it('parses Retry-After seconds for rate limiting', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockResponse({
          ok: false,
          status: 429,
          body: '{"error":"Slow down."}',
          headers: { 'Retry-After': '42' },
        }),
      ),
    );

    const error = await apiRequest('/api/auth/login', { method: 'POST' }).catch(
      (problem) => problem,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(429);
    expect((error as ApiError).retryAfterSeconds).toBe(42);
  });

  it('parses an HTTP-date Retry-After header', async () => {
    const retryAt = new Date(Date.now() + 30_000).toUTCString();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          mockResponse({ ok: false, status: 429, headers: { 'Retry-After': retryAt } }),
        ),
    );

    const error = await apiRequest('/api/auth/login').catch((problem) => problem);
    expect((error as ApiError).retryAfterSeconds).toBeGreaterThan(25);
    expect((error as ApiError).retryAfterSeconds).toBeLessThanOrEqual(30);
  });

  it('maps network failures to an ApiError with status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiRequest('/api/auth/me')).rejects.toMatchObject({
      status: 0,
      message: 'Unable to reach the server. Check your connection and try again.',
    });
  });

  it('returns undefined for empty successful responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse({ status: 204 })));
    await expect(apiRequest('/api/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('aborts stalled requests with ApiError 408 when timeoutMs expires', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const err = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }),
      ),
    );
    await expect(apiRequest('/api/market/listings', { timeoutMs: 20 })).rejects.toMatchObject({
      status: 408,
      message: 'The request timed out. Please try again.',
    });
  });

  it('rethrows AbortError when cancelled by the caller signal', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = await apiRequest('/api/market/listings', { signal: controller.signal }).catch(
      (problem) => problem,
    );
    expect(isAbortError(error)).toBe(true);
  });
});
