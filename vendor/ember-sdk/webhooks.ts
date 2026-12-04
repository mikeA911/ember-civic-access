import type { AgentDefinition, ToolCall } from './types.js'

// Your app's side of agent tools (ADR-0013). Ember sends each tool call as
//
//   POST {toolsUrl}/{tool}
//   ember-signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
//   { agent, version, tool, arguments, context }
//
// and expects { "result": { ... } } back, or an error status with
// { "error": "..." }. Check the signature before anything else.
// Uses Web Crypto, so it runs on Node 20+, edge runtimes and Deno.

export const SIGNATURE_HEADER = 'ember-signature'

/** Type-checks an agent definition in your repository. */
export function defineAgent<const T extends AgentDefinition>(definition: T): T {
  return definition
}

const encoder = new TextEncoder()

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)))
  return Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Checks an `ember-signature` header against the raw request body. */
export async function verifyEmberSignature(input: {
  secret: string
  header: string | null
  body: string
  /** Seconds a signature stays valid. Default 300. */
  toleranceSeconds?: number
  nowSeconds?: number
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!input.secret) return { ok: false, reason: 'no secret configured' }
  if (!input.header) return { ok: false, reason: 'missing signature' }
  const parts = new Map(
    input.header.split(',').map((p) => {
      const i = p.indexOf('=')
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const
    })
  )
  const t = Number(parts.get('t'))
  const v1 = parts.get('v1')
  if (!Number.isInteger(t) || !v1) return { ok: false, reason: 'malformed signature' }
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000)
  if (Math.abs(now - t) > (input.toleranceSeconds ?? 300)) return { ok: false, reason: 'stale timestamp' }
  const expected = await hmacHex(input.secret, `${t}.${input.body}`)
  return constantTimeEqual(expected, v1.toLowerCase()) ? { ok: true } : { ok: false, reason: 'bad signature' }
}

/** Throw this from a tool to answer with a 4xx and a message the agent can act on. */
export class ToolError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
    this.name = 'ToolError'
  }
}

export type ToolFunction = (args: Record<string, unknown>, call: ToolCall) => Promise<Record<string, unknown>> | Record<string, unknown>

/**
 * A request handler for all your tools: checks the signature, runs the tool
 * named in the call and answers in the shape Ember expects. In Next.js:
 *
 * ```ts
 * // app/api/ember/tools/[tool]/route.ts
 * export const POST = toolHandler({ secret: process.env.EMBER_WEBHOOK_SECRET!, tools: { report_emergency, request_human } })
 * ```
 */
export function toolHandler(options: {
  secret: string
  tools: Record<string, ToolFunction>
  /** Called for every rejected or failed call, for your logs. Never gets the arguments. */
  onError?: (info: { tool: string | null; reason: string }) => void
}): (request: Request) => Promise<Response> {
  return async (request) => {
    const body = await request.text()
    const verified = await verifyEmberSignature({ secret: options.secret, header: request.headers.get(SIGNATURE_HEADER), body })
    if (!verified.ok) {
      options.onError?.({ tool: null, reason: verified.reason })
      return Response.json({ error: 'unauthorized' }, { status: 401 })
    }
    let call: ToolCall
    try {
      call = JSON.parse(body) as ToolCall
      if (!call || typeof call.tool !== 'string' || typeof call.arguments !== 'object' || call.arguments === null) throw new Error()
    } catch {
      return Response.json({ error: 'not a tool call' }, { status: 400 })
    }
    const tool = Object.hasOwn(options.tools, call.tool) ? options.tools[call.tool] : undefined
    if (!tool) {
      options.onError?.({ tool: call.tool, reason: 'unknown tool' })
      return Response.json({ error: `unknown tool ${call.tool}` }, { status: 404 })
    }
    try {
      return Response.json({ result: await tool(call.arguments, call) })
    } catch (err) {
      if (err instanceof ToolError) return Response.json({ error: err.message }, { status: err.status })
      options.onError?.({ tool: call.tool, reason: err instanceof Error ? err.message : 'tool failed' })
      return Response.json({ error: `${call.tool} failed` }, { status: 500 })
    }
  }
}
