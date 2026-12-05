import './style.css'
import { startTrack } from './track/start.js'
import { setupPanel } from './panel.js'

const track = startTrack(document.querySelector('#track'), [
  document.querySelector('.menu'),
  document.querySelector('.panel'),
  document.querySelector('.name'),
])

setupPanel(track)
