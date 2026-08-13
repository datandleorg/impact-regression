/**
 * A BaseMessage's `content` is a plain string for most providers, but a list of content
 * blocks (e.g. `{type: "text", text: ...}`) for some Anthropic responses — non-text blocks
 * (tool_use, thinking) are ignored here. Mirrors chat_agent.py's `_chunk_text`.
 *
 * This was the actual cause of "assistant text never streams in" when running against
 * claude-sonnet-4-6 through llm-gateway: the naive `typeof content === 'string'` check
 * silently dropped every array-shaped content chunk.
 */
export function messageContentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block) =>
        block && typeof block === 'object' && (block as { type?: string }).type === 'text'
          ? ((block as { text?: string }).text ?? '')
          : '',
      )
      .join('')
  }
  return ''
}
