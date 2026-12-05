import { orbitShot, chaseShot, blendShots, aim, blendView, ease, ELEVATION } from './camera.js'
import { fitView } from './layout.js'
import { drawBand, makeGrain, drawGrain, GRAIN_STRENGTH } from './render.js'
import { createRunner, moveRunner, setLane } from './runner.js'
import { createStars, drawStars } from './stars.js'

const SPIN = 0.2 // how fast the camera circles the band (radians per second)
const TWIST = 0.1 // how fast the twist travels along the band
const FLIGHT = 2.2 // how quickly the camera flies between overview and chase (about one second)
const REDUCED_SPEED = 0.2 // with "reduce motion" on, everything moves at 20% speed

// Starts the animation on the canvas. textElements are the menu, the panel and the name;
// only the visible ones count. In the overview the band is sized so it never touches them,
// and the zoomed-in picture is centred in the free space between them.
// Returns two controls for the panel: zoomIn(lane) and zoomOut().
export function startTrack(canvas, textElements) {
  const ctx = canvas.getContext('2d')
  const grain = makeGrain()
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const runner = createRunner()
  const stars = createStars()

  let azimuth = 0.6 // where the overview camera starts on its circle
  let phase = 0 // how far the twist has travelled
  let pointerX = 0 // pointer position, -1 (left/top) to 1 (right/bottom)
  let pointerY = 0
  let leanX = 0 // the lean follows the pointer slowly, so it feels gentle
  let leanY = 0
  let zoomTarget = 0 // 0 = overview wanted, 1 = chase camera wanted
  let flight = 0 // where the camera is between the two right now, 0 to 1
  let overview = null // where the band sits in the overview (kept while zoomed in)
  let zoomSpot = null // centre of the free space next to the panel (kept while zoomed out)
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

    // The flight: move "flight" toward the target. With reduce motion on, cut straight there.
    if (reduceMotion.matches) flight = zoomTarget
    else flight += (zoomTarget - flight) * Math.min(1, dt * FLIGHT)
    const m = ease(flight)

    // Move everything forward in time. The twist pauses while zoomed in.
    const speed = reduceMotion.matches ? REDUCED_SPEED : 1
    azimuth += dt * SPIN * speed
    phase += dt * TWIST * speed * (1 - m)
    moveRunner(runner, dt, speed)
    leanX += (pointerX - leanX) * Math.min(1, dt * 3)
    leanY += (pointerY - leanY) * Math.min(1, dt * 3)

    // Measure the free space around the visible text. With the menu showing, that gives the
    // overview; with the panel showing, it gives the zoomed-in centre. Each one is kept as it
    // was while the other is on screen, so the flight in both directions has both ends.
    const boxes = textBoxes(canvas, textElements)
    const free = fitView(width, height, boxes)
    if (zoomTarget === 0 || !overview) overview = free
    if (zoomTarget === 1 || !zoomSpot) zoomSpot = free

    // Glitter first, so the band and the runner always cover it. It fades to half
    // strength as the camera flies in, stands still with "reduce motion" on,
    // and never appears on top of the menu or the name (the same boxes as above).
    drawStars(ctx, stars, width, height, now / 1000, 1 - 0.5 * m, reduceMotion.matches, boxes)

    // Blend the two cameras and the two views by m, then draw.
    const far = orbitShot(azimuth + leanX * 0.25, Math.max(0.08, ELEVATION + leanY * 0.1))
    const near = chaseShot(runner.distance, runner.v, phase)
    const camera = aim(blendShots(far, near, m))
    const view = blendView(overview, zoomSpot, width, height, m)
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

  return {
    // Flies the camera in behind the runner and sends the runner to a lane (0 to 4).
    // The glide and the flight happen at the same time, so each menu item visibly
    // arrives on its own lane. With "reduce motion" on, the runner jumps there instead.
    zoomIn(lane) {
      setLane(runner, lane, reduceMotion.matches)
      zoomTarget = 1
    },
    // Flies the camera back out to the overview.
    zoomOut() {
      zoomTarget = 0
    },
  }
}

// Where the visible text elements are, measured from the canvas's top-left corner.
// Hidden ones (the panel in the overview, the menu while zoomed in) are left out.
function textBoxes(canvas, elements) {
  const origin = canvas.getBoundingClientRect()
  return elements.filter((element) => !element.hidden).map((element) => {
    const box = element.getBoundingClientRect()
    return {
      left: box.left - origin.left,
      right: box.right - origin.left,
      top: box.top - origin.top,
      bottom: box.bottom - origin.top,
    }
  })
}
