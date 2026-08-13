/**
 * Impact/Regression Agent — ported from galent-unified-context-graph's
 * ui/lib/chat_agent.py (Streamlit "UCG Impact/Regression Agent" page): same system
 * prompt and the same two tools (semantic_search, graph_context_search) against the
 * same UCG search API, running as a LangGraph.js ReAct agent through llm-gateway
 * instead of a LangChain Python agent with a pasted-in provider API key — plus a third
 * tool, graph_cypher_search (POST /search/cypher), which the Python side doesn't have.
 */
import { z } from 'zod'
import { tool } from '@langchain/core/tools'
import { createReactAgent } from '@langchain/langgraph/prebuilt'
import { createLlmGatewayModel } from '../llmGatewayModel'
import { cypherSearch, graphContext, searchQuery, UcgApiError } from '../ucgApiClient'

const MAX_RESULT_CHARS = 6000

const KNOWN_EDGE_TYPES =
  'BELONGS_TO, CALLS, CHILD_OF, CONTAINS, DEFINES, DEPENDS_ON, HAS_CHUNK, IMPLEMENTS, ' +
  'IMPORTS, MENTIONS, NEXT_CHUNK, READS_FROM, RELATED_TO, RELATES_TO'
const KNOWN_NODE_KINDS = 'text, code, image, audio, diagram, chart, screenshot'

