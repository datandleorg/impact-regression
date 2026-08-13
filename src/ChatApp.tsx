import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sendChatMessage, type ChatStreamEvent } from './api/chat'
import LoginShell from './components/LoginShell'
import { ChatThread, type ChatMessage } from './components/ChatThread'
import { Composer } from './components/Composer'
import { LogOut } from 'lucide-react'
import { useTheme } from './hooks/useTheme'
import type { ToolCallInfo, WireMessage } from './types'
import { AGENTS, type AgentId } from './lib/agentsMeta'

export type ChatAppProps = {
  onLogout?: () => void
}

type AuthGate = { checked: boolean; authenticated: boolean; loginAvailable: boolean }

export default function ChatApp({ onLogout }: ChatAppProps) {
  useTheme() // applies system/stored light-dark preference; no manual toggle in this minimal UI
  const [authGate, setAuthGate] = useState<AuthGate>({
    checked: false,
    authenticated: false,
    loginAvailable: false,
  })
  const [agentId, setAgentId] = useState<AgentId>(AGENTS[0].id)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  /** Full agent state (including tool-call/tool-result turns) resent every request —
   *  richer than `messages` (display-only), so the agent keeps real memory of what it
   *  already investigated across turns despite there being no server-side checkpointer. */
  const wireHistoryRef = useRef<WireMessage[]>([])
  const [streamBuffer, setStreamBuffer] = useState('')
  const [liveTrace, setLiveTrace] = useState<ToolCallInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [streamActive, setStreamActive] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const chatScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch('/api/auth/session', { credentials: 'include' })
        const j = (await r.json()) as { authenticated?: boolean; loginAvailable?: boolean }
        setAuthGate({
          checked: true,
          authenticated: Boolean(j.authenticated),
          loginAvailable: Boolean(j.loginAvailable),
        })
      } catch {
        setAuthGate({ checked: true, authenticated: false, loginAvailable: false })
      }
    })()
  }, [])

  const handleAgentChange = useCallback((next: AgentId) => {
    // Conversation state (wireHistory, including tool-call context) is only meaningful
    // for the agent that produced it — switching agents starts a fresh conversation.
    setAgentId(next)
    wireHistoryRef.current = []
    setMessages([])
    setError(null)
  }, [])

  const handleSend = useCallback(
    async (text: string) => {
      abortRef.current?.abort()
      const ac = new AbortController()
      abortRef.current = ac

      setSending(true)
      setError(null)
      setStreamBuffer('')
      setLiveTrace([])

      const userMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text }
      setMessages((m) => [...m, userMsg])
      wireHistoryRef.current = [...wireHistoryRef.current, { role: 'user', content: text }]

      const trace: ToolCallInfo[] = []

      try {
        let raw = ''
        setStreamActive(true)
        try {
          await sendChatMessage(
            wireHistoryRef.current,
            agentId,
            (ev: ChatStreamEvent) => {
              if (ev.type === 'assistant_delta') {
                // The agent may run more than once per turn (reasoning before a tool
                // call, then the real final answer after tool results come back) —
                // `reset` marks the start of a new run, so replace rather than append.
                raw = ev.reset ? ev.text : raw + ev.text
                setStreamBuffer(raw)
                return
              }
              if (ev.type === 'tool_start') {
                trace.push({ id: ev.id, name: ev.name, args: ev.args })
                setLiveTrace([...trace])
                return
              }
              if (ev.type === 'tool_end') {
                const entry = trace.find((t) => t.id === ev.id)
                if (entry) entry.result = ev.result
                else trace.push({ id: ev.id, name: ev.name, args: ev.args, result: ev.result })
                setLiveTrace([...trace])
                return
              }
              if (ev.type === 'state') {
                wireHistoryRef.current = [...wireHistoryRef.current, ...ev.messages]
                return
              }
              if (ev.type === 'error') setError(ev.message)
            },
            ac.signal,
          )
        } finally {
          setStreamActive(false)
        }

        if (raw) {
          setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'assistant', content: raw, trace }])
        }
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setSending(false)
        abortRef.current = null
        setStreamBuffer('')
        setLiveTrace([])
      }
    },
    [agentId],
  )

  const showLogout = Boolean(onLogout && authGate.authenticated)
  const showAssistantPending = sending && (streamActive || (streamBuffer === '' && liveTrace.length === 0))

  useLayoutEffect(() => {
    const el = chatScrollRef.current
    if (!el) return
    const scrollToBottom = () => {
      el.scrollTop = el.scrollHeight
    }
    scrollToBottom()
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(scrollToBottom)
    })
    return () => cancelAnimationFrame(id)
  }, [messages, streamBuffer, liveTrace, showAssistantPending, streamActive])

  if (!authGate.checked) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-app-muted">
        <div className="h-8 w-8 animate-pulse rounded-full bg-app-elevated" aria-hidden />
        <p className="text-sm">Loading…</p>
      </div>
    )
  }

  if (authGate.loginAvailable && !authGate.authenticated) {
    return <LoginShell />
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[900px] flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-app-border bg-app-surface px-4 py-2">
        <select
          className="min-h-11 rounded-lg border border-app-border bg-app-bg px-2.5 text-sm font-medium text-app-text focus:border-app-accent focus:outline-none focus:ring-1 focus:ring-app-accent"
          value={agentId}
          disabled={sending}
          onChange={(e) => handleAgentChange(e.target.value as AgentId)}
          aria-label="Select agent"
        >
          {AGENTS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {showLogout ? (
          <button
            type="button"
            className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-app-border bg-app-bg px-3 text-sm font-medium text-app-muted transition hover:bg-app-elevated hover:text-app-text"
            onClick={onLogout}
            aria-label="Log out"
          >
            <LogOut className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden />
            <span>Log out</span>
          </button>
        ) : null}
      </header>

      {error ? (
        <div className="mx-4 my-2 shrink-0 rounded-lg border border-app-danger/50 bg-app-danger/10 px-3 py-2 text-sm text-app-danger">
          {error}
        </div>
      ) : null}

      <div ref={chatScrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-3">
        <ChatThread
          messages={messages}
          streamingMarkdown={streamBuffer || undefined}
          liveTrace={liveTrace}
          showAssistantPending={showAssistantPending}
          assistantPendingLabel={streamActive ? 'Thinking…' : 'Loading…'}
          streamingInProgress={streamActive}
        />
      </div>
      <Composer onSend={(t) => void handleSend(t)} disabled={sending} />
    </div>
  )
}
