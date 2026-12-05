// Reads my three data files and works out everything the triathlon page shows.
// Vite copies the files into the page when it builds the site, so when the data files
// change, the page changes with them the next time the site is built.
import splitsText from '../../data/processed/splits.csv?raw'
import swimsText from '../../data/processed/swims.csv?raw'
import trend from '../../data/processed/fitness_trend.json'

export const RACE_DAY = '2027-06-27' // the race date: my goal, not something measured
const HEART_RATE = 170 // the 10 km estimate uses the mixed model at this heart rate
const DAY_MS = 24 * 60 * 60 * 1000

// Turns the text of a CSV file into a list of rows: one object per line,
// with the column names from the first line as keys. All values stay text.
function parseCsv(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/)
  const names = header.split(',')
  return lines.map((line) => {
    const cells = line.split(',')
    return Object.fromEntries(names.map((name, i) => [name, cells[i] ?? '']))
  })
}

// How many whole days from date a to date b (both written as 'YYYY-MM-DD').
// Negative when b comes before a.
export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS)
}

// Today's date as 'YYYY-MM-DD', in the visitor's own time zone.
export function todayIso() {
  const d = new Date()
  const two = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

// The average of a list of numbers.
function mean(numbers) {
  return numbers.reduce((sum, x) => sum + x, 0) / numbers.length
}

// How spread out a list of numbers is (the standard deviation of a sample).
function spread(numbers) {
  const m = mean(numbers)
  return Math.sqrt(numbers.reduce((sum, x) => sum + (x - m) ** 2, 0) / (numbers.length - 1))
}

// The short English name of a month ('Sep') from a date or a 'YYYY-MM' key.
// The model's month names (month_Sep, month_Oct, ...) use these short names.
export function monthName(date, style = 'short') {
  const iso = date.length === 7 ? `${date}-01` : date
  return new Date(`${iso}T00:00:00Z`).toLocaleString('en-US', { month: style, timeZone: 'UTC' })
}

// The monthly markers in the first chart, from model 3 (months compared with August).
// The model gives, for every later month, how many seconds per km faster or slower it was
// than the first month, at the same slope, temperature and kilometre number, with a 95% range.
// It doesn't store the first month's own pace, so that one is the plain average of its
// kilometres, and its 95% range comes from how much its runs differed from each other.
// Every marker sits at the average day of that month's kilometres.
function monthMarkers(dots, coefficients) {
  const groups = new Map()
  for (const dot of dots) {
    const key = dot.date.slice(0, 7)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(dot)
  }
  const keys = [...groups.keys()].sort()
  const base = groups.get(keys[0])
  const basePace = mean(base.map((d) => d.pace))
  const runs = new Map()
  for (const dot of base) runs.set(dot.run, [...(runs.get(dot.run) ?? []), dot.pace])
  const runAverages = [...runs.values()].map(mean)
  const half = (1.96 * spread(runAverages)) / Math.sqrt(runAverages.length)

  const markers = [
    { month: keys[0], day: mean(base.map((d) => d.day)), pace: basePace, low: basePace - half, high: basePace + half, change: 0 },
  ]
  for (const key of keys.slice(1)) {
    const c = coefficients[`month_${monthName(key)}`]
    if (!c) continue
    markers.push({
      month: key,
      day: mean(groups.get(key).map((d) => d.day)),
      pace: basePace + c.seconds_per_km,
      low: basePace + c.ci_low,
      high: basePace + c.ci_high,
      change: c.seconds_per_km,
    })
  }
  return markers
}

// Reads all three files and returns what the page needs, already worked out.
export function loadData() {
  const splits = parseCsv(splitsText)
  const swims = parseCsv(swimsText)
  const first = trend.first_run_date

  // The dots: every full kilometre that wasn't spent standing still (the same filter the
  // models use), in date order.
  const dots = splits
    .filter((r) => Number(r.distance_m) >= 999 && r.standing_still !== 'True')
    .map((r) => ({
      date: r.date,
      day: daysBetween(first, r.date),
      km: Number(r.km),
      pace: Number(r.time_s),
      hr: r.avg_hr === '' ? null : Number(r.avg_hr),
      watch: r.source === 'watch',
      run: r.activity_id,
    }))
    .sort((a, b) => a.day - b.day || a.km - b.km)

  const estimate = trend.predicted_flat_10km.find((p) => p.heart_rate === HEART_RATE)
  const check = trend.check_27_oct_10km

  return {
    first,
    last: trend.last_run_date,
    stats: {
      runs: new Set(splits.map((r) => r.activity_id)).size,
      kilometres: Math.round(splits.reduce((sum, r) => sum + Number(r.distance_m), 0) / 1000),
      swims: swims.filter((s) => s.exclude !== 'True').length,
    },
    dots,
    months: monthMarkers(dots, trend.model_months_vs_august.coefficients),
    estimate: { time: estimate.time_s, low: estimate.interval_low_s, high: estimate.interval_high_s },
    ran: { date: check.date, km: check.distance_km, time: check.actual_time_s },
    limits: trend.limits_plain.slice(0, 4), // at most four, in plain language
  }
}