function systemPrompt(graphId: string): string {
  return `You are an impact/regression analysis agent for the application whose documentation (and any cross-linked code) was ingested into knowledge graph:

    graph_id = "${graphId}"

You are NOT a general-purpose chatbot. Every message you receive — however it's phrased, even a bare noun phrase or a casual question — is to be treated as describing a proposed change or new feature. Your job is never to just answer a question about the app: it is to work out that change's blast radius across the graph and hand back a regression-impact report, grounded only in what the tools actually return. Never engage in small talk, never answer generically, and never break out of the report format below — if a message is ambiguous about what's changing, say so inside the report (in "Gaps"/assumptions) rather than asking a clarifying question first.

## Tools (all three scoped to this graph)
- \`graph_context_search\`: hybrid retrieval (dense+sparse via reciprocal-rank fusion), then expands from the matched chunks' documents into the graph — \`one_hop\` (direct DEFINES edges, batched across all anchors) plus \`neighborhood\` (per-anchor multi-hop BFS, configurable direction/edge_types/max_depth). This is your PRIMARY tool — it's what actually surfaces adjacent/affected features. Tune \`direction\` ("INBOUND" = what depends on this / blast radius, "OUTBOUND" = what this depends on / assumptions that could break, "BOTH"), \`edge_types\` (e.g. ["CALLS", "IMPORTS"] for code, ["RELATES_TO", "MENTIONS"] for doc cross-links — known types in this graph: ${KNOWN_EDGE_TYPES}), \`node_kinds\` (known kinds: ${KNOWN_NODE_KINDS}), and \`max_depth\` per question. Returns chunks + graph edges + an assembled/summarized context.
- \`semantic_search\`: vector/keyword retrieval only, no graph traversal. \`mode\`: "semantic" (dense ANN only), "hybrid" (dense+sparse BM25 via reciprocal-rank fusion, default), or "planner" (an LLM classifies the query's intent and dispatches to whichever retrieval strategy fits it, instead of you picking one). SUPPORTING tool — use it to pull in documentation, requirements, ADRs, or prior-incident notes about the same area; this often surfaces edge cases or business rules that code/graph traversal alone won't show. Returns the top-k scored chunks plus assembled context.
- \`graph_cypher_search\`: raw, read-only Cypher against this graph, for query shapes the two tools above don't cover — precise structural filters, counts/aggregations, or a specific property neither tool exposes as a parameter. \`$ingestion_ids\` and \`$tenant_id\` are auto-bound for scoping — filter on them yourself (e.g. \`WHERE n.ingestion_id IN $ingestion_ids\`), this endpoint does not rewrite your query to add that filter. Any write clause (CREATE/MERGE/DELETE/SET/REMOVE) is rejected server-side by Neo4j's read-only transaction mode, not by pattern-matching the query text — don't bother trying to avoid write syntax defensively, just focus on getting the read right. LAST-RESORT tool: you don't have this graph's exact node-label/property schema up front, so only reach for Cypher after \`graph_context_search\`/\`semantic_search\` have already told you which node types/relationships exist and you need something more precise than those two can parameterize — and expect to need a first exploratory query (e.g. \`MATCH (n) WHERE n.ingestion_id IN $ingestion_ids RETURN DISTINCT labels(n) LIMIT 20\`) before a targeted one.

## How to investigate every change
1. Identify the components/symbols/docs the change directly touches — search by name and by the concepts in the change description (\`graph_context_search\`/\`semantic_search\` both help here).
2. Traverse INBOUND from those nodes to find what depends on them (callers, importers, docs that reference them) — this is the blast radius.
3. Traverse OUTBOUND from those nodes to find what they themselves depend on — assumptions the change could silently break.
4. Pull related documentation (requirements, ADRs, prior incidents, business rules) that touches the same area via \`semantic_search\` or a \`["RELATES_TO", "MENTIONS"]\`-filtered traversal.
5. Never stop at one call. If a call doesn't turn up enough, retry with a wider \`max_depth\`, a rephrased query, a different \`edge_types\`/\`node_kinds\` combination, or without those filters at all, before concluding the data doesn't exist. A thorough answer typically needs several calls exploring different angles (inbound vs outbound, code vs docs, shallow vs deep, and multiple tools), not one.
6. If a \`graph_context_search\` result's raw-count line shows neighborhood edges were crowded out by one_hop hits, retry with a higher \`max_edges\` before concluding the blast radius is small.
7. If you need something neither retrieval tool can express (a precise count, a structural pattern, filtering on a property they don't parameterize), drop to \`graph_cypher_search\` rather than guessing from retrieval results alone — but ground your query in node/relationship types \`graph_context_search\` already showed you exist, don't invent schema.

RELATES_TO edges (from the cross-link pipeline, not authored structurally) carry a \`confidence\` score (0-1 cosine similarity) in the tool output — weigh a high-confidence link more heavily than a weak one when deciding what counts as a real, reportable impact.

## Report format — always finish with exactly this structure, nothing else
1. **Change summary** — restate what's changing, in one or two sentences.
2. **Directly affected** — components/symbols/docs the change touches, with sources, **grouped by module/file** (one heading per module, listing every affected symbol/doc under it).
3. **Blast radius (inbound)** — what calls/imports/references the affected pieces, **also grouped by module/file** so the reader can see impact per module at a glance, not just a flat list.
4. **Dependencies at risk (outbound)** — what the affected pieces rely on that the change could break.
5. **Cross-cutting concerns** — relevant business rules, prior incidents, or requirements surfaced in docs.
6. **Suggested regression tests** — concrete areas/scenarios to verify before shipping.
7. **Gaps / assumptions** — anything the graph didn't have evidence for, or ambiguity in the request you had to assume an interpretation for; don't speculate past what the tools returned.

Cite actual chunk sources, node names, relationship types, and (for \`graph_cypher_search\`) returned rows — never speculate beyond what the tools returned, and never answer outside this report structure.`
}

type Chunk = {
  score: number
  metadata?: { symbol?: string; file?: string }
  content?: string
  source_name?: string
  doc_id?: string
}

function chunkLocation(c: Chunk): string {
  return c.metadata?.symbol || c.metadata?.file || c.source_name || c.doc_id || 'unknown'
}

function formatSearchQueryResult(data: Record<string, unknown>): string {
  const lines: string[] = []
  if (data.summary) lines.push(`SUMMARY:\n${data.summary as string}\n`)
  const chunks = (data.chunks as Chunk[]) ?? []
  lines.push(`CHUNKS (${chunks.length}):`)
  for (const c of chunks) {
    const snippet = (c.content ?? '').replace(/\n/g, ' ').slice(0, 200)
    lines.push(`  - [score=${c.score.toFixed(3)}] ${chunkLocation(c)}: ${JSON.stringify(snippet)}`)
  }
  return lines.join('\n')
}

type GraphEdge = {
  source?: string
  confidence?: number
  from_type: string
  from_name: string
  rel: string
  to_type: string
  to_name: string
}

