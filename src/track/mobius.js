// The Möbius running track: its size, its formula, and small vector helpers.
// A point in 3D is an array of three numbers: [x, y, z].

export const TAU = Math.PI * 2 // one full turn, in radians
export const STRETCH_X = 1.35 // makes the loop oval, like a running track
export const HALF_WIDTH = 0.44 // half the width of the track
export const LANES = 5 // 01 Road to a Triathlon, 02 Triathlon App, 03 Flight Weather App, 04 CV, 05 Contact
export const SEGMENTS = 140 // how many tiles we cut the loop into, going around

// Subtracts vector b from vector a: the arrow that points from b to a.
export function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

// Dot product: how much two directions point the same way (used for light and for the camera).
export function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

// Cross product: a new direction at right angles to both a and b.
export function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

// Shrinks or stretches a vector to length 1, so only its direction is left.
export function normalize(a) {
  const length = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

// The band formula: turns "how far around" (u, 0 to 2π) and "how far across" (v, -0.44 to 0.44)
// into a 3D point. The track twists half a turn on the way round (u / 2), which makes it a
// Möbius band; phase slides that twist slowly along the loop so the band seems to move.
export function pt(u, v, phase) {
  const h = u / 2 + phase
  const c = 1 + v * Math.cos(h)
  return [STRETCH_X * c * Math.cos(u), c * Math.sin(u), v * Math.sin(h)]
}

// The surface normal: the direction the track surface faces at one point. We take two tiny
// steps along the track and two across it, and the cross product of those gives the
// direction at right angles to the surface. Used for shading.
export function nrm(u, v, phase) {
  const e = 0.001
  const along = sub(pt(u + e, v, phase), pt(u - e, v, phase))
  const across = sub(pt(u, v + e, phase), pt(u, v - e, phase))
  return normalize(cross(along, across))
}

// The direction along the track at one point: "forward" for the runner. We take a tiny
// step forward and a tiny step back and look at the arrow between them.
export function tan(u, v, phase) {
  const e = 0.001
  return normalize(sub(pt(u + e, v, phase), pt(u - e, v, phase)))
}
