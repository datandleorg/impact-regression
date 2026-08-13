import { NextResponse } from 'next/server'

const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || ''
const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || ''
const AUTH0_BASE_URL = process.env.AUTH0_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:5173'
const SESSION_COOKIE_NAME = 'galent_session'

export async function GET() {
  const response = NextResponse.redirect(AUTH0_BASE_URL)

  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    maxAge: 0,
    path: '/',
  })
  response.cookies.set('user_roles', '', {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  })

  if (!AUTH0_DOMAIN || !AUTH0_CLIENT_ID) {
    return response
  }

  const logoutUrl = new URL(`https://${AUTH0_DOMAIN}/v2/logout`)
  logoutUrl.searchParams.set('client_id', AUTH0_CLIENT_ID)
  logoutUrl.searchParams.set('returnTo', AUTH0_BASE_URL)

  const auth0Response = NextResponse.redirect(logoutUrl.toString())
  auth0Response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    maxAge: 0,
    path: '/',
  })
  auth0Response.cookies.set('user_roles', '', {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  })

  return auth0Response
}
