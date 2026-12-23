import { readFile, writeFile } from 'node:fs/promises'
import { probe } from './probe.mjs'
import { valid, append } from '../public/model.mjs'
import { merge, readSamples } from '../public/feed.mjs'
const path = process.argv[2]
const previous = JSON.parse(await readFile(path, 'utf8'))
if (previous.length !== 0 && !valid(previous)) throw Error('Invalid history')
const { PUBLIC_API_ORIGIN: origin, PUBLIC_API_KEY: key } = process.env
const [states, remote] = await Promise.all([
  probe(process.env),
  readSamples(origin, key).catch(() => {
    console.warn('Independent feed unavailable. Keeping previous observations.')
    return []
  }),
])
const now = Math.floor(Date.now() / 1000)
const checks = append(merge(now, previous, remote), [now, states])
if (!valid(checks)) throw Error('Invalid observation')
await writeFile(path, JSON.stringify(checks).replaceAll('],[', '],\n[') + '\n')
// Only the same public client settings already used by the WayV website may reach Pages.
if (
  process.env.GITHUB_ACTIONS === 'true' &&
  /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin) &&
  /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
) {
  const file = 'public/index.html'
  const html = await readFile(file, 'utf8')
  const page = html
    .replace(
      "default-src 'self';",
      "default-src 'self'; connect-src 'self' " + origin + ';',
    )
    .replace(
      '</head>',
      '<meta name="status-feed" data-origin="' +
        origin +
        '" content="' +
        key +
        '">\n  </head>',
    )
  await writeFile(file, page)
}
console.log(
  'Website · WayV ID · Early Access · Developers · Compatibility',
  states,
)
