import { useState } from 'react'

type Props = {
  onSend: (text: string) => void
  disabled?: boolean
}

export function Composer({ onSend, disabled }: Props) {
  const [text, setText] = useState('')

  const submit = () => {
    const t = text.trim()
    if (!t || disabled) return
    setText('')
    onSend(t)
  }

  return (
    <div className="flex shrink-0 flex-wrap items-end gap-2 border-t border-app-border bg-app-surface px-4 py-2.5">
      <textarea
        className="min-h-[3rem] min-w-0 flex-1 resize-y rounded-[10px] border border-app-border bg-app-bg px-2.5 py-2 text-app-text placeholder:text-app-muted focus:border-app-accent focus:outline-none focus:ring-1 focus:ring-app-accent"
        rows={3}
        placeholder="Message…"
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
        }}
      />
      <button
        type="button"
        className="min-h-11 min-w-[5rem] rounded-[10px] border border-app-accent bg-app-accent px-3.5 font-medium text-white transition hover:opacity-90 disabled:opacity-45"
        onClick={submit}
        disabled={disabled || !text.trim()}
      >
        Send
      </button>
    </div>
  )
}
