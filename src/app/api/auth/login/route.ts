import { NextRequest, NextResponse } from 'next/server'

const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || ''
const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || ''
const AUTH0_BASE_URL = process.env.AUTH0_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:5173'

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const returnTo = url.searchParams.get('returnTo') || '/'
  const connection = url.searchParams.get('connection')

  if (!AUTH0_DOMAIN || !AUTH0_CLIENT_ID) {
    return NextResponse.json(
      {
        error: 'Auth0 not configured',
        message: 'Set AUTH0_DOMAIN and AUTH0_CLIENT_ID in .env.local',
      },
      { status: 500 },
    )
  }

  const loginUrl = new URL(`https://${AUTH0_DOMAIN}/authorize`)
  loginUrl.searchParams.set('client_id', AUTH0_CLIENT_ID)
  loginUrl.searchParams.set('response_type', 'code')
  loginUrl.searchParams.set('redirect_uri', `${AUTH0_BASE_URL}/api/auth/callback`)
  loginUrl.searchParams.set('scope', 'openid profile email')
  loginUrl.searchParams.set('state', returnTo)

  const audience = process.env.AUTH0_AUDIENCE || 'https://mcp-dev.galent.ai/'
  loginUrl.searchParams.set('audience', audience)

  if (connection) {
    loginUrl.searchParams.set('connection', connection)
  }

  return NextResponse.redirect(loginUrl.toString())
}
