import { TAU, HALF_WIDTH, LANES, SEGMENTS, pt, nrm, dot } from './mobius.js'
import { project } from './camera.js'

const TRACK_COLOR = [0x24, 0x47, 0xb8] // #2447b8 as red, green, blue
const LIGHT = [0.35, 0.3, 0.89] // the direction the light comes from
const LANE_WIDTH = (HALF_WIDTH * 2) / LANES
const GRAIN_SIZE = 160

// Draws the whole band. Three steps: project every tile corner to the screen,
// sort the tiles from far to near, then paint them in that order so near tiles
// cover far ones (the "painter's algorithm", since we have no 3D library to do it).
export function drawBand(ctx, camera, view, phase) {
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
      const normal = nrm(((i + 0.5) * TAU) / SEGMENTS, -HALF_WIDTH + (j + 0.5) * LANE_WIDTH, phase)
      tiles.push({
        corners: [a, b, c, d],
        depth: (a[2] + b[2] + c[2] + d[2]) / 4,
        shade: 0.4 + 0.6 * Math.abs(dot(normal, LIGHT)),
      })
    }
  }
  tiles.sort((x, y) => y.depth - x.depth)

  // 3. Paint far to near.
  for (const tile of tiles) drawTile(ctx, tile, view.focal)
}

// Paints one tile: blue, darker when it faces away from the light, with white lane
// lines along its two long edges. Lines get thinner further away.
function drawTile(ctx, tile, focal) {
  const [a, b, c, d] = tile.corners
  const color = `rgb(${TRACK_COLOR.map((x) => Math.round(x * tile.shade)).join(',')})`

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

  ctx.strokeStyle = 'rgba(255,255,255,0.85)'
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

// Lays the grain over the whole canvas, faintly (strength 0.1 = 10% visible).
// Shifting it by a random offset now and then makes it flicker like film.
export function drawGrain(ctx, grain, width, height, offsetX, offsetY, strength) {
  ctx.save()
  ctx.globalAlpha = strength
  ctx.translate(-offsetX, -offsetY)
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')
  ctx.fillRect(0, 0, width + GRAIN_SIZE, height + GRAIN_SIZE)
  ctx.restore()
}
