import './style.css'
import { loadData, daysBetween, todayIso, monthName, RACE_DAY } from './data.js'
import { drawKilometres, drawPrediction, fmtPace, fmtTime } from './charts.js'
import { startGrain } from './grain.js'

const MAX_RATE = 0.03 // the slider goes up to 3% per month
// Why November was slower: my own explanation, not something the data can know.
const SLOWER_REASON = 'because I switched to easy runs'

const data = loadData()
const today = todayIso()
data.raceDays = daysBetween(today, RACE_DAY)
data.ranDay = daysBetween(today, data.ran.date)

const $ = (selector) => document.querySelector(selector)
const kmCanvas = $('.chart-km')
const dotLabel = $('.dot-label')
const panel = $('.panel')
const openButton = $('.predict-open')
const predictCanvas = $('.chart-predict')
const slider = $('#rate')
const sliderValue = $('output[for="rate"]')

let selected = -1 // the dot whose label is open, or -1 for none
let spots = [] // where every dot is on screen, from the last time chart 1 was drawn

// Writes a date as '27 October' (style 'long') or '27 Oct' (style 'short').
function dayMonth(iso, style = 'long') {
  return `${Number(iso.slice(8, 10))} ${monthName(iso, style)}`
}

// Makes a span with gold text, for the numbers inside a sentence.
function gold(text) {
  const span = document.createElement('span')
  span.className = 'gold'
  span.textContent = text
  return span
}

// Fills in everything on the page that comes from the data: the three big numbers,
// the chart heading and description, the race date, and the limits list.
function fillPage() {
  for (const el of document.querySelectorAll('[data-stat]')) el.textContent = data.stats[el.dataset.stat]
  $('[data-text="first-month"]').textContent = monthName(data.first, 'long')
  $('[data-text="race-day"]').textContent = `${dayMonth(RACE_DAY)} ${RACE_DAY.slice(0, 4)}`
  kmCanvas.setAttribute(
    'aria-label',
    `Scatter chart of pace for every kilometre from ${monthName(data.first, 'long')} to ${monthName(data.last, 'long')} ${data.last.slice(0, 4)}, with monthly averages. Use the left and right arrow keys to read each kilometre.`,
  )
  $('.summary').replaceChildren(...summarySentence())
  $('.limits ul').replaceChildren(
    ...data.limits.map((text) => {
      const li = document.createElement('li')
      li.textContent = text
      return li
    }),
  )
}

// The sentence under the first chart, built from model 3. Every month but the last is
// compared with the first month ("49 seconds per km faster in September and 76 in October").
// The last month is compared with the month before it.
function summarySentence() {
  const [base, ...later] = data.months
  const parts = ['Compared with ', monthName(base.month, 'long'), ', I ran ']
  const listed = later.length > 1 ? later.slice(0, -1) : later
  listed.forEach((m, i) => {
    const amount = Math.round(Math.abs(m.change))
    const direction = m.change < 0 ? 'faster' : 'slower'
    const sameAsBefore = i > 0 && Math.sign(listed[i - 1].change) === Math.sign(m.change)
    if (i > 0) parts.push(i === listed.length - 1 ? ' and ' : ', ')
    parts.push(gold(sameAsBefore ? `${amount} in ${monthName(m.month, 'long')}` : `${amount} seconds per km ${direction} in ${monthName(m.month, 'long')}`))
  })
  parts.push(', at the same slope and temperature.')
  if (later.length > 1) {
    const last = later.at(-1)
    const before = later.at(-2)
    parts.push(
      last.pace > before.pace
        ? ` ${monthName(last.month, 'long')} is slower ${SLOWER_REASON}.`
        : ` ${monthName(last.month, 'long')} is faster than ${monthName(before.month, 'long')}.`,
    )
  }
  return parts
}

// Draws chart 1 and remembers where the dots ended up.
function redrawKilometres() {
  spots = drawKilometres(kmCanvas, data, selected)
}

// Opens the label for one dot (date, kilometre number, pace, and heart rate if recorded),
// or closes it when index is -1.
function showDot(index) {
  selected = index
  redrawKilometres()
  if (index < 0) {
    dotLabel.hidden = true
    return
  }
  const dot = data.dots[index]
  const lines = [`${dayMonth(dot.date, 'short')} · km ${dot.km}`, `${fmtPace(dot.pace)} /km${dot.hr ? ` · ${Math.round(dot.hr)} bpm` : ''}`]
  dotLabel.replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement('br'), line] : [line])))
  dotLabel.hidden = false
  // Keep the label inside the chart: near the edges it is pushed inwards.
  const half = dotLabel.offsetWidth / 2
  const x = Math.min(Math.max(spots[index].x, half), kmCanvas.clientWidth - half)
  dotLabel.style.left = `${x}px`
  dotLabel.style.top = `${spots[index].y}px`
}

