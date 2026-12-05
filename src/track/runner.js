import { TAU, HALF_WIDTH, LANES, pt, nrm, tan, cross } from './mobius.js'
import { project } from './camera.js'

export const RUNNER_SPEED = 0.4 // how far around the loop per second (in radians of u)
const SIZE = 1.3 // size factor from the mockup
const ZOOM_SIZE = 0.95 // the runner is drawn a bit smaller when the camera is close
const GLIDE_TIME = 0.8 // seconds the runner takes to glide sideways to a new lane
const LEAN = 0.2 // forward lean of the body, as an angle
const GOLD = '#f1cf7a'
const GOLD_DARK = '#b9975a' // for the far-side arm and leg, so the figure looks 3D
const LANE_WIDTH = (HALF_WIDTH * 2) / LANES

// The furthest the runner (head included) can stick out above or below the track surface.
// layout.js uses this so the runner never touches the menu or the name either.
export const RUNNER_REACH = 0.2 * SIZE

// Creates the runner. distance is how far it has run around the loop (it keeps growing:
// one lap is 2π). Lanes are numbered 0 to 4, so lane 01 for people is lane 0 here.
// It starts in the middle lane, so every menu item sends it somewhere new.
// v is where the runner is across the track right now. A glide moves v from glideFrom
// to the middle of runner.lane; glide counts from 0 to 1 while that happens.
export function createRunner() {
  return { distance: 0, lane: 2, v: laneCentre(2), glideFrom: laneCentre(2), glide: 1 }
}

// Sends the runner to a new lane: it starts gliding there from wherever it is now.
// instant (with "reduce motion" on) puts it there straight away.
export function setLane(runner, lane, instant) {
  if (lane === runner.lane && !instant) return
  runner.lane = lane
  runner.glideFrom = runner.v
  runner.glide = instant ? 1 : 0
  if (instant) runner.v = laneCentre(lane)
}

// Moves the runner forward, and sideways if it is gliding to a new lane.
// speed is 1 normally and 0.2 with "reduce motion" on. The glide always takes GLIDE_TIME,
// with a smooth start and stop (the same S-curve as the camera flight).
export function moveRunner(runner, dt, speed) {
  runner.distance += dt * RUNNER_SPEED * speed
  runner.glide = Math.min(1, runner.glide + dt / GLIDE_TIME)
  const s = runner.glide * runner.glide * (3 - 2 * runner.glide)
  runner.v = runner.glideFrom + (laneCentre(runner.lane) - runner.glideFrom) * s
}

// The middle of a lane, as a value of v (how far across the track).
function laneCentre(lane) {
  return -HALF_WIDTH + (lane + 0.5) * LANE_WIDTH
}

// Where the runner is right now and which way is up, forward and sideways for it.
// "up" is the surface normal, so the runner always stands at right angles to the track,
// even upside down on the underside. Because the band is a Möbius band, the normal has
// flipped to the other side after one lap, and flips back after the next.
export function runnerPlace(runner, phase) {
  const u = runner.distance
  const v = runner.v
  const up = nrm(u, v, phase)
  const forward = tan(u, v, phase)
  return { position: pt(u, v, phase), up, forward, side: cross(up, forward) }
}

// How much gold one tile of the track gets, as two numbers from 0 (none) to 1:
// - trail: a soft trail behind the runner that fades out, and a faint glow just ahead.
//   zoom (0 to 1) changes the balance: up close the trail is softer and the glow ahead stronger.
// - highlight: while zoomed in, the whole selected lane turns gold (render.js decides the colour).
//
// "The runner's lane" uses the runner's exact place across the track (v), not its lane
// number, so while it glides the gold slides along with it: a tile counts fully when its
// lane is right under the runner, partly when the runner is between lanes, not at all
// when the runner is a whole lane or more away.
//
// Tiles are drawn for u from 0 to 2π. The band's half twist means that after one lap,
// across-position v carries on as −v (lane j as lane 4 − j; the middle lane stays itself).
// So the runner's v flips sign on odd laps, and flips again on the far side of the seam.
export function laneGlow(runner, tileU, tileLane, zoom) {
  const here = ((runner.distance % TAU) + TAU) % TAU // the runner's u within this lap
  const oddLap = Math.floor(runner.distance / TAU) % 2 === 1
  const ahead = (tileU - here + TAU) % TAU // how far the tile is in front of the runner
  const behind = (here - tileU + TAU) % TAU // how far the tile is behind the runner

  // Each tile is reached by going the shorter way round: ahead or behind the runner.
  // If that way crosses the seam at u = 0, the lanes are mirrored there.
  const acrossSeam = ahead <= behind ? tileU < here : tileU > here
  const centre = oddLap !== acrossSeam ? -runner.v : runner.v
  const onLane = Math.max(0, 1 - Math.abs(laneCentre(tileLane) - centre) / LANE_WIDTH)
  if (onLane === 0) return { trail: 0, highlight: 0 }

  let trail = 0
  if (ahead < 1.5) trail = (0.08 + 0.1 * zoom) * (1 - ahead / 1.5)
  if (behind < 1.3) {
    const strength = 0.32 * (1 - zoom) + 0.18 * zoom
    trail = Math.max(trail, strength * Math.pow(1 - behind / 1.3, 1.6))
  }
  return { trail: trail * onLane, highlight: zoom * onLane }
}

