// Adds the sample knowledge in knowledge/*.md to the app's Ember knowledge
// base, for search_knowledge. Run once, from the repository folder:
//
//   npx tsx --env-file=.env.local scripts/load-knowledge.ts
//
// Pages are searchable only after a curator approves them in Ember
// (Curate → the document → approve). A page already there is skipped.
// Needs the key's knowledge:write scope and CIVIC_KNOWLEDGE_BASE (default civic-front-desk).

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { EmberApiError, EmberClient } from '@mikea911/ember-sdk'

async function main() {
  const baseUrl = process.env.EMBER_URL
  const apiKey = process.env.EMBER_API_KEY
  if (!baseUrl || !apiKey) throw new Error('Set EMBER_URL and EMBER_API_KEY')
  const ember = new EmberClient({ baseUrl, apiKey })
  const knowledgeBaseId = process.env.CIVIC_KNOWLEDGE_BASE?.trim() || 'civic-front-desk'
  const dir = path.join(process.cwd(), 'knowledge')

  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()) {
    const content = readFileSync(path.join(dir, file), 'utf8')
    const title = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file
    try {
      const added = await ember.knowledge.addDocument({ title, content, knowledgeBaseId, sourceUrl: `https://github.com/mikeA911/ember-civic-access/blob/main/knowledge/${file}` })
      console.log(`${file}: added (${added.status}, ${added.chunks ?? '?'} passages)`)
    } catch (err) {
      if (err instanceof EmberApiError && err.code === 'conflict') console.log(`${file}: already there`)
      else throw err
    }
  }
  console.log('\nApprove the new pages in Ember (Curate) before the agent can use them.')
}

main().catch((err) => {
  console.error(err instanceof EmberApiError ? `${err.code}: ${err.message}` : err)
  process.exit(1)
})
