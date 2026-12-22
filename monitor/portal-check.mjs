import { setTimeout as wait } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'
import { start, end } from '../public/maintenance.mjs'

const resources = [
  ['/developers/', 'text/html', 'data-area="developers"'],
  ['/account/ui.js', 'javascript', 'programs.js'],
  ['/account/programs.js', 'javascript', 'developers'],
  ['/account/ui.css', 'text/css', ':root'],
  ['/account/sign-in/', 'text/html', '/account/auth.js'],
  ['/account/auth.js', 'javascript', 'signInWithOtp'],
  ['/account/auth.css', 'text/css', ':root'],
]
async function verify([path, type, marker]) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('https://wayvstore.com' + path, {
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      })
      if (
        response.ok &&
        response.headers.get('content-type')?.includes(type) &&
        (await response.text()).includes(marker)
      )
        return true
    } catch {}
    if (!attempt) await wait(3000)
  }
  return false
}
// Request the normal availability workflow if scheduled checks are delayed.
// This job never writes measurements, credentials or public history.
async function refreshIfDelayed() {
  if (!process.env.GH_TOKEN || process.argv.includes('--once')) return
  const now = Math.floor(Date.now() / 1000)
  try {
    const res = await fetch(
      'https://status.wayvstore.com/checks.json?m=' + Math.floor(now / 60),
      {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      },
    )
    const last = res.ok && (await res.json()).at(-1)?.[0]
    if (Number.isSafeInteger(last) && now - last < 12 * 60 && now < end) return
  } catch {}
  try {
    execFileSync('gh', ['workflow', 'run', 'status.yml', '--ref', 'main'], {
      timeout: 20000,
      stdio: 'ignore',
    })
    console.log('Requested a fresh public status check')
  } catch {
    console.warn('::warning::Unable to request a fresh public status check')
  }
}
async function check() {
  const results = await Promise.all(resources.map(verify))
  const count = results.filter(Boolean).length
  console.log(
    new Date().toISOString(),
    count,
    'of',
    resources.length,
    'portal and sign-in resources verified',
  )
  if (count !== resources.length) process.exitCode = 1
  await refreshIfDelayed()
}

if (process.argv.includes('--once')) await check()
else {
  const until = end * 1000
  if (Date.now() >= until) throw Error('Maintenance window has ended')
  if (start * 1000 - Date.now() > 10 * 60 * 1000)
    throw Error('Too early to start maintenance')
  // Anchor each check to the same clock so network delays never extend the window.
  let next = Math.max(start * 1000, Date.now())
  while (next < until) {
    await wait(Math.max(0, next - Date.now()))
    if (Date.now() >= until) break
    await check()
    next =
      (Math.floor((Date.now() - start * 1000) / 300000) + 1) * 300000 +
      start * 1000
  }
  await wait(Math.max(0, until - Date.now()))
  await check()
}
