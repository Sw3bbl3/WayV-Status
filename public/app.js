import { merge, readSamples } from './feed.mjs?v=5'
import {
  start,
  end,
  phase,
  displayCode,
  windowInBar,
} from './maintenance.mjs?v=3'
import {
  day,
  valid,
  nowState,
  worst,
  series,
  incidents,
  uptime,
} from './model.mjs?v=4'
const $ = (id) => document.getElementById(id)
const elem = (tag, cls = '', text = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  return e
}
const paths = {
  site: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3C7 7 7 17 12 21 17 17 17 7 12 3',
  id: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  early:
    'M12 2C11 9 9 11 2 12c7 1 9 3 10 10 1-7 3-9 10-10-7-1-9-3-10-10ZM19 2v5m-2.5-2.5h5M4 17v4m-2-2h4',
  dev: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  devices:
    'M5 4h14a1 1 0 0 1 1 1v11H4V5a1 1 0 0 1 1-1ZM4 16l-2 3a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1l-2-3',
  check: 'm5 12 4.5 4.5L19 7',
  warn: 'M12 5v9m0 4v.5',
  clock: 'M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  moon: 'M20.8 13A9 9 0 1 1 11 3.2 7.5 7.5 0 0 0 20.8 13Z',
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
const params = new URLSearchParams(location.search)
let fr = (params.get('lang') || navigator.language).startsWith('fr')
let range = 1,
  filter = -1,
  rows = [],
  failed = false,
  busy = false
const t = (en, frText) => (fr ? frText : en)
const names = () => [
  t('WayV Website', 'Site Web WayV'),
  'WayV ID',
  t('Early Access', 'Accès anticipé'),
  t('Developer Portal', 'Portail développeur'),
  t('Compatibility', 'Compatibilité'),
]
const labels = () => ({
  o: t('Operational', 'Opérationnel'),
  p: t('Disruption', 'Perturbation'),
  d: t('Unavailable', 'Indisponible'),
  u: t('Unknown', 'Inconnu'),
  m: t('Scheduled maintenance', 'Maintenance planifiée'),
  none: t('No data', 'Sans données'),
  pending: t('Next check pending', 'Prochain relevé en attente'),
})
// Date formatting and chart boundaries use the visitor's device time zone.
const fmt = (s, options) =>
  new Date(s * 1000).toLocaleString(fr ? 'fr-CA' : 'en-US', options)
const date = (s) => fmt(s, { month: 'short', day: 'numeric' })
const time = (s, zone = true) =>
  fmt(s, {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: zone ? 'short' : undefined,
  })
const stamp = (s) => date(s) + ' · ' + time(s)
function localRange(from, to) {
  const a = new Date(from * 1000),
    b = new Date(to * 1000)
  if (a.toDateString() !== b.toDateString())
    return stamp(from) + ' – ' + stamp(to)
  const changed = a.getTimezoneOffset() !== b.getTimezoneOffset()
  return date(from) + ' · ' + time(from, changed) + ' – ' + time(to)
}
const now = () => Math.floor(Date.now() / 1000)
let dark = matchMedia('(prefers-color-scheme:dark)').matches
function mode() {
  document.documentElement.dataset.mode = dark ? 'dark' : 'light'
  $('mode').replaceChildren(icon(dark ? 'sun' : 'moon'))
  $('mode').title = dark
    ? t('Light mode', 'Mode clair')
    : t('Dark mode', 'Mode sombre')
  $('mode').setAttribute('aria-label', $('mode').title)
}
$('mode').onclick = () => {
  dark = !dark
  mode()
}
$('lang').onclick = () => {
  fr = !fr
  params.set('lang', fr ? 'fr' : 'en')
  history.replaceState(null, '', '?' + params)
  render()
}
function uptimeLabel(i, clock) {
  const { up, total, fraction } = uptime(rows, clock, range, i)
  const value =
    fraction === null
      ? '—'
      : new Intl.NumberFormat(fr ? 'fr-CA' : 'en-US', {
          style: 'percent',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
          roundingMode: 'floor',
        }).format(fraction)
  const tag = elem(
    'span',
    'uptime',
    t(value + ' uptime', 'Disponibilité ' + value),
  )
  tag.title = t(
    up + ' of ' + total + ' checks fully operational',
    up + ' relevés opérationnels sur ' + total,
  )
  return tag
}
function graph(i, clock) {
  const bins = series(rows, clock, range, i),
    last = bins.length - 1
  const graph = elem('div', 'graph')
  const pointer = elem('input')
  pointer.type = 'range'
  pointer.min = '0'
  pointer.max = last
  pointer.value = last
  pointer.setAttribute(
    'aria-label',
    names()[i] + t(' availability history', ' historique de disponibilité'),
  )
  const ticks = bins.map((bin) => {
    const code = windowInBar(i, bin, clock) ? 'm' : bin.code
    const b = elem('b', code)
    b.dataset.state = code
    b.setAttribute('aria-hidden', 'true')
    graph.append(b)
    return b
  })
  const tip = elem('div', 'tip')
  tip.setAttribute('aria-hidden', 'true')
  let hit,
    dragging = false
  function hide() {
    hit?.classList.remove('hit')
    tip.classList.remove('open')
  }
  function show(j, visible = true) {
    hide()
    const bin = bins[j]
    const when = range <= 7 ? localRange(bin.from, bin.to) : date(bin.from)
    const status =
      bin.code === 'pending'
        ? t('Awaiting first check', 'En attente du premier relevé')
        : windowInBar(i, bin, clock)
          ? labels().m + ' · ' + localRange(start, end)
          : labels()[bin.code]
    const lastCheck =
      bin.code === 'pending' &&
      rows.length &&
      !failed &&
      nowState(rows, clock)[i] !== 'u'
        ? labels()[rows.at(-1)[1][i]] + ' · ' + stamp(rows.at(-1)[0])
        : ''
    const count = bin.values.length
    const samples = count
      ? t(
          count + (count === 1 ? ' check' : ' checks'),
          count + (count === 1 ? ' relevé' : ' relevés'),
        )
      : ''
    pointer.setAttribute(
      'aria-valuetext',
      [when, status, samples, lastCheck].filter(Boolean).join(', '),
    )
    if (!visible) return
    hit = ticks[j]
    hit.classList.add('hit')
    tip.replaceChildren(
      elem('strong', '', status),
      document.createTextNode(when),
    )
    if (samples) tip.append(elem('div', '', samples))
    if (lastCheck) tip.append(elem('div', '', lastCheck))
    tip.classList.add('open')
    const box = graph.getBoundingClientRect()
    const x = box.left + ((j + 0.5) * box.width) / bins.length
    const margin = tip.offsetWidth / 2 + 10
    tip.style.left =
      Math.max(margin, Math.min(innerWidth - margin, x)) - box.left + 'px'
  }
  pointer.oninput = pointer.onfocus = () => show(+pointer.value)
  pointer.onblur = hide
  pointer.onkeydown = (e) => {
    if (e.key === 'Escape') hide()
  }
  pointer.onpointerdown = () => {
    dragging = true
  }
  pointer.onpointerup = () => {
    dragging = false
    show(+pointer.value)
  }
  pointer.onpointercancel = () => {
    dragging = false
    hide()
  }
  pointer.onpointermove = (e) => {
    if (!dragging && e.pointerType === 'mouse')
      show(
        Math.max(
          0,
          Math.min(
            last,
            Math.floor((e.offsetX / pointer.clientWidth) * bins.length),
          ),
        ),
      )
  }
  pointer.onpointerleave = () => {
    if (!pointer.matches(':focus-visible')) hide()
    else show(+pointer.value)
  }
  show(last, false)
  graph.classList.toggle('dense', range === 90)
  graph.append(pointer, tip)
  return graph
}
function historyList(clock) {
  const list = $('events')
  list.replaceChildren()
  const events = incidents(rows, clock).filter(
    (e) => e.last >= clock - range * day && (filter === -1 || e.i === filter),
  )
  const observed = rows.some(
    ([s, c]) =>
      s >= clock - range * day &&
      (filter === -1 ? /[^u]/.test(c) : c[filter] !== 'u'),
  )
  if (!events.length) {
    const empty = elem('div', 'event')
    empty.dataset.state = observed ? 'o' : 'u'
    const group = elem('div')
    group.append(
      elem(
        'strong',
        '',
        observed
          ? t('No incidents recorded', 'Aucun incident signalé')
          : t('No history available', 'Historique indisponible'),
      ),
    )
    empty.append(icon(observed ? 'check' : 'clock'), group)
    list.append(empty)
  }
  for (const e of events) {
    const item = elem('div', 'event'),
      desc = elem('div')
    const end = e.end
      ? stamp(e.end)
      : e.missing
        ? t('Last observed ', 'Dernier relevé ') + stamp(e.last)
        : t('Ongoing', 'En cours')
    desc.append(
      elem('strong', '', names()[e.i] + ' · ' + labels()[e.state]),
      elem('p', 'detail', stamp(e.start) + ' – ' + end),
    )
    item.dataset.state = e.end ? 'o' : e.missing ? 'u' : e.state
    item.append(
      desc,
      elem(
        'span',
        'state',
        e.end
          ? t('Resolved', 'Résolu')
          : e.missing
            ? labels().u
            : t('Ongoing', 'En cours'),
      ),
    )
    list.append(item)
  }
  $('since').textContent = rows.length
    ? t('Monitoring since ', 'Suivi depuis le ') +
      fmt(rows[0][0], { month: 'long', day: 'numeric', year: 'numeric' }) +
      t(' · All times local', ' · Heure locale')
    : ''
}
function maintenanceNotice(clock) {
  const notice = $('maintenance')
  notice.hidden = phase(clock) === 'ended'
  if (notice.hidden) {
    notice.replaceChildren()
    return
  }
  const active = phase(clock) === 'active'
  const group = elem('div')
  group.append(
    elem(
      'strong',
      '',
      names()[3] +
        ' · ' +
        (active
          ? t('Maintenance in progress', 'Maintenance en cours')
          : labels().m),
    ),
    elem(
      'p',
      '',
      t(
        'Scheduled checks of the portal and sign-in page. No downtime is expected.',
        'Vérification du portail et de la page de connexion. Aucune interruption prévue.',
      ),
    ),
  )
  notice.replaceChildren(
    icon('clock'),
    group,
    elem('span', 'window', localRange(start, end)),
  )
}
function render() {
  const clock = now()
  const states = failed ? 'uuuuu' : nowState(rows, clock)
  const overall = worst(states)
  document.documentElement.lang = fr ? 'fr' : 'en'
  $('title').textContent = t('Status', 'État')
  document.title = t('WayV Status', 'État des services WayV')
  $('lang').textContent = t('FR', 'EN')
  $('lang').title = t('Français', 'English')
  $('contact').textContent = t('Contact WayV', 'Contacter WayV')
  mode()
  $('hero').dataset.state = overall
  $('signal').replaceChildren(
    icon(overall === 'o' ? 'check' : overall === 'u' ? 'clock' : 'warn'),
  )
  $('summary').textContent =
    overall === 'o'
      ? t('All systems operational', 'Tous les services sont opérationnels')
      : overall === 'u'
        ? t('Status unavailable', 'État indisponible')
        : states === 'ddddd'
          ? t('Services unavailable', 'Services indisponibles')
          : t('Some services are affected', 'Certains services sont touchés')
  $('updated').textContent = rows.length
    ? t('Last checked ', 'Dernier relevé ') + stamp(rows.at(-1)[0])
    : t(
        'Couldn’t load the latest check',
        'Impossible de charger le dernier relevé',
      )
  $('refresh').title = t('Refresh status', 'Actualiser')
  $('refresh').setAttribute('aria-label', $('refresh').title)
  maintenanceNotice(clock)
  $('services').textContent = 'Services'
  $('ranges').setAttribute('aria-label', t('History period', 'Période'))
  $('ranges').replaceChildren(
    ...[1, 7, 30, 90].map((days) => {
      const b = elem('button', '', days === 1 ? '24 h' : days + t(' d', ' j'))
      b.setAttribute('aria-pressed', days === range)
      b.setAttribute(
        'aria-label',
        b.textContent +
          ' · ' +
          (days === 1
            ? t('24 hours', '24 heures')
            : days + t(' days', ' jours')),
      )
      b.onclick = () => {
        range = days
        render()
        $('ranges')
          .querySelector('[aria-pressed=true]')
          .focus({ preventScroll: true })
      }
      return b
    }),
  )
  $('list').replaceChildren(
    ...names().map((name, i) => {
      const row = elem('div', 'row'),
        label = elem('div', 'name'),
        badge = elem('span', 'icon')
      badge.append(icon(['site', 'id', 'early', 'dev', 'devices'][i]))
      const identity = elem('div', 'identity')
      identity.append(document.createTextNode(name), uptimeLabel(i, clock))
      label.append(badge, identity)
      row.dataset.state = states[i]
      const code = displayCode(i, states[i], clock)
      const status = elem('span', 'state', labels()[code])
      status.dataset.state = code
      row.append(label, graph(i, clock), status)
      return row
    }),
  )
  const keys = ['o', 'p', 'd']
  if ($('list').querySelector('[data-state=m]')) keys.push('m')
  if ($('list').querySelector('b.pending')) keys.push('pending')
  if ($('list').querySelector('b.u')) keys.push('u')
  if ($('list').querySelector('b.none')) keys.push('none')
  $('legend').replaceChildren(
    ...keys.map((k) => {
      const entry = elem('span'),
        dot = elem('i', k)
      dot.dataset.state = k
      entry.append(dot, document.createTextNode(labels()[k]))
      return entry
    }),
  )
  $('method').textContent = t(
    'Uptime is the share of checks that were fully operational. Unknown results are excluded.',
    'La disponibilité correspond à la part des relevés entièrement opérationnels. Les résultats inconnus sont exclus.',
  )
  $('history').textContent = t('Incident history', 'Historique des incidents')
  $('filter').setAttribute(
    'aria-label',
    t('Filter services', 'Filtrer les services'),
  )
  $('filter').replaceChildren(
    ...[t('All services', 'Tous les services'), ...names()].map(
      (name, i) => new Option(name, i - 1, false, i - 1 === filter),
    ),
  )
  historyList(clock)
}
$('filter').onchange = (e) => {
  filter = +e.target.value
  historyList(now())
}
let previous = ''
async function update(manual = false) {
  if (busy) return
  busy = true
  if (manual) $('refresh').setAttribute('aria-busy', 'true')
  try {
    const timestamp = now()
    const feeds = [
      fetch('checks.json?m=' + Math.floor(timestamp / 60), {
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(8000),
      }).then((res) => (res.ok ? res.json() : [])),
    ]
    const config = document.querySelector('meta[name="status-feed"]')
    if (config) {
      // Recheck a short overlap so a delayed request cannot leave a hole.
      const since = Math.max(0, (rows.at(-1)?.[0] || 0) - 3600)
      feeds.push(readSamples(config.dataset.origin, config.content, since))
    }
    const sources = await Promise.all(feeds.map((p) => p.catch(() => [])))
    const incoming = merge(now(), ...sources)
    if (!valid(incoming)) throw Error()
    rows = merge(now(), rows, incoming)
    failed = false
  } catch {
    failed = true
  } finally {
    busy = false
    $('refresh').removeAttribute('aria-busy')
    const clock = now()
    const local = new Date(clock * 1000)
    const key = [
      rows.length,
      rows.at(-1)?.[0],
      nowState(rows, clock),
      failed,
      phase(clock),
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      local.toDateString(),
      local.getHours(),
      local.getTimezoneOffset(),
      rows.findIndex(([at]) => at > clock - range * day),
      rows.findLastIndex(([at]) => at <= clock),
    ].join(':')
    if (key !== previous || manual) render()
    previous = key
  }
}
$('refresh').onclick = () => update(true)
mode()
for (const edge of [start, end]) {
  const ms = edge * 1000 - Date.now()
  if (ms > 0 && ms < 2147483647) setTimeout(render, ms + 50)
}
update()
setInterval(() => {
  if (!document.hidden) update()
}, 60000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) update()
})
