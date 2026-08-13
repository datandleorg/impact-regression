import { NextRequest, NextResponse } from 'next/server'

const SESSION_COOKIE_NAME = 'galent_session'

/** Same idea as platform: gate on OAuth client + base URL. Callback still needs AUTH0_CLIENT_SECRET. */
function isLoginFlowConfigured(): boolean {
  return Boolean(
    process.env.AUTH0_DOMAIN && process.env.AUTH0_CLIENT_ID && process.env.AUTH0_BASE_URL,
  )
}

const PROTECTED_PAGE_ROUTES = ['/']
const PROTECTED_API_PREFIXES = ['/api/chat']

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (!isLoginFlowConfigured()) {
    return NextResponse.next()
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)
  let isAuthenticated = false
  if (sessionCookie?.value) {
    try {
      const session = JSON.parse(sessionCookie.value) as {
        user?: unknown
        accessToken?: string
        expiresAt?: number
      }
      isAuthenticated = Boolean(
        session?.user && session?.accessToken && session?.expiresAt && session.expiresAt > Date.now(),
      )
    } catch {
      isAuthenticated = false
    }
  }

  const isProtectedPage = PROTECTED_PAGE_ROUTES.some(
    (r) => r === '/' ? pathname === '/' : pathname.startsWith(r),
  )
  if (isProtectedPage && pathname === '/' && !isAuthenticated) {
    const loginUrl = new URL('/api/auth/login', request.url)
    loginUrl.searchParams.set('returnTo', '/')
    return NextResponse.redirect(loginUrl)
  }

  if (PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p)) && !isAuthenticated) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  if (pathname === '/api/auth/callback') {
    const response = NextResponse.next()
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Expires', '0')
    return response
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
