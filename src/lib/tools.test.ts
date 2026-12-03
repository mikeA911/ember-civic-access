import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { toolHandler } from '@mikea911/ember-sdk'
import { allAgents, CHAT_AGENT_NAME, DEMO_VOICES, voiceAgentName } from '@/agents/definition'
import type { NewEvent } from './events'
import { civicTools } from './tools'

const SECRET = 'ewhsec_civic-test-secret-0123456789'

function setup() {
  const recorded: NewEvent[] = []
  const handler = toolHandler({ secret: SECRET, tools: civicTools({ record: async (e) => void recorded.push(e) }) })
  const call = (tool: string, args: Record<string, unknown>, conversation = 'call-1') => {
    const body = JSON.stringify({
      agent: 'civic-fil-mae',
      version: '2026-12-03.1',
      tool,
      arguments: args,
      context: { channel: 'telnyx', conversation, callId: conversation },
    })
    const t = Math.floor(Date.now() / 1000)
    const signature = `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}`
    return handler(new Request(`https://civic.test/api/ember/tools/${tool}`, { method: 'POST', body, headers: { 'ember-signature': signature } }))
  }
  return { recorded, call }
}

describe('civic tools', () => {
  it('records an emergency and tells the agent to transfer', async () => {
    const { recorded, call } = setup()
    const res = await call('report_emergency', { location: 'Colon Street, Cebu', nature: 'Shop robbery in progress', callback_ok: true })
    expect(res.status).toBe(200)
    expect((await res.json()).result).toMatchObject({ status: 'reported' })
    expect(recorded).toEqual([
      expect.objectContaining({
        kind: 'emergency',
        agent: 'civic-fil-mae',
        channel: 'telnyx',
        conversation: 'call-1',
        data: { location: 'Colon Street, Cebu', nature: 'Shop robbery in progress', callbackOk: true },
      }),
    ])
  })

  it('gives the same retried call the same dedupe key', async () => {
    const { recorded, call } = setup()
    await call('record_classification', { classification: 'emergency', reason: 'Robbery' })
    await call('record_classification', { classification: 'emergency', reason: 'Robbery' })
    await call('record_classification', { classification: 'emergency', reason: 'Robbery' }, 'call-2')
    expect(recorded[0].dedupeKey).toBe(recorded[1].dedupeKey)
    expect(recorded[2].dedupeKey).not.toBe(recorded[0].dedupeKey)
  })

  it('tells the agent what is wrong with bad arguments', async () => {
    const { recorded, call } = setup()
    const res = await call('report_emergency', { location: '  ' })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/location|nature/)
    expect((await call('record_classification', { classification: 'joke', reason: 'x' })).status).toBe(400)
    expect((await call('request_human', { reason: 'caller_asked' })).status).toBe(200)
    expect(recorded.map((e) => e.kind)).toEqual(['handoff'])
  })

  it('leaves search_knowledge to Ember', async () => {
    const { call } = setup()
    expect((await call('search_knowledge', { query: 'police clearance' })).status).toBe(404)
  })
})

describe('agents', () => {
  it('pushes one voice agent per demo voice and a chat agent, all at one version', () => {
    const agents = allAgents()
    expect(Object.keys(agents)).toEqual([...DEMO_VOICES.map((v) => voiceAgentName(v.key)), CHAT_AGENT_NAME])
    expect(new Set(Object.values(agents).map((a) => a.version)).size).toBe(1)
    expect(agents[CHAT_AGENT_NAME].speech).toBeUndefined()
    expect(agents['civic-fil-mae'].greeting).toMatch(/po/)
    for (const name of Object.keys(agents)) expect(name).toMatch(/^[a-z0-9][a-z0-9-]{1,62}$/)
  })

  it('adds the human desk only when one is set, and public web calls only on request', () => {
    expect(allAgents()['civic-en-quinn'].transferTargets).toEqual([])
    expect(allAgents()['civic-en-quinn'].publicWebCalls?.enabled).toBe(false)
    const withDesk = allAgents({ transferTo: '+639171234567', publicWebDemo: true })['civic-en-quinn']
    expect(withDesk.transferTargets).toEqual([{ name: 'Human desk', to: '+639171234567' }])
    expect(withDesk.publicWebCalls?.enabled).toBe(true)
  })
})
