# tiny-gateway

An OpenAI-compatible gateway for LLM APIs, running on Cloudflare Pages and D1. It comes with a small dashboard for managing providers, keys, and usage.

Send a model as `provider/model` and the gateway routes the request to the right upstream provider, rotating through your keys and retrying when one fails. Requests are logged so you can check latency and token usage later.

## What it does

- OpenAI-compatible `/v1/chat/completions` and `/v1/models`
- Routes by model prefix, for example `mistral/mistral-small-latest`
- Multiple keys per provider, with ordered or round-robin rotation and retries on rate limits and server errors
- Optional per-provider model allowlists
- Client tokens for apps, separate from the admin secret
- Request log with status, latency, token counts, retries, and errors
- Single-user or multi-user mode
- React dashboard served from the same deployment

## Requirements

- Node.js 18+
- A Cloudflare account
- A D1 database

## Setup

Install dependencies:

```bash
npm install
```

Create a D1 database and put its id in `wrangler.jsonc`. The config expects a database named `llm-router`.

```bash
npx wrangler d1 create llm-router
```

Apply the schema:

```bash
npx wrangler d1 execute llm-router --remote --file=schema.sql
```

Set the admin secret. This is the password for the dashboard and the admin API.

```bash
npx wrangler pages secret put ADMIN_TOKEN --project-name=tiny-gateway
```

Build and deploy:

```bash
npm run build
npm run deploy
```

## Local development

Create a `.dev.vars` file:

```
ADMIN_TOKEN=dev-token-change-me
AUTH_MODE=single
```

Apply the schema locally, then start the dev server:

```bash
npx wrangler d1 execute llm-router --local --file=schema.sql
npm run dev
```

`npm run dev` builds the dashboard and serves it with Wrangler on `http://127.0.0.1:8787`.

## Using the gateway

1. Open the dashboard and log in with `ADMIN_TOKEN`.
2. Add a provider and at least one key.
3. Create a client token under API keys.

Then call it like the OpenAI API:

```bash
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer <client-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "mistral/mistral-small-latest",
    "messages": [{"role": "user", "content": "Hello"}]
  }'
```

The model must be `<provider-slug>/<model-name>`, using the slug you set for the provider in the dashboard.

## Configuration

| Variable | Description |
| --- | --- |
| `ADMIN_TOKEN` | Admin secret for the dashboard and admin API |
| `AUTH_MODE` | `single` (default) or `multi` for per-user workspaces |
| `DB` | D1 binding, configured in `wrangler.jsonc` |

Admin endpoints also accept `Authorization: Bearer <ADMIN_TOKEN>` or `X-Admin-Token: <ADMIN_TOKEN>`, which is handy for scripts.
