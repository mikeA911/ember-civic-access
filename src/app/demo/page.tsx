// Public voice demo of the civic front desk: a page with a browser Call
// button, so guests can talk to the agent without a phone number.
//
// The voices come from Ember: each demo voice is an Ember agent whose Telnyx
// assistant Ember created (npm run push-agents). Calls work only while the
// assistants allow public web calls (CIVIC_PUBLIC_WEB_DEMO=true at push
// time); each call is capped at 5 minutes. Shown only when CIVIC_DEMO=true.

import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { CHAT_AGENT_NAME, DEFAULT_DEMO_VOICE, DEMO_VOICES, voiceAgentName } from '@/agents/definition'
import { VoiceDemoPicker, type DemoVoiceOption } from '@/components/VoiceDemoPicker'
import { ember } from '@/lib/ember'
import architecture from './architecture.webp'
import hero from './hero.webp'
import proposalOverview from './proposal-overview.webp'

export const metadata: Metadata = {
  title: 'Civic front desk: voice demo',
  robots: { index: false, follow: false },
}

const TRY_THESE = [
  { lang: 'Filipino', text: 'Paano po kumuha ng police clearance?' },
  { lang: 'Taglish', text: 'Nawala po yung wallet ko with my ID, ano po gagawin ko?' },
  { lang: 'English', text: 'My neighbours are very noisy every night. Who do I talk to?' },
  { lang: 'Out of scope', text: 'Ano ang lagay ng panahon bukas?' },
  { lang: 'Emergency (pretend)', text: 'May nagnanakaw sa tindahan sa Colon Street!' },
]

/** Telnyx assistant id per Ember agent name (for agents whose voice Ember has pushed), and the chat agent's Telegram bot. */
async function demoChannels(): Promise<{ assistants: Record<string, string>; telegramBot: string | null }> {
  try {
    const { agents } = await ember().agents.list()
    return {
      assistants: Object.fromEntries(agents.flatMap((a) => (a.channels.voice ? [[a.name, a.channels.voice.assistantId]] : []))),
      telegramBot: agents.find((a) => a.name === CHAT_AGENT_NAME)?.channels.telegram?.botUsername ?? null,
    }
  } catch (err) {
    console.error('[civic] could not list agents from Ember:', err instanceof Error ? err.message : err)
    return { assistants: {}, telegramBot: null }
  }
}

