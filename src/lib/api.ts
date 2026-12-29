export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Options = { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; query?: Record<string, unknown>; body?: unknown };

/** The branch chosen at the top of the screen ('all' for every branch). Sent with every call. */
let branch: string | null = null;
export const setApiBranch = (id: string | null) => { branch = id; };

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

  const qs = new URLSearchParams(clean).toString();
  const send = () => fetch(`/api/v1/${path}${qs ? `?${qs}` : ''}`, {
    method,
    headers: {
      'x-requested-with': 'salon', ...(branch ? { 'x-branch-id': branch } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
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
