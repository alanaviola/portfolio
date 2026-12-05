// Twinkling stars behind the track. They are drawn first on the same canvas,
// so the band and the runner always cover them.

export const STAR_COUNT = 40 // how many stars: change this number to get more or fewer

const COLOR = '245, 242, 234' // #f5f2ea as red, green, blue
const PEAK_OPACITY = 0.9 // the brightest a star dot ever gets
const GLINT_OPACITY = 0.5 // the brightest the cross-shaped glint ever gets
const GLINT_SIZE = 1.2 // only stars at least this big (in pixels) get a glint
const STILL_OPACITY = 0.3 // with "reduce motion" on, stars are still dots this bright
const TAU = Math.PI * 2

// Makes the stars once, each with its own place, size and rhythm.
// x and y are fractions of the screen (0 to 1), so the same stars fill any screen size,
// on phones and on desktops. speed says how fast it twinkles (one full rhythm every 12 to 24
// seconds) and start where in its rhythm it begins, so no two stars pulse together.
export function createStars(count = STAR_COUNT) {
  return Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    radius: 0.5 + Math.random() * 0.9, // 0.5 to 1.4 pixels
    speed: TAU / (12 + Math.random() * 12),
    start: Math.random() * TAU,
  }))
}

// How bright one star is at this moment, from 0 (dark) to 1 (at its peak).
// The positive half of a sine curve, raised to the 4th power: the star stays dark for most
// of its rhythm, then fades in, peaks and fades out again in a short moment.
function brightness(star, seconds) {
  return Math.max(0, Math.sin(star.start + seconds * star.speed)) ** 4
}

// Draws all stars for this frame. seconds is the time since the page opened, dim is 1 in
// the overview and 0.5 when zoomed in, and still is true with "reduce motion" on.
// A star grows a little at its peak; the biggest ones also get a thin cross-shaped glint
// while they are more than half bright.
export function drawStars(ctx, stars, width, height, seconds, dim, still) {
  ctx.save()
  for (const star of stars) {
    const x = star.x * width
    const y = star.y * height
    const b = still ? STILL_OPACITY / PEAK_OPACITY : brightness(star, seconds)
    if (b < 0.01) continue // too faint to see: skip it

    const radius = still ? star.radius : star.radius * (1 + 0.3 * b)
    ctx.fillStyle = `rgba(${COLOR}, ${(PEAK_OPACITY * b * dim).toFixed(3)})`
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, TAU)
    ctx.fill()

    if (!still && star.radius >= GLINT_SIZE && b > 0.5) {
      const arm = radius * 4
      ctx.strokeStyle = `rgba(${COLOR}, ${(GLINT_OPACITY * b * dim).toFixed(3)})`
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(x - arm, y)
      ctx.lineTo(x + arm, y)
      ctx.moveTo(x, y - arm)
      ctx.lineTo(x, y + arm)
      ctx.stroke()
    }
  }
  ctx.restore()
}
