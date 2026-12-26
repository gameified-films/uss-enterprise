import './opening.css'
import { stopArrival, pauseSound, resumeSound } from './sound.js'
const get = (id) => document.getElementById(id)
const icon = (line) => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + line + '"/></svg>'

export function setupOpening(inspection) {
  const screen = get('opening'),
    bridge = get('experience')
  const film = get('film'),
    card = get('titleCard'),
    bar = get('transport')
  const play = get('playOpening'),
    pause = get('pauseFilm'),
    mute = get('muteFilm'),
    seek = get('seekFilm')
  const view = get('view'),
    ambience = get('sound')
  let hideTimer, fadeTimer, hintTimer, nav, ui, warp
  let active = !inspection,
    restoreSound = false,
    shown = false
  screen.hidden = inspection
  bridge.inert = active
  function hint() {
    if (shown || !ui || active || !document.body.dataset.ready) return
    shown = true
    hintTimer = setTimeout(ui.interaction, 8500)
  }
  function wake() {
    clearTimeout(hideTimer)
    screen.classList.remove('quiet')
    if (!film.paused) hideTimer = setTimeout(() => screen.classList.add('quiet'), 2050)
  }
  function update() {
    const stopped = film.paused
    pause.innerHTML = icon(stopped ? 'M6 4v16l14-8z' : 'M7 5v14M17 5v14')
    pause.setAttribute('aria-label', stopped ? 'Resume opening' : 'Pause opening')
    mute.innerHTML = icon(
      'M11 4 5 9H2v6h3l6 5Z' + (film.muted ? 'M16 9l6 6m0-6-6 6' : 'M15 8q4 4 0 8M18 4q8 8 0 16'),
    )
    mute.setAttribute('aria-label', film.muted ? 'Unmute opening' : 'Mute opening')
    wake()
  }
  function progress() {
    const t = film.currentTime
    seek.value = String(t)
    seek.style.setProperty('--playhead', (100 * t) / (film.duration || 42) + '%')
    get('elapsed').textContent = '0:' + String(Math.floor(t)).padStart(2, '0')
  }
  function enter(event) {
    if (!active) return
    active = false
    film.pause()
    clearTimeout(hideTimer)
    if (restoreSound) ambience.click()
    else if (!film.muted) ui?.enableEntryAudio()
    restoreSound = false
    screen.inert = true
    screen.classList.add('dissolve')
    fadeTimer = setTimeout(() => {
      screen.hidden = true
    }, 680)
    bridge.inert = false
    view.focus({ preventScroll: true })
    nav?.beginLook(event?.type === 'click' && event.pointerType !== 'touch')
    hint()
  }
  const menu = get('pauseMenu')
  const killed = get('killed')
  killed.oncancel = (event) => event.preventDefault()
  let restoreLock = false
  function pauseGame() {
    if (active || menu.open || killed.open) return
    warp?.beforePause()
    bridge.inert = true
    restoreLock = nav?.pause()
    ui?.dismiss()
    ui?.interaction()
    clearTimeout(hintTimer)
    pauseSound()
    get('pauseLocation').textContent = nav?.away ? 'SPACEWALK' : 'DECK 01'
    get('safeReturn').hidden = !nav?.away
    menu.showModal()
  }
  function resumeGame() {
    if (!menu.open) return
    menu.close()
    bridge.inert = false
    view.focus({ preventScroll: true })
    resumeSound()
    if (restoreLock) nav?.requestLook()
    restoreLock = false
  }
  get('pauseGame').onclick = pauseGame
  get('resumeGame').onclick = resumeGame
  get('safeReturn').onclick = () => {
    if (!menu.open || !nav?.away) return
    resumeGame()
    nav.returnToBridge()
  }
  menu.oncancel = (event) => {
    event.preventDefault()
    resumeGame()
  }
  function mainMenu() {
    if (active || (!menu.open && !killed.open)) return
    if (killed.open) killed.close()
    else menu.close()
    restoreLock = false
    active = true
    bridge.inert = true
    nav?.unlock()
    clearTimeout(hideTimer)
    clearTimeout(hintTimer)
    clearTimeout(fadeTimer)
    shown = restoreSound = false
    stopArrival()
    film.pause()
    if (film.readyState) film.currentTime = 0
    film.muted = false
    screen.inert = false
    screen.hidden = card.hidden = false
    screen.classList.remove('dissolve', 'quiet')
    bar.hidden = true
    ui?.resetSession()
    nav?.restart()
    get('enterBridge').focus({ preventScroll: true })
  }
  get('mainMenu').onclick = mainMenu
  get('lossMenu').onclick = mainMenu
  function unavailable() {
    if (!active) return
    card.hidden = false
    bar.hidden = true
    play.hidden = true
    get('mediaError').hidden = false
    get('enterBridge').focus({ preventScroll: true })
  }
  function resume() {
    film.play().catch((err) => {
      if (err.name !== 'AbortError') unavailable()
    })
  }
  function show() {
    if (warp?.running || warp?.battle.active || nav?.away) return
    stopArrival()
    clearTimeout(fadeTimer)
    if (!active) {
      nav?.unlock()
      nav?.reset()
      ui?.dismiss()
      clearTimeout(hintTimer)
      ui?.interaction()
      restoreSound = ambience.getAttribute('aria-pressed') === 'true'
      if (restoreSound) ambience.click()
    }
    active = true
    bridge.inert = true
    screen.inert = false
    screen.hidden = false
    screen.classList.remove('dissolve')
    card.hidden = true
    bar.hidden = false
    film.currentTime = 0
    film.tabIndex = -1
    film.focus({ preventScroll: true })
    progress()
    update()
    resume()
  }
  function toggle() {
    if (film.paused) resume()
    else film.pause()
  }
  function jump(t) {
    film.currentTime = Math.max(0, Math.min(film.duration || 42, t))
    progress()
    wake()
  }
  play.onclick = get('replay').onclick = show
  get('enterBridge').onclick = get('skipFilm').onclick = enter
  pause.onclick = toggle
  mute.onclick = () => {
    film.muted = !film.muted
  }
  seek.oninput = () => jump(Number(seek.value))
  film.onended = enter
  film.ontimeupdate = progress
  film.onplay = film.onpause = film.onvolumechange = update
  screen.onpointermove = screen.onfocusin = screen.onpointerdown = wake
  film.onclick = (event) => {
    if (event.pointerType !== 'touch') toggle()
    else wake()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (warp?.running || warp?.battle.active || nav?.away)) pauseGame()
    if (document.hidden && active && !film.paused) film.pause()
  })
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.metaKey || event.altKey || event.ctrlKey) return
      if (!active && event.code === 'Escape') {
        event.stopImmediatePropagation()
        event.preventDefault()
        if (!event.repeat) {
          if (menu.open) resumeGame()
          else pauseGame()
        }
        return
      }
      if (menu.open) {
        if (event.code === 'KeyN' && !event.repeat) get('pauseNightWatch').click()
        event.stopImmediatePropagation()
        return
      }
      if (!active && warp?.battle.state?.failure?.opened) {
        event.stopImmediatePropagation()
        if (killed.open && event.code === 'KeyJ' && !event.repeat) get('restartBattle').click()
        return
      }
      if (!active) {
        if (event.code === 'KeyI' && !event.repeat) {
          event.stopImmediatePropagation()
          show()
        }
        return
      }
      // Capture bridge shortcuts while the movie owns the keyboard. Let
      // links, buttons and range inputs handle their own activation keys.
      event.stopImmediatePropagation()
      const key = event.code
      if (key === 'Tab') {
        wake()
        return
      }
      if (event.target.closest?.('a[href],button,input') && ['Space', 'Enter', 'NumpadEnter'].includes(key))
        return
      if (key === 'Escape') {
        if (!card.hidden || event.repeat) return
        enter()
      } else if (!card.hidden) {
        if (!event.repeat && ['Space', 'Enter', 'NumpadEnter'].includes(key) && !play.hidden) show()
      } else if (key === 'ArrowLeft' || key === 'ArrowRight')
        jump(film.currentTime + (key === 'ArrowRight' ? 3 : -3))
      else if (!event.repeat && key === 'Space') toggle()
      else if (!event.repeat && key === 'KeyM') mute.click()
      else if (!event.repeat && key === 'KeyF') get('fullscreen').click()
      event.preventDefault()
    },
    true,
  )
  if (!inspection) film.src = './opening.mp4'
  return {
    get active() {
      return active || menu.open
    },
    bind(n, u, w) {
      warp = w
      nav = n
      ui = u
      if (!active && !inspection) nav.beginLook(false)
    },
    ready: hint,
  }
}
