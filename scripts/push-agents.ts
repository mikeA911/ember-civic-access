// Pushes the civic agents to the app's Ember instance (ADR-0013): four voice
// agents (one per demo voice) and one chat agent. Run after changing
// src/agents/definition.ts, from the repository folder:
//
//   npx tsx --env-file=.env.local scripts/push-agents.ts            # show what would be pushed
//   npx tsx --env-file=.env.local scripts/push-agents.ts --apply    # push definitions, and voice when it changed
//   npx tsx --env-file=.env.local scripts/push-agents.ts --apply --telegram   # also connect TELEGRAM_BOT_TOKEN to civic-chat
//
// Environment:
//   EMBER_URL, EMBER_API_KEY   The Ember instance and this app's key (scopes agents, chat, knowledge:write).
//   APP_URL                    This app's public URL; Ember sends tool calls to APP_URL/api/ember/tools.
//   CIVIC_KNOWLEDGE_BASE       Knowledge base search_knowledge uses (default civic-front-desk).
//   CIVIC_TRANSFER_TO          Optional human desk number (E.164) or SIP URI for warm transfer.
//   CIVIC_PUBLIC_WEB_DEMO      "true" lets the public demo page call the voice agents (5 minutes per call).
//                              Anyone with the page spends the Telnyx credit: push again without it after the demo.
//   TELEGRAM_BOT_TOKEN         With --telegram: the bot from @BotFather. Connect once; Ember keeps it.

import { EmberClient, EmberApiError } from '@mikea911/ember-sdk'
import { allAgents } from '../src/agents/definition'

const apply = process.argv.includes('--apply')
const telegram = process.argv.includes('--telegram')

function need(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Set ${name}`)
  return value
}

async function main() {
  const agents = allAgents({
    transferTo: process.env.CIVIC_TRANSFER_TO?.trim() || undefined,
    publicWebDemo: process.env.CIVIC_PUBLIC_WEB_DEMO === 'true',
  })
  if (!apply) {
    for (const [name, definition] of Object.entries(agents)) console.log(`--- ${name}\n${JSON.stringify(definition, null, 2)}`)
    console.log('\nNothing pushed. Run again with --apply.')
    return
  }

  const ember = new EmberClient({ baseUrl: need('EMBER_URL'), apiKey: need('EMBER_API_KEY') })
  const toolsUrl = `${need('APP_URL').replace(/\/+$/, '')}/api/ember/tools`
  const knowledgeBaseIds = [process.env.CIVIC_KNOWLEDGE_BASE?.trim() || 'civic-front-desk']

  let failed = 0
  for (const [name, definition] of Object.entries(agents)) {
    try {
      const pushed = await ember.agents.push(name, { definition, toolsUrl, knowledgeBaseIds })
      console.log(`${name}: ${pushed.created ? 'created' : 'updated'} (${pushed.version})`)
      if (pushed.webhookSecret) {
        console.log(`\n  New webhook secret. Store it now as EMBER_WEBHOOK_SECRET (Sensitive) in this app's settings:\n  ${pushed.webhookSecret}\n`)
      }
      if (definition.speech && !pushed.channels.voice?.upToDate) {
        const { voice } = await ember.agents.pushVoice(name)
        console.log(`  voice: Telnyx assistant ${voice.assistantId} ${voice.action}`)
      }
    } catch (err) {
      failed++
      console.error(`${name}: failed: ${err instanceof EmberApiError ? `${err.code}: ${err.message}` : err}`)
    }
  }

  if (telegram) {
    const { telegram: bot } = await ember.agents.connectTelegram('civic-chat', need('TELEGRAM_BOT_TOKEN'))
    console.log(`civic-chat: Telegram bot @${bot.botUsername} connected`)
  }
  if (failed) process.exitCode = 1
}

main().catch((err) => {
  console.error(err instanceof EmberApiError ? `${err.code}: ${err.message}` : err)
  process.exit(1)
})
