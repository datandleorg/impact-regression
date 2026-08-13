export interface ToolCallInfo {
  id: string
  name: string
  args: unknown
  result?: string
}

export interface UserWireMessage {
  role: 'user'
  content: string
}

export interface AssistantWireMessage {
  role: 'assistant'
  content: string
  tool_calls?: { id: string; name: string; args: unknown }[]
}

export interface ToolWireMessage {
  role: 'tool'
  content: string
  tool_call_id: string
  name: string
}

/** Full agent-turn state as sent over the wire — richer than plain {role, content} so
 *  tool-call/tool-result messages survive a round trip and the agent keeps real memory
 *  of what it already investigated on later turns (there's no server-side checkpointer;
 *  the client resends this whole array every turn). */
export type WireMessage = UserWireMessage | AssistantWireMessage | ToolWireMessage
