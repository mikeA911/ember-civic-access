'use client'

// Lets guests on the voice demo (/demo) pick a language and voice.
// Each voice is its own assistant; choosing one points the Call button (right
// under the voice buttons) at it.

import { useState } from 'react'
import { WebCallButton } from './WebCallButton'

export interface DemoVoiceOption {
  key: string
  language: 'en' | 'fil'
  label: string
  /** A word for the voice's character, e.g. Calm. */
  style: string
  /** Null when this voice's assistant isn't available right now. */
  assistantId: string | null
}

const GROUPS: { language: DemoVoiceOption['language']; title: string }[] = [
  { language: 'en', title: 'English' },
  { language: 'fil', title: 'Filipino' },
]

export function VoiceDemoPicker({ voices, defaultKey }: { voices: DemoVoiceOption[]; defaultKey: string }) {
  const firstAvailable = voices.find((v) => v.key === defaultKey && v.assistantId) ?? voices.find((v) => v.assistantId)
  const [selected, setSelected] = useState(firstAvailable?.key ?? null)
  const current = voices.find((v) => v.key === selected && v.assistantId)

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        {GROUPS.map((group) => (
          <fieldset key={group.language} className="rounded-lg border border-zinc-200 bg-white p-4">
            <legend className="px-1 text-xs font-medium uppercase tracking-wide text-zinc-500">{group.title}</legend>
            <div className="flex flex-col gap-2">
              {voices
                .filter((v) => v.language === group.language)
                .map((v) => {
                  const isSelected = v.key === selected
                  return (
                    <button
                      key={v.key}
                      type="button"
                      disabled={!v.assistantId}
                      aria-pressed={isSelected}
                      onClick={() => setSelected(v.key)}
                      className={[
                        'flex items-baseline justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition',
                        isSelected
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-zinc-300 bg-white text-zinc-800 hover:border-emerald-600',
                        !v.assistantId ? 'cursor-not-allowed opacity-50 hover:border-zinc-300' : '',
                      ].join(' ')}
                    >
                      <span className="font-medium">{v.label.replace(/^[^·]+·\s*/, '')}</span>
                      <span className={isSelected ? 'text-emerald-100' : 'text-zinc-500'}>
                        {v.assistantId ? v.style : 'not available right now'}
                      </span>
                    </button>
                  )
                })}
            </div>
          </fieldset>
        ))}
      </div>

      <p className="mt-4 text-sm text-zinc-700" aria-live="polite">
        {current ? (
          <>
            Selected: <strong>{current.label}</strong>. Press <strong>Call</strong> below. To try another voice, end
            the call, pick it above and call again.
          </>
        ) : (
          'No voice is available right now. Please try again later.'
        )}
      </p>

      {current ? (
        <div className="mt-3">
          <WebCallButton
            key={current.key}
            agentId={current.assistantId as string}
            youLabel="You"
            agentLabel={current.label.replace(/^[^·]+·\s*/, '')}
          />
        </div>
      ) : null}
    </div>
  )
}
