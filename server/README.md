# Reglamento de Tránsito CDMX: servidor MCP

One source of truth for Mexico City traffic law that any AI can query: Claude, OpenAI (ChatGPT and the Responses API), Meta Muse, and any other client that speaks MCP (Model Context Protocol).

The server holds the **literal text** of the Reglamento de Tránsito de la Ciudad de México (last reform published in the Gaceta Oficial on 10 Oct 2025), split into its 70 articles. The AI does not answer from memory. It calls these tools and cites the article and fraction it used.

| Tool | What it does |
|---|---|
| `buscar_en_reglamento` | Keyword search (BM25, accent-insensitive) over every article and fraction. Returns the verbatim text with its reference. |
| `leer_articulo` | Returns the full verbatim text of one article (1 to 70). |
| `calcular_multa` | Converts fines in UMA to pesos with the 2026 UMA ($117.31/day), plus the 50% early-payment amount. |
| `fuente_y_vigencia` | Which version of the law this is, where it came from, and the disclaimer. |

The server also sends instructions to the AI: search before answering, answer only from the returned text, cite every claim, and say so when the text doesn't cover the question.

## What "guaranteed" means here

The tools always return the official text word for word, so the source is fixed and checkable. The AI's own wording can still be wrong, so every answer carries article references that a person (or the app) can open with `leer_articulo` to verify. This is legal information, not legal advice.

## Run it

```
npm install
npm run build
npm start            # remote server: http://localhost:3000/mcp (Streamable HTTP)
npm run stdio        # local server over stdio
npm test             # end-to-end smoke test (15 checks)
npm run test:chat    # chat endpoint test with fake Claude and Gemini clients, no keys needed (20 checks; build ../web first)
```

To deploy, run `npm start` on any Node 20+ host with a public HTTPS address (for example Render, Railway, Fly.io or Google Cloud Run). Set `PORT` if the host requires it.

## In-app chat ("cuéntale tu situación")

`POST /api/chat` takes `{messages:[{role,content}]}` and streams the answer back as server-sent events (`{t}` text, `{aviso}`, `{error}`, `{fin}`). By default it sends the AI **only the relevant articles** (about 10K tokens): keyword search (BM25) plus meaning search (Gemini embeddings, `data/embeddings.json`), plus the procedure articles that apply to almost any stop. With `CONTEXTO=completo` it sends the **whole Reglamento (about 57K tokens)** instead. The prompt includes instructions that force a complete answer in fixed sections: what to do now, what the officer must do, what they can and can't do, your obligations, what can happen to you (fines in UMA and pesos), warning signs, and what to do afterwards, each with article citations. The prompt lives in `src/prompt.ts`.

The same server also serves the web app: set `STATIC_DIR` to the built `web/dist` folder. Routes: `/salud`, `/api/chat`, `/mcp`, and the app at `/`.

The chat uses Gemini 3.8 Flash by default: set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`). To use Claude instead, set `AI_PROVIDER=claude` and `ANTHROPIC_API_KEY` (on your own machine, `ant auth login` also works; `CLAUDE_MODEL` picks the model). Limits: 20 messages per conversation, 4,000 characters per message, 20 requests per IP every 10 minutes.

## Connect each AI

Replace `https://YOUR-HOST/mcp` with the deployed address.

**Claude apps (claude.ai, Claude Desktop):** add a custom connector with the URL `https://YOUR-HOST/mcp`. For Claude Desktop or Claude Code running locally, you can use stdio instead:

```json
{ "mcpServers": { "reglamento-cdmx": { "command": "node", "args": ["/path/to/reglamento-mcp/dist/stdio.js"] } } }
```

**Claude API (Messages API MCP connector):**

```ts
const response = await client.beta.messages.create({
  model: "claude-opus-5-5",
  max_tokens: 16000,
  betas: ["mcp-client-2025-11-20", "server-side-fallback-2026-07-01"],
  fallbacks: "default",
  mcp_servers: [{ type: "url", url: "https://YOUR-HOST/mcp", name: "reglamento-cdmx" }],
  tools: [{ type: "mcp_toolset", mcp_server_name: "reglamento-cdmx" }],
  messages: [{ role: "user", content: "¿Me pueden quitar las placas en la CDMX?" }],
});
```

**OpenAI (Responses API):**

```ts
const response = await openai.responses.create({
  model: "<your OpenAI model>",
  tools: [{ type: "mcp", server_label: "reglamento-cdmx", server_url: "https://YOUR-HOST/mcp", require_approval: "never" }],
  input: "¿Me pueden quitar las placas en la CDMX?",
});
```

In ChatGPT, add the same URL as a custom connector.

**Meta Muse:** ask Muse to connect to the MCP server at `https://YOUR-HOST/mcp` (Streamable HTTP, no auth). Muse builds the client and saves it as a reusable skill. In Muse Code, add it under `mcpServers` in `~/.config/muse/settings.json`.

## Updating the law

When the Gaceta Oficial publishes a reform:

1. Download the new PDF into `data/`. The current one is not in git (6 MB); to rebuild from it:
   `curl -L -o data/reglamento-transito-cdmx-2025-10-10.pdf https://paot.org.mx/centro/reglamentos/df/pdf/2025/RGTO_TRANSITO_CDMX_10_10_2025.pdf`
2. `pdftotext data/<file>.pdf /tmp/reglamento.txt && npm run build-kb -- /tmp/reglamento.txt`
3. Update the `version` and `url` in `scripts/build-kb.mjs`, rebuild, and run `npm test`.
4. Rebuild the meaning-search index with `npm run build-embeddings` (needs `GEMINI_API_KEY`) and the Colab notebook with `npm run notebook:publicar`.

Update `UMA_2026` in `src/kb.ts` every February when INEGI publishes the new UMA.