// Where one leg is at this moment in the running cycle (p is the angle in the cycle).
// The thigh swings back and forth; the knee bends more when the leg comes forward.
// Returns knee and foot positions: t = forward/back, n = up/down from the hip.
function legPose(p) {
  const thigh = 0.8 * Math.sin(p)
  const bend = 0.3 + 0.95 * Math.max(0, Math.cos(p))
  const kt = 0.047 * Math.sin(thigh)
  const kn = -0.047 * Math.cos(thigh)
  return { kt, kn, ft: kt + 0.047 * Math.sin(thigh - bend), fn: kn - 0.047 * Math.cos(thigh - bend) }
}

// Where one arm is at this moment: it swings opposite to the leg, with a bent elbow.
// Returns elbow and hand positions relative to the shoulder.
function armPose(p) {
  const swing = -0.9 * Math.sin(p)
  const et = 0.03 * Math.sin(swing)
  const en = -0.03 * Math.cos(swing)
  return { et, en, ht: et + 0.03 * Math.sin(swing + 1.5), hn: en - 0.03 * Math.cos(swing + 1.5) }
}

// Draws the runner as a stick figure with a glow: far leg and arm first in dark gold,
// then body, head, near leg and arm in bright gold. Every body point is built from the
// runner's own forward, up and side directions, so the figure follows the twist of the band.
export function drawRunner(ctx, place, runner, camera, view) {
  const { position: P, up: N, forward: T, side: S } = place
  const size = runnerSize(view.zoom)
  const cycle = runner.distance * 20 // where we are in the running cycle
  const leg1 = legPose(cycle)
  const leg2 = legPose(cycle + Math.PI) // the other leg is half a cycle later
  const arm1 = armPose(cycle)
  const arm2 = armPose(cycle + Math.PI)
  const hip = 0.004 - Math.min(leg1.fn, leg2.fn) // hip height so the lower foot touches the track

  // A point on the body: t forward, n up, s sideways, scaled by size, then projected to the screen.
  const at = (t, n, s) =>
    project(
      [0, 1, 2].map((k) => P[k] + (N[k] * n + T[k] * t + S[k] * s) * size),
      camera,
      view,
    )

  const lt = Math.sin(LEAN)
  const ln = Math.cos(LEAN)
  const shoulderT = 0.062 * lt
  const shoulderN = hip + 0.062 * ln
  const points = {
    hip: at(0, hip, 0),
    neck: at(shoulderT, shoulderN, 0),
    head: at(0.088 * lt, hip + 0.088 * ln, 0),
    knee1: at(leg1.kt, hip + leg1.kn, 0.012),
    foot1: at(leg1.ft, hip + leg1.fn, 0.012),
    knee2: at(leg2.kt, hip + leg2.kn, -0.012),
    foot2: at(leg2.ft, hip + leg2.fn, -0.012),
    elbow1: at(shoulderT + arm1.et, shoulderN + arm1.en, 0.02),
    hand1: at(shoulderT + arm1.ht, shoulderN + arm1.hn, 0.02),
    elbow2: at(shoulderT + arm2.et, shoulderN + arm2.en, -0.02),
    hand2: at(shoulderT + arm2.ht, shoulderN + arm2.hn, -0.02),
  }
  if (Object.values(points).some((p) => !p)) return // part of the runner is behind the camera

  const p = points
  const limb = Math.max(1.6, (view.focal * 0.013 * size) / p.hip[2]) // thinner when further away
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(241,207,122,.7)'
  ctx.shadowBlur = 10
  stroke(ctx, [p.hip, p.knee2, p.foot2], GOLD_DARK, limb)
  stroke(ctx, [p.neck, p.elbow2, p.hand2], GOLD_DARK, limb * 0.8)
  stroke(ctx, [p.hip, p.neck], GOLD, limb * 1.7)
  ctx.fillStyle = GOLD
  ctx.beginPath()
  ctx.arc(p.head[0], p.head[1], Math.max(2.2, (view.focal * 0.016 * size) / p.head[2]), 0, TAU)
  ctx.fill()
  stroke(ctx, [p.hip, p.knee1, p.foot1], GOLD, limb)
  stroke(ctx, [p.neck, p.elbow1, p.hand1], GOLD, limb * 0.8)
  ctx.restore()
}

// The runner's size: 1.3 seen from afar, shrinking to 0.95 as the camera zooms in (zoom 0 to 1).
function runnerSize(zoom) {
  return SIZE + (ZOOM_SIZE - SIZE) * zoom
}

// Draws a line through a list of screen points (a limb with a joint in the middle).
function stroke(ctx, points, color, width) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (const p of points.slice(1)) ctx.lineTo(p[0], p[1])
  ctx.stroke()
}
