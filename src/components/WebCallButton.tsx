'use client'

// A browser call to a voice agent (ADR-0007), with our own button instead of
// the vendor's widget: no vendor branding, placed wherever the page puts it.
// Uses Telnyx's headless agent library for the call itself (microphone,
// WebRTC, the agent's audio), and shows a live transcript, what the agent is
// doing, and how long each answer took.
//
// The assistant must allow unauthenticated web calls (VoiceAgentDefinition
// `publicWebCalls`).

import { useCallback, useEffect, useRef, useState } from 'react'
import type { TelnyxAIAgent } from '@telnyx/ai-agent-lib'

type CallStatus = 'idle' | 'connecting' | 'active' | 'error'

interface Line {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const AGENT_STATE_TEXT: Record<string, string> = {
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
}

const ENDED_STATES = new Set(['hangup', 'destroy', 'done', 'purge'])

export function WebCallButton({
  agentId,
  callLabel = 'Call',
  endLabel = 'End call',
  youLabel = 'You',
  agentLabel = 'Assistant',
}: {
  agentId: string
  callLabel?: string
  endLabel?: string
  youLabel?: string
  agentLabel?: string
}) {
  const agentRef = useRef<TelnyxAIAgent | null>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const [status, setStatus] = useState<CallStatus>('idle')
  const [agentState, setAgentState] = useState<string | null>(null)
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [error, setError] = useState<string | null>(null)
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const statusRef = useRef<CallStatus>('idle')
  useEffect(() => {
    statusRef.current = status
  }, [status])

  const hangUp = useCallback(async () => {
    const agent = agentRef.current
    agentRef.current = null
    setStatus((s) => (s === 'error' ? s : 'idle'))
    setAgentState(null)
    if (!agent) return
    agent.removeAllListeners()
    try {
      await agent.endConversation()
    } catch {
      // already ended
    }
    try {
      await agent.disconnect()
    } catch {
      // already disconnected
    }
  }, [])

  // End the call if the component goes away or the agent changes.
  useEffect(() => () => void hangUp(), [agentId, hangUp])

  async function start() {
    setStatus('connecting')
    setError(null)
    setErrorDetail(null)
    setLines([])
    setLastLatencyMs(null)
    try {
      // Loaded on demand: the library needs the browser (WebRTC, microphone).
      const { TelnyxAIAgent } = await import('@telnyx/ai-agent-lib')
      const agent = new TelnyxAIAgent({ agentId, environment: 'production' })
      agentRef.current = agent

      agent.on('transcript.item', (item) => {
        const text = item.content?.trim()
        if (!text) return
        // The agent's speech arrives in word-sized pieces: join consecutive
        // pieces from the same speaker into one line, so each turn reads as a sentence.
        setLines((prev) => {
          const last = prev[prev.length - 1]
          if (last && last.id === item.id) {
            // A repeated id carries the item so far: replace rather than append.
            return [...prev.slice(0, -1), { ...last, content: text.startsWith(last.content) ? text : joinTranscript(last.content, text) }]
          }
          if (last && last.role === item.role) {
            return [...prev.slice(0, -1), { ...last, content: joinTranscript(last.content, text) }]
          }
          return [...prev, { id: item.id, role: item.role, content: text }]
        })
      })
      agent.on('conversation.agent.state', (data) => {
        setAgentState(data.state)
        if (typeof data.userPerceivedLatencyMs === 'number') setLastLatencyMs(data.userPerceivedLatencyMs)
      })
      agent.on('conversation.update', (notification) => {
        const call = (notification as { call?: { state?: string; remoteStream?: MediaStream } }).call
        if (call?.remoteStream && audioRef.current && audioRef.current.srcObject !== call.remoteStream) {
          audioRef.current.srcObject = call.remoteStream
        }
        if (call?.state === 'active') setStatus('active')
        if (call?.state && ENDED_STATES.has(call.state)) void hangUp()
      })
      agent.on('agent.error', (err) => {
        // Errors before the call is up are reported by start() below.
        if (agentRef.current !== agent || statusRef.current !== 'active') return
        setError('The call could not continue.')
        setErrorDetail(err?.message ?? null)
        setStatus('error')
        void hangUp()
      })

      // connect() only opens the socket; the call can start once the agent
      // reports it is connected (anonymous login done).
      const ready = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out connecting to the assistant')), 15000)
        agent.once('agent.connected', () => {
          clearTimeout(timer)
          resolve()
        })
        agent.once('agent.error', (err) => {
          clearTimeout(timer)
          reject(err instanceof Error ? err : new Error(String(err)))
        })
      })
      await agent.connect()
      await ready
      await agent.startConversation()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(
        /permission|NotAllowed/i.test(message)
          ? 'Please allow the microphone, then press Call again.'
          : 'The call could not start. Please try again.'
      )
      setErrorDetail(message)
      setStatus('error')
      void hangUp()
    }
  }

  const inCall = status === 'connecting' || status === 'active'

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        {inCall ? (
          <button
            type="button"
            onClick={() => void hangUp()}
            className="inline-flex items-center gap-2 rounded-full bg-red-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-red-700"
          >
            <PhoneIcon className="h-5 w-5 rotate-[135deg]" />
            {endLabel}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800"
          >
            <PhoneIcon className="h-5 w-5" />
            {callLabel}
          </button>
        )}
        <span className="text-sm text-zinc-600" aria-live="polite">
          {status === 'connecting'
            ? 'Connecting…'
            : status === 'active'
              ? (AGENT_STATE_TEXT[agentState ?? ''] ?? 'Connected')
              : status === 'error'
                ? error
                : ''}
          {status === 'active' && lastLatencyMs !== null ? ` · last answer in ${(lastLatencyMs / 1000).toFixed(1)} s` : ''}
        </span>
      </div>

      {status === 'error' && errorDetail ? (
        <p className="mt-2 text-xs text-zinc-500">Details: {errorDetail}</p>
      ) : null}

      {lines.length > 0 ? (
        <ol className="mt-4 max-h-72 space-y-2 overflow-y-auto border-t border-zinc-100 pt-3 text-sm">
          {lines.map((line) => (
            <li key={line.id} className={line.role === 'user' ? 'text-zinc-800' : 'text-emerald-900'}>
              <span className="font-semibold">{line.role === 'user' ? youLabel : agentLabel}: </span>
              {line.content}
            </li>
          ))}
        </ol>
      ) : null}

      <audio ref={audioRef} autoPlay playsInline className="hidden" />
    </div>
  )
}

/** Joins two transcript pieces with a space, except before punctuation. */
function joinTranscript(before: string, after: string): string {
  return /^[.,!?;:)'’]/.test(after) ? `${before}${after}` : `${before} ${after}`
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8Z" />
    </svg>
  )
}
