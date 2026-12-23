import { day, valid } from './model.mjs?v=4'

// The same observation can reach the browser through both feeds.
export function merge(now, ...sources) {
  const samples = new Map()
  for (const source of sources) {
    if (!valid(source) || source.at(-1)[0] > now + 300) continue
    for (const [at, states] of source) {
      if (at > now - day * 91) samples.set(at, states)
    }
  }
  return Array.from(samples).sort(([a], [b]) => a - b)
}

export async function readSamples(origin, apikey, since = 0, request = fetch) {
  if (
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin) ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(apikey)
  )
    throw Error('Invalid public monitor settings')
  const res = await request(
    origin + '/rest/v1/rpc/wayv_status_history?since_epoch=' + since,
    {
      headers: { apikey },
      signal: AbortSignal.timeout(6500),
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
    },
  )
  if (!res.ok) throw Error('No monitor response')
  const data = await res.json()
  if (!valid(data)) throw Error('Invalid monitor response')
  return data
}
