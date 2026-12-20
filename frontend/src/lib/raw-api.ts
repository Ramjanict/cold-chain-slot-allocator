export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export const SOCKET_BASE_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export interface RawApiResult<T = any> {
  status: number;
  ok: boolean;
  latencyMs: number;
  replayed: boolean;
  body: {
    success: boolean;
    statusCode: number;
    message: string;
    code?: string;
    data?: T;
    violations?: string[];
    details?: Record<string, unknown>;
  };
}

export async function rawApiRequest<T = any>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<RawApiResult<T>> {
  const start = performance.now();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  const latencyMs = Math.round(performance.now() - start);
  const replayed = res.headers.get('X-Idempotency-Replay') === 'true';

  let parsed: any;
  try {
    parsed = await res.json();
  } catch {
    parsed = {
      success: res.ok,
      statusCode: res.status,
      message: res.statusText || 'Request finished',
    };
  }

  return {
    status: res.status,
    ok: res.ok,
    latencyMs,
    replayed,
    body: parsed,
  };
}
