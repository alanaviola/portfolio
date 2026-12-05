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

const TICK_GAP = 14 // pixels between the numbers on the left and the plot area
const EDGE = 8 // pixels between the left edge of the canvas and the widest number

// Picks the grid lines up the side: every step from start until end. If the numbers would
// sit closer than 22 pixels apart (on short phone charts), only every second one is kept.
function sideTicks(start, end, step, pixelsPerUnit) {
  const ticks = []
  for (let v = start; v < end; v += step) ticks.push(v)
  return step * pixelsPerUnit < 22 ? ticks.filter((_, i) => i % 2 === 0) : ticks
}

// How wide the left margin must be: the widest number, plus room on both sides of it.
function leftMargin(g, texts) {
  return EDGE + Math.max(...texts.map((t) => g.measureText(t).width)) + TICK_GAP
}

// Draws the grid lines and writes their numbers on the left, TICK_GAP pixels from the plot.
function drawSideTicks(g, ticks, format, L, right, Y) {
  g.strokeStyle = GRID
  g.fillStyle = GREY
  g.lineWidth = 1
  g.textAlign = 'right'
  for (const v of ticks) {
    g.beginPath()
    g.moveTo(L, Y(v))
    g.lineTo(right, Y(v))
    g.stroke()
    g.fillText(format(v), L - TICK_GAP, Y(v))
  }
}

// Whether two rectangles ({ x, y, w, h }) overlap.
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

// Writes the monthly values (like 6:25) next to their markers. For each one it tries four
// spots (right above, right below, left above, left below) and takes the one that covers
// the fewest dots, stays inside the plot and clear of the other labels and markers.
// Every label gets a dark backing, so no dot ever shows through it.
function drawValueLabels(g, items, spots, plot) {
  const placed = []
  const markers = items.map((m) => ({ x: m.x - 9, y: m.y - 9, w: 18, h: 18 }))
  for (const item of items) {
    const w = g.measureText(item.text).width + 10
    const h = 18
    const options = [
      { x: item.x + 12, y: item.y - 26 },
      { x: item.x + 12, y: item.y + 8 },
      { x: item.x - 12 - w, y: item.y - 26 },
      { x: item.x - 12 - w, y: item.y + 8 },
    ].map((o) => ({ ...o, w, h }))
    let best = options[0]
    let bestScore = Infinity
    for (const box of options) {
      let score = spots.filter((s) => s.x > box.x - 4 && s.x < box.x + w + 4 && s.y > box.y - 4 && s.y < box.y + h + 4).length
      if (box.x < plot.left || box.x + w > plot.right || box.y < plot.top || box.y + h > plot.bottom) score += 1000
      if (placed.some((p) => overlaps(p, box)) || markers.some((m) => overlaps(m, box))) score += 1000
      if (score < bestScore) {
        best = box
        bestScore = score
      }
    }
    placed.push(best)
    g.fillStyle = 'rgba(5,5,5,.88)'
    g.fillRect(best.x, best.y, best.w, best.h)
    g.fillStyle = CREAM
    g.textAlign = 'left'
    g.fillText(item.text, best.x + 5, best.y + h / 2 + 1)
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
  const R = 16, T = 12, B = 36
  const d0 = -3, d1 = lastDay + 9
  const p0 = Math.floor(Math.min(...paces) / 30) * 30
  const p1 = Math.ceil(Math.max(...paces) / 10) * 10
  // Grid lines every minute (at the half minute, like the mockup).
  let firstTick = Math.floor(p0 / 60) * 60 + 30
  if (firstTick <= p0) firstTick += 60
  const ticks = sideTicks(firstTick, p1, 60, (h - T - B) / (p1 - p0))
  const L = leftMargin(g, ticks.map(fmtPace))
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (w - L - R)
  const Y = (s) => T + ((s - p0) / (p1 - p0)) * (h - T - B)

  drawSideTicks(g, ticks, fmtPace, L, w - R, Y)

  // Dates along the bottom: the first run, then the first of every month.
  const labels = [{ x: X(0), text: shortDate(data.first) }]
  for (const m of monthStarts(data.first, 1, d1)) {
    labels.push({ x: X(m.day), text: new Date(`${m.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) })
  }
  placeLabels(g, labels, h - 14, L - 20, w)

  // The dots. Very slow kilometres are kept just inside the bottom of the chart.
  const spots = data.dots.map((dot) => ({ x: X(dot.day), y: Y(Math.min(dot.pace, p1 - 4)) }))
  data.dots.forEach((dot, i) => {
    g.beginPath()
    g.arc(spots[i].x, spots[i].y, i === selected ? 5.5 : 3.4, 0, Math.PI * 2) // a bit larger when its label is open
    g.fillStyle = dot.watch ? 'rgba(241,207,122,.85)' : 'rgba(91,123,224,.85)'
    g.fill()
  })

  // The monthly markers: a faint line joining them, a vertical line for each 95% range,
  // a cream dot, and the pace written next to it (placed by drawValueLabels).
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
  }
  drawValueLabels(
    g,
    M.map((m) => ({ x: X(m.day), y: Y(m.pace), text: fmtPace(m.pace) })),
    spots,
    { left: L, right: w - R, top: T, bottom: h - B },
  )

  // The dot with an open label gets a ring, so you can see which one it is.
  if (selected >= 0) {
    g.beginPath()
    g.arc(spots[selected].x, spots[selected].y, 8, 0, Math.PI * 2)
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
  const R = 24, T = 16, B = 40
  const d0 = ranDay - 16, d1 = raceDays + 6
  const t0 = Math.floor((lo * f(raceDays, maxRate)) / 300) * 300
  const t1 = Math.ceil(Math.max(hi, data.ran.time) / 300) * 300
  // Grid lines every 5 minutes.
  const ticks = sideTicks(t0 + 300, t1, 300, (h - T - B) / (t1 - t0))
  const L = leftMargin(g, ticks.map(fmtTime))
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (w - L - R)
  const Y = (s) => T + ((s - t0) / (t1 - t0)) * (h - T - B)

  drawSideTicks(g, ticks, fmtTime, L, w - R, Y)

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
