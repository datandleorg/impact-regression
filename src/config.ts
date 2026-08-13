/** API base for agent calls: same-origin BFF proxy. */
export const API_BASE = '/api/v1'

/** Optional dev-only static Bearer when Auth0 is not configured (sent from browser; use only locally).
 *  This one is still client-side only and stays NEXT_PUBLIC_* (build-time inlined). */
export const AUTH_TOKEN = (process.env.NEXT_PUBLIC_AUTH_TOKEN as string | undefined)?.trim() || ''
