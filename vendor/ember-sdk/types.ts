// Types for Ember API v1 (ADR-0011). Kept by hand in step with the routes in
// src/app/api/v1/ of the Ember repository; the API only ever adds fields.

export type ApiKeyScope = 'knowledge:read' | 'knowledge:write' | 'chat' | 'receipts:read' | 'receipts:write' | 'extract' | 'agents'

export interface InstanceInfo {
  instance: string
  apiVersion: 'v1'
  key: { name: string; scopes: ApiKeyScope[]; knowledgeBaseIds: string[] }
}

export interface KnowledgeHit {
  knowledgeBaseId: string
  /** "current": a current-information article (latest facts, wins on conflicts); "reference": a passage of a long-lived document. */
  kind: 'current' | 'reference'
  /** When a current-information article was last published. */
  updatedAt?: string | null
  title: string
  sourceUrl: string | null
  content: string
  similarity: number
}

export interface AddedDocument {
  documentId: string
  knowledgeBaseId: string
  /** Normally `review`: a curator approves the chunks in Ember before search uses them. */
  status: string
  chunks: number | null
}

export interface ChatReply {
  conversationId: string
  reply: string
  sources: { title: string; url: string | null }[]
}

// --- Open Receipt Format 0.1 (openreceiptformat/orf-spec) -------------------

export interface OrfTaxIdentifier {
  scheme: string
  value: string
}

export interface OrfLineItem {
  line_item_id?: string
  description: string
  quantity: number
  unit_price: number
  net_amount?: number
  line_total: number
}

export interface OrfReceipt {
  orf_version: string
  receipt: {
    receipt_id: string
    issue_timestamp: string
    receipt_type: 'sale' | 'refund' | 'void' | 'proforma'
    status?: 'issued' | 'voided' | 'reissued'
  }
  merchant: { merchant_id?: string; legal_name: string; display_name?: string; country_code: string; tax_identifiers?: OrfTaxIdentifier[] }
  customer?: { customer_id?: string; legal_name?: string; tax_identifiers?: OrfTaxIdentifier[] }
  line_items: OrfLineItem[]
  tax?: { tax_scheme?: string; tax_lines?: { rate: number; base_amount?: number; tax_amount: number; jurisdiction?: string }[] }
  payment?: { payment_method?: string; provider?: string; authorization_code?: string }
  total: number
  currency: string
  trust?: { hash?: string; hash_algorithm?: string; signature?: string; signed_by?: string }
  extensions?: Record<string, unknown>
}

/** What you send to issue a receipt: Ember sets the version, receipt id, status and trust. */
export type ReceiptRequest = Omit<OrfReceipt, 'orf_version' | 'receipt' | 'trust'> & {
  receipt?: { issue_timestamp?: string; receipt_type?: OrfReceipt['receipt']['receipt_type'] }
}

export type ReceiptVerification = { valid: true; keyId: string; hash: string } | { valid: false; reason: string }

export interface ReceiptPublicKey {
  kty: 'OKP'
  crv: 'Ed25519'
  x: string
  kid: string
  use: 'sig'
  alg: 'EdDSA'
}

// --- Document extraction ------------------------------------------------------

export type ExtractionSchema = 'business_card' | 'receipt'
export type ExtractionStatus = 'needs_review' | 'accepted' | 'rejected'

export interface BusinessCard {
  full_name?: string | null
  job_title?: string | null
  organization?: string | null
  emails: string[]
  phones: { number: string; kind: 'mobile' | 'office' | 'fax' | 'other' }[]
  website?: string | null
  address?: string | null
  social: { network: string; handle: string }[]
  other_text?: string | null
  confidence: 'high' | 'medium' | 'low'
  unreadable: string[]
}

export interface Extraction<T = Record<string, unknown>> {
  id: string
  schema: ExtractionSchema
  status: ExtractionStatus
  data: T
  accepted?: T | null
  model: string
  /** Receipts only: the ORF form of what was read, or what is missing for one. */
  orf?: { receipt: OrfReceipt | null; missing: string[] }
}

// --- Agents (ADR-0013) ----------------------------------------------------------

/** JSON Schema for a tool's arguments. */
export interface ToolParameters {
  type: 'object'
  properties: Record<string, unknown>
  required?: string[]
}

export interface AgentTool {
  /** Lowercase letters, digits and underscores. `search_knowledge` is answered by Ember from the agent's knowledge bases. */
  name: string
  description: string
  parameters: ToolParameters
  /** How long a caller waits for the tool, 1 000 to 30 000 ms. Default 10 000. */
  timeoutMs?: number
  /** Phrases the voice agent says while the tool runs, so callers don't hear silence. */
  fillerMessages?: { onStart?: string; ifSlow?: { afterMs: number; text: string }[] }
}

/** An agent as your app defines it. Push it with `ember.agents.push`. */
export interface AgentDefinition {
  /** Bump on every change: conversations and tool calls record the version that handled them. */
  version: string
  /** Display name; also the voice assistant's name. */
  name: string
  description?: string
  greeting: string
  instructions: string
  tools?: AgentTool[]
  /** Needed for voice. A chat-only agent leaves it out. */
  speech?: {
    /** A voice id from the instance's operator (Sandz), who lists the voices and languages available. */
    voice: string
    transcriptionModel: string
    transcriptionSettings?: Record<string, unknown>
    llm: string
  }
  transferTargets?: { name: string; to: string }[]
  transferInstructions?: string
  tags?: string[]
  /** Calls from a web page without signing in. Anyone with the page spends the account's credit: demos only. */
  publicWebCalls?: { enabled: boolean; timeLimitSecs: number }
  recordCalls?: boolean
  webWidget?: { startCallText?: string; position?: 'fixed' | 'static' }
  /** Wording for Telegram and web chat, where it differs from the phone. */
  chat?: { greeting?: string; instructions?: string; fallbackReply?: string }
}

export interface Agent {
  name: string
  displayName: string
  version: string
  toolsUrl: string | null
  knowledgeBaseIds: string[]
  tools: string[]
  voiceCapable: boolean
  channels: {
    voice: { assistantId: string; version: string; pushedAt: string; upToDate: boolean } | null
    telegram: { botUsername: string | null; connectedAt: string } | null
    web: { path: string }
  }
  updatedAt: string
}

export interface PushedAgent extends Agent {
  created: boolean
  /** Only on your app's first push: the secret Ember signs tool calls with. Store it as EMBER_WEBHOOK_SECRET. */
  webhookSecret?: string
}

export interface AgentChatReply {
  conversationId: string
  reply: string
  version: string
}

/** What Ember sends your tools URL for each tool call. */
export interface ToolCall<Args = Record<string, unknown>> {
  agent: string
  version: string
  tool: string
  arguments: Args
  context: {
    channel: 'voice' | 'telegram' | 'web'
    /** Ember's conversation id (chat) or the call's id (voice). */
    conversation: string | null
    callId: string | null
    /** Your own session id, for web chat. */
    externalRef?: string
  }
}
