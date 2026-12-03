# Ember Civic Access

An AI front desk for a public non-emergency line, built **outside** Ember (ADR-0011 and ADR-0013 in `mikeA911/ember`). Owned by Sandz.

## How it fits together

- **The agents are defined here** (`src/agents/definition.ts`) and pushed to the client's Ember instance with `npm run push-agents -- --apply`. Bump `AGENT_VERSION` on every change to the prompt, tools or speech settings.
- **Ember runs them**: the phone line (Telnyx), Telegram and web chat, conversation history, and the `search_knowledge` tool over the instance's knowledge base. This app writes no channel code.
- **This app serves the other tools** at `POST /api/ember/tools/{tool}` (`src/lib/tools.ts`). Ember signs each call; `toolHandler` from the SDK checks the signature first. Tools validate their arguments, answer fast and record into `civic.events`.
- **Data**: the app's own `civic` schema in the same database, reached as the `civic_app` role (`src/lib/db.ts`, `supabase/migrations`). Never Ember's tables; Ember only through its API (`src/lib/ember.ts`).
- **SDK**: `vendor/ember-sdk` is a copy of Ember's `packages/ember-sdk`, imported as `@mikea911/ember-sdk`. Don't edit it here.

## Rules

- Never log tool arguments or chat text: they can hold locations and other personal data.
- Secrets (`EMBER_API_KEY`, `EMBER_WEBHOOK_SECRET`, `CIVIC_DATABASE_URL`, `DESK_PASSWORD`, `TELEGRAM_BOT_TOKEN`) live in `.env.local` and Vercel (Sensitive), never in git.
- Knowledge (procedures, requirements) goes into Ember's knowledge base, not the prompt.
- Style: no semicolons, single quotes, about 150 columns.

## Next.js

This is Next.js 16: `proxy.ts` replaces middleware, route `params` are a Promise. Read the guide in `node_modules/next/dist/docs/` before writing Next.js code.

## Checks

`npm run typecheck && npm run lint && npm test`
