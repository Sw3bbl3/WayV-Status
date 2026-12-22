import { setTimeout as wait } from 'node:timers/promises'

// o operational, p partial disruption, d unavailable, u no reliable measurement.
export function combine(results) {
  if (results.every((x) => x === 'o')) return 'o'
  if (results.every((x) => x === 'd')) return 'd'
  if (results.some((x) => x === 'd')) return 'p'
  return 'u'
}
export async function probe(env, request = fetch, retry = 5000) {
  const base = 'https://wayvstore.com',
    api = env.PUBLIC_API_ORIGIN,
    apikey = env.PUBLIC_API_KEY
  if (
    !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(api) ||
    !apikey?.startsWith('sb_publishable_')
  )
    throw Error('Missing monitor configuration')
  async function get(url, verify, options = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await request(url, {
          ...options,
          redirect: 'error',
          signal: AbortSignal.timeout(9000),
        })
        if ([401, 403, 429].includes(r.status)) return 'u'
        if (r.ok && (await verify(r))) return 'o'
      } catch {}
      if (!attempt) await wait(retry)
    }
    return 'd'
  }
  const page = (path, marker) =>
    get(base + path, async (r) => (await r.text()).includes(marker))
  const json = (path, verify, data) =>
    get(api + path, async (r) => verify(await r.json()), {
      headers: { apikey, 'content-type': 'application/json' },
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
    })
  const catalog = json('/rest/v1/rpc/wayv_id', Array.isArray, {
    action: 'catalog',
    payload: {},
  })
  const ui = page('/account/ui.js', 'publicProfile')
  const sets = [
    [page('/', '/studio.js'), page('/studio.js', 'document.')],
    [
      page('/account/sign-in/', '/account/auth.js'),
      page('/account/auth.js', 'signInWithOtp'),
      json('/auth/v1/settings', (v) => v.external?.email === true),
    ],
    [page('/early-access/', 'data-area="early-access"'), ui, catalog],
    [page('/developers/', 'data-area="developers"'), ui, catalog],
    [
      page('/compatibility/', '/compatibility/directory.js'),
      get(base + '/compatibility/hardware.json', async (r) =>
        Array.isArray((await r.json()).devices),
      ),
      json('/rest/v1/hardware_reports?select=id&limit=0', Array.isArray),
    ],
  ]
  return (
    await Promise.all(
      sets.map(async (items) => combine(await Promise.all(items))),
    )
  ).join('')
}
