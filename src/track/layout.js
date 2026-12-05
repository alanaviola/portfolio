import { TAU, HALF_WIDTH, SEGMENTS, pt } from './mobius.js'
import { orbitCamera, project, ELEVATION } from './camera.js'

const GAP = 24 // pixels of empty space kept between the band and the text

let reach = null // how far the band can reach from its centre, measured once

// Measures, once, how far the band can ever reach from its centre on screen, to the left,
// right, top and bottom, for every camera angle, twist and pointer lean it can have.
// The numbers are per unit of focal length, so they work for any screen size.
// Only the two outer edges are measured: the inner lane lines always lie between them.
function measureReach() {
  const result = { left: 0, right: 0, up: 0, down: 0 }
  const view = { cx: 0, cy: 0, focal: 1 }
  for (let a = 0; a < 48; a++) {
    for (const elevation of [ELEVATION - 0.1, ELEVATION, ELEVATION + 0.1]) {
      const camera = orbitCamera((a * TAU) / 48, elevation)
      for (let p = 0; p < 8; p++) {
        for (let i = 0; i < SEGMENTS; i++) {
          for (const v of [-HALF_WIDTH, HALF_WIDTH]) {
            const s = project(pt((i * TAU) / SEGMENTS, v, (p * Math.PI) / 8), camera, view)
            result.left = Math.max(result.left, -s[0])
            result.right = Math.max(result.right, s[0])
            result.up = Math.max(result.up, -s[1])
            result.down = Math.max(result.down, s[1])
          }
        }
      }
    }
  }
  return result
}

// Decides where the band's centre goes and how big it is drawn (the "focal" length).
// First choice is halfway down, and halfway across the free gap between the menu and the name.
// If the text covers that spot (on phones), it tries the free space below or above the text
// and picks whichever allows the biggest band.
// The band is never bigger than in the mockup, and never touches the text.
export function fitView(width, height, textBoxes) {
  if (!reach) reach = measureReach()
  const bottom = Math.max(...textBoxes.map((box) => box.bottom))
  const top = Math.min(...textBoxes.map((box) => box.top))
  const cx = middleOfGap(width, textBoxes)
  const spots = [
    { cx, cy: height * 0.5 },
    { cx, cy: (bottom + height) / 2 },
    { cx, cy: top / 2 },
  ]

  let best = { ...spots[0], focal: largestFocal(spots[0], width, height, textBoxes) }
  for (const spot of spots.slice(1)) {
    const focal = largestFocal(spot, width, height, textBoxes)
    if (focal > best.focal) best = { ...spot, focal }
  }
  best.focal = Math.max(0, Math.min(width * 0.6, height * 1.05, best.focal))
  return best
}

// The point halfway between the right edge of the menu and the left edge of the name.
// When they are stacked (on phones) there is no gap side by side, so we use 45% across.
function middleOfGap(width, textBoxes) {
  const gapStart = Math.min(...textBoxes.map((box) => box.right))
  const gapEnd = Math.max(...textBoxes.map((box) => box.left))
  return gapEnd > gapStart ? (gapStart + gapEnd) / 2 : width * 0.45
}

// The biggest focal length at this spot that keeps the band inside the screen
// and at least GAP pixels away from every text box.
function largestFocal(spot, width, height, textBoxes) {
  let focal = Math.min(
    (spot.cx - GAP) / reach.left,
    (width - spot.cx - GAP) / reach.right,
    (spot.cy - GAP) / reach.up,
    (height - spot.cy - GAP) / reach.down,
  )
  for (const box of textBoxes) focal = Math.min(focal, focalBeside(spot, box))
  return focal
}

// The biggest focal length that keeps the band clear of one text box. The band is clear
// if it ends before the box sideways OR before it up/down, so we take the larger of the two.
function focalBeside(spot, box) {
  let sideways = 0
  if (box.right <= spot.cx) sideways = (spot.cx - box.right - GAP) / reach.left
  if (box.left >= spot.cx) sideways = (box.left - spot.cx - GAP) / reach.right
  let vertical = 0
  if (box.bottom <= spot.cy) vertical = (spot.cy - box.bottom - GAP) / reach.up
  if (box.top >= spot.cy) vertical = (box.top - spot.cy - GAP) / reach.down
  return Math.max(sideways, vertical)
}
