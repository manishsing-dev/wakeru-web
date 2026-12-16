import { NextResponse, type NextRequest } from 'next/server';

const AUTH_COOKIE_NAMES = [
  'wakeru_access_token',
  'wakeru_refresh_token',
  'wakeru_vendor_token',
];

const GUEST_ONLY_PATHS = ['/login', '/register', '/forgot-password'];

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/home',
  '/trips',
  '/expenses',
  '/finance',
  '/notifications',
  '/profile',
  '/friends',
  '/person',
  '/balances',
  '/settlements',
  '/receipts',
  '/reminders',
  '/invitations',
  '/requests',
  '/bookings',
  '/reservations',
  '/achievements',
  '/analytics',
  '/insights',
  '/appearance',
  '/privacy',
  '/quick-actions',
  '/splits',
  '/tabs',
  '/vendor',
  '/admin',
  '/oauth/authorize',
  '/mcp/approvals',
];

function hasSessionCookie(request: NextRequest): boolean {
  return AUTH_COOKIE_NAMES.some((name) => Boolean(request.cookies.get(name)?.value));
}

function isProtectedPath(pathname: string): boolean {
  if (pathname.startsWith('/trips/join')) {
    return false;
  }
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isGuestOnlyPath(pathname: string): boolean {
  return GUEST_ONLY_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/favicon') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const authenticated = hasSessionCookie(request);

  if (!authenticated && isProtectedPath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (
    authenticated &&
    isGuestOnlyPath(pathname) &&
    request.nextUrl.searchParams.get('force') !== '1'
  ) {
    const targetNext = request.nextUrl.searchParams.get('next');
    const redirectUrl = request.nextUrl.clone();
    if (targetNext && targetNext.startsWith('/') && !targetNext.startsWith('//')) {
      const parsed = new URL(targetNext, request.nextUrl.origin);
      redirectUrl.pathname = parsed.pathname;
      redirectUrl.search = parsed.search;
    } else {
      redirectUrl.pathname = '/dashboard';
      redirectUrl.search = '';
    }
    return NextResponse.redirect(redirectUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
