export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let demo = true;
export const setDemoMode = (value: boolean) => { demo = value; };

type Options = { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; query?: Record<string, unknown>; body?: unknown };

let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'x-requested-with': 'salon' } })
    .then((r) => r.ok).catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(path: string, { method = 'GET', query = {}, body }: Options = {}): Promise<T> {
  const clean = Object.fromEntries(Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));

  if (demo) {
    const { demoRequest, DemoError } = await import('@/demo/server');
    try {
      return (await demoRequest(method, path, clean, body)) as T;
    } catch (error) {
      if (error instanceof DemoError) throw new ApiError(error.status, error.message);
      throw error;
    }
  }

  const qs = new URLSearchParams(clean).toString();
  const send = () => fetch(`/api/v1/${path}${qs ? `?${qs}` : ''}`, {
    method,
    headers: { 'x-requested-with': 'salon', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let res = await send();
  if (res.status === 401 && path !== 'auth/login' && (await refresh())) res = await send();
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new ApiError(res.status, json?.error?.message ?? 'Something went wrong. Try again.');
  }
  return json.data as T;
}
