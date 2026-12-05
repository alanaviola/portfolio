// Glitter behind the track: little four-point sparkles that slowly glow up, shimmer, fade
// out, and then reappear somewhere else. Each one has its own distance: far ones are tiny,
// faint and slow, close ones are bigger and brighter, which gives the sky some depth. They are drawn first on the same canvas, so the band
// and the runner always cover them.

// How many sparkles: change this number to get more or fewer. Each one is dark most of the
// time, so only about a third of them shine at any moment.
export const STAR_COUNT = 20

const PEAK_OPACITY = 0.9 // the brightest the rays of the closest sparkles ever get
const FAR_OPACITY = 0.3 // the brightest the farthest sparkles ever get
const GLOW_OPACITY = 0.3 // the brightest the soft round glow behind a sparkle gets
const RAY_WIDTH = 1.5 // how wide a ray is at the centre, in pixels
const STILL_OPACITY = 0.3 // with "reduce motion" on, sparkles stand still this bright
const TILT = (4 * Math.PI) / 180 // a sparkle slowly turns at most this much (4 degrees) while visible
const TAU = Math.PI * 2

// The life cycle of one sparkle, in seconds: dark, glow up, hold (with one soft shimmer),
// fade out. Each is a random time between the two numbers. Far sparkles take up to
// 40% longer for everything, so the distance feels calmer.
const DARK = [5, 14] // stays dark
const GLOW = [1, 2] // glows up
const HOLD = [1, 2] // stays lit
const FADE = [3, 5] // fades out

const between = ([low, high]) => low + Math.random() * (high - low)

// Makes the sparkles once. Each has its own distance, as "near": 0 is far away, 1 is close.
// Squaring a random number makes most of them far and only a few close. Its place on the
// screen is chosen later, when it first lights up. They start at random moments in their
// life cycle, so they don't all appear together.
export function createStars(count = STAR_COUNT) {
  return Array.from({ length: count }, () => {
    const star = { near: Math.random() ** 2, x: 0, y: 0, placed: false }
    newCycle(star, 0)
    star.born = -Math.random() * star.total // already part-way through its first cycle
    return star
  })
}

// Starts a new life cycle for a sparkle at this moment, with fresh random timings.
// It will be given a new place on the screen when it lights up.
function newCycle(star, seconds) {
  const slow = 1.4 - 0.4 * star.near // far sparkles take longer
  star.born = seconds
  star.dark = between(DARK) * slow
  star.glow = between(GLOW) * slow
  star.hold = between(HOLD) * slow
  star.fade = between(FADE) * slow
  star.total = star.dark + star.glow + star.hold + star.fade
  star.turn = Math.random() < 0.5 ? -1 : 1 // which way it turns while visible
  star.placed = false
}

// How bright a sparkle is, from 0 (dark) to 1 (full), "age" seconds into its life cycle,
// and how far through its visible part it is (0 to 1, used for the slight turn).
function brightness(star, age) {
  let t = age - star.dark
  const shown = star.glow + star.hold + star.fade
  if (t < 0) return { b: 0, progress: 0 }
  const progress = t / shown
  if (t < star.glow) return { b: 1 - (1 - t / star.glow) ** 2, progress } // glow up, easing out
  t -= star.glow
  if (t < star.hold) {
    // One soft shimmer in the middle of the hold: a gentle dip to three quarters brightness.
    const dip = Math.max(0, 1 - Math.abs(t - star.hold / 2) / 0.3)
    return { b: 1 - 0.25 * dip, progress }
  }
  t -= star.hold
  return { b: Math.max(0, 1 - (t / star.fade) ** 2), progress } // fade out, easing in
}

// How long a sparkle's horizontal and vertical rays are at full brightness:
// 4 pixels far away, up to 22 pixels close by.
function peakRay(star) {
  return 4 + star.near * 18
}

// True if a sparkle at x, y (with rays of length ray) would touch one of the text boxes.
function overText(x, y, ray, boxes) {
  return boxes.some((box) => x > box.left - ray && x < box.right + ray && y > box.top - ray && y < box.bottom + ray)
}

