import type { WireMessage } from '../types'

export type ChatStreamEvent =
  | { type: 'assistant_delta'; text: string; reset?: boolean }
  | { type: 'tool_start'; id: string; name: string; args: unknown }
  | { type: 'tool_end'; id: string; name: string; args: unknown; result: string }
  | { type: 'state'; messages: WireMessage[] }
  | { type: 'error'; message: string }

function redirectToLogin(): void {
  if (typeof window === 'undefined') return
  const u = new URL('/api/auth/login', window.location.origin)
  u.searchParams.set('returnTo', (window.location.pathname || '/') + window.location.search)
  window.location.assign(u.toString())
}

/** Sends the full in-memory conversation (no server-side persistence) and streams the reply. */
export async function sendChatMessage(
  messages: WireMessage[],
  agentId: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    credentials: 'include',
    body: JSON.stringify({ messages, agentId }),
    signal,
  })
  if (!res.ok || !res.body) {
    if (res.status === 401) redirectToLogin()
    const t = await res.text().catch(() => '')
    throw new Error(t || `HTTP ${res.status}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const processBlock = (block: string): boolean => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue
      const raw = line.slice(5).trim()
      if (raw === '[DONE]') return true
      try {
        onEvent(JSON.parse(raw) as ChatStreamEvent)
      } catch {
        // ignore malformed frame
      }
    }
    return false
  }

  while (true) {
    const { done, value } = await reader.read()
    if (value) buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = done ? '' : (parts.pop() ?? '')
    for (const part of parts) {
      if (processBlock(part)) return
    }
    if (done) break
  }
  if (buffer.trim()) processBlock(buffer)
}
