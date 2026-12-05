import { orbitCamera, ELEVATION } from './camera.js'
import { fitView } from './layout.js'
import { drawBand, makeGrain, drawGrain } from './render.js'
import { createRunner, moveRunner } from './runner.js'

const SPIN = 0.2 // how fast the camera circles the band (radians per second)
const TWIST = 0.1 // how fast the twist travels along the band
const GRAIN_STRENGTH = 0.1
const REDUCED_SPEED = 0.2 // with "reduce motion" on, everything moves at 20% speed

// Starts the animation on the canvas. textElements are the menu and the name:
// the band is sized so it never touches them.
export function startTrack(canvas, textElements) {
  const ctx = canvas.getContext('2d')
  const grain = makeGrain()
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const runner = createRunner()

  let azimuth = 0.6 // where the camera starts on its circle
  let phase = 0 // how far the twist has travelled
  let pointerX = 0 // pointer position, -1 (left/top) to 1 (right/bottom)
  let pointerY = 0
  let leanX = 0 // the lean follows the pointer slowly, so it feels gentle
  let leanY = 0
  let frameCount = 0
  let grainX = 0
  let grainY = 0
  let last = performance.now()

  // Remembers where the mouse pointer is, as a number from -1 to 1 in each direction.
  window.addEventListener('pointermove', (event) => {
    pointerX = (event.clientX / window.innerWidth - 0.5) * 2
    pointerY = (event.clientY / window.innerHeight - 0.5) * 2
  })

  // Draws one picture. The browser calls this again before every screen refresh
  // (about 60 times a second), which makes the animation.
  function frame(now) {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const dt = Math.min((now - last) / 1000, 0.05) // seconds since last frame, capped so a pause doesn't cause a jump
    last = now

    // Sharp on high-resolution screens: give the canvas more real pixels than CSS pixels.
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    // Move everything forward in time.
    const speed = reduceMotion.matches ? REDUCED_SPEED : 1
    azimuth += dt * SPIN * speed
    phase += dt * TWIST * speed
    moveRunner(runner, dt, speed)
    leanX += (pointerX - leanX) * Math.min(1, dt * 3)
    leanY += (pointerY - leanY) * Math.min(1, dt * 3)

    // Camera with the lean toward the pointer, then the band's place and size on screen.
    const camera = orbitCamera(azimuth + leanX * 0.25, Math.max(0.08, ELEVATION + leanY * 0.1))
    const view = fitView(width, height, textBoxes(canvas, textElements))
    if (view.focal > 20) drawBand(ctx, camera, view, phase, runner)

    // Film grain: new random offset every 3 frames (every 15 with reduce motion on).
    frameCount++
    if (frameCount % (reduceMotion.matches ? 15 : 3) === 0) {
      grainX = Math.floor(Math.random() * 160)
      grainY = Math.floor(Math.random() * 160)
    }
    drawGrain(ctx, grain, width, height, grainX, grainY, GRAIN_STRENGTH)

    requestAnimationFrame(frame)
  }

  requestAnimationFrame(frame)
}

// Where the menu and the name are, measured from the canvas's top-left corner.
function textBoxes(canvas, elements) {
  const origin = canvas.getBoundingClientRect()
  return elements.map((element) => {
    const box = element.getBoundingClientRect()
    return {
      left: box.left - origin.left,
      right: box.right - origin.left,
      top: box.top - origin.top,
      bottom: box.bottom - origin.top,
    }
  })
}