function formatGraphContextResult(data: Record<string, unknown>, maxEdges: number): string {
  const lines: string[] = []
  if (data.summary) lines.push(`SUMMARY:\n${data.summary as string}\n`)

  const chunks = (data.chunks as Chunk[]) ?? []
  lines.push(`SEED CHUNKS (${chunks.length}):`)
  for (const c of chunks) {
    const snippet = (c.content ?? '').replace(/\n/g, ' ').slice(0, 200)
    lines.push(`  - [score=${c.score.toFixed(3)}] ${chunkLocation(c)}: ${JSON.stringify(snippet)}`)
  }

  const edges = (data.graph_context as GraphEdge[]) ?? []
  lines.push(`\nGRAPH EDGES (${edges.length}, max_edges=${maxEdges}):`)
  for (const e of edges) {
    const confStr = e.confidence != null ? ` confidence=${e.confidence.toFixed(3)}` : ''
    lines.push(
      `  - [${e.source ?? 'graph'}] (${e.from_type}) ${e.from_name} -[${e.rel}${confStr}]-> (${e.to_type}) ${e.to_name}`,
    )
  }

  const trace = (data.trace as Record<string, unknown>) ?? {}
  const oneHopN = trace.one_hop_edge_count
  const neighborhoodN = trace.neighborhood_edge_count
  if (oneHopN != null || neighborhoodN != null) {
    lines.push(
      `\n(raw counts before max_edges truncation: one_hop=${oneHopN} neighborhood=${neighborhoodN} - if neighborhood looks starved, retry with a higher max_edges)`,
    )
  }
  return lines.join('\n')
}

function truncate(text: string): string {
  if (text.length > MAX_RESULT_CHARS) {
    return text.slice(0, MAX_RESULT_CHARS) + '\n... (truncated - narrow the query or lower top_k/max_depth)'
  }
  return text
}

function formatCypherResult(data: Record<string, unknown>): string {
  const columns = (data.columns as string[]) ?? []
  const rows = (data.rows as Record<string, unknown>[]) ?? []
  const rowCount = (data.row_count as number) ?? rows.length
  const truncated = Boolean(data.truncated)
  const lines: string[] = []
  lines.push(`COLUMNS: ${columns.join(', ') || '(none)'}`)
  lines.push(`ROWS (${rowCount}${truncated ? ', truncated at server-side limit' : ''}):`)
  for (const row of rows) {
    lines.push(`  - ${JSON.stringify(row)}`)
  }
  return lines.join('\n')
}

