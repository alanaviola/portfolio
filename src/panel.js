// The zoom panel: clicking Projects, CV or Contact flies the camera in and swaps the menu
// for a panel. Projects shows the three project lanes and a detail card; CV and Contact
// show only their own card. "← back to the track" or Escape flies back out.
// track is what startTrack() returned: { zoomIn(lane), zoomOut() }.

const CONTACT_LANE = 4 // lane 05: Contact has its own lane, after the projects (0–2) and CV (3)

// Connects the menu, the panel and the keyboard to the track.
export function setupPanel(track) {
  const hero = document.querySelector('.hero')
  const menu = document.querySelector('.menu')
  const panel = document.querySelector('.panel')
  const back = panel.querySelector('.back')
  const laneList = panel.querySelector('.lanes')
  const laneButtons = [...panel.querySelectorAll('.lane')]
  const cards = [...panel.querySelectorAll('.card')]
  let opener = null // the menu button that opened the panel, to give focus back to it

  // Shows one card (a lane number as text, or "contact") and hides the others.
  // Also marks the matching lane button as selected (gold).
  function showCard(key) {
    for (const card of cards) card.hidden = card.dataset.card !== key
    for (const button of laneButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.lane === key))
    }
  }

  // Opens the panel for a lane ("0" to "3") or for "contact" (lane 4), flies the camera in,
  // and moves keyboard focus into the panel. The lane list only shows for the three
  // projects (focus goes to the selected one); for CV and Contact it is hidden and focus
  // goes to the back button.
  function openPanel(key) {
    showCard(key)
    const selected = laneButtons.find((button) => button.dataset.lane === key)
    laneList.hidden = !selected
    menu.hidden = true
    panel.hidden = false
    hero.classList.add('zoomed')
    track.zoomIn(key === 'contact' ? CONTACT_LANE : Number(key))
    ;(selected || back).focus()
  }

  // Closes the panel, flies the camera back out, and gives focus back to the menu.
  function closePanel() {
    panel.hidden = true
    menu.hidden = false
    hero.classList.remove('zoomed')
    track.zoomOut()
    ;(opener || menu.querySelector('button')).focus()
  }

  // Menu buttons: each one says in its data-open attribute what it opens.
  menu.addEventListener('click', (event) => {
    const button = event.target.closest('[data-open]')
    if (!button) return
    opener = button
    openPanel(button.dataset.open)
  })

  // Lane buttons: select the lane, show its card, and move the runner to it.
  for (const button of laneButtons) {
    button.addEventListener('click', () => {
      showCard(button.dataset.lane)
      track.zoomIn(Number(button.dataset.lane))
    })
  }

  back.addEventListener('click', closePanel)

  // Escape closes the panel, but only while it is open.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) closePanel()
  })
}
