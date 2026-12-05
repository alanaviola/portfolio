import './style.css'
import { startTrack } from './track/start.js'
import { setupPanel } from './panel.js'
import { loadData } from './triathlon/data.js'

const track = startTrack(document.querySelector('#track'), [
  document.querySelector('.menu'),
  document.querySelector('.panel'),
  document.querySelector('.name'),
])

setupPanel(track)

// The numbers in the lane 01 card (runs and kilometres) come from the same data files as
// the Road to a Triathlon page, so the two pages always agree.
const { stats } = loadData()
for (const el of document.querySelectorAll('[data-stat]')) el.textContent = stats[el.dataset.stat]
