// Same-origin proxy to the backend, so sign-in cookies stay first-party and no CORS is needed.
import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // the notification stream reconnects when this elapses

const FORWARD = ['content-type', 'cookie', 'x-requested-with', 'user-agent', 'accept', 'x-branch-id'];

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const base = process.env.API_URL;
  const { path } = await ctx.params;
  if (!base) {
    return NextResponse.json(
      { success: false, error: { message: 'The web app is not connected to the server. Set API_URL and restart.' } }, { status: 503 });
  }
  if (path.some((p) => p === '.' || p === '..')) {
    return NextResponse.json({ success: false, error: { message: 'Not found.' } }, { status: 404 });
  }
  const headers = new Headers();
  for (const name of FORWARD) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (process.env.PROXY_SECRET) {
    headers.set('x-proxy-secret', process.env.PROXY_SECRET);
    const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (ip) headers.set('x-client-ip', ip);
  }
  const url = `${base.replace(/\/$/, '')}/api/v1/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`;
  try {
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const res = await fetch(url, {
      method: req.method, headers, cache: 'no-store', redirect: 'manual', signal: req.signal,
      body: hasBody ? await req.arrayBuffer() : undefined,
    });
    const out = new Headers({ 'cache-control': 'no-store' });
    const type = res.headers.get('content-type');
    if (type) out.set('content-type', type);
    res.headers.getSetCookie().forEach((c) => out.append('set-cookie', c));
    if (type?.includes('text/event-stream')) out.set('x-accel-buffering', 'no');
    return new Response(res.body, { status: res.status, headers: out });
  } catch {
    return NextResponse.json(
      { success: false, error: { message: 'The server cannot be reached. Try again in a moment.' } }, { status: 502 });
  }
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
