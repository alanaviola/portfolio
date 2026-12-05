// The two charts on the triathlon page, drawn on canvas with plain JavaScript.
// Ported from draw1() and draw2() in the approved mockup: same margins, sizes and colours.

const GOLD = '#f1cf7a'
const CREAM = '#f5f2ea'
const GREY = '#a8a49a'
const GRID = 'rgba(255,255,255,.09)'

// Writes seconds as a pace, minutes and seconds: 361 becomes '6:01'.
export function fmtPace(s) {
  const m = Math.floor(s / 60)
  const r = Math.round(s % 60)
  return r === 60 ? `${m + 1}:00` : `${m}:${String(r).padStart(2, '0')}`
}

// Writes seconds as a time: 3867 becomes '1:04:27', 3220 becomes '53:40'.
export function fmtTime(s) {
  s = Math.round(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(r).padStart(2, '0')
}

// Gets a canvas ready to draw on: gives it enough real pixels to look sharp on
// high-resolution screens, clears it, and sets the small grey label font.
// Returns the drawing context and the size in CSS pixels, or null if the canvas is hidden.
function prep(canvas) {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return null
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const g = canvas.getContext('2d')
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  g.font = "12px 'JetBrains Mono', monospace"
  g.textBaseline = 'middle'
  return { g, w, h }
}

// Writes the labels under a chart, most important first, and leaves out any label that
// would overlap one already written (this matters on narrow phone screens).
function placeLabels(g, labels, y, left, right) {
  const taken = []
  g.textAlign = 'center'
  for (const label of labels) {
    const half = g.measureText(label.text).width / 2 + 6
    const x = Math.min(Math.max(label.x, left + half), right - half)
    if (taken.some((t) => Math.abs(t.x - x) < t.half + half)) continue
    taken.push({ x, half })
    g.fillStyle = label.color ?? GREY
    g.fillText(label.text, x, y)
  }
}

// The first day of every month between two dates, as days counted from 'from'.
// Returns [{ day, date }] where date is 'YYYY-MM-DD'.
function monthStarts(from, firstDay, lastDay) {
  const start = new Date(`${from}T00:00:00Z`)
  const result = []
  const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
  for (;;) {
    const day = Math.round((d - start) / 86400000)
    if (day > lastDay) break
    if (day >= firstDay) result.push({ day, date: d.toISOString().slice(0, 10) })
    d.setUTCMonth(d.getUTCMonth() + 1)
  }
  return result
}

// Writes a date as '16 Aug'.
function shortDate(iso) {
  const d = new Date(`${iso}T00:00:00Z`)
  return `${d.getUTCDate()} ${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}`
}

// Chart 1 (draw1 in the mockup): every full kilometre since the first run as a dot,
// blue for phone and gold for watch, with the monthly markers and their 95% ranges in cream.
// Faster paces are higher up. selected is the index of the dot with an open label, or -1.
// Returns where every dot ended up on screen, so the page can find the dot under the pointer.
export function drawKilometres(canvas, data, selected) {
  const p = prep(canvas)
  if (!p) return []
  const { g, w, h } = p
  const paces = data.dots.map((d) => d.pace)
  const lastDay = Math.max(...data.dots.map((d) => d.day))
  const L = 56, R = 16, T = 12, B = 36
  const d0 = -3, d1 = lastDay + 9
  const p0 = Math.floor(Math.min(...paces) / 30) * 30
  const p1 = Math.ceil(Math.max(...paces) / 10) * 10
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (w - L - R)
  const Y = (s) => T + ((s - p0) / (p1 - p0)) * (h - T - B)

  // Grid lines every minute (at the half minute, like the mockup), with paces on the left.
  g.strokeStyle = GRID
  g.fillStyle = GREY
  g.lineWidth = 1
  for (let s = Math.floor(p0 / 60) * 60 + 30; s < p1; s += 60) {
    if (s <= p0) continue
    g.beginPath()
    g.moveTo(L, Y(s))
    g.lineTo(w - R, Y(s))
    g.stroke()
    g.textAlign = 'right'
    g.fillText(fmtPace(s), L - 10, Y(s))
  }

  // Dates along the bottom: the first run, then the first of every month.
  const labels = [{ x: X(0), text: shortDate(data.first) }]
  for (const m of monthStarts(data.first, 1, d1)) {
    labels.push({ x: X(m.day), text: new Date(`${m.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) })
  }
  placeLabels(g, labels, h - 14, L - 20, w)

  g.save()
  g.fillStyle = GREY
  g.textAlign = 'center'
  g.translate(8, T + (h - T - B) / 2) // 6 px further left than the mockup, so it doesn't touch the paces
  g.rotate(-Math.PI / 2)
  g.fillText('pace per km (faster is higher)', 0, 0)
  g.restore()

  // The dots. Very slow kilometres are kept just inside the bottom of the chart.
  const spots = data.dots.map((dot) => ({ x: X(dot.day), y: Y(Math.min(dot.pace, p1 - 4)) }))
  data.dots.forEach((dot, i) => {
    g.beginPath()
    g.arc(spots[i].x, spots[i].y, 3.4, 0, Math.PI * 2)
    g.fillStyle = dot.watch ? 'rgba(241,207,122,.85)' : 'rgba(91,123,224,.85)'
    g.fill()
  })

  // The monthly markers: a faint line joining them, a vertical line for each 95% range,
  // a cream dot, and the pace written next to it.
  const M = data.months
  g.strokeStyle = CREAM
  g.lineWidth = 2
  g.beginPath()
  M.forEach((m, i) => (i ? g.lineTo(X(m.day), Y(m.pace)) : g.moveTo(X(m.day), Y(m.pace))))
  g.globalAlpha = 0.35
  g.stroke()
  g.globalAlpha = 1
  for (const m of M) {
    g.beginPath()
    g.moveTo(X(m.day), Y(m.low))
    g.lineTo(X(m.day), Y(m.high))
    g.stroke()
    g.beginPath()
    g.arc(X(m.day), Y(m.pace), 7, 0, Math.PI * 2)
    g.fillStyle = CREAM
    g.fill()
    g.textAlign = 'left'
    g.fillText(fmtPace(m.pace), X(m.day) + 14, Y(m.pace) - 12)
  }

  // The dot with an open label gets a ring, so you can see which one it is.
  if (selected >= 0) {
    g.beginPath()
    g.arc(spots[selected].x, spots[selected].y, 7, 0, Math.PI * 2)
    g.strokeStyle = CREAM
    g.lineWidth = 2
    g.stroke()
  }
  return spots
}

// Chart 2 (draw2 in the mockup): my estimated 10 km time from today to race day.
// The blue band is the likely range, the gold dashed line is the estimate if I improve by
// rate (0.01 = 1%) every month, the cream dot is today's estimate with its range, and the
// gold dot on the left is the 10 km I actually ran. Faster times are higher up.
// The time axis is fixed for every slider position (it fits the fastest case, maxRate),
// so only the line moves while you drag.
export function drawPrediction(canvas, data, today, rate, maxRate) {
  const p = prep(canvas)
  if (!p) return
  const { g, w, h } = p
  const { time: now, low: lo, high: hi } = data.estimate
  const raceDays = data.raceDays
  const ranDay = data.ranDay
  const f = (d, r = rate) => Math.pow(1 - r, d / 30.4) // what's left of the time after d days
  const L = 64, R = 24, T = 16, B = 40
  const d0 = ranDay - 16, d1 = raceDays + 6
  const t0 = Math.floor((lo * f(raceDays, maxRate)) / 300) * 300
  const t1 = Math.ceil(Math.max(hi, data.ran.time) / 300) * 300
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (w - L - R)
  const Y = (s) => T + ((s - t0) / (t1 - t0)) * (h - T - B)

  // Grid lines every 5 minutes, with times on the left.
  g.strokeStyle = GRID
  g.fillStyle = GREY
  g.lineWidth = 1
  for (let s = t0 + 300; s < t1; s += 300) {
    g.beginPath()
    g.moveTo(L, Y(s))
    g.lineTo(w - R, Y(s))
    g.stroke()
    g.textAlign = 'right'
    g.fillText(fmtTime(s), L - 10, Y(s))
  }

  // Labels along the bottom, most important first: today, race day, the run I did,
  // then every second month.
  const labels = [
    { x: X(0), text: 'today' },
    { x: X(raceDays), text: 'race day' },
    { x: X(ranDay), text: shortDate(data.ran.date) },
  ]
  monthStarts(today, 1, raceDays).forEach((m, i) => {
    if (i % 2 === 1) labels.push({ x: X(m.day), text: new Date(`${m.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) })
  })
  placeLabels(g, labels, h - 16, L, w)

  // The likely range, shrinking with the improvement, kept inside the chart area.
  g.save()
  g.beginPath()
  g.rect(L, T, w - L - R, h - T - B)
  g.clip()
  g.beginPath()
  g.moveTo(X(0), Y(lo))
  for (let d = 0; d <= raceDays; d += 6) g.lineTo(X(d), Y(lo * f(d)))
  g.lineTo(X(raceDays), Y(lo * f(raceDays)))
  for (let d = raceDays; d >= 0; d -= 6) g.lineTo(X(d), Y(hi * f(d)))
  g.closePath()
  g.fillStyle = 'rgba(36,71,184,.28)'
  g.fill()

  // The estimate as a gold dashed line.
  g.setLineDash([8, 7])
  g.strokeStyle = GOLD
  g.lineWidth = 2.5
  g.beginPath()
  for (let d = 0; d <= raceDays; d += 4) (d ? g.lineTo(X(d), Y(now * f(d))) : g.moveTo(X(d), Y(now * f(d))))
  g.lineTo(X(raceDays), Y(now * f(raceDays)))
  g.stroke()
  g.setLineDash([])
  g.restore()

  // Today's estimate: the range as a cream line and the estimate as a cream dot.
  g.strokeStyle = CREAM
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(X(0), Y(lo))
  g.lineTo(X(0), Y(hi))
  g.stroke()
  g.beginPath()
  g.arc(X(0), Y(now), 8, 0, Math.PI * 2)
  g.fillStyle = CREAM
  g.fill()
  g.textAlign = 'left'
  g.fillText(`estimate today ${fmtTime(now)}`, X(0) + 16, Y(now) + 18)

  // The 10 km I actually ran, as a gold dot.
  g.beginPath()
  g.arc(X(ranDay), Y(data.ran.time), 7, 0, Math.PI * 2)
  g.fillStyle = GOLD
  g.fill()
  // Its label gets a dark background, so it stays readable where it crosses today's line
  // (on narrow phones the two are close together).
  const ranText = `ran ${fmtTime(data.ran.time)}`
  const ranX = Math.max(4, X(ranDay) - 24)
  g.fillStyle = 'rgba(5,5,5,.85)'
  g.fillRect(ranX - 3, Y(data.ran.time) - 26, g.measureText(ranText).width + 6, 16)
  g.fillStyle = GOLD
  g.fillText(ranText, ranX, Y(data.ran.time) - 18)

  // Race day: a gold dot at the end of the line, and a faint vertical line.
  g.beginPath()
  g.arc(X(raceDays), Y(now * f(raceDays)), 9, 0, Math.PI * 2)
  g.fillStyle = GOLD
  g.fill()
  g.strokeStyle = 'rgba(255,255,255,.22)'
  g.lineWidth = 1
  g.beginPath()
  g.moveTo(X(raceDays), T)
  g.lineTo(X(raceDays), h - B)
  g.stroke()
}
