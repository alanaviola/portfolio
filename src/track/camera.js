import { sub, dot, cross, normalize, pt, nrm } from './mobius.js'

export const DISTANCE = 4.7 // how far the overview camera is from the centre of the band
export const ELEVATION = 0.47 // how high the overview camera looks down from, as an angle

const CHASE_BEHIND = 0.5 // chase camera: how far behind the runner (radians around the loop)
const CHASE_HEIGHT = 0.3 // chase camera: how high above the track surface
const LOOK_AHEAD = 0.38 // chase camera: how far ahead of the runner it looks
const LOOK_HEIGHT = 0.06 // chase camera: looks at a point just above the track
const FOLLOW = 0.5 // chase camera: how much it moves sideways with the runner (1 = fully)
const ZOOM_FOCAL = 0.85 // zoomed-in focal length, as a share of the shorter screen side

// A "shot" describes a camera in three parts: where it stands (position), the point it
// looks at (target) and roughly which way is up for it. Two shots can be blended smoothly.

// The overview shot: on a circle around the band (azimuth = where on the circle,
// elevation = how high), looking at the centre, with the sky (z) as up.
export function orbitShot(azimuth, elevation) {
  return {
    position: [
      DISTANCE * Math.cos(azimuth) * Math.cos(elevation),
      DISTANCE * Math.sin(azimuth) * Math.cos(elevation),
      DISTANCE * Math.sin(elevation),
    ],
    target: [0, 0, 0],
    up: [0, 0, 1],
  }
}

// The chase shot: a little behind the runner (u is how far it has run, runnerV is its place
// across the track), lifted off the surface along the surface normal, looking ahead along
// the lane. Its "up" is the surface normal, so the camera rolls with the twist of the band.
// The camera stands only halfway over to the runner's lane (FOLLOW) but looks along the
// runner's own lane. So when the runner changes lane you see it cross the lane lines,
// instead of the whole track sliding under it, and it never leaves the picture.
export function chaseShot(u, runnerV, phase) {
  const v = runnerV * FOLLOW
  const behind = pt(u - CHASE_BEHIND, v, phase)
  const behindUp = nrm(u - CHASE_BEHIND, v, phase)
  const ahead = pt(u + LOOK_AHEAD, runnerV, phase)
  const runnerUp = nrm(u, runnerV, phase)
  return {
    position: behind.map((x, k) => x + behindUp[k] * CHASE_HEIGHT),
    target: ahead.map((x, k) => x + runnerUp[k] * LOOK_HEIGHT),
    up: behindUp,
  }
}

// Mixes two vectors: t = 0 gives a, t = 1 gives b, 0.5 the point halfway between.
function mix(a, b, t) {
  return a.map((x, k) => x + (b[k] - x) * t)
}

// Blends two shots: position, target and up are each mixed by m (0 = shot a, 1 = shot b).
// This is how the camera flies from the overview to the chase position.
export function blendShots(a, b, m) {
  return {
    position: mix(a.position, b.position, m),
    target: mix(a.target, b.target, m),
    up: normalize(mix(a.up, b.up, m)),
  }
}

// Turns a shot into the camera's own three directions: forward (toward the target),
// right and up, all at right angles to each other. project() needs these.
export function aim(shot) {
  const forward = normalize(sub(shot.target, shot.position))
  const right = normalize(cross(forward, shot.up))
  const up = cross(right, forward)
  return { position: shot.position, forward, right, up }
}

// The overview camera, ready to use (layout.js uses it to measure the band).
export function orbitCamera(azimuth, elevation) {
  return aim(orbitShot(azimuth, elevation))
}

// Smooth start and smooth stop: turns a straight 0-to-1 into an S-curve, so the
// flight speeds up gently and slows down gently instead of starting and stopping abruptly.
export function ease(x) {
  return x * x * (3 - 2 * x)
}

// Blends the picture's centre and focal length from the overview (where layout.js put
// the band) to the zoomed-in view, which uses most of the screen and is centred in the
// free space next to the panel (zoomSpot). m is the same blend value.
export function blendView(overview, zoomSpot, width, height, m) {
  const zoomFocal = Math.min(width, height) * ZOOM_FOCAL
  return {
    cx: overview.cx + (zoomSpot.cx - overview.cx) * m,
    cy: overview.cy + (zoomSpot.cy - overview.cy) * m,
    focal: overview.focal + (zoomFocal - overview.focal) * m,
    zoom: m,
  }
}

// Perspective projection: turns a 3D point into a pixel position on the screen.
// It measures the point in the camera's own axes, then divides by the depth, so far-away
// points end up closer to the centre (that is what makes things look smaller in the distance).
// Returns [x, y, depth], or null for points behind (or right in front of) the camera.
export function project(point, camera, view) {
  const d = sub(point, camera.position)
  const depth = dot(d, camera.forward)
  if (depth < 0.04) return null
  return [
    view.cx + (dot(d, camera.right) / depth) * view.focal,
    view.cy - (dot(d, camera.up) / depth) * view.focal,
    depth,
  ]
}
