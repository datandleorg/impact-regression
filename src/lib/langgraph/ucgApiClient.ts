/**
 * Thin fetch wrapper over the UCG search API (galent-unified-context-graph), mirroring
 * ui/lib/api_client.py's search_query/graph_context — same request bodies, same
 * endpoints — plus /search/cypher (net new here, not in the Python UI).
 */

const UCG_API_BASE_URL = (process.env.UCG_API_BASE_URL || 'http://localhost:8030/api/v1').replace(/\/$/, '')

export class UcgApiError extends Error {}

async function post(path: string, bearerToken: string, body: unknown): Promise<Record<string, unknown>> {
  let res: Response
  try {
    res = await fetch(`${UCG_API_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify(body),
    })
  } catch (err) {
    throw new UcgApiError(`Could not reach ${UCG_API_BASE_URL}${path}: ${err instanceof Error ? err.message : err}`)
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    let detail = text
    try {
      detail = JSON.parse(text).detail ?? text
    } catch {
      /* not JSON */
    }
    throw new UcgApiError(`${res.status}: ${detail}`)
  }
  return res.json() as Promise<Record<string, unknown>>
}

export function searchQuery(bearerToken: string, body: Record<string, unknown>) {
  return post('/search/query', bearerToken, body)
}

export function graphContext(bearerToken: string, body: Record<string, unknown>) {
  return post('/search/graph-context', bearerToken, body)
}

export function cypherSearch(bearerToken: string, body: Record<string, unknown>) {
  return post('/search/cypher', bearerToken, body)
}
