import type {
  AddedDocument,
  Agent,
  AgentChatReply,
  AgentDefinition,
  PushedAgent,
  BusinessCard,
  ChatReply,
  Extraction,
  ExtractionSchema,
  InstanceInfo,
  KnowledgeHit,
  OrfReceipt,
  ReceiptPublicKey,
  ReceiptRequest,
  ReceiptVerification,
} from './types.js'

/** An error response from Ember, with its code (e.g. `forbidden`, `invalid_request`). */
export class EmberApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown
  ) {
    super(message)
    this.name = 'EmberApiError'
  }
}

export interface EmberClientOptions {
  /** The instance's base URL, e.g. https://ember-sandz.example.com */
  baseUrl: string
  /** The app's API key (ember_…). Server side only: never ship it to a browser. */
  apiKey: string
  /** Defaults to the global fetch. */
  fetch?: typeof fetch
  /** Per-request timeout in milliseconds. Default 60 000 (chat and extraction can take a while). */
  timeoutMs?: number
}

type ImageInput = Uint8Array | ArrayBuffer | Blob | string
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

/**
 * Client for Ember API v1 (ADR-0011). Every method maps to one endpoint and
 * throws EmberApiError on an error response.
 *
 * ```ts
 * const ember = new EmberClient({ baseUrl: process.env.EMBER_URL!, apiKey: process.env.EMBER_API_KEY! })
 * const { reply, conversationId } = await ember.chat({ message: 'What does Sandz do?' })
 * ```
 */
export class EmberClient {
  private readonly baseUrl: string
  private readonly apiKey: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number

  constructor(options: EmberClientOptions) {
    if (typeof window !== 'undefined' && typeof (globalThis as { process?: unknown }).process === 'undefined') {
      throw new Error('EmberClient holds a secret API key: use it on your server, not in the browser.')
    }
    if (!options.apiKey?.startsWith('ember_')) throw new Error('apiKey must be an Ember API key (ember_…).')
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.apiKey = options.apiKey
    this.fetchImpl = options.fetch ?? fetch
    this.timeoutMs = options.timeoutMs ?? 60_000
  }

  /** The key's name, scopes and knowledge bases. A cheap way to check a key works. */
  info(): Promise<InstanceInfo> {
    return this.request('GET', '/api/v1')
  }

  readonly knowledge = {
    search: (input: { query: string; knowledgeBaseId?: string; limit?: number }): Promise<{ results: KnowledgeHit[] }> =>
      this.request('POST', '/api/v1/knowledge/search', input),
    /** Adds a page of text or Markdown. It is searchable once a curator approves it in Ember. */
    addDocument: (input: { title: string; content: string; sourceUrl?: string; knowledgeBaseId?: string }): Promise<AddedDocument> =>
      this.request('POST', '/api/v1/knowledge/documents', input),
  }

  /** One turn of the key's knowledge assistant. Pass `conversationId` from the previous reply to continue. */
  chat(input: { message: string; conversationId?: string; externalRef?: string }): Promise<ChatReply> {
    return this.request('POST', '/api/v1/chat', input)
  }

  readonly receipts = {
    /** Issues and signs an ORF receipt. */
    issue: (input: ReceiptRequest): Promise<OrfReceipt> => this.request('POST', '/api/v1/receipts', input),
    get: (id: string): Promise<OrfReceipt> => this.request('GET', `/api/v1/receipts/${encodeURIComponent(id)}`),
    /** A printable HTML page for the receipt. */
    html: async (id: string): Promise<string> => (await this.raw('GET', `/api/v1/receipts/${encodeURIComponent(id)}?format=html`)).text(),
    /** Asks the instance to check a receipt's hash and signature. See also verifyReceiptOffline. */
    verify: (receipt: unknown): Promise<ReceiptVerification> => this.request('POST', '/api/v1/receipts/verify', receipt),
    keys: (): Promise<{ keys: ReceiptPublicKey[] }> => this.request('GET', '/api/v1/receipts/keys'),
  }

