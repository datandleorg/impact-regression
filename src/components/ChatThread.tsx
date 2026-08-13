import { MarkdownMessage } from './MarkdownMessage'
import { Loader2 } from 'lucide-react'
import type { ToolCallInfo } from '../types'

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  trace?: ToolCallInfo[]
}

type Props = {
  messages: ChatMessage[]
  streamingMarkdown?: string
  /** Tool calls made so far during the in-flight turn (cleared once the turn finishes). */
  liveTrace?: ToolCallInfo[]
  showAssistantPending?: boolean
  /** Shown next to the spinner in the assistant pending row (e.g. "Thinking…"). */
  assistantPendingLabel?: string
  /** True while the stream is in flight; spinner shown on the streaming card while it has partial content. */
  streamingInProgress?: boolean
  conversationLoading?: boolean
}

function ThreadLoader({ label, statusText = 'Loading…' }: { label: string; statusText?: string }) {
  return (
    <div className="max-w-full self-start rounded-[10px] border border-app-border bg-app-surface px-3.5 py-2.5">
      <div className="mb-1.5 text-[0.7rem] font-medium uppercase tracking-wide text-app-muted">{label}</div>
      <div className="flex items-center gap-2 py-0.5 text-app-muted" role="status" aria-live="polite">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin" strokeWidth={1.5} aria-hidden />
        <span className="text-sm">{statusText}</span>
      </div>
    </div>
  )
}

/** JSON.stringify(undefined) returns the JS value `undefined`, not a string — React
 *  renders that as nothing, which is exactly what "arguments aren't shown" looks like.
 *  Always fall back to a visible placeholder instead. */
function formatArgs(args: unknown): string {
  if (args === undefined || args === null) return '(no arguments)'
  try {
    const json = JSON.stringify(args, null, 2)
    return json === '{}' ? '(no arguments)' : json
  } catch {
    return String(args)
  }
}

function ToolTrace({ trace }: { trace: ToolCallInfo[] }) {
  if (trace.length === 0) return null
  return (
    <details className="mt-2 rounded-lg border border-app-border bg-app-bg/60 px-2.5 py-1.5 text-xs text-app-muted">
      <summary className="cursor-pointer select-none font-medium">
        Tool calls ({trace.length})
      </summary>
      <div className="mt-1.5 flex flex-col gap-2">
        {trace.map((t) => (
          <div key={t.id} className="border-t border-app-border/60 pt-1.5 first:border-t-0 first:pt-0">
            <div className="flex items-center gap-1.5 font-mono">
              {t.result === undefined ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" strokeWidth={2} aria-hidden />
              ) : null}
              <span className="font-semibold text-app-text">{t.name}</span>
            </div>
            <pre className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[0.7rem] text-app-muted">
              {formatArgs(t.args)}
            </pre>
            {t.result !== undefined ? (
              <pre className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words border-t border-app-border/40 pt-1 text-[0.7rem] text-app-muted">
                {t.result.length > 1500 ? `${t.result.slice(0, 1500)} ...` : t.result}
              </pre>
            ) : null}
          </div>
        ))}
      </div>
    </details>
  )
}

export function ChatThread({
  messages,
  streamingMarkdown,
  liveTrace = [],
  showAssistantPending,
  assistantPendingLabel = 'Loading…',
  streamingInProgress = false,
  conversationLoading,
}: Props) {
  if (conversationLoading) {
    return (
      <div className="flex min-h-[8rem] flex-col gap-3">
        <ThreadLoader label="assistant" />
      </div>
    )
  }

  const showSeparatePendingLoader = Boolean(
    showAssistantPending && !(streamingInProgress && (streamingMarkdown || liveTrace.length > 0)),
  )

  return (
    <div className="flex flex-col gap-3">
      {messages.map((m) => (
        <div
          key={m.id}
          className={`max-w-full rounded-[10px] border border-app-border px-3.5 py-2.5 ${
            m.role === 'user' ? 'self-end bg-app-elevated' : 'self-start bg-app-surface'
          }`}
        >
          <div className="mb-1.5 text-[0.7rem] font-medium uppercase tracking-wide text-app-muted">{m.role}</div>
          {m.role === 'assistant' ? (
            <MarkdownMessage content={m.content} />
          ) : (
            <div className="whitespace-pre-wrap break-words text-app-text">{m.content}</div>
          )}
          {m.role === 'assistant' && m.trace ? <ToolTrace trace={m.trace} /> : null}
        </div>
      ))}
      {showSeparatePendingLoader ? (
        <ThreadLoader label="assistant" statusText={assistantPendingLabel} />
      ) : null}
      {streamingInProgress && (streamingMarkdown || liveTrace.length > 0) ? (
        <div className="max-w-full self-start rounded-[10px] border border-dashed border-app-accent/40 bg-app-surface px-3.5 py-2.5">
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[0.7rem] font-medium uppercase tracking-wide text-app-muted">
            <span>assistant</span>
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-app-muted" strokeWidth={2} aria-hidden />
            <span className="text-xs font-normal normal-case tracking-normal text-app-muted">Thinking…</span>
          </div>
          {streamingMarkdown ? <MarkdownMessage content={streamingMarkdown} /> : null}
          <ToolTrace trace={liveTrace} />
        </div>
      ) : null}
    </div>
  )
}
