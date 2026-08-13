'use client'

import { useTheme } from '../hooks/useTheme'
import { Moon, Sun } from 'lucide-react'

export default function LoginShell() {
  const { mode, toggle } = useTheme()
  const loginHref = '/api/auth/login?returnTo=/'

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-app-border bg-app-surface px-6 py-8 shadow-lg">
        <h1 className="text-center text-xl font-semibold text-app-text">Sign in</h1>
        <p className="mt-2 text-center text-sm text-app-muted">
          Use your organization account to open the agent chat. You will be redirected to the secure login page.
        </p>
        <a
          href={loginHref}
          className="mt-6 flex min-h-11 w-full items-center justify-center rounded-lg bg-app-accent px-4 text-sm font-medium text-white transition hover:opacity-90"
        >
          Continue
        </a>
      </div>
      <button
        type="button"
        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-muted transition hover:bg-app-elevated hover:text-app-text"
        onClick={toggle}
        aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        {mode === 'dark' ? <Sun className="h-5 w-5" strokeWidth={1.5} /> : <Moon className="h-5 w-5" strokeWidth={1.5} />}
      </button>
    </div>
  )
}