  /** Reads a business card or receipt from an image. The result waits for review. */
  extract(input: { schema: 'business_card'; image: ImageInput }): Promise<Extraction<BusinessCard>>
  extract(input: { schema: 'receipt'; image: ImageInput; hints?: { countryCode?: string; currency?: string } }): Promise<Extraction>
  async extract(input: { schema: ExtractionSchema; image: ImageInput; hints?: { countryCode?: string; currency?: string } }): Promise<Extraction<BusinessCard> | Extraction> {
    return this.request('POST', '/api/v1/extract', { schema: input.schema, image: await toBase64(input.image), ...(input.hints ? { hints: input.hints } : {}) })
  }

  readonly extractions = {
    get: (id: string): Promise<Extraction> => this.request('GET', `/api/v1/extract/${encodeURIComponent(id)}`),
    /** Accept (optionally with corrections that still fit the schema) or reject. */
    review: (id: string, input: { decision: 'accept' | 'reject'; corrected?: Record<string, unknown>; notes?: string }): Promise<Pick<Extraction, 'id' | 'status' | 'accepted' | 'orf'>> =>
      this.request('POST', `/api/v1/extract/${encodeURIComponent(id)}/review`, input),
  }

  /**
   * Agents Ember runs for your app (ADR-0013). Push the definition, then the
   * channels: Ember hosts the AI voice agent, Telegram and web chat, and sends
   * every tool call except `search_knowledge` to your toolsUrl, signed.
   */
  readonly agents = {
    /** Creates or updates the agent. Your app's first push returns `webhookSecret`, once. */
    push: (
      name: string,
      input: { definition: AgentDefinition; toolsUrl?: string | null; knowledgeBaseIds?: string[] }
    ): Promise<PushedAgent> => this.request('PUT', `/api/v1/agents/${encodeURIComponent(name)}`, input),
    list: (): Promise<{ agents: Agent[] }> => this.request('GET', '/api/v1/agents'),
    get: (name: string): Promise<Agent> => this.request('GET', `/api/v1/agents/${encodeURIComponent(name)}`),
    /** Creates or updates the agent's voice assistant from its latest definition. */
    pushVoice: (name: string): Promise<{ name: string; voice: { assistantId: string; version: string; pushedAt: string; action: 'created' | 'updated' } }> =>
      this.request('POST', `/api/v1/agents/${encodeURIComponent(name)}/voice`),
    /** Connects a Telegram bot (token from @BotFather). Ember answers its messages from then on. */
    connectTelegram: (name: string, botToken: string): Promise<{ name: string; telegram: { botUsername: string | null; connectedAt: string } }> =>
      this.request('POST', `/api/v1/agents/${encodeURIComponent(name)}/telegram`, { botToken }),
    disconnectTelegram: (name: string): Promise<{ name: string; disconnected: boolean }> =>
      this.request('DELETE', `/api/v1/agents/${encodeURIComponent(name)}/telegram`),
    /** One web chat turn (needs the `chat` scope). Pass `conversationId` back to continue. */
    chat: (name: string, input: { message: string; conversationId?: string; externalRef?: string }): Promise<AgentChatReply> =>
      this.request('POST', `/api/v1/agents/${encodeURIComponent(name)}/chat`, input),
  }

  /** Replaces the secret Ember signs your tool calls with. Update EMBER_WEBHOOK_SECRET at once. */
  rotateWebhookSecret(): Promise<{ webhookSecret: string }> {
    return this.request('POST', '/api/v1/webhook-secret')
  }

  private async request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    const res = await this.raw(method, path, body)
    return (await res.json()) as T
  }

  private async raw(method: Method, path: string, body?: unknown): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.apiKey}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: unknown } } | null
        throw new EmberApiError(res.status, payload?.error?.code ?? 'http_error', payload?.error?.message ?? `Ember responded ${res.status}`, payload?.error?.details)
      }
      return res
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw new EmberApiError(0, 'timeout', `Ember did not respond within ${this.timeoutMs} ms`)
      throw err
    } finally {
      clearTimeout(timer)
    }
  }
}

async function toBase64(image: ImageInput): Promise<string> {
  if (typeof image === 'string') return image
  const bytes = image instanceof Uint8Array ? image : image instanceof ArrayBuffer ? new Uint8Array(image) : new Uint8Array(await image.arrayBuffer())
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64')
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}