// Gives a sparkle a new random place that keeps its rays clear of the menu and the name.
// It tries a few times; if every try lands on text, it stays dark until next time.
function place(star, width, height, boxes) {
  star.placed = false
  const ray = peakRay(star)
  for (let tries = 0; tries < 20; tries++) {
    const x = Math.random() * width
    const y = Math.random() * height
    if (!overText(x, y, ray, boxes)) {
      star.x = x
      star.y = y
      star.placed = true
      return
    }
  }
}

// One thin ray that tapers to sharp points at both ends: a long, narrow diamond,
// lying along the x direction (the canvas is turned to draw it in other directions).
function ray(ctx, length, width) {
  ctx.beginPath()
  ctx.moveTo(-length, 0)
  ctx.lineTo(0, -width / 2)
  ctx.lineTo(length, 0)
  ctx.lineTo(0, width / 2)
  ctx.closePath()
  ctx.fill()
}

// Draws one sparkle at brightness b (0 to 1), turned by angle.
function drawSparkle(ctx, star, b, angle, dim) {
  dim *= FAR_OPACITY / PEAK_OPACITY + (1 - FAR_OPACITY / PEAK_OPACITY) * star.near // far ones are fainter
  const length = peakRay(star) * (0.3 + 0.7 * b) // the rays grow with the brightness
  ctx.save()
  ctx.translate(star.x, star.y)

  // A soft round glow behind it, from faint white in the middle to nothing at the edge.
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, length)
  glow.addColorStop(0, `rgba(255, 255, 255, ${(GLOW_OPACITY * b * dim).toFixed(3)})`)
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(0, 0, length, 0, TAU)
  ctx.fill()

  // The four-point star: a horizontal and a vertical ray. The closest third also get
  // two shorter diagonal rays, 40% as long.
  ctx.fillStyle = `rgba(255, 255, 255, ${(PEAK_OPACITY * b * dim).toFixed(3)})`
  ctx.rotate(angle)
  ray(ctx, length, RAY_WIDTH)
  ctx.rotate(Math.PI / 2)
  ray(ctx, length, RAY_WIDTH)
  if (star.near > 2 / 3) {
    ctx.rotate(Math.PI / 4)
    ray(ctx, length * 0.4, RAY_WIDTH * 0.8)
    ctx.rotate(Math.PI / 2)
    ray(ctx, length * 0.4, RAY_WIDTH * 0.8)
  }

  // A pure white core dot: 0.6 pixels far away, up to 1.5 pixels close by.
  ctx.fillStyle = `rgba(255, 255, 255, ${(b * dim).toFixed(3)})`
  ctx.beginPath()
  ctx.arc(0, 0, 0.6 + 0.9 * star.near, 0, TAU)
  ctx.fill()
  ctx.restore()
}

// Draws all sparkles for this frame. seconds is the time since the page opened, dim is 1 in
// the overview and 0.5 when zoomed in, still is true with "reduce motion" on, and boxes are
// the menu and name boxes that sparkles must stay out of.
// "lighter" blending adds the light of each sparkle to what is behind it, so they shine;
// it is switched back to normal afterwards for the track.
export function drawStars(ctx, stars, width, height, seconds, dim, still, boxes) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const star of stars) {
    // With "reduce motion" on: every sparkle stands still, dim, in one place.
    if (still) {
      if (!star.placed || overText(star.x, star.y, peakRay(star), boxes)) place(star, width, height, boxes)
      if (star.placed) drawSparkle(ctx, star, STILL_OPACITY / PEAK_OPACITY, 0, dim)
      continue
    }

    let age = seconds - star.born
    if (age >= star.total) {
      newCycle(star, seconds)
      age = 0
    }
    const { b, progress } = brightness(star, age)
    if (b < 0.01) continue // dark right now: nothing to draw

    // It gets a new place when it lights up, and moves away if the text ever covers it.
    if (!star.placed || overText(star.x, star.y, peakRay(star), boxes)) place(star, width, height, boxes)
    if (!star.placed) continue
    drawSparkle(ctx, star, b, star.turn * TILT * progress, dim)
  }
  ctx.restore() // back to normal blending for the band and the runner
}
