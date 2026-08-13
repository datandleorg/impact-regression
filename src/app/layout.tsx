import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Galent Agent Chatbot',
  description: 'Generic LangGraph.js-orchestrated agent chat',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/favicon-32x32.png" sizes="32x32" type="image/png" />
        <link rel="icon" href="/favicon-16x16.png" sizes="16x16" type="image/png" />
        <link rel="icon" href="/favicon-48x48.png" sizes="48x48" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </head>
      <body className="flex min-h-0 flex-1 flex-col">{children}</body>
    </html>
  )
}
