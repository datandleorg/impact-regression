'use client'

import ChatApp from '@/ChatApp'

export default function HomePageClient() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatApp onLogout={() => void (window.location.href = '/api/auth/logout')} />
    </div>
  )
}
