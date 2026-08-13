import { NextRequest, NextResponse } from 'next/server'

const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || ''
const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || ''
const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || ''
const AUTH0_BASE_URL = process.env.AUTH0_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:5173'

const SESSION_COOKIE_NAME = 'galent_session'
const SESSION_MAX_AGE = 24 * 60 * 60

interface SessionData {
  user: {
    sub: string
    name: string
    email: string
    picture?: string
    email_verified?: boolean
    updated_at?: string
    customRoles?: string[]
  }
  accessToken: string
  idToken?: string
  refreshToken?: string
  expiresAt: number
  refreshExpiresAt?: number
  customRoles?: string[]
}

interface Auth0TokenResponse {
  access_token: string
  refresh_token?: string
  id_token?: string
  token_type: string
  expires_in: number
  scope?: string
}

interface Auth0UserInfo {
  sub: string
  name: string
  email: string
  picture?: string
  email_verified?: boolean
  updated_at?: string
  customRoles?: string[]
  [key: string]: unknown
}

async function exchangeCodeForTokens(code: string, redirectUri: string): Promise<Auth0TokenResponse> {
  const tokenUrl = `https://${AUTH0_DOMAIN}/oauth/token`
  const audience = process.env.AUTH0_AUDIENCE || 'https://mcp-dev.galent.ai/'

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET,
      code,
      redirect_uri: redirectUri,
      audience,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    console.error('Token exchange failed:', errorText)
    throw new Error(`Token exchange failed: ${response.status} ${errorText}`)
  }

  return response.json() as Promise<Auth0TokenResponse>
}

async function getUserInfo(accessToken: string): Promise<Auth0UserInfo> {
  const userInfoUrl = `https://${AUTH0_DOMAIN}/userinfo`
  const response = await fetch(userInfoUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    const errorText = await response.text()
    console.error('User info fetch failed:', errorText)
    throw new Error(`User info fetch failed: ${response.status} ${errorText}`)
  }
  return response.json() as Promise<Auth0UserInfo>
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const error = url.searchParams.get('error')
  const errorDescription = url.searchParams.get('error_description')

  if (error) {
    console.error('Auth0 callback error:', error, errorDescription)
    return NextResponse.redirect(
      `${AUTH0_BASE_URL}/?error=${encodeURIComponent(error)}&message=${encodeURIComponent(errorDescription || 'Authentication failed')}`,
    )
  }

  if (!code) {
    return NextResponse.redirect(
      `${AUTH0_BASE_URL}/?error=no_code&message=${encodeURIComponent('No authorization code received')}`,
    )
  }

  try {
    const redirectUri = `${AUTH0_BASE_URL}/api/auth/callback`
    const tokens = await exchangeCodeForTokens(code, redirectUri)

    const userInfo = await getUserInfo(tokens.access_token)

    let customRoles: string[] | undefined
    if (userInfo.customRoles && Array.isArray(userInfo.customRoles)) {
      customRoles = userInfo.customRoles
    } else if (tokens.access_token) {
      try {
        const parts = tokens.access_token.split('.')
        if (parts.length === 3) {
          const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
          const payload = JSON.parse(Buffer.from(base64, 'base64').toString('utf-8')) as {
            customRoles?: string[]
          }
          if (payload.customRoles && Array.isArray(payload.customRoles)) {
            customRoles = payload.customRoles
          }
        }
      } catch {
        /* ignore */
      }
    }

    const sessionData: SessionData = {
      user: {
        sub: userInfo.sub,
        name: userInfo.name,
        email: userInfo.email,
        picture: userInfo.picture,
        email_verified: userInfo.email_verified,
        updated_at: userInfo.updated_at,
        customRoles,
      },
      accessToken: tokens.access_token,
      idToken: tokens.id_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + tokens.expires_in * 1000,
      refreshExpiresAt: tokens.refresh_token ? Date.now() + 30 * 24 * 60 * 60 * 1000 : undefined,
      customRoles,
    }

    const returnTo =
      state && state !== '' && state !== '/'
        ? state.startsWith('/')
          ? state
          : `/${state}`
        : '/'

    const response = NextResponse.redirect(`${AUTH0_BASE_URL}${returnTo}`)

    response.cookies.set(SESSION_COOKIE_NAME, JSON.stringify(sessionData), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_MAX_AGE,
      path: '/',
    })

    if (customRoles && customRoles.length > 0) {
      response.cookies.set('user_roles', JSON.stringify(customRoles), {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: SESSION_MAX_AGE,
        path: '/',
      })
    }

    return response
  } catch (err) {
    console.error('Callback processing error:', err)
    return NextResponse.redirect(
      `${AUTH0_BASE_URL}/?error=callback_failed&message=${encodeURIComponent('Authentication failed. Please try again.')}`,
    )
  }
}
