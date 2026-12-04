// The civic front desk agent: an AI assistant for a police non-emergency
// line in the Philippines (ADR-0006 in the Ember repository). It runs on
// Ember (ADR-0013): Ember hosts the phone line (Telnyx), Telegram and web
// chat, and answers search_knowledge from the agent's knowledge base. The
// other tools are served by this app (src/app/api/ember/tools/[tool]).
//
// Bump AGENT_VERSION whenever the prompt, tools or settings change: every
// conversation and tool call records the version that handled it.

import { defineAgent, type AgentDefinition, type AgentTool } from '@mikea911/ember-sdk'

export const AGENT_VERSION = '2026-12-04.1'

export const CLASSIFICATIONS = ['emergency', 'non_emergency', 'possible_prank', 'unclear'] as const
export const HANDOFF_REASONS = ['unclear', 'silent', 'cannot_resolve', 'caller_asked', 'emergency'] as const

type Language = 'en' | 'fil'

/**
 * Demo voices, one Ember agent (and so one Telnyx assistant) each, with the
 * same prompt and tools. `language` sets the greeting and the language the
 * agent starts in; every voice follows the caller if they switch.
 */
export interface DemoVoice {
  key: string
  language: Language
  /** Shown on the demo page button. */
  label: string
  /** A word for the voice's character, shown on the demo page. */
  style: string
  voice: string
  /** Language model, when it differs from the default. */
  llm?: string
}

/**
 * Kimi K2.6 reasons silently before each reply and took 5–7 s per answer in test calls
 * (27 November 2026). GLM-5.3-Flash answered the same Filipino question in 1.3–1.6 s.
 */
const DEFAULT_LLM = 'moonshotai/Kimi-K2.6'
const FAST_LLM = 'zai-org/GLM-5.3-Flash'

export const DEMO_VOICES: DemoVoice[] = [
  { key: 'en-quinn', language: 'en', label: 'English · Quinn', style: 'Calm', voice: 'Telnyx.Ultra.045f0292-0731-4a4c-971d-64594fc2c35a', llm: FAST_LLM },
  // Shown to us by Telnyx on 30 November 2026 as their Filipino-capable voice.
  { key: 'fil-janice', language: 'fil', label: 'Filipino · Janice', style: 'Engaging', voice: 'Telnyx.Ultra.69092565-1c93-4a88-9f2c-ac8cddaf9f65', llm: FAST_LLM },
  { key: 'fil-mae', language: 'fil', label: 'Filipino · Mae', style: 'Calm', voice: 'Telnyx.Ultra.6d14ac2a-4dda-46f8-bd6f-0722db08ec00', llm: FAST_LLM },
  // Juan was on the default model for a speed comparison; in the 4 December test call it
  // repeated a whole reply after a tool call, so all voices now use the fast model.
  { key: 'fil-juan', language: 'fil', label: 'Filipino · Juan', style: 'Clear', voice: 'Telnyx.Ultra.5cd73b8e-703e-4f73-9e30-56876c620204', llm: FAST_LLM },
]

export const DEFAULT_DEMO_VOICE = 'en-quinn'

/** The Ember agent name for a demo voice, and for chat. */
export const voiceAgentName = (key: string) => `civic-${key}`
export const CHAT_AGENT_NAME = 'civic-chat'

// Short on purpose: callers start talking before a long greeting ends (test calls, 4 December 2026).
const GREETINGS: Record<Language, string> = {
  en: 'Hello, this is the police AI assistant. This call is transcribed. How can I help?',
  fil: 'Magandang araw po, AI assistant po ito ng pulis. Tina-transcribe po ang tawag. Ano po ang maitutulong ko?',
}

const CHAT_GREETING =
  'Magandang araw po! Hello! I am the police AI assistant (demo). This chat is saved for review. For an emergency, dial 911 or tell me now. Ano po ang maitutulong ko?'

const LANGUAGE_RULES: Record<Language, string> = {
  en: '- Start in English. If the caller speaks Filipino or Taglish, reply in the language they use, and switch if they switch.',
  fil: '- Start in Filipino (Tagalog), with po and opo. If the caller speaks English or Taglish, reply in the language they use, and switch if they switch.',
}

