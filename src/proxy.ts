// Server-side guard: visitors without a session are sent to the sign-in page.
// The backend still checks every request; this only avoids rendering empty screens.
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(req: NextRequest) {
  if (!process.env.API_URL || req.cookies.has('sms_session')) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = { matcher: ['/((?!login|api|_next|favicon.ico).*)'] };
