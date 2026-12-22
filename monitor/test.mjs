import test from 'node:test'
import assert from 'node:assert/strict'
import {
  append,
  incidents,
  series,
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
