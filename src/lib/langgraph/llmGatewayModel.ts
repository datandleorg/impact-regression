import { ChatOpenAI } from '@langchain/openai'

const LLM_GATEWAY_URL = process.env.LLM_GATEWAY_URL || 'http://localhost:8031/v1'
const LLM_GATEWAY_MODEL = process.env.LLM_GATEWAY_MODEL || 'claude-sonnet-4-6'

/**
 * galent-llm-gateway is OpenAI-compatible (POST /v1/chat/completions, SSE streaming),
 * so ChatOpenAI works against it via a custom baseURL. Bearer is the caller's own
 * Auth0 access token by default (same JWT the platform already issues); falls back to
 * a static gateway key if the gateway's JWKS audience doesn't accept platform user
 * tokens for API calls.
 */
export function createLlmGatewayModel(bearerToken: string): ChatOpenAI {
  return new ChatOpenAI({
    model: LLM_GATEWAY_MODEL,
    apiKey: bearerToken || process.env.LLM_GATEWAY_API_KEY || 'unused',
    streaming: true,
    configuration: { baseURL: LLM_GATEWAY_URL },
  })
}