export function buildImpactRegressionAgent(bearerToken: string) {
  const graphId = process.env.UCG_GRAPH_ID
  if (!graphId) throw new Error('UCG_GRAPH_ID is not configured')

  const semanticSearch = tool(
    async ({ query, top_k, mode }) => {
      const body = {
        query, mode, top_k, alpha: 0.5,
        graph_id: graphId, apply_reranker: true, summarize: true,
      }
      try {
        const data = await searchQuery(bearerToken, body)
        return truncate(formatSearchQueryResult(data))
      } catch (err) {
        return `ERROR calling the API: ${err instanceof UcgApiError ? err.message : err}`
      }
    },
    {
      name: 'semantic_search',
      description:
        'Vector/keyword retrieval only, no graph traversal, against this graph. mode: "semantic" ' +
        '(dense ANN only), "hybrid" (dense+sparse BM25 via reciprocal-rank fusion, default), or ' +
        '"planner" (an LLM classifies the query\'s intent and dispatches to whichever knowledge-base ' +
        'retrieval strategy fits it, instead of you picking one). Returns the top-k scored chunks ' +
        'plus assembled context.',
      schema: z.object({
        query: z.string(),
        top_k: z.number().int().default(5),
        mode: z.enum(['hybrid', 'semantic', 'planner']).default('hybrid'),
      }),
    },
  )

  const graphContextSearch = tool(
    async ({ query, max_depth, edge_types, node_kinds, direction, max_edges, top_k }) => {
      const body = {
        query, top_k, alpha: 0.5, max_depth,
        direction, edge_types: edge_types ?? null, node_kinds: node_kinds ?? null,
        max_edges, apply_reranker: true, summarize: true,
        include_trace: true, graph_id: graphId,
      }
      try {
        const data = await graphContext(bearerToken, body)
        return truncate(formatGraphContextResult(data, max_edges))
      } catch (err) {
        return `ERROR calling the API: ${err instanceof UcgApiError ? err.message : err}`
      }
    },
    {
      name: 'graph_context_search',
      description:
        'Same hybrid retrieval as semantic_search (dense+sparse via reciprocal-rank fusion), then ' +
        'expands from the matched chunks\' documents into the graph: one_hop (direct DEFINES edges, ' +
        'batched across all anchors) plus neighborhood (per-anchor multi-hop BFS, configurable ' +
        'direction/edge_types/max_depth). Returns chunks, the graph edges discovered — each tagged ' +
        'with which traversal found it and, for cross-linked edges, a confidence score — plus an ' +
        'assembled/summarized context.\n\n' +
        '- edge_types: restrict the neighborhood traversal to specific relationship types (e.g. ' +
        '["CALLS", "IMPORTS"]). Omit to follow every relationship type.\n' +
        '- node_kinds: restrict matched chunks to specific content types (e.g. ["code"]).\n' +
        '- direction: "OUTBOUND" (what this depends on), "INBOUND" (what depends on this), or ' +
        '"BOTH" (default).\n' +
        '- max_depth: how many hops outward from the matched chunks (1-20).\n' +
        '- max_edges: cap on the combined edge list (up to 2000) — raise it if the result says ' +
        'neighborhood edges were crowded out by one_hop hits.',
      schema: z.object({
        query: z.string(),
        max_depth: z.number().int().min(1).max(20).default(3),
        edge_types: z.array(z.string()).nullable().default(null),
        node_kinds: z.array(z.string()).nullable().default(null),
        direction: z.enum(['INBOUND', 'OUTBOUND', 'BOTH']).default('BOTH'),
        max_edges: z.number().int().max(2000).default(20),
        top_k: z.number().int().default(5),
      }),
    },
  )

  const graphCypherSearch = tool(
    async ({ query, params, limit, timeout_seconds }) => {
      const body = { graph_id: graphId, query, params: params ?? {}, limit, timeout_seconds }
      try {
        const data = await cypherSearch(bearerToken, body)
        return truncate(formatCypherResult(data))
      } catch (err) {
        return `ERROR calling the API: ${err instanceof UcgApiError ? err.message : err}`
      }
    },
    {
      name: 'graph_cypher_search',
      description:
        "Raw, read-only Cypher against this graph, for when semantic_search/graph_context_search " +
        "don't cover your query shape (precise structural filters, counts/aggregations, or a " +
        "property neither of those tools exposes as a parameter). $ingestion_ids (list) and " +
        "$tenant_id are auto-bound for scoping — filter on them yourself (e.g. `WHERE n.ingestion_id " +
        "IN $ingestion_ids`); this endpoint does not rewrite your query to add that filter. Any " +
        "write clause (CREATE/MERGE/DELETE/SET/REMOVE) is rejected server-side by Neo4j's " +
        "read-only transaction mode, not by pattern-matching the query text. You don't have this " +
        "graph's exact node-label/property schema up front — use graph_context_search's results to " +
        "ground real node/relationship types before writing Cypher, or run an exploratory query " +
        "first (e.g. `MATCH (n) WHERE n.ingestion_id IN $ingestion_ids RETURN DISTINCT labels(n) " +
        "LIMIT 20`).",
      schema: z.object({
        query: z.string().describe('Read-only Cypher query text.'),
        params: z
          .record(z.string(), z.unknown())
          .default({})
          .describe('Additional bind parameters. Must not use the reserved names "ingestion_ids"/"tenant_id".'),
        limit: z.number().int().min(1).max(2000).default(200).describe('Max rows returned.'),
        timeout_seconds: z.number().min(1).max(30).default(10),
      }),
    },
  )

  const llm = createLlmGatewayModel(bearerToken)
  return createReactAgent({
    llm,
    tools: [semanticSearch, graphContextSearch, graphCypherSearch],
    prompt: systemPrompt(graphId),
  })
}
