import 'server-only'
import { EmberClient } from '@mikea911/ember-sdk'

// The app's Ember instance (EMBER_URL) and API key (EMBER_API_KEY, server only).
export function ember(): EmberClient {
  const baseUrl = process.env.EMBER_URL
  const apiKey = process.env.EMBER_API_KEY
  if (!baseUrl || !apiKey) throw new Error('EMBER_URL and EMBER_API_KEY must be set')
  return new EmberClient({ baseUrl, apiKey, timeoutMs: 15_000 })
}