export default async function CivicVoiceDemoPage() {
  // Read the flag and assistant ids per request, not at build time.
  await connection()
  if (process.env.CIVIC_DEMO !== 'true') notFound()
  const { assistants, telegramBot } = await demoChannels()
  if (Object.keys(assistants).length === 0 && !telegramBot) notFound()

  const voices: DemoVoiceOption[] = DEMO_VOICES.map((v) => ({
    key: v.key,
    language: v.language,
    label: v.label,
    style: v.style,
    assistantId: assistants[voiceAgentName(v.key)] ?? null,
  }))

  return (
    <main className="w-full">
      <header className="relative isolate overflow-hidden">
        <Image
          src={hero}
          alt=""
          fill
          priority
          sizes="100vw"
          placeholder="blur"
          className="-z-10 object-cover object-center"
        />
        {/* Phones: an even shade, since the text spans the whole image. Wider screens: fade to the right. */}
        <div className="absolute inset-0 -z-10 bg-emerald-950/75 sm:hidden" />
        <div className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-emerald-950/85 via-emerald-950/65 to-emerald-950/20 sm:block" />
        <div className="mx-auto w-full max-w-4xl px-4 py-16 sm:py-24">
          <p className="text-sm font-medium uppercase tracking-wide text-amber-200">Ember Civic Access · demo</p>
          <h1 className="mt-2 max-w-xl text-3xl font-semibold text-white sm:text-4xl">Talk to the AI front desk</h1>
          <p className="mt-4 max-w-xl text-lg text-emerald-50">
            An AI assistant for a police non-emergency line. Pick a language and voice, press Call, allow your
            microphone, and speak in English, Filipino or Taglish.
          </p>
        </div>
      </header>

      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">This is not a real police line.</p>
          <p className="mt-1">
            For a real emergency, dial <strong>911</strong>. Answers come from sample content written for this demo,
            not official guidance. Please don&apos;t share real personal information: the conversation is processed
            by the voice provider, and calls end after 5 minutes.
          </p>
        </div>

        <h2 className="mt-10 text-lg font-semibold text-zinc-900">Choose a language and voice</h2>
        <p className="mt-1 text-sm text-zinc-600">
          Every voice is the same assistant with the same answers. Each starts in its own language and follows you if
          you switch.
        </p>
        <div className="mt-4">
          <VoiceDemoPicker voices={voices} defaultKey={DEFAULT_DEMO_VOICE} />
        </div>

        {telegramBot && (
          <p className="mt-6 rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
            Prefer to type? Chat with the same assistant on Telegram:{' '}
            <a href={`https://t.me/${telegramBot}`} target="_blank" rel="noreferrer" className="font-medium text-emerald-800 underline">
              @{telegramBot}
            </a>
            . You can share your location pin there too.
          </p>
        )}

        <h2 className="mt-10 text-lg font-semibold text-zinc-900">Things to try</h2>
        <ul className="mt-3 divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
          {TRY_THESE.map((item) => (
            <li key={item.text} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
              <span className="w-40 shrink-0 text-xs font-medium uppercase tracking-wide text-zinc-500">{item.lang}</span>
              <span className="text-zinc-800">&ldquo;{item.text}&rdquo;</span>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-lg font-semibold text-zinc-900">What to listen for</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-zinc-700">
          <li>It answers in the language you use, and switches if you switch.</li>
          <li>It answers only from its knowledge base, and says so when it doesn&apos;t know.</li>
          <li>In an emergency it asks only where and what, then hands you to an officer.</li>
          <li>It never hangs up on you, even if a call sounds like a prank.</li>
        </ul>

        <h2 className="mt-10 text-lg font-semibold text-zinc-900">About the voices</h2>
        <p className="mt-2 text-zinc-700">
          The voice is a setting, not part of the build: the same assistant can use any AI voice persona,
          including voices for Filipino and other Philippine languages and dialects. For a pilot we can also train
          a dedicated Filipino voice model and run it in the cloud or on premises, so the voice, and the audio it
          handles, aren&apos;t tied to an outside provider.
        </p>
      </div>

      <section className="mx-auto w-full max-w-5xl px-4 pb-10">
        <h2 className="text-lg font-semibold text-zinc-900">How it fits together</h2>
        <p className="mt-1 text-zinc-700">
          One AI agent answers calls and messages, checks its knowledge base through Ember, and hands emergencies and
          anything it can&apos;t resolve to a person.
        </p>
        <a href={architecture.src} target="_blank" rel="noreferrer" className="mt-4 block">
          <Image
            src={architecture}
            alt="Ember Civic Access architecture: citizen, telephone network and messaging apps, AI agent, Civic Access app, knowledge base, human agent and institution systems"
            sizes="(min-width: 1024px) 1024px, 100vw"
            placeholder="blur"
            className="h-auto w-full rounded-lg border border-zinc-200 bg-white"
          />
        </a>
      </section>

      <section className="mx-auto w-full max-w-5xl px-4 pb-32">
        <h2 className="text-lg font-semibold text-zinc-900">Proposal overview</h2>
        <p className="mt-1 text-zinc-700">
          The wider proposal for AI-assisted call taking and incident triage. The demo above is the non-emergency
          front desk only.
        </p>
        <a href={proposalOverview.src} target="_blank" rel="noreferrer" className="mt-4 block">
          <Image
            src={proposalOverview}
            alt="Proposal overview: how AI-assisted call taking works, key components, benefits, implementation roadmap and pilot success criteria"
            sizes="(min-width: 1024px) 1024px, 100vw"
            placeholder="blur"
            className="h-auto w-full rounded-lg border border-zinc-200 bg-white"
          />
        </a>
        <p className="mt-2 text-sm text-zinc-500">Tap an image to open it full size.</p>
      </section>

    </main>
  )
}
