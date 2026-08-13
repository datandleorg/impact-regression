import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

const SESSION_COOKIE_NAME = 'galent_session'

function loginFlowConfigured(): boolean {
  return Boolean(
    process.env.AUTH0_DOMAIN && process.env.AUTH0_CLIENT_ID && process.env.AUTH0_BASE_URL,
  )
}

function isSessionAuthenticated(cookieValue: string | undefined): boolean {
  if (!cookieValue) return false
  try {
    const session = JSON.parse(cookieValue) as {
      user?: unknown
      accessToken?: string
      expiresAt?: number
    }
    return Boolean(
      session?.user && session?.accessToken && session?.expiresAt && session.expiresAt > Date.now(),
    )
  } catch {
    return false
  }
}

/** Safe for the client: no tokens, only booleans for UI gating. */
export async function GET() {
  const store = await cookies()
  const raw = store.get(SESSION_COOKIE_NAME)?.value
  return NextResponse.json({
    authenticated: isSessionAuthenticated(raw),
    loginAvailable: loginFlowConfigured(),
  })
}
