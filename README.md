# Ember Civic Access

An AI front desk for a police non-emergency line in the Philippines: it answers calls and chats in English, Filipino and Taglish, answers questions from the institution's approved knowledge, and hands emergencies to an officer. **Demo stage**: sample content, not a real police line.

It is a client app on Ember ([ADR-0013](https://github.com/mikeA911/ember/blob/main/docs/architecture-decisions/ADR-0013-agents-from-the-outside.md)). The agents are defined in this repository; the client's Ember instance runs them on the phone (Telnyx), Telegram and web chat, and calls this app's tools.

| Path | What |
|---|---|
| `/demo` | Public voice demo: pick a voice, press Call (needs `CIVIC_DEMO=true`) |
| `/desk` | Officer desk: what callers reported (password `DESK_PASSWORD`, user `desk`) |
| `/api/ember/tools/{tool}` | Tools Ember calls, signed |

## Set up

1. **Ember instance.** The client's instance must have Ember's migrations through `20261215100001_agents_from_the_outside.sql`. For voice, it also needs `TELNYX_API_KEY`, `TELNYX_PUBLIC_KEY`, `EMBER_TELNYX_TOOL_SECRET` and `EMBER_TELNYX_TOOL_SECRET_REF` (Ember's guide, `docs/guides/client-app-on-ember.md`).
2. **API key.** In the Ember repository:
   ```
   node --env-file=.env.<instance>.local scripts/create-api-key.mjs --name "Civic Access" --acting-user <admin email> \
     --scopes agents,chat,knowledge:write --knowledge-bases civic-front-desk
   ```
3. **Database.** In the instance's Supabase SQL Editor, run `supabase/migrations/20261216100001_civic_events.sql`, then set the app role's password (a long random one, kept out of git):
   ```sql
   alter role civic_app with password '<password>';
   ```
   `CIVIC_DATABASE_URL` is the pooler URI (Connect → Transaction pooler) with user `civic_app.<project ref>` and that password.
4. **Environment.** Copy `.env.example` to `.env.local` and fill it in. Deploy to Vercel with the same variables (secrets marked Sensitive).
5. **Knowledge.** `npm run load-knowledge`, then approve the five pages in Ember (Curate).
6. **Agents.** `npm run push-agents -- --apply`. The first run prints the webhook secret once: set it as `EMBER_WEBHOOK_SECRET` in `.env.local` and Vercel, and redeploy. For the public demo, push with `CIVIC_PUBLIC_WEB_DEMO=true` (anyone with the page spends Telnyx credit; push again without it afterwards).
7. **Telegram** (optional). Create a bot with @BotFather, put its token in `TELEGRAM_BOT_TOKEN`, run `npm run push-agents -- --apply --telegram` once.

## Develop

```
npm install
npm run dev
npm run typecheck && npm run lint && npm test
```

Change the agent in `src/agents/definition.ts`, bump `AGENT_VERSION`, push again.
