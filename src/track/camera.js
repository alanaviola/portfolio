import { sub, dot, cross, normalize } from './mobius.js'

export const DISTANCE = 4.7 // how far the camera is from the centre of the band
export const ELEVATION = 0.47 // how high the camera looks down from, as an angle

// Places the camera on a circle around the band (azimuth = where on the circle,
// elevation = how high) and works out three directions for it: forward (where it looks,
// always at the centre), right and up. Together these are the camera's own "axes".
export function orbitCamera(azimuth, elevation) {
  const position = [
    DISTANCE * Math.cos(azimuth) * Math.cos(elevation),
    DISTANCE * Math.sin(azimuth) * Math.cos(elevation),
    DISTANCE * Math.sin(elevation),
  ]
  const forward = normalize(sub([0, 0, 0], position))
  const right = normalize(cross(forward, [0, 0, 1]))
  const up = cross(right, forward)
  return { position, forward, right, up }
}

// Perspective projection: turns a 3D point into a pixel position on the screen.
// It measures the point in the camera's own axes, then divides by the depth, so far-away
// points end up closer to the centre (that is what makes things look smaller in the distance).
// Returns [x, y, depth], or null for points behind the camera.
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
