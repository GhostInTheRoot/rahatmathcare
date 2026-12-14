/**
 * Keep-alive ping for the free Supabase tier.
 *
 * Supabase pauses a free project after 7 days without activity. Run this once a
 * week (cron-job.org, a GitHub Action, or by hand) and the project stays awake.
 *
 *   npm run ping
 *
 * Exit code 0 means the database answered.
 */
import './env.mjs'

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY

if (!url || !key) {
  console.error('Missing SUPABASE_URL / SUPABASE_ANON_KEY. Add them to .env.local.')
  process.exit(1)
}

const endpoint = `${url.replace(/\/$/, '')}/rest/v1/app_settings?select=center_name&limit=1`
const started = Date.now()

try {
  const response = await fetch(endpoint, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  })

  const body = await response.text()
  const ms = Date.now() - started

  if (!response.ok) {
    console.error(`Ping failed: HTTP ${response.status} after ${ms}ms`, body.slice(0, 200))
    process.exit(1)
  }

  console.log(`Ping ok: HTTP ${response.status} in ${ms}ms`, body.slice(0, 120))
} catch (error) {
  console.error('Ping failed:', error instanceof Error ? error.message : error)
  process.exit(1)
}
