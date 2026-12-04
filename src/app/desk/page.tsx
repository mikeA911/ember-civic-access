import type { Metadata } from 'next'
import { connection } from 'next/server'
import { recentEvents, type CivicEvent } from '@/lib/events'

// The officer desk: what the agent recorded, newest first, grouped by call or
// chat. Emergencies stand out. Behind DESK_PASSWORD (src/proxy.ts).

export const metadata: Metadata = { title: 'Civic desk' }

const KIND_STYLE: Record<CivicEvent['kind'], string> = {
  emergency: 'border-red-300 bg-red-50 text-red-900',
  handoff: 'border-amber-300 bg-amber-50 text-amber-900',
  classification: 'border-zinc-200 bg-white text-zinc-800',
}

const CHANNEL: Record<CivicEvent['channel'], string> = { voice: 'Call', telnyx: 'Call', telegram: 'Telegram', web: 'Web chat' }

function describe(e: CivicEvent): string {
  const d = e.data as Record<string, string | boolean | null>
  if (e.kind === 'emergency') return `Emergency at ${d.location}: ${d.nature}${d.callbackOk === true ? ' (callback OK)' : ''}`
  if (e.kind === 'handoff') return `Hand-off to an officer: ${String(d.reason).replace('_', ' ')}${d.note ? `. ${d.note}` : ''}`
  return `Classified ${String(d.classification).replace('_', ' ')}${d.reason ? `: ${d.reason}` : ''}`
}

export default async function DeskPage() {
  await connection()
  let events: CivicEvent[] = []
  let error: string | null = null
  try {
    events = await recentEvents(200)
  } catch (err) {
    console.error('[civic] desk could not read events:', err instanceof Error ? err.message : err)
    error = 'The desk cannot reach the database right now.'
  }

  const groups = new Map<string, CivicEvent[]>()
  for (const e of events) {
    const key = `${e.channel}:${e.conversation ?? e.id}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Civic desk</h1>
      <p className="mt-1 text-sm text-zinc-600">What the AI front desk recorded, newest first. Reload for new calls and chats.</p>
      {error && <p className="mt-6 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!error && groups.size === 0 && <p className="mt-6 text-zinc-600">Nothing recorded yet.</p>}
      <ol className="mt-6 flex flex-col gap-4">
        {[...groups.entries()].map(([key, list]) => {
          const urgent = list.some((e) => e.kind === 'emergency')
          return (
            <li key={key} className={`rounded-lg border p-4 ${urgent ? 'border-red-400 bg-white' : 'border-zinc-200 bg-white'}`}>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                {CHANNEL[list[0].channel]} · {new Date(list[0].at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} · {list[0].agent}
              </p>
              <ul className="mt-2 flex flex-col gap-2">
                {list.map((e) => (
                  <li key={e.id} className={`rounded border px-3 py-2 text-sm ${KIND_STYLE[e.kind]}`}>
                    {describe(e)}
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ol>
    </main>
  )
}
