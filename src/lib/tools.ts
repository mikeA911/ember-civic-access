import { createHash } from 'node:crypto'
import { z } from 'zod'
import { ToolError, type ToolCall, type ToolFunction } from '@mikea911/ember-sdk'
import { CLASSIFICATIONS, HANDOFF_REASONS } from '@/agents/definition'
import type { EventKind, EventStore } from './events'

// The tools this app serves for the civic agent (ADR-0013). Ember answers
// search_knowledge itself; these three record what happened in civic.events
// and tell the agent what to do next. Each answers fast: a caller is waiting.

const text = (max: number) => z.string().trim().min(1).transform((s) => s.slice(0, max))

const Classification = z.object({ classification: z.enum(CLASSIFICATIONS), reason: text(300).optional() })
const Emergency = z.object({ location: text(300), nature: text(300), callback_ok: z.boolean().optional() })
const Handoff = z.object({ reason: z.enum(HANDOFF_REASONS), note: text(300).optional() })

function parse<T>(schema: z.ZodType<T>, args: Record<string, unknown>): T {
  const parsed = schema.safeParse(args)
  if (!parsed.success) {
    throw new ToolError(parsed.error.issues.map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`).join('; '))
  }
  return parsed.data
}

function dedupeKey(kind: EventKind, call: ToolCall, data: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify([kind, call.agent, call.context.conversation, data])).digest('hex')
}

export function civicTools(store: EventStore): Record<string, ToolFunction> {
  async function record(kind: EventKind, call: ToolCall, data: Record<string, unknown>) {
    await store.record({
      kind,
      agent: call.agent,
      agentVersion: call.version,
      channel: call.context.channel,
      conversation: call.context.conversation,
      data,
      dedupeKey: dedupeKey(kind, call, data),
    })
  }

  return {
    record_classification: async (args, call) => {
      const { classification, reason } = parse(Classification, args)
      await record('classification', call, { classification, reason: reason ?? null })
      return { status: 'recorded' }
    },
    report_emergency: async (args, call) => {
      const { location, nature, callback_ok } = parse(Emergency, args)
      await record('emergency', call, { location, nature, callbackOk: callback_ok ?? null })
      return { status: 'reported', next_step: 'Transfer the caller to the human desk now, briefing the officer with the location and nature.' }
    },
    request_human: async (args, call) => {
      const { reason, note } = parse(Handoff, args)
      await record('handoff', call, { reason, note: note ?? null })
      return { status: 'recorded', next_step: 'Connect the caller to an officer now.' }
    },
  }
}
