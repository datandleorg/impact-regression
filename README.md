# Galent Agent Chatbot

Minimal Next.js chat UI (message thread + input, single in-memory conversation — no
conversation list, no persistence) backed by a **LangGraph.js** agent. LLM calls go
through `galent-llm-gateway` (OpenAI-compatible). Login uses the same **Auth0 Regular
Web Application** as the rest of the platform.

Styling uses **Tailwind CSS** with light/dark mode following the system preference
(stored in `localStorage` under `galent-chatbot-theme`).

## Architecture

```
Browser ──> Next.js (this app)
              ├─ /api/auth/*   Auth0 code-exchange, httpOnly `galent_session` cookie
              └─ /api/chat     Node route: agent registry → LangGraph.js ReAct agent
                                → galent-llm-gateway (+ tool calls to galent-unified-
                                context-graph's search API), SSE stream to the browser
```

The client holds the entire conversation in React state and sends the full message
history with every turn — there is no server-side or database persistence. Refreshing
the page starts a new conversation.

An **agent picker** in the header selects which agent handles the conversation
(`src/lib/agentsMeta.ts` is the client-safe id/name list; `src/lib/langgraph/agents/
registry.ts` maps each id to a builder). There's one agent for now:

- **Impact/Regression Agent** (`src/lib/langgraph/agents/impactRegression.ts`) — ported
  from `galent-unified-context-graph`'s Streamlit page (`ui/pages/chatbot.py` /
  `ui/lib/chat_agent.py`): same system prompt and the same two tools
  (`semantic_search` → `/search/query`, `graph_context_search` → `/search/graph-context`),
  scoped to one `UCG_GRAPH_ID`, plus a third tool the Python side doesn't have —
  `graph_cypher_search` → `/search/cypher`, raw read-only Cypher for query shapes the
  other two can't parameterize. Built with LangGraph.js's prebuilt `createReactAgent`
  instead of Python's `create_react_agent`, but otherwise the same behavior.

Adding a second agent means adding an entry to both `agentsMeta.ts` and `registry.ts`
— the chat route and UI don't need to change.

## Prerequisites

- Node.js 18+ (Next.js 15)
- `galent-llm-gateway` running (for LLM calls)
- `galent-unified-context-graph`'s API running (for the Impact/Regression Agent's tools)
- Auth0: the same Regular Web Application used by the rest of the platform

## Setup

```bash
cd galent-agent-chatbot
cp .env.example .env.local
# set AUTH0_*, LLM_GATEWAY_URL (see below)
npm install
npm run dev
```

Open `http://localhost:5173` (default dev port).

## Auth0 dashboard (same app as platform)

On the shared **Regular Web** application, add URLs for this app's origin:

- **Allowed Callback URLs:** `https://<chatbot-host>/api/auth/callback` (and e.g. `http://localhost:5173/api/auth/callback` for local dev)
- **Allowed Logout URLs** and **Allowed Web Origins:** the chatbot origin(s)

No second Auth0 client is required — this is a shared platform resource, so make this
change deliberately rather than assuming it's already done.

## Environment

| Variable | Scope | Description |
|----------|--------|-------------|
| `AUTH0_BASE_URL` | Server | Public origin of this app (must match how you open it in the browser). |
| `AUTH0_DOMAIN` | Server | Auth0 tenant domain (no `https://`). |
| `AUTH0_CLIENT_ID` | Server | Regular Web **client id** (same as platform). |
| `AUTH0_CLIENT_SECRET` | Server | Regular Web **client secret** (never exposed to the client). |
| `AUTH0_AUDIENCE` | Server | API identifier; must match backend `AUTH0_AUDIENCE`. |
| `LLM_GATEWAY_URL` | Server | `galent-llm-gateway` base including `/v1`, e.g. `http://127.0.0.1:8031/v1`. |
| `LLM_GATEWAY_MODEL` | Server | Model name to request from the gateway. |
| `LLM_GATEWAY_API_KEY` | Server (optional) | Static bearer for the gateway if it doesn't accept the user's own Auth0 access token. If unset, the user's token is forwarded as-is. |
| `UCG_API_BASE_URL` | Server | `galent-unified-context-graph` search API base including `/api/v1`, e.g. `http://localhost:8030/api/v1`. Used by the Impact/Regression Agent's tools. |
| `UCG_GRAPH_ID` | Server | The knowledge graph the Impact/Regression Agent analyzes (`grph_...`). List candidates via `GET {UCG_API_BASE_URL}/graphs`. |
| `NEXT_PUBLIC_AUTH_TOKEN` | Client (build-time) | Optional static Bearer for local dev when full Auth0 is not configured. |

If `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, and `AUTH0_BASE_URL` are set, middleware
protects `/` and `/api/chat` until the user has a valid `galent_session` cookie.

## Production

```bash
npm run build
npm run start   # port 5173 by default; override with next start -p <port>
```

## Docker

A multi-stage `Dockerfile` builds the app in Next.js **standalone** mode and runs it
as a non-root user under `dumb-init` on port `5173`. All server-side env vars
(`AUTH0_*`, `LLM_GATEWAY_*`) are read at **runtime** — pass them via `--env-file` / `-e`
at `docker run` time, not as build args.

```bash
docker build -t galent-agent-chatbot:latest .

docker run --rm -it \
  --name galent-agent-chatbot \
  -p 5173:5173 \
  --env-file .env.local \
  galent-agent-chatbot:latest
```

If the gateway runs on the host:

- **macOS / Windows:** `LLM_GATEWAY_URL=http://host.docker.internal:8031/v1`
- **Linux:** run with `--add-host=host.docker.internal:host-gateway`, or use `--network=host` and keep `127.0.0.1` URLs.

## Features

- **Auth:** sign in via `/api/auth/login`, log out via `/api/auth/logout` — same SSO session as the rest of the platform.
- **Agent picker:** dropdown in the header selects which agent handles the conversation.
- **Single conversation, in memory:** no sidebar, no conversation list, no backend persistence — the thread lives in the browser tab only.
- **Streaming:** token-by-token via SSE from `/api/chat`; the agent's pre-tool-call reasoning is discarded client-side once it starts calling tools, so only the final report streams into view.
- **Markdown:** assistant replies rendered via `react-markdown` + `remark-gfm`.
