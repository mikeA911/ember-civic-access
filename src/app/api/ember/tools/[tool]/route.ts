import { toolHandler } from '@mikea911/ember-sdk'
import { pgEventStore } from '@/lib/events'
import { civicTools } from '@/lib/tools'

// Tool calls from Ember (ADR-0013): POST /api/ember/tools/{tool}, signed with
// EMBER_WEBHOOK_SECRET. toolHandler checks the signature before any tool runs.

export const dynamic = 'force-dynamic'

const handler = toolHandler({
  secret: process.env.EMBER_WEBHOOK_SECRET ?? '',
  tools: civicTools(pgEventStore),
  // Never log arguments: they can hold locations and other personal data.
  onError: ({ tool, reason }) => console.warn(`[civic] tool call ${tool ?? '(unverified)'} failed: ${reason}`),
})

export async function POST(request: Request) {
  if (!process.env.EMBER_WEBHOOK_SECRET) return Response.json({ error: 'not configured' }, { status: 503 })
  return handler(request)
}
