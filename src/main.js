import './style.css'
import { startTrack } from './track/start.js'

startTrack(document.querySelector('#track'), [
  document.querySelector('.menu'),
  document.querySelector('.name'),
])
