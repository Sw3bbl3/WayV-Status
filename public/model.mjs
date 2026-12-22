export const day = 86400,
  gap = 45 * 60
export const valid = (rows) =>
  Array.isArray(rows) &&
  rows.length > 0 &&
  rows.every(
    (r, i) =>
      Array.isArray(r) &&
      r.length === 2 &&
      Number.isSafeInteger(r[0]) &&
      r[0] > 0 &&
      r[0] > (rows[i - 1]?.[0] || 0) &&
      typeof r[1] === 'string' &&
      /^[opdu]{5}$/.test(r[1]),
  )
export const append = (rows, r) => [
  ...rows.filter(([t]) => t > r[0] - 91 * day && t !== r[0]),
  r,
]
export function nowState(rows, now) {
  const [time, codes] = rows.at(-1) || []
  return time && time <= now + 300 && now - time <= gap ? codes : 'uuuuu'
}
export function worst(codes) {
  return ['d', 'p', 'u', 'o'].find((x) => codes.includes(x)) || 'u'
}
export function incidents(rows, now) {
  const out = []
  for (let i = 0; i < 5; i++) {
    let current
    for (const [time, codes] of rows) {
      const state = codes[i]
      if (current && (time - current.last > gap || state === 'u')) {
        current.missing = true
        current = null
      }
      if (state === 'p' || state === 'd') {
        if (!current) {
          current = { i, start: time, state }
          out.push(current)
        }
        current.last = time
        if (state === 'd') current.state = 'd'
      } else if (current && state === 'o') {
        current.end = time
        current = null
      }
    }
    if (current && now - current.last > gap) current.missing = true
  }
  return out.sort((a, b) => b.start - a.start)
}

export function series(rows, now, range, index) {
  const count = range === 1 ? 24 : range === 7 ? 28 : range
  const local = new Date(now * 1000)
  // Elapsed hours keep both 1 AMs when clocks fall back. Longer bars
  // follow calendar boundaries, even on 23- and 25-hour local days.
  const hour = now - local.getMinutes() * 60 - local.getSeconds()
  const stepHours = range === 7 ? 6 : 24
  function boundary(offset) {
    if (range === 1) return hour + offset * 3600
    const hours =
      (Math.floor(local.getHours() / stepHours) + offset) * stepHours
    return (
      new Date(
        local.getFullYear(),
        local.getMonth(),
        local.getDate(),
        hours,
      ).getTime() / 1000
    )
  }
  const bins = Array.from({ length: count }, (_, i) => ({
    from: boundary(i - count + 1),
    to: boundary(i - count + 2),
    values: '',
  }))
  // Observations are validated in ascending order. Bins can vary in length.
  let cursor = 0
  for (const [time, states] of rows) {
    if (time < bins[0].from) continue
    if (time > now) break
    while (cursor < count && time >= bins[cursor].to) cursor++
    if (cursor === count) break
    bins[cursor].values += states[index]
  }
  // The current period may have just opened. Never write a carry-over to history.
  const open = nowState(rows, now)[index] === 'u' ? 'u' : 'pending'
  return bins.map((b, i) => ({
    ...b,
    code: b.values ? worst(b.values) : i === count - 1 ? open : 'none',
  }))
}

// Sampled availability uses the requested rolling window, not the number of bars.
export function uptime(rows, now, range, index) {
  let total = 0,
    up = 0
  for (const [at, codes] of rows) {
    if (at <= now - range * day || at > now || codes[index] === 'u') continue
    total++
    if (codes[index] === 'o') up++
  }
  return { up, total, fraction: total ? up / total : null }
}
