/** Client-safe agent metadata for the picker dropdown — no server-only imports (LangGraph,
 *  zod, etc. live in lib/langgraph/agents/registry.ts, which is server-only). */
export type AgentId = 'impact-regression'

export const AGENTS: { id: AgentId; name: string; description: string }[] = [
  {
    id: 'impact-regression',
    name: 'Impact/Regression Agent',
    description: "Traces a proposed change's blast radius across the UCG knowledge graph.",
  },
]
