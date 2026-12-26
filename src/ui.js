import { setAmbience, setNightWatch, playAction } from './sound.js'
import { positions } from './navigation.js'
const icon = {
  views: '<path d="M3 7h4l2-3h6l2 3h4v12H3Z"/><circle cx="12" cy="13" r="3.5"/>',
  arrow: '<path d="m5 14 7-7 7 7"/>',
  volume: '<path d="M11 4 5 9H2v6h3l6 5ZM15 8q4 4 0 8M18 4q8 8 0 16"/>',
  silent: '<path d="M11 4 5 9H2v6h3l6 5ZM16 9l6 6m0-6-6 6"/>',
  keys: '<rect x="1" y="5" width="22" height="14" rx="2"/><path d="M5 9h.4M9.5 9h.4m3.9 0h.4M18.5 9h.4M5 12.2h.4M9.5 12.2h.4m3.9 0h.4M18.5 12.2h.4M8 15.6h8"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  shrink: '<path d="M9 3v6H3m12-6v6h6m-6 12v-6h6M9 21v-6H3"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 5m0 3h.01"/>',
}
const glyph = (k) => '<svg aria-hidden="true" viewBox="0 0 24 24">' + icon[k] + '</svg>'
const el = (id) => document.getElementById(id)
export function controls(effects) {
  let audioChange = 0
  let navigation,
    sound = false,
    soundChosen = false,
    hidden = false,
    timeout,
    first = true
  const views = el('views'),
    help = el('help'),
    hint = el('hint'),
    dock = el('interface')
  el('viewpoints').innerHTML = glyph('views') + 'Views' + glyph('arrow')
  const setButton = (id, label, key) => {
    const btn = el(id)
    btn.innerHTML = glyph(key)
    btn.setAttribute('aria-label', label)
    btn.dataset.tip = label
  }
  setButton('controls', 'Controls', matchMedia('(pointer:coarse)').matches ? 'help' : 'keys')
  setButton('fullscreen', 'Enter fullscreen', 'expand')
  setButton('sound', 'Enable ambience', 'silent')
  el('lockHint').hidden = !el('view').requestPointerLock
  function mouseHint(locked) {
    el('lookHint').textContent = locked ? 'Move mouse to look' : 'Drag to look'
    el('lockAction').textContent = locked ? 'Unlock mouse' : 'Lock mouse'
    // Keep the launch hints in one place. Later toggles get a brief confirmation.
    if (hint.classList.contains('gone') && !el('experience').inert)
      notice(locked ? 'Mouse look · P to release' : 'Drag to look · P to lock')
  }
  function notice(label) {
    clearTimeout(timeout)
    el('notice').textContent = label
    timeout = setTimeout(() => (el('notice').textContent = ''), 1890)
  }
  function dismiss() {
    const wasOpen = !views.hidden || !help.hidden
    views.hidden = help.hidden = true
    el('viewpoints').setAttribute('aria-expanded', 'false')
    el('controls').setAttribute('aria-expanded', 'false')
    return wasOpen
  }
  function show(pane) {
    const wasOpen = !pane.hidden
    dismiss()
    if (wasOpen) return
    interaction()
    pane.hidden = false
    if (pane === views) playAction('select')
    el(pane === views ? 'viewpoints' : 'controls').setAttribute('aria-expanded', 'true')
    navigation.reset()
  }
  function interaction() {
    hint.classList.add('gone')
  }
  function toggleUI() {
    dismiss()
    hidden = !hidden
    dock.classList.toggle('off', hidden)
    if (hidden) el('view').focus({ preventScroll: true })
  }
  el('watchBattle').onclick = toggleUI
  function showControls() {
    if (hidden) toggleUI()
  }
  function escape() {
    dismiss()
    showControls()
  }
  for (const b of document.querySelectorAll('[data-action="dismiss"]')) {
    b.innerHTML = glyph('close')
    b.onclick = dismiss
  }
  const buttons = positions.map(({ name }, i) => {
    const b = document.createElement('button')
    b.innerHTML = '<span>' + name + '</span><kbd>' + (i + 1) + '</kbd>'
    b.onclick = () => {
      navigation.choose(i)
      dismiss()
      el('view').focus({ preventScroll: true })
    }
    el('locations').appendChild(b)
    return b
  })
  const lift = document.createElement('button')
  lift.innerHTML = '<span>Turbolift · Spacewalk</span><kbd>9</kbd>'
  lift.onclick = () => {
    navigation.lift()
    dismiss()
    el('view').focus({ preventScroll: true })
  }
  el('locations').appendChild(lift)
  function changed(index, title) {
    buttons.forEach((b, i) => b.setAttribute('aria-current', i === index ? 'true' : 'false'))
    if ((index >= 0 || title) && !first) notice(title || positions[index].name)
    first = false
  }
  function stick(x, y, show, sx, sy) {
    const handle = el('stick')
    handle.hidden = !show
    if (show) {
      handle.style.left = sx + 'px'
      handle.style.top = sy + 'px'
      handle.firstElementChild.style.transform = 'translate(' + x * 38 + 'px,' + y * 38 + 'px)'
    }
  }
  const seat = el('seat')
  const touchIcon = seat.querySelector('svg path')
  const chairIcon = touchIcon.getAttribute('d')
  let lastStation, lastState
  function seatPrompt(station, occupied) {
    if (station === lastStation && lastState === occupied) return
    lastStation = station
    lastState = occupied
    seat.hidden = !station
    if (!station) return
    seat.classList.toggle('occupied', occupied)
    if (occupied) {
      clearTimeout(timeout)
      el('notice').textContent = ''
    }
    el('station').textContent = station.name
    const door = station.type === 'door'
    touchIcon.setAttribute('d', station.icon || (door ? 'M3 21V3H21V21M12 3V21M9 11V13M15 11V13' : chairIcon))
    el('verb').textContent = station.verb || (door ? 'Open bridge doors' : occupied ? 'Stand up' : 'Sit down')
  }
  seat.onclick = () => {
    if (document.pointerLockElement) return
    navigation.nearest()
    el('view').focus({ preventScroll: true })
  }
  const watches = [el('nightWatch'), el('pauseNightWatch')]
  let night = false
  try {
    night = localStorage.getItem('first-light.nightWatch') === 'true'
  } catch {
    // Storage may be unavailable in private browsing or the standalone file.
  }
  function showWatch() {
    setNightWatch(night)
    for (const button of watches) button.setAttribute('aria-pressed', String(night))
  }
  function changeWatch() {
    night = !night
    showWatch()
    if (!el('pauseMenu').open) notice(night ? 'Night watch' : 'Active bridge')
    try {
      localStorage.setItem('first-light.nightWatch', String(night))
    } catch {
      // The in-memory preference still lasts for this visit.
    }
  }
  for (const button of watches) button.onclick = changeWatch
  showWatch()
  const audioButton = el('sound')
  audioButton.onclick = async () => {
    const change = ++audioChange
    soundChosen = true
    const requested = !sound
    sound = requested
    let enabled
    try {
      enabled = await setAmbience(requested)
    } catch {
      enabled = false
    }
    if (change !== audioChange) return
    sound = enabled
    if (!sound && requested) notice('Audio is unavailable in this browser')
    audioButton.setAttribute('aria-pressed', String(sound))
    setButton('sound', sound ? 'Mute ambience' : 'Enable ambience', sound ? 'volume' : 'silent')
  }
  const fullscreen = el('fullscreen')
  if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) fullscreen.hidden = true
  const full = () => document.fullscreenElement || document.webkitFullscreenElement
  fullscreen.onclick = async () => {
    try {
      if (full()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
      else
        await (
          document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen
        ).call(document.documentElement)
    } catch {
      notice('Fullscreen is unavailable here')
    }
  }
  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(name, () =>
      setButton('fullscreen', full() ? 'Exit fullscreen' : 'Enter fullscreen', full() ? 'shrink' : 'expand'),
    )
  }
  el('controls').onclick = () => show(help)
  el('viewpoints').onclick = () => show(views)
  el('flares').onclick = () => {
    effects.group.visible = !effects.group.visible
    el('flares').setAttribute('aria-pressed', String(effects.group.visible))
  }
  el('hud').onclick = () => {
    effects.hud.visible = !effects.hud.visible
    el('hud').setAttribute('aria-pressed', String(effects.hud.visible))
    if (effects.hud.visible && !el('experience').inert) playAction('scan')
    navigation.projection()
  }
  function shortcut(code) {
    switch (code) {
      case 'KeyF':
        fullscreen.click()
        break
      case 'KeyN':
        changeWatch()
        break
      case 'KeyM':
        audioButton.click()
        break
      case 'KeyH':
        toggleUI()
        break
      case 'KeyG':
        el('hud').click()
        break
      case 'KeyL':
        el('flares').click()
        break
      case 'Slash':
        if (hidden) toggleUI()
        show(help)
        break
      case 'KeyV':
        if (navigation.away) return true
        if (hidden) toggleUI()
        show(views)
        break
      default:
        return false
    }
    return true
  }
  return {
    interaction,
    mouseHint,
    bind(nav) {
      navigation = nav
    },
    seatPrompt,
    resetSession() {
      escape()
      clearTimeout(timeout)
      el('notice').textContent = ''
      hint.classList.remove('gone')
      el('credits').open = false
      if (!effects.group.visible) el('flares').click()
      if (!effects.hud.visible) el('hud').click()
      audioChange++
      setAmbience(false)
      // Retain an explicit mute across trips and a return to the title screen.
      soundChosen = soundChosen && !sound
      sound = false
      audioButton.setAttribute('aria-pressed', 'false')
      setButton('sound', 'Enable ambience', 'silent')
    },
    enableEntryAudio() {
      const explicitMute = soundChosen && !sound
      if (!soundChosen) audioButton.click()
      return !explicitMute
    },
    stick,
    showControls,
    notice,
    escape,
    dismiss,
    changed,
    shortcut,
  }
}
