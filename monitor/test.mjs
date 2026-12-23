import test from 'node:test'
import assert from 'node:assert/strict'
import {
  append,
  incidents,
  series,
  uptime,
  nowState,
  worst,
  gap,
  day,
  valid,
} from '../public/model.mjs'
import { probe, combine } from './probe.mjs'
const clock = 2000000000
test('reject malformed snapshots and duplicate timestamps', () => {
  for (const v of [
    null,
    [],
    [[1, 'o']],
    [
      [1, 'ooooo'],
      [1, 'ooooo'],
    ],
    [[1, 'ooooo', 'message']],
    [[1, 'xxxxx']],
  ])
    assert(!valid(v))
})
test('an empty or overdue check never reports healthy', () => {
  assert.equal(nowState([], clock), 'uuuuu')
  assert.equal(nowState([[clock - gap - 1, 'ooooo']], clock), 'uuuuu')
  assert.equal(nowState([[clock - 5, 'ooooo']], clock), 'ooooo')
})
test('roll history and preserve the boundary day', () => {
  assert.deepEqual(
    append(
      [
        [clock - 92 * day, 'ooooo'],
        [clock - 90 * day, 'doooo'],
      ],
      [clock, 'ooooo'],
    ),
    [
      [clock - 90 * day, 'doooo'],
      [clock, 'ooooo'],
    ],
  )
})
test('partial disruptions, outages and unknown probes are distinct', () => {
  assert.equal(combine(['o', 'd']), 'p')
  assert.equal(combine(['o', 'u']), 'u')
  assert.equal(combine(['d', 'd']), 'd')
  assert.equal(worst('oopdo'), 'd')
})
test('service incident resolves only once recovery is observed', () => {
  const rows = [
    [1, 'opooo'],
    [61, 'odooo'],
    [120, 'ooooo'],
  ]
  assert.deepEqual(incidents(rows, 125), [
    { i: 1, start: 1, state: 'd', last: 61, end: 120 },
  ])
})
test('a gap never fabricates a recovery time', () => {
  assert.equal(
    incidents(
      [
        [1, 'doooo'],
        [gap + 4, 'ooooo'],
      ],
      gap + 8,
    )[0].missing,
    true,
  )
  assert.equal(
    incidents(
      [
        [1, 'doooo'],
        [2, 'uoooo'],
      ],
      3,
    )[0].missing,
    true,
  )
})
test('blank days are unmeasured and a recovered disruption is still visible', () => {
  for (const range of [1, 7, 30, 90]) {
    const bins = series(
      [
        [clock - 1, 'poooo'],
        [clock, 'ooooo'],
      ],
      clock,
      range,
      0,
    )
    assert.equal(bins.at(-1).code, 'p')
    assert.equal(bins[0].code, 'none')
  }
})
test('only catalog reads may use POST, no user data or email', async () => {
  let reads = 0
  const states = await probe(
    {
      PUBLIC_API_ORIGIN: 'https://example.supabase.co',
      PUBLIC_API_KEY: 'sb_publishable_test',
    },
    async (url, opts) => {
      if (opts.method === 'POST') {
        reads++
        assert.deepEqual(JSON.parse(opts.body), {
          action: 'catalog',
          payload: {},
        })
      }
      return new Response('', { status: 403 })
    },
    1,
  )
  assert.equal(states, 'uuuuu')
  assert.equal(reads, 1)
})
test('14:00 to 14:05 shows a pending bar, keeps the latest status and records no extra check', () => {
  const hour = new Date(2026, 11, 22, 14).getTime() / 1000
  const rows = [[hour - 240, 'opdou']]
  for (const sec of [0, 1, 299]) {
    const bins = series(rows, hour + sec, 1, 0)
    assert.equal(bins.at(-1).code, 'pending')
    assert.equal(bins.at(-1).values, '')
    assert.equal(bins.at(-2).code, 'o')
    assert.equal(nowState(rows, hour + sec), 'opdou')
    assert.equal(uptime(rows, hour + sec, 1, 0).total, 1)
  }
  rows.push([hour + 300, 'doooo'])
  assert.equal(series(rows, hour + 300, 1, 0).at(-1).code, 'd')
  assert.equal(uptime(rows, hour + 300, 1, 0).fraction, 0.5)
})
test('only the open interval is pending, across all ranges', () => {
  const midnight = new Date(2026, 11, 22).getTime() / 1000
  for (const range of [1, 7, 30, 90]) {
    const bins = series([[midnight - 1, 'ooooo']], midnight, range, 1)
    assert.equal(bins.at(-1).code, 'pending')
    assert.equal(bins.at(-2).code, 'o')
    assert.equal(bins.at(-3).code, 'none')
  }
})
test('sampled uptime ignores unobserved and unknown periods and follows range and service', () => {
  const rows = [
    [clock - 2 * day, 'doooo'],
    [clock - 600, 'uoooo'],
    [clock - 400, 'poooo'],
    [clock - 200, 'ooooo'],
    [clock, 'ooooo'],
  ]
  assert.deepEqual(uptime(rows, clock, 1, 0), {
    up: 2,
    total: 3,
    fraction: 2 / 3,
  })
  assert.equal(uptime(rows, clock, 7, 0).fraction, 0.5)
  assert.equal(uptime(rows, clock, 1, 1).fraction, 1)
  assert.equal(uptime([[clock, 'uuuuu']], clock, 1, 1).fraction, null)
  assert.equal(uptime([[clock, 'ddddd']], clock, 1, 1).fraction, 0)
})
test('stale or missing checks cannot carry a status into a new hour', () => {
  const hour = new Date(2026, 11, 22, 14).getTime() / 1000
  for (const rows of [[], [[hour - 3600, 'ooooo']], [[hour - 30, 'uoooo']]]) {
    assert.equal(series(rows, hour, 1, 0).at(-1).code, 'u')
  }
})
import {
  start,
  end,
  phase,
  displayCode,
  windowInBar,
} from '../public/maintenance.mjs'
test('two-hour maintenance applies only to healthy Developer Portal checks', () => {
  assert.equal(end - start, 7200)
  assert.equal(phase(start - 1), 'scheduled')
  assert.equal(phase(start), 'active')
  assert.equal(phase(end - 1), 'active')
  assert.equal(phase(end), 'ended')
  for (const i of [0, 1, 2, 3, 4]) {
    assert.equal(displayCode(i, 'o', start), i === 3 ? 'm' : 'o')
    for (const c of 'pdu') assert.equal(displayCode(i, c, start), c)
    assert.equal(displayCode(i, 'o', end), 'o')
  }
})
test('maintenance marks only overlapping operational bars and never changes history', () => {
  const rows = [
    [start, 'ooooo'],
    [end - 1, 'ooooo'],
  ]
  const bins = series(rows, end, 1, 3)
  assert.equal(bins.filter((b) => windowInBar(3, b, end)).length, 2)
  for (const code of ['d', 'p', 'u', 'pending', 'none']) {
    assert(!windowInBar(3, { from: start, to: end, code }, end))
  }
  assert(!windowInBar(3, { from: end, to: end + 3600, code: 'o' }, end))
  assert(!windowInBar(3, { from: start - 3600, to: start, code: 'o' }, end))
  assert.deepEqual(incidents(rows, end), [])
  assert.equal(uptime(rows, end, 1, 3).fraction, 1)
})
test('local dates and six-hour intervals start at local midnight', () => {
  const midnight = new Date(2026, 11, 22).getTime() / 1000
  const rows = [
    [midnight - 1, 'doooo'],
    [midnight, 'ooooo'],
  ]
  for (const range of [1, 7, 30, 90]) {
    const bins = series(rows, midnight + 60, range, 0)
    assert.equal(bins.at(-1).from, midnight)
    assert.equal(bins.at(-2).to, midnight)
    assert.equal(bins.at(-2).code, 'd')
    assert.equal(bins.at(-1).code, 'o')
  }
})
test('Toronto local days follow daylight saving changes and distinguish repeated hours', () => {
  const original = process.env.TZ
  try {
    process.env.TZ = 'America/Toronto'
    for (const [month, date, length] of [
      [2, 8, 23],
      [10, 1, 25],
    ]) {
      const noon = new Date(2026, month, date, 12).getTime() / 1000
      const bin = series([], noon, 30, 0).at(-1)
      assert.equal(bin.to - bin.from, length * 3600)
      assert.equal(new Date(bin.from * 1000).getHours(), 0)
      assert.equal(new Date(bin.to * 1000).getHours(), 0)
    }
    const second = Date.parse('2026-11-01T01:10:00-05:00') / 1000
    const bins = series(
      [
        [second - 3600, 'doooo'],
        [second, 'ooooo'],
      ],
      second,
      1,
      0,
    )
    assert.equal(bins.at(-2).code, 'd')
    assert.equal(bins.at(-1).code, 'o')
    assert.equal(new Date(bins.at(-2).from * 1000).getHours(), 1)
    assert.equal(new Date(bins.at(-1).from * 1000).getHours(), 1)
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})
import { merge, readSamples } from '../public/feed.mjs'
test('independent checks populate hours without double-counting the snapshot', () => {
  const samples = Array.from({ length: 24 * 6 }, (_, i) => [
    clock - (143 - i) * 600,
    'ooooo',
  ])
  const merged = merge(
    clock,
    samples.filter((_, i) => i % 36 === 35),
    samples,
  )
  assert.deepEqual(merged, samples)
  assert.equal(uptime(merged, clock, 1, 3).total, 144)
  assert.equal(
    series(merged, clock, 1, 3).filter((b) => b.values.length).length,
    24,
  )
  assert.equal(
    series(
      merge(
        clock,
        samples.filter((_, i) => i % 36 === 35),
        [],
      ),
      clock,
      1,
      3,
    ).filter((b) => b.values.length).length,
    4,
  )
})
test('a missing, bad or future data feed cannot displace the working one', () => {
  const samples = [[clock, 'ooooo']]
  assert.deepEqual(
    merge(
      clock,
      [],
      [[clock - 92 * day, 'doooo']],
      samples,
      [[clock + 601, 'ppppp']],
      [[clock, 'xxx']],
    ),
    samples,
  )
})
test('public history reads use only a publishable key and a fixed read-only endpoint', async () => {
  let calls = 0
  const request = async (url, init) => {
    calls++
    assert.equal(
      url,
      'https://example.supabase.co/rest/v1/rpc/wayv_status_history?since_epoch=123',
    )
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    return Response.json([[clock, 'ooooo']])
  }
  assert.deepEqual(
    await readSamples(
      'https://example.supabase.co',
      'sb_publishable_demo',
      123,
      request,
    ),
    [[clock, 'ooooo']],
  )
  await assert.rejects(
    readSamples('https://example.supabase.co', 'private', 123, request),
  )
  await assert.rejects(
    readSamples('https://example.com', 'sb_publishable_demo', 123, request),
  )
  assert.equal(calls, 1)
})
