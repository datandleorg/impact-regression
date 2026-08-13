import { AGENTS, type AgentId } from '@/lib/agentsMeta'
import { buildImpactRegressionAgent } from './impactRegression'

export { AGENTS }
export type { AgentId }
export type AgentGraph = ReturnType<typeof buildImpactRegressionAgent>

const BUILDERS: Record<AgentId, (bearerToken: string) => AgentGraph> = {
  'impact-regression': buildImpactRegressionAgent,
}

export function isAgentId(value: string): value is AgentId {
  return value in BUILDERS
}

export function buildAgent(agentId: AgentId, bearerToken: string) {
  return BUILDERS[agentId](bearerToken)
}