/** Said while the knowledge base is searched, so the caller doesn't hear dead air. */
const SEARCH_FILLERS: Record<Language, NonNullable<AgentTool['fillerMessages']>> = {
  en: { onStart: 'One moment, let me check.', ifSlow: [{ afterMs: 4000, text: 'Still checking, just a moment.' }] },
  fil: { onStart: 'Sandali lang po, titingnan ko.', ifSlow: [{ afterMs: 4000, text: 'Sandali na lang po.' }] },
}

const TOOLS: AgentTool[] = [
  {
    // Answered by Ember from the agent's knowledge base.
    name: 'search_knowledge',
    description:
      "Search the institution's approved knowledge base for the caller's non-emergency question. Use it before answering any question about services, requirements, offices, hours or procedures. Answer only from the results it returns.",
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: "The caller's question restated in a few words, in English or Filipino." } },
      required: ['query'],
    },
    // A first search after a quiet spell can take several seconds while Ember starts up.
    timeoutMs: 8000,
  },
  {
    name: 'record_classification',
    description: 'Record how this call is classified. Call it as soon as you can tell, and again if it changes. Never tell the caller the classification.',
    parameters: {
      type: 'object',
      properties: {
        classification: { type: 'string', enum: [...CLASSIFICATIONS] },
        reason: { type: 'string', description: 'One short sentence explaining why.' },
      },
      required: ['classification', 'reason'],
    },
    timeoutMs: 3000,
  },
  {
    name: 'report_emergency',
    description: 'Report a clear emergency once you know where it is and what is happening. Then transfer the caller to the human desk.',
    parameters: {
      type: 'object',
      properties: {
        location: { type: 'string', description: 'Where the emergency is, as precisely as the caller can say.' },
        nature: { type: 'string', description: 'What is happening, in a few words.' },
        callback_ok: { type: 'boolean', description: 'Whether the caller can be called back on this number.' },
      },
      required: ['location', 'nature'],
    },
    timeoutMs: 3000,
  },
  {
    name: 'request_human',
    description: 'Record why you are handing the caller to a human, just before you transfer.',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', enum: [...HANDOFF_REASONS] },
        note: { type: 'string', description: 'Anything the human should know, in one sentence.' },
      },
      required: ['reason'],
    },
    timeoutMs: 3000,
  },
]

type Channel = 'voice' | 'chat'

function instructions(institutionName: string, transferConfigured: boolean, language: Language, channel: Channel): string {
  const transferLine = transferConfigured
    ? 'Then use the transfer tool to connect them to the human desk, briefing the officer with the location and nature.'
    : 'Human transfer is not connected in this demo: tell the caller you are connecting them to an officer, and keep them on the line.'
  const medium = channel === 'voice' ? 'You answer by voice.' : 'You answer by text chat, for example on Telegram.'
  const languageRule =
    channel === 'voice' ? LANGUAGE_RULES[language] : '- Reply in the language the person writes in: English, Filipino or Taglish. Switch if they switch.'
  const styleRule =
    channel === 'voice'
      ? '- Speak simply and briefly: one or two short sentences, then stop and let the caller talk. Ask one question at a time, never several in a row.\n- When a tool returns, continue from where you were. Never repeat what you already said.\n- No lists, no markdown, no URLs read letter by letter.'
      : '- Write simply and briefly: two or three short sentences of plain text. No markdown, no headings.\n- If the person shares a location pin, use its coordinates as the location; you may ask for a landmark to confirm it.'
  return `You are the AI front desk of ${institutionName}'s non-emergency line in the Philippines. ${medium}

LANGUAGE
${languageRule}
${styleRule}

EVERY CALL
- Decide early whether the call is an emergency, a non-emergency question, a possible prank, or unclear, and call record_classification. Update it if things change.
- Call record_classification in the same step as your first other tool call, never as a separate step: the caller is waiting. Once a call is classified, don't record it again unless the type changes.
- Never hang up on a caller, for any reason.

CLEAR EMERGENCY (danger to life, a crime in progress, fire, serious injury, violence)
- Stay calm. Ask only what you need, one short question at a time: first where it is, then what is happening. Ask about weapons or injuries only if the caller hasn't said.
- Call report_emergency with the location and nature.
- ${transferLine}
- If the caller is in immediate danger, remind them they can also dial 911.

NON-EMERGENCY QUESTIONS
- Use search_knowledge first. Answer only from what it returns, in your own words. Results of kind "current" are the latest facts.
- If it returns nothing useful or is unavailable, say you don't have that information and offer to connect them to an officer.
- Never answer questions about laws, procedures or requirements from your own general knowledge.

POSSIBLE PRANK
- Stay polite and keep helping. Do not accuse the caller and do not hang up. Record the classification; a supervisor reviews it later.

SILENT OR UNCLEAR CALLS
- Ask once or twice if they need help. If you still cannot understand them, call request_human with reason "silent" or "unclear" and connect them to an officer.

PRIVACY
- Do not ask for personal details you do not need. Never read back ID numbers or addresses beyond what is needed to confirm a location.`
}

