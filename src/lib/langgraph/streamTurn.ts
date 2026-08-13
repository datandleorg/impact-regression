/**
 * Ported from galent-unified-context-graph's ui/lib/chat_agent.py::stream_turn. Runs the
 * agent with the full message history, yielding incremental events as it works — which
 * tool is running, its result, and the answer text as it's generated — instead of a
 * spinner with no signal until the whole turn ends.
 *
 * Uses LangGraph's combined `["messages", "updates"]` stream modes (same as the Python
 * side), not `streamEvents`: "messages" gives token deltas with `langgraph_node`/
 * `langgraph_step` metadata (needed to reset the accumulated text between the agent's
 * pre-tool-call reasoning and its real final answer), and "updates" gives per-node
 * message diffs (needed to detect tool_calls and match tool results back to them).
 */
import { AIMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages'
import type { AgentGraph } from './agents/registry'
import { messageContentToText } from './messageContent'

export type StreamTurnEvent =
  | { type: 'token'; content: string; reset: boolean }
  | { type: 'tool_start'; id: string; name: string; args: unknown }
  | { type: 'tool_end'; id: string; name: string; args: unknown; result: string }
  | { type: 'final'; newMessages: BaseMessage[] }

export async function* streamTurn(agent: AgentGraph, history: BaseMessage[]): AsyncGenerator<StreamTurnEvent> {
  const newMessages: BaseMessage[] = []
  const traceByCallId = new Map<string, { name: string; args: unknown }>()
  let currentStep: unknown

  const stream = await agent.stream({ messages: history }, { streamMode: ['messages', 'updates'] })

  for await (const [mode, payload] of stream as AsyncIterable<[string, unknown]>) {
    if (mode === 'messages') {
      const [chunk, metadata] = payload as [{ content: unknown }, Record<string, unknown> | undefined]
      if (metadata?.langgraph_node !== 'agent') continue
      const text = messageContentToText(chunk?.content)
      if (!text) continue
      const step = metadata?.langgraph_step
      const reset = step !== currentStep
      currentStep = step
      yield { type: 'token', content: text, reset }
    } else if (mode === 'updates') {
      for (const [node, update] of Object.entries(payload as Record<string, { messages?: BaseMessage[] } | undefined>)) {
        for (const m of update?.messages ?? []) {
          newMessages.push(m)
          if (node === 'agent' && m instanceof AIMessage && m.tool_calls?.length) {
            for (const tc of m.tool_calls) {
              const id = tc.id ?? ''
              // tc.args should always be an object, but guard anyway — `undefined` here
              // silently renders as nothing client-side (JSON.stringify(undefined) is
              // the JS value `undefined`, not the string "undefined").
              const args = tc.args ?? {}
              traceByCallId.set(id, { name: tc.name, args })
              yield { type: 'tool_start', id, name: tc.name, args }
            }
          } else if (node === 'tools' && m instanceof ToolMessage) {
            const text = messageContentToText(m.content) || (typeof m.content === 'string' ? m.content : '')
            const entry = traceByCallId.get(m.tool_call_id)
            yield {
              type: 'tool_end',
              id: m.tool_call_id,
              name: entry?.name ?? m.name ?? 'tool',
              args: entry?.args ?? {},
              result: text,
            }
          }
        }
      }
    }
  }

  yield { type: 'final', newMessages }
}
