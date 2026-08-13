import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages'
import { AGENTS, buildAgent, isAgentId } from '@/lib/langgraph/agents/registry'
import { messageContentToText } from '@/lib/langgraph/messageContent'
import { streamTurn } from '@/lib/langgraph/streamTurn'
import type { WireMessage } from '@/types'

const SESSION_COOKIE_NAME = 'galent_session'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface SessionCookie {
  accessToken?: string
  expiresAt?: number
}

async function getAccessToken(): Promise<string | null> {
  const store = await cookies()
  const raw = store.get(SESSION_COOKIE_NAME)?.value
  if (!raw) return null
  try {
    const session = JSON.parse(raw) as SessionCookie
    if (session.accessToken && session.expiresAt && session.expiresAt > Date.now()) {
      return session.accessToken
    }
  } catch {
    /* ignore malformed cookie */
  }
  return null
}

function toBaseMessage(m: WireMessage): BaseMessage {
  if (m.role === 'user') return new HumanMessage(m.content)
  if (m.role === 'tool') return new ToolMessage({ content: m.content, tool_call_id: m.tool_call_id, name: m.name })
  return new AIMessage({
    content: m.content,
    tool_calls: m.tool_calls?.map((tc) => ({ id: tc.id, name: tc.name, args: (tc.args ?? {}) as Record<string, unknown> })),
  })
}

function toWireMessage(m: BaseMessage): WireMessage | null {
  const type = m.getType()
  if (type === 'human') return { role: 'user', content: messageContentToText(m.content) }
  if (type === 'tool') {
    const tm = m as ToolMessage
    return { role: 'tool', content: messageContentToText(tm.content), tool_call_id: tm.tool_call_id, name: tm.name ?? '' }
  }
  if (type === 'ai') {
    const am = m as AIMessage
    return {
      role: 'assistant',
      content: messageContentToText(am.content),
      tool_calls: am.tool_calls?.length
        ? am.tool_calls.map((tc) => ({ id: tc.id ?? '', name: tc.name, args: tc.args }))
        : undefined,
    }
  }
  return null // system messages etc. aren't part of the client's resend loop
}

export async function POST(request: NextRequest) {
  const accessToken = await getAccessToken()
  if (!accessToken) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const body = (await request.json().catch(() => null)) as
    | { messages?: WireMessage[]; agentId?: string }
    | null
  const messages = body?.messages
  const agentId = body?.agentId ?? AGENTS[0].id
  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: 'messages array is required' }, { status: 400 })
  }
  if (!isAgentId(agentId)) {
    return NextResponse.json({ error: `Unknown agentId: ${agentId}` }, { status: 400 })
  }

  let agent: ReturnType<typeof buildAgent>
  try {
    agent = buildAgent(agentId, accessToken)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }

  const history = messages.map(toBaseMessage)
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (data: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))

      try {
        for await (const ev of streamTurn(agent, history)) {
          if (ev.type === 'token') {
            send({ type: 'assistant_delta', text: ev.content, reset: ev.reset })
          } else if (ev.type === 'tool_start') {
            send({ type: 'tool_start', id: ev.id, name: ev.name, args: ev.args })
          } else if (ev.type === 'tool_end') {
            send({ type: 'tool_end', id: ev.id, name: ev.name, args: ev.args, result: ev.result })
          } else if (ev.type === 'final') {
            const wireMessages = ev.newMessages.map(toWireMessage).filter((m): m is WireMessage => m !== null)
            send({ type: 'state', messages: wireMessages })
          }
        }
      } catch (err) {
        send({ type: 'error', message: err instanceof Error ? err.message : String(err) })
      }

      controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      controller.close()
    },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