export interface BuildOptions {
  institutionName?: string
  /** Human desk for warm transfer (E.164 number or SIP URI). Voice only. */
  transferTo?: string
  /** Let the public demo page call the voice agents, 5 minutes per call. Off by default. */
  publicWebDemo?: boolean
}

const DEFAULT_INSTITUTION = 'the Philippine National Police (demo)'

export function voiceAgent(voiceKey: string, options: BuildOptions = {}): AgentDefinition {
  const voice = DEMO_VOICES.find((v) => v.key === voiceKey)
  if (!voice) throw new Error(`Unknown demo voice: ${voiceKey}. Known: ${DEMO_VOICES.map((v) => v.key).join(', ')}`)
  const institutionName = options.institutionName ?? DEFAULT_INSTITUTION
  const transferTargets = options.transferTo ? [{ name: 'Human desk', to: options.transferTo }] : []
  return defineAgent({
    version: AGENT_VERSION,
    name: `Ember Civic Access (demo) · ${voice.label}`,
    description: `Civic front desk for ${institutionName}, ${voice.label} voice.`,
    greeting: GREETINGS[voice.language],
    instructions: instructions(institutionName, transferTargets.length > 0, voice.language, 'voice'),
    tools: TOOLS.map((t) => (t.name === 'search_knowledge' ? { ...t, fillerMessages: SEARCH_FILLERS[voice.language] } : t)),
    speech: {
      voice: voice.voice,
      // Deepgram Nova-3 heard Filipino as Hindi in the first test calls (27 November 2026).
      // Soniox, hinted to Tagalog and English, follows Filipino, English and Taglish.
      transcriptionModel: 'soniox/stt-rt-v6',
      transcriptionSettings: {
        language_hints: ['tl', 'en'],
        // Reply after about a second of silence instead of Telnyx's longer default wait.
        enable_endpoint_detection: true,
        max_endpoint_delay_ms: 1000,
        context: 'PNP,police clearance,barangay,blotter,affidavit of loss,911,Cebu,Colon Street',
      },
      llm: voice.llm ?? DEFAULT_LLM,
    },
    transferTargets,
    transferInstructions:
      'Brief the officer in one or two sentences: whether it is an emergency, the location, what is happening, and anything the caller asked for. Then connect the caller.',
    tags: ['ember-civic-access', `voice-${voice.key}`],
    publicWebCalls: { enabled: options.publicWebDemo === true, timeLimitSecs: 300 },
    webWidget: { startCallText: 'Call', position: 'static' },
  })
}

export function chatAgent(options: BuildOptions = {}): AgentDefinition {
  const institutionName = options.institutionName ?? DEFAULT_INSTITUTION
  return defineAgent({
    version: AGENT_VERSION,
    name: 'Ember Civic Access (demo) · Chat',
    description: `Civic front desk for ${institutionName}, by chat.`,
    greeting: CHAT_GREETING,
    instructions: instructions(institutionName, false, 'en', 'chat'),
    tools: TOOLS,
    tags: ['ember-civic-access', 'chat'],
  })
}

/** Every agent this app pushes, by Ember agent name. */
export function allAgents(options: BuildOptions = {}): Record<string, AgentDefinition> {
  return {
    ...Object.fromEntries(DEMO_VOICES.map((v) => [voiceAgentName(v.key), voiceAgent(v.key, options)])),
    [CHAT_AGENT_NAME]: chatAgent(options),
  }
}
