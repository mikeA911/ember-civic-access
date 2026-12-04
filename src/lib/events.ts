import 'server-only'
import { db } from './db'

// Events the agent records, in civic.events.

export type EventKind = 'classification' | 'emergency' | 'handoff'

export interface NewEvent {
  kind: EventKind
  agent: string
  agentVersion: string
  channel: 'voice' | 'telnyx' | 'telegram' | 'web'
  conversation: string | null
  data: Record<string, unknown>
  dedupeKey: string
}

export interface CivicEvent extends Omit<NewEvent, 'dedupeKey'> {
  id: number
  at: string
}

export interface EventStore {
  record(event: NewEvent): Promise<void>
}

export const pgEventStore: EventStore = {
  async record(e) {
    await db().query(
      `insert into civic.events (kind, agent, agent_version, channel, conversation, data, dedupe_key)
       values ($1, $2, $3, $4, $5, $6, $7) on conflict (dedupe_key) do nothing`,
      [e.kind, e.agent, e.agentVersion, e.channel, e.conversation, JSON.stringify(e.data), e.dedupeKey]
    )
  },
}

export async function recentEvents(limit = 100): Promise<CivicEvent[]> {
  const { rows } = await db().query(
    `select id, kind, agent, agent_version, channel, conversation, data, at from civic.events order by at desc limit $1`,
    [limit]
  )
  return rows.map((r) => ({
    id: Number(r.id),
    kind: r.kind,
    agent: r.agent,
    agentVersion: r.agent_version,
    channel: r.channel,
    conversation: r.conversation,
    data: r.data,
    at: new Date(r.at).toISOString(),
  }))
}
