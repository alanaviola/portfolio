import { TAU, HALF_WIDTH, SEGMENTS, pt, nrm } from './mobius.js'
import { orbitCamera, project, ELEVATION } from './camera.js'
import { RUNNER_REACH } from './runner.js'

const GAP = 24 // pixels of empty space kept between the band (and runner) and the text

let reach = null // how far the band can reach from its centre, measured once

// Measures, once, how far the band and the runner can ever reach from the centre on screen,
// to the left, right, top and bottom, for every camera angle, twist and pointer lean.
// The numbers are per unit of focal length, so they work for any screen size.
// We test the track's two outer edges (the lanes always lie between them), plus a point
// above and below each edge as high as the runner, since the runner sticks out of the surface.
function measureReach() {
  const points = []
  for (let p = 0; p < 8; p++) {
    const phase = (p * Math.PI) / 8
    for (let i = 0; i < SEGMENTS; i++) {
      for (const v of [-HALF_WIDTH, HALF_WIDTH]) {
        const u = (i * TAU) / SEGMENTS
        const edge = pt(u, v, phase)
        const up = nrm(u, v, phase)
        points.push(edge)
        points.push(edge.map((x, k) => x + up[k] * RUNNER_REACH))
        points.push(edge.map((x, k) => x - up[k] * RUNNER_REACH))
      }
    }
  }

  const result = { left: 0, right: 0, up: 0, down: 0 }
  const view = { cx: 0, cy: 0, focal: 1 }
  for (let a = 0; a < 48; a++) {
    for (const elevation of [ELEVATION - 0.1, ELEVATION, ELEVATION + 0.1]) {
      const camera = orbitCamera((a * TAU) / 48, elevation)
      for (const point of points) {
        const s = project(point, camera, view)
        result.left = Math.max(result.left, -s[0])
        result.right = Math.max(result.right, s[0])
        result.up = Math.max(result.up, -s[1])
        result.down = Math.max(result.down, s[1])
      }
    }
  }
  return result
}

// Decides where the band's centre goes and how big it is drawn (the "focal" length).
// Desktop: menu and name side by side, so the centre is halfway across the gap between them,
// and halfway down the screen.
// Phone: name above, menu below, so the centre is the middle of the screen across,
// and halfway down the gap between them.
// The band is then made as big as fits, never bigger than in the mockup, never touching the text.
export function fitView(width, height, textBoxes) {
  if (!reach) reach = measureReach()
  const spot = {
    cx: middleOfGap(textBoxes, 'left', 'right') ?? width / 2,
    cy: middleOfGap(textBoxes, 'top', 'bottom') ?? height / 2,
  }
  const focal = Math.min(width * 0.6, height * 1.05, largestFocal(spot, width, height, textBoxes))
  return { ...spot, focal: Math.max(0, focal) }
}

// The middle of the empty gap between the text boxes in one direction
// ('left', 'right' for across; 'top', 'bottom' for down).
// Returns null when the boxes overlap in that direction, so there is no gap there.
function middleOfGap(textBoxes, start, end) {
  const gapStart = Math.min(...textBoxes.map((box) => box[end]))
  const gapEnd = Math.max(...textBoxes.map((box) => box[start]))
  return gapEnd > gapStart ? (gapStart + gapEnd) / 2 : null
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
