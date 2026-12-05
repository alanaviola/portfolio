import { makeGrain, drawGrain } from '../track/render.js'

const GRAIN_STRENGTH = 0.1 // the same strength as on the homepage

// The homepage's film grain on a canvas behind the page: the same random grey dots,
// faint, jumping to a new position every 3 frames (every 15 with "reduce motion" on).
export function startGrain(canvas) {
  const ctx = canvas.getContext('2d')
  const grain = makeGrain()
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0
  let offsetX = 0
  let offsetY = 0

  // Draws the grain once and asks the browser to call it again before the next screen refresh.
  function draw() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }
    frame++
    if (frame % (reduceMotion.matches ? 15 : 3) === 0 || frame === 1) {
      offsetX = Math.floor(Math.random() * 160)
      offsetY = Math.floor(Math.random() * 160)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      drawGrain(ctx, grain, width, height, offsetX, offsetY, GRAIN_STRENGTH)
    }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
}
