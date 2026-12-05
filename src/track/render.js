import { TAU, HALF_WIDTH, LANES, SEGMENTS, pt, nrm, dot } from './mobius.js'
import { project } from './camera.js'
import { runnerPlace, laneGlow, drawRunner } from './runner.js'

const TRACK_COLOR = [0x24, 0x47, 0xb8] // #2447b8 as red, green, blue
const GLOW_COLOR = [241, 207, 122] // #f1cf7a, the runner's gold
const LANE_GOLD = 0.6 // the selected lane is the same gold, at 60% brightness, so it stays soft
const LIGHT = [0.35, 0.3, 0.89] // the direction the light comes from
const LANE_WIDTH = (HALF_WIDTH * 2) / LANES
const GRAIN_SIZE = 160
// How visible the film grain is on every page (0.06 = 6%). Lower is smoother, higher is grainier.
export const GRAIN_STRENGTH = 0.06

// Draws the whole band with the runner on it. Three steps: project every tile corner to the
// screen, sort the tiles (and the runner) from far to near, then paint them in that order so
// near things cover far ones (the "painter's algorithm", since we have no 3D library to do it).
export function drawBand(ctx, camera, view, phase, runner) {
  // 1. Every corner of every tile: SEGMENTS + 1 rows around, LANES + 1 lines across.
  const corners = []
  for (let i = 0; i <= SEGMENTS; i++) {
    for (let j = 0; j <= LANES; j++) {
      corners.push(project(pt((i * TAU) / SEGMENTS, -HALF_WIDTH + j * LANE_WIDTH, phase), camera, view))
    }
  }

  // 2. One tile per lane per segment, with its depth and how brightly it is lit.
  const tiles = []
  for (let i = 0; i < SEGMENTS; i++) {
    for (let j = 0; j < LANES; j++) {
      const a = corners[i * (LANES + 1) + j]
      const b = corners[(i + 1) * (LANES + 1) + j]
      const c = corners[(i + 1) * (LANES + 1) + j + 1]
      const d = corners[i * (LANES + 1) + j + 1]
      if (!a || !b || !c || !d) continue
      const u = ((i + 0.5) * TAU) / SEGMENTS
      const normal = nrm(u, -HALF_WIDTH + (j + 0.5) * LANE_WIDTH, phase)
      tiles.push({
        corners: [a, b, c, d],
        depth: (a[2] + b[2] + c[2] + d[2]) / 4,
        shade: 0.4 + 0.6 * Math.abs(dot(normal, LIGHT)),
        ...laneGlow(runner, u, j, view.zoom), // trail and highlight
        fog: fog((a[2] + b[2] + c[2] + d[2]) / 4, view.zoom),
      })
    }
  }

  // The runner joins the list as one more item, at the depth of its feet on the track,
  // pulled very slightly toward the camera so the tile it stands on doesn't cover it.
  const place = runnerPlace(runner, phase)
  const feet = project(place.position, camera, view)
  if (feet) tiles.push({ runner: true, depth: feet[2] - 0.03 })

  tiles.sort((x, y) => y.depth - x.depth)

  // 3. Paint far to near.
  for (const tile of tiles) {
    if (tile.runner) drawRunner(ctx, place, runner, camera, view)
    else drawTile(ctx, tile, view.focal)
  }
}

// Fog for the zoomed-in view: how bright a tile at this depth still is (1 = fully, down to
// 0.16 = mostly faded into the black). Seen from afar (zoom 0) there is no fog at all.
function fog(depth, zoom) {
  const faded = Math.max(0.16, Math.min(1, 1.25 - depth * 0.42))
  return 1 - zoom + zoom * faded
}

// Paints one tile: blue, or soft gold on the selected lane while zoomed in, darker when it
// faces away from the light or is far away in the fog. Then mixed with bright gold where the
// runner's trail or glow is, and with white lane lines along its two long edges.
// Lines get thinner further away.
function drawTile(ctx, tile, focal) {
  const [a, b, c, d] = tile.corners
  const rgb = TRACK_COLOR.map((x, k) => {
    const base = x + (GLOW_COLOR[k] * LANE_GOLD - x) * tile.highlight
    const lit = base * tile.shade * tile.fog
    return Math.round(lit + (GLOW_COLOR[k] - lit) * tile.trail * tile.fog)
  })
  const color = `rgb(${rgb.join(',')})`

  ctx.beginPath()
  ctx.moveTo(a[0], a[1])
  ctx.lineTo(b[0], b[1])
  ctx.lineTo(c[0], c[1])
  ctx.lineTo(d[0], d[1])
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = color // same colour outline hides thin gaps between tiles
  ctx.lineWidth = 0.8
  ctx.stroke()

  ctx.strokeStyle = `rgba(255,255,255,${(0.85 * tile.fog).toFixed(2)})`
  ctx.lineWidth = Math.max(0.6, Math.min(3, (focal * 0.0045) / tile.depth))
  ctx.beginPath()
  ctx.moveTo(a[0], a[1])
  ctx.lineTo(b[0], b[1])
  ctx.moveTo(d[0], d[1])
  ctx.lineTo(c[0], c[1])
  ctx.stroke()
}

// Makes a small square of random grey dots once, to reuse as film grain.
export function makeGrain() {
  const grain = document.createElement('canvas')
  grain.width = GRAIN_SIZE
  grain.height = GRAIN_SIZE
  const g = grain.getContext('2d')
  const image = g.createImageData(GRAIN_SIZE, GRAIN_SIZE)
  for (let i = 0; i < image.data.length; i += 4) {
    const grey = Math.random() * 255
    image.data[i] = grey
    image.data[i + 1] = grey
    image.data[i + 2] = grey
    image.data[i + 3] = 255
  }
  g.putImageData(image, 0, 0)
  return grain
}

// Lays the grain over the whole canvas, faintly (strength 0.06 = 6% visible).
// Shifting it by a random offset now and then makes it flicker like film.
export function drawGrain(ctx, grain, width, height, offsetX, offsetY, strength) {
  ctx.save()
  ctx.globalAlpha = strength
  ctx.translate(-offsetX, -offsetY)
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')
  ctx.fillRect(0, 0, width + GRAIN_SIZE, height + GRAIN_SIZE)
  ctx.restore()
}