// Finds the dot closest to a point on the chart, if one is within reach pixels.
function dotAt(x, y, reach) {
  let best = -1
  let bestDistance = reach
  spots.forEach((spot, i) => {
    const distance = Math.hypot(spot.x - x, spot.y - y)
    if (distance < bestDistance) {
      best = i
      bestDistance = distance
    }
  })
  return best
}

// Hovering with a mouse, or tapping with a finger, opens the label of the nearest dot.
// Fingers get a bigger reach, because they are less precise than a mouse pointer.
function setupDotLabels() {
  kmCanvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return
    const index = dotAt(event.offsetX, event.offsetY, 12)
    if (index !== selected) showDot(index)
  })
  kmCanvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') showDot(-1)
  })
  kmCanvas.addEventListener('pointerdown', (event) => {
    showDot(dotAt(event.offsetX, event.offsetY, event.pointerType === 'mouse' ? 12 : 24))
  })
  // Keyboard: the left and right arrow keys step through the kilometres in date order,
  // Home and End jump to the first and last, Escape closes the label.
  kmCanvas.addEventListener('keydown', (event) => {
    const last = data.dots.length - 1
    const moves = {
      ArrowRight: selected < 0 ? 0 : Math.min(last, selected + 1),
      ArrowLeft: selected < 0 ? last : Math.max(0, selected - 1),
      Home: 0,
      End: last,
      Escape: -1,
    }
    if (!(event.key in moves)) return
    event.preventDefault()
    showDot(moves[event.key])
  })
  kmCanvas.addEventListener('blur', () => showDot(-1))
}

// The improvement per month chosen on the slider, as a fraction (0.015 for 1.5%).
function rate() {
  return Number(slider.value) / 100
}

// Fills in the panel's numbers and redraws its chart. Called when the panel opens
// and every time the slider moves.
function updatePrediction() {
  const { time, low, high } = data.estimate
  const race = time * Math.pow(1 - rate(), data.raceDays / 30.4)
  $('.race-time').textContent = fmtTime(race)
  // The assumption behind the big number, straight under it, from the slider and the data.
  $('.race-assumption').textContent =
    Number(slider.value) === 0
      ? `if I don't improve from today's estimate of ${fmtTime(time)}`
      : `if I improve ${slider.value}% per month from today's estimate of ${fmtTime(time)}`
  sliderValue.textContent = `${slider.value}%`
  slider.setAttribute('aria-valuetext', `${slider.value}% per month, race day ${fmtTime(race)}`)
  $('.panel-meta').textContent = `today: ${fmtTime(time)} · likely range ${fmtTime(low)} to ${fmtTime(high)}`
  drawPrediction(predictCanvas, data, today, rate(), MAX_RATE)
}

// The sentence under the big number: the model's estimate for today compared with the
// 10 km I actually ran, and whether that makes the estimate cautious or hopeful.
function compareSentence() {
  const estimate = data.estimate.time
  const ran = data.ran.time
  const gap = fmtTime(Math.abs(estimate - ran))
  const slower = estimate > ran
  return `The model's estimate for today, ${fmtTime(estimate)}, is ${gap} ${slower ? 'slower' : 'faster'} than the ${data.ran.km} km I actually ran on ${dayMonth(data.ran.date)} (${fmtTime(ran)}), so the estimate is ${slower ? 'cautious' : 'hopeful'}.`
}

// The prediction panel: opens from the Prediction button, closes with its own button or
// Escape. It is a modal dialog, so focus moves into it when it opens (to the close button)
// and stays inside it; when it closes, focus goes back to the Prediction button.
function setupPanel() {
  $('.panel-compare').textContent = compareSentence()
  openButton.addEventListener('click', () => {
    panel.showModal()
    $('.panel-close').focus()
    updatePrediction()
  })
  $('.panel-close').addEventListener('click', () => panel.close())
  panel.addEventListener('close', () => openButton.focus())
  slider.addEventListener('input', updatePrediction)
}

fillPage()
setupDotLabels()
setupPanel()
startGrain($('.grain'))

// Draw the charts once the fonts have arrived (the labels use JetBrains Mono),
// and again whenever a chart changes size.
document.fonts.ready.then(() => {
  redrawKilometres()
  if (panel.open) updatePrediction()
})
new ResizeObserver(() => {
  if (selected >= 0) showDot(selected)
  else redrawKilometres()
}).observe(kmCanvas)
new ResizeObserver(() => {
  if (panel.open) updatePrediction()
}).observe(predictCanvas)

// Fades each chart in the first time at least a fifth of it is on screen. The prediction
// chart first appears when the panel opens. Browsers without IntersectionObserver
// show both charts straight away.
const fadeIn = !('IntersectionObserver' in window)
  ? { observe: (el) => el.classList.add('shown') }
  : new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('shown')
          fadeIn.unobserve(entry.target)
        }
      },
      { threshold: 0.2 },
    )
fadeIn.observe(kmCanvas)
fadeIn.observe(predictCanvas)
