import { threshold, span, walkRadius, bayRadius } from './layout.js'
import { ease } from './course.js'
import { playArrival, doorSound, prepareArrival, playAction } from './sound.js'
import * as T from 'three'
import { pi, deg } from './parts.js'
import { deckY, helmZ, commandZ } from './deck.js'
import { bays } from './bulkheads.js'
import { auxRadius, auxAngle, scienceX } from './partitions.js'

export const positions = [
  { name: 'Bridge overview', x: 0, y: 2.122, z: 4.55 * span, yaw: 0, pitch: -0.111, fov: 60 },
  {
    name: 'Captain’s chair',
    x: 0,
    y: 1.626,
    z: commandZ * span - 0.079,
    yaw: 0,
    pitch: -0.132,
    fov: 66,
    seated: true,
  },
  { name: 'Helm', x: 0, y: 1.811, z: helmZ * span + 1.377, yaw: 0, pitch: -0.24, fov: 73 },
  {
    name: 'Science',
    x: scienceX * span - 0.854,
    y: 2.006,
    z: 1.559 * span - 0.496,
    yaw: -2.059,
    pitch: -0.343,
    fov: 72,
  },
  {
    name: 'Communications',
    x: -4.049 * span,
    y: 1.944,
    z: -1.272 * span,
    yaw: 72.5 * deg,
    pitch: -0.15,
    fov: 78,
  },
  {
    name: 'Engineering',
    x: 2.638 * span,
    y: 1.944,
    z: 2.796 * span,
    yaw: -136.5 * deg,
    pitch: -0.15,
    fov: 74,
  },
  { name: 'Looking aft', x: 0, y: 1.674, z: -4.297 * span, yaw: pi, pitch: -0.046, fov: 61 },
  { name: 'Forward window', x: 0, y: 1.712, z: -2.67 * span, yaw: 0, pitch: -0.075, fov: 64 },
]

const clamp = T.MathUtils.clamp
export const avatarRadius = 0.155
// Horizontal collision shapes are defined in the same local axes as the stations.
export function obstacles(seats) {
  const list = []
  function rect(x, z, w, d, yaw = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    list.push({ x, z, w: w * 0.5, d: d * 0.5, c, s })
  }
  for (const seat of seats) {
    if (seat.type !== 'captain') list.push({ x: seat.x, z: seat.z, r: 0.193 })
  }
  rect(0, commandZ * span, 1.117, 0.909)
  rect(0, 2.129 * span, 1.448 * span, 0.135 * span)
  rect(-1.173 * span, 2.045 * span, 1.02 * span, 0.134 * span, -0.161)
  rect(1.173 * span, 2.045 * span, 1.02 * span, 0.134 * span, 0.161)
  rect(0, helmZ * span, 3.712, 0.812)
  rect(0, helmZ * span + 0.363, 0.518, 0.681)
  for (const side of [-1, 1]) {
    const a = auxAngle * side
    rect(Math.sin(a) * (auxRadius * span - 0.15), -Math.cos(a) * (auxRadius * span - 0.15), 2.91, 0.693, -a)
    rect(scienceX * side * span, 1.559 * span, 1.813, 0.889, -side * 2.048)
  }
  for (const [angle] of bays) {
    const a = angle * deg
    const radius = bayRadius * span
    rect((radius - 0.105) * Math.sin(a), -(radius - 0.105) * Math.cos(a), 4.58, 1.987, -a)
    rect((radius - 1.128) * Math.sin(a), -(radius - 1.128) * Math.cos(a), 0.64, 0.218, -a)
  }
  return list
}
export function constrain(pos, list) {
  for (let pass = 0; pass < 3; pass++) {
    pos.z = Math.max(-4.38 * span, pos.z)
    const r = Math.hypot(pos.x, pos.z)
    if (r > walkRadius) {
      pos.x *= walkRadius / r
      pos.z *= walkRadius / r
    }
    for (const item of list) {
      const x = pos.x - item.x,
        z = pos.z - item.z
      if (item.r) {
        const radius = item.r + avatarRadius
        const d = x * x + z * z
        if (d >= radius * radius) continue
        const f = radius / (Math.sqrt(d) || 0.001)
        pos.x = item.x + x * f
        pos.z = item.z + (d ? z * f : radius)
      } else {
        const { w, d, c, s } = item
        const localX = c * x - s * z,
          localZ = s * x + c * z
        const overX = w + avatarRadius - Math.abs(localX),
          overZ = d + avatarRadius - Math.abs(localZ)
        if (overX <= 0 || overZ <= 0) continue
        const u = overX < overZ ? (localX >= 0 ? overX : -overX) : 0
        const v = overX >= overZ ? (localZ >= 0 ? overZ : -overZ) : 0
        pos.x += u * c + v * s
        pos.z += v * c - u * s
      }
    }
  }
  return pos
}

export function navigation(camera, canvas, room, ui, warp, eva) {
  const pressed = new Set(),
    listeners = new Map()
  const velocity = new T.Vector2()
  const point = new T.Vector3(),
    touchMove = new T.Vector2()
  const bounds = obstacles(room.seats)
  const doorAction = { type: 'door', name: 'Deck 01' }
  let elapsed = 0,
    triggered = false,
    aperture = room.door ? room.door(0) : 1
  // Swept collision is stepped by at most 8.3 cm. Keep the player on the
  // side they approached until the center seal clears their shoulders.
  function walk(p, previousZ) {
    if (!room.door) return constrain(p, bounds)
    const dz = p.z - threshold
    if (dz > 0.55 || (dz > 0.44 && previousZ > threshold + 0.55 && Math.abs(p.x) > 0.69)) {
      p.z = Math.min(p.z, threshold + 3.14)
      p.x = clamp(p.x, -1.36, 1.36)
      if (Math.abs(p.x) > 0.69) p.z = Math.max(p.z, threshold + 0.56)
      return
    }
    if (dz < -0.75 * span || (previousZ < threshold - 0.69 * span && Math.abs(p.x) > 0.69))
      return constrain(p, bounds)
    if (Math.abs(p.x) > 0.69) {
      if (previousZ < threshold - 0.69 * span) return constrain(p, bounds)
      if (previousZ > threshold + 0.54) {
        p.z = threshold + 0.56
        return
      }
      p.x = clamp(p.x, -0.69, 0.69)
    }
    if (Math.abs(dz) < 0.256 && Math.abs(p.x) + avatarRadius > aperture * 0.927) {
      p.z = threshold + (previousZ > threshold ? 0.256 : -0.256)
    }
  }
  function canOpen() {
    return !eva?.active && room.door && !triggered && camera.position.z > threshold
  }
  function openDoor() {
    if (!canOpen()) return
    triggered = true
    elapsed = 0.639
    room.door(elapsed)
    if (waitingForGesture) requestLook()
    if (ui.enableEntryAudio()) {
      playArrival()
      doorSound()
    }
    hovered = null
    dirty = true
    prompt()
  }
  let yaw = 0,
    pitch = 0,
    scale = 60,
    defaultScale = 60,
    current = 0,
    walking = false,
    seated = null,
    phase = 0,
    height = 1.71
  let dirty = true,
    firstChoice = true,
    hovered = null,
    hoverTimeout,
    candidate = null
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let pushIn = 1
  function projection() {
    const a = (camera.aspect = innerWidth / innerHeight)
    camera.fov = clamp(scale + (a < 1.55 ? (1.55 - a) * 18 : 0), 28, 96)
    if (warp.battle.tactical && a < 1.12) {
      // Give the tracking view enough room for the full wing span in portrait.
      const fit = (Math.atan(0.519 / a) * 360) / pi
      camera.fov = clamp(Math.max(camera.fov, fit + scale - defaultScale), 28, 102)
    }
    if (pushIn < 1) {
      const from = positions[1].fov + Math.max(0, 1.55 - a) * 18
      camera.fov += (1 - pushIn) * (from - camera.fov)
    }
    camera.updateProjectionMatrix()
    dirty = true
  }
  function tracking() {
    if (!warp.battle.tactical || camera.aspect >= 1.12) return 0
    const bearing = warp.battle.state.framing.bearing
    return -bearing * (1 - ease(0.48, 1.12, camera.aspect)) * pushIn
  }
  let trackingYaw = 0
  function gaze() {
    pitch = clamp(pitch, -1.48, 1.48)
    hovered = null
    observed = false
    trackingYaw = tracking()
    camera.rotation.set(pitch, yaw + trackingYaw, 0, 'YXZ')
    camera.updateMatrixWorld()
    dirty = true
  }
  function reset() {
    hovered = null
    pressed.clear()
    eva?.release()
    warp.battle.release()
    velocity.set(0, 0)
    touchMove.set(0, 0)
    listeners.clear()
    ui.stick(0, 0, false)
    canvas.classList.remove('dragging')
  }
  // Views bring the player within reach. Only the explicit seat action
  // can transfer control to the captain, even when using the number keys.
  const approach = { x: 0, y: 2.032, z: 2.129 * span + 0.26, yaw: 0, pitch: -0.37, fov: 66 }
  function choose(i) {
    if (eva?.active) return
    if (i === 1 && seated === positions[1]) return
    moveTo(i, i === 1 ? approach : positions[i])
  }
  function moveTo(i, p) {
    if (!p) return
    pushIn = 1
    centering = null
    if (room.door && !triggered && !firstChoice) {
      triggered = true
      elapsed = 1.9
      aperture = room.door(elapsed)
    }
    if (!firstChoice) ui.interaction()
    firstChoice = false
    reset()
    current = i
    walking = false
    seated = p.seated ? p : null
    warp.command(seated === positions[1])
    if (warp.battle.tactical) p = tacticalPose()
    camera.position.set(p.x, p.y, p.z)
    yaw = p.yaw
    pitch = p.pitch
    scale = defaultScale = p.fov
    height = p.y
    projection()
    gaze()
    ui.changed(i)
    prompt()
  }
  // A forward optical feed keeps the chair in command. This view clears
  // the helm without moving the deck or changing its surface equation.
  function tacticalPose() {
    return { x: 0, y: 1.82, z: -2.47, yaw: 0, pitch: -0.063, fov: 43 }
  }
  function combatView(arrival = false) {
    if (seated !== positions[1]) return
    centering = null
    // Switching between the tactical feed and chair is optical. Keep
    // held impulse and phaser inputs until the user releases them.
    if (arrival || !warp.battle.active) reset()
    const p = warp.battle.tactical ? tacticalPose() : positions[1]
    pushIn = arrival && !reduced ? 0 : 1
    yaw = p.yaw
    pitch = p.pitch
    camera.position.set(p.x, p.y, p.z)
    height = p.y
    scale = defaultScale = p.fov
    if (pushIn < 1) updateFeed()
    else {
      projection()
      gaze()
    }
  }
  function updateFeed() {
    // Keep the forward seat and the tactical eye clear of both the
    // command controls and the helm. Finish the move before target lock.
    const from = positions[1],
      to = tacticalPose()
    const before = pushIn
    pushIn = ease(0, 1.42, warp.battle.state.time)
    if (before === 0) pitch = from.pitch
    pitch += (to.pitch - from.pitch) * (pushIn - before)
    camera.position.z = from.z + (to.z - from.z) * pushIn
    camera.position.y = height = from.y + (to.y - from.y) * pushIn + 0.18 * Math.sin(pushIn * pi)
    projection()
    gaze()
  }
  function leave() {
    if (!seated) return
    pushIn = 1
    centering = null
    if (seated === positions[1]) {
      camera.position.set(0, 1.915, commandZ * span - 0.761)
    } else {
      const a = seated.yaw
      camera.position.x += Math.sin(a) * 0.525
      camera.position.z += Math.cos(a) * 0.525
    }
    if (seated !== positions[1]) playAction('rise')
    seated = null
    warp.command(false)
    current = -1
    walking = true
    hovered = null
    constrain(camera.position, bounds)
    height = camera.position.y
    observed = false
    scale = defaultScale = 64
    projection()
    ui.changed(-1)
    prompt()
  }
  function sitOn(s) {
    centering = null
    if (s.type === 'captain') return moveTo(1, positions[1])
    warp.command(false)
    reset()
    const a = s.yaw
    seated = s
    playAction('sit')
    walking = false
    current = -1
    pitch = s.type === 'wall' ? -0.146 : -0.29
    yaw = a
    scale = defaultScale = 71
    camera.position.set(s.x, deckY(s.x, s.z) + 1.255, s.z)
    height = camera.position.y
    projection()
    gaze()
    ui.changed(-1)
    prompt()
  }
  // Pick a station by distance and facing so the label and action agree
  // even between two adjacent seats. Keep a small bias toward the last one.
  function nearby() {
    let best = Infinity,
      closest = null
    const forwardX = -Math.sin(yaw),
      forwardZ = -Math.cos(yaw)
    for (const seat of room.seats) {
      const dx = seat.x - camera.position.x,
        dz = seat.z - camera.position.z
      const d = Math.hypot(dx, dz)
      const facing = (forwardX * dx + forwardZ * dz) / (d || 1)
      const range = seat.type === 'captain' ? 2.05 : 1.55
      if (d > range || (d > 0.8 && facing < 0.08)) continue
      const cost = d + 0.69 * (1 - facing) - (candidate === seat ? 0.065 : 0)
      if (cost < best) {
        best = cost
        closest = seat
      }
    }
    return closest
  }
  function prompt() {
    if (eva?.active) return
    eva?.offer(!!room.door && !seated && camera.position.z > threshold + 0.55, canOpen())
    candidate = canOpen() ? doorAction : seated || hovered || nearby()
    ui.seatPrompt(candidate, !!seated)
  }
  function nearest() {
    ui.interaction()
    if (eva?.active) return eva.action()
    if (canOpen()) return openDoor()
    if (seated) return leave()
    prompt()
    if (candidate) sitOn(candidate)
    else ui.notice('Move closer to a chair')
  }
  // Keep interaction rays on the visible chairs even at full bank. The
  // navigation camera itself is always restored to the player's actual pose.
  const eye = camera.clone()
  const pickAxis = new T.Vector3()
  const pickFocus = new T.Vector2()
  const pointer = new T.Vector2()
  let observed = false,
    tension = 0
  function observe(view, stretch, fore, focus) {
    eye.matrixWorld.copy(view.matrixWorld)
    eye.projectionMatrixInverse.copy(view.projectionMatrixInverse)
    pickAxis.copy(fore)
    pickFocus.copy(focus)
    observed = true
    tension = Math.max(0, stretch)
  }
  function sightline(x, y) {
    pointer.set(x / innerWidth - 0.5, 0.5 - y / innerHeight)
    if (observed && tension > 0.004) {
      pointer.sub(pickFocus)
      const r = Math.min(0.5, pointer.lengthSq()) * 0.34 * tension
      const facing = pickAxis.z * pickAxis.z
      const side = pointer.x * pickAxis.x + pointer.y * pickAxis.y
      pointer.x -= r * (facing * pointer.x + side * pickAxis.x)
      pointer.y -= r * (facing * pointer.y + side * pickAxis.y)
      pointer.add(pickFocus)
    }
    ray.setFromCamera(pointer.multiplyScalar(2), observed ? eye : camera)
  }
  const ray = new T.Raycaster()
  const targets = room.seats.map((seat) => {
    const cmd = seat.type === 'captain'
    const r = cmd ? 0.535 : 0.325
    const mid = new T.Vector3(seat.x, deckY(seat.x, seat.z) + (cmd ? 0.814 : 0.625), seat.z)
    const box = new T.Box3().setFromCenterAndSize(mid, new T.Vector3(2 * r, cmd ? 1.146 : 0.68, r * 1.95))
    return { seat, box }
  })
  function hoveredSeat(x, y) {
    if (eva?.active) return
    if (room.door && camera.position.z > threshold - 0.12) return
    sightline(x, y)
    let closest,
      best = Infinity
    for (const { seat, box } of targets) {
      if (seat === seated || (seat.type === 'captain' && seated === positions[1])) continue
      if (ray.ray.intersectBox(box, point)) {
        const d = camera.position.distanceTo(point)
        if (d < best && d > 0.16) {
          closest = seat
          best = d
        }
      }
    }
    return closest
  }
  let centering = null
  function zoom(by) {
    centering = null
    const wasDefault = scale === defaultScale
    scale = clamp(scale + by, 28, 86)
    if (Math.abs(scale - defaultScale) < 0.001) scale = defaultScale
    projection()
    if (wasDefault && scale !== defaultScale) ui.notice('0 · Reset zoom')
    else if (!wasDefault && scale === defaultScale) ui.notice('Default zoom')
  }

  function turn(dx, dy, touch) {
    centering = null
    const k = ((touch ? 1.51 : 1.21) * camera.fov * deg) / innerHeight
    if (eva?.active) {
      eva.look(-dx * k, -dy * k)
      dirty = true
      return
    }
    yaw -= dx * k
    pitch -= dy * k
    gaze()
  }
  // The film can end without a live activation. In that case borrow the
  // first gameplay gesture, without swallowing its normal action.
  let firstLook = true,
    waitingForGesture = false,
    requestingLock = false
  const locked = () => document.pointerLockElement === canvas
  function fallback() {
    if (!requestingLock) return
    requestingLock = false
    ui.notice('Drag to look around')
  }
  function requestLook() {
    waitingForGesture = false
    if (requestingLock || locked()) return
    requestingLock = true
    if (!canvas.requestPointerLock) return fallback()
    try {
      // Older implementations only signal success or failure via events.
      canvas.requestPointerLock()?.catch(fallback)
    } catch {
      fallback()
    }
  }
  function beginLook(activated) {
    if (!firstLook) return
    firstLook = false
    if (!matchMedia('(pointer: fine)').matches) return
    if (activated) requestLook()
    else waitingForGesture = true
  }
  // Esc is sometimes consumed by the browser. Separate that release
  // from a deliberate toggle, opening a panel or losing focus.
  let heldLock = false,
    releasing = false
  function unlock() {
    if (!locked()) return
    releasing = true
    document.exitPointerLock()
  }
  function mouseLook() {
    ui.dismiss()
    if (locked()) unlock()
    else requestLook()
  }
  document.addEventListener('pointerlockerror', fallback)
  document.addEventListener('pointerlockchange', () => {
    requestingLock = false
    if (locked() && canvas.closest('[inert]')) {
      unlock()
      return
    }
    if (locked()) {
      heldLock = true
      releasing = false
      hovered = null
      listeners.clear()
      canvas.classList.remove('dragging')
      canvas.focus({ preventScroll: true })
      prompt()
    } else {
      reset()
      const escaped = heldLock && !releasing && !document.hidden && document.hasFocus()
      heldLock = releasing = false
      if (escaped && !canvas.closest('[inert]')) document.getElementById('pauseGame').click()
    }
    if (!warp.active) ui.mouseHint(locked())
  })
  document.addEventListener('mousemove', (e) => {
    if (locked() && !canvas.closest('[inert]')) turn(e.movementX, e.movementY, false)
  })
  canvas.addEventListener('dblclick', (e) => {
    if (warp.active || e.pointerType === 'touch' || document.pointerLockElement) return
    if (!hoveredSeat(e.clientX, e.clientY)) mouseLook()
  })
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    if (ui.dismiss()) return
    if (locked()) {
      if (event.button === 0 && canOpen()) nearest()
      return
    }
    ui.interaction()
    canvas.focus({ preventScroll: true })
    if (event.button !== 0 && event.button !== 2) return
    const touch = event.pointerType === 'touch',
      x = event.clientX,
      y = event.clientY
    const move = touch && x < innerWidth * 0.38 && y > innerHeight * 0.37
    listeners.set(event.pointerId, { x, y, sx: x, sy: y, touch, move, dist: 0 })
    canvas.setPointerCapture(event.pointerId)
    if (move) ui.stick(0, 0, true, x, y)
    else canvas.classList.add('dragging')
  })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('pointermove', (event) => {
    const drag = listeners.get(event.pointerId)
    if (document.pointerLockElement === canvas) return
    if (!drag) {
      if (event.pointerType === 'mouse') {
        const pick = hoveredSeat(event.clientX, event.clientY)
        // Allow time to move the mouse from a distant chair to its button.
        clearTimeout(hoverTimeout)
        if (pick) {
          hovered = pick
          prompt()
        } else if (hovered) {
          hoverTimeout = setTimeout(() => {
            hovered = null
            prompt()
          }, 600)
        }
      }
      return
    }
    const x = event.clientX,
      y = event.clientY,
      dx = x - drag.x,
      dy = y - drag.y
    drag.dist += Math.hypot(dx, dy)
    if (drag.move) {
      touchMove.set((x - drag.sx) / 46, (y - drag.sy) / 46).clampLength(0, 1)
      ui.stick(touchMove.x, touchMove.y, true, drag.sx, drag.sy)
    } else if (drag.dist > 3) turn(dx, dy, drag.touch)
    drag.x = x
    drag.y = y
  })
  canvas.addEventListener('pointerleave', (e) => {
    // Preserve the advertised target while crossing onto its action button.
    clearTimeout(hoverTimeout)
    if (e.relatedTarget?.closest?.('#seat')) return
    hovered = null
    prompt()
  })
  function release(e) {
    const drag = listeners.get(e.pointerId)
    if (!drag) return
    if (drag.move) {
      touchMove.set(0, 0)
      ui.stick(0, 0, false)
    }
    if (waitingForGesture && !warp.active && e.type === 'pointerup' && !drag.touch) requestLook()
    if (e.type === 'pointerup' && drag.dist < 5) {
      if (warp.battle.active || eva?.active) ui.showControls()
      if (canOpen()) {
        sightline(drag.x, drag.y)
        const t = (threshold - camera.position.z) / ray.ray.direction.z
        if (t > 0 && Math.abs(ray.ray.at(t, point).x) < 1.4 && point.y > 0.32 && point.y < 2.98) openDoor()
      } else if (drag.touch && !seated && !locked()) {
        // A tap can identify a distant station. Only the action button seats you.
        hovered = hoveredSeat(drag.x, drag.y)
        prompt()
      }
    }
    listeners.delete(e.pointerId)
    canvas.classList.remove('dragging')
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(name, release)
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey) return
      event.preventDefault()
      ui.interaction()
      zoom(clamp(event.deltaY * 0.026, -6, 6))
    },
    { passive: false },
  )
  const keys = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ShiftLeft',
    'ShiftRight',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'PageUp',
    'PageDown',
  ])
  function lift(home = false) {
    if (eva?.active || !room.door) return
    if (!home && (warp.running || warp.battle.active)) return ui.notice('Spacewalk requires stable orbit')
    reset()
    warp.command(false)
    ui.dismiss()
    ui.interaction()
    ui.showControls()
    centering = null
    pushIn = 1
    walking = true
    firstChoice = false
    triggered = home
    elapsed = home ? 0.64 : 0
    aperture = room.door(elapsed)
    seated = null
    current = -1
    faceLift()
    ui.changed(-1)
    prompt()
    if (home) doorSound()
  }
  function faceLift() {
    camera.position.set(0, 2.032, threshold + 2.04)
    yaw = 0
    pitch = -0.114
    scale = defaultScale = 62
    height = camera.position.y
    projection()
    gaze()
  }
  eva?.bind(() => {
    reset()
    ui.dismiss()
    ui.interaction()
    ui.showControls()
    scale = defaultScale = 68
    projection()
    canvas.focus({ preventScroll: true })
  })
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const k = e.code
    if (warp.shortcut(e)) {
      e.preventDefault()
      return
    }
    if (
      waitingForGesture &&
      !warp.active &&
      !e.repeat &&
      (keys.has(k) || k === 'KeyE' || (canOpen() && ['Enter', 'NumpadEnter'].includes(k))) &&
      !e.target.closest?.('button,summary,a,input,textarea')
    )
      requestLook()

    if (k === 'KeyP' && !e.repeat) {
      mouseLook()
      return
    }
    if (k === 'KeyV' || k === 'Slash' || k === 'Tab') unlock()
    if (e.target.closest?.('input,textarea')) return
    if (k === 'Digit9' && !e.repeat) {
      lift()
      return
    }
    if (eva?.shortcut(k, e.repeat)) {
      e.preventDefault()
      return
    }
    if (!e.repeat && /^Digit[1-8]$/.test(k)) {
      choose(Number(k.at(-1)) - 1)
      ui.dismiss()
      return
    }
    const enter = k === 'Enter' || k === 'NumpadEnter'
    if (enter && e.target.closest?.('button,summary,a')) return
    if (!e.repeat && (k === 'KeyE' || (enter && canOpen()))) {
      e.preventDefault()
      nearest()
      ui.dismiss()
      return
    }
    if (!e.repeat && k === 'KeyR') {
      choose(0)
      ui.dismiss()
      return
    }
    if (!e.repeat && ui.shortcut(k)) return
    if (k === 'Digit0' || k === 'Numpad0') {
      e.preventDefault()
      if (!e.repeat && scale !== defaultScale) zoom(defaultScale - scale)
      return
    }
    if (k === 'Equal' || k === 'Minus') {
      zoom(k === 'Equal' ? -3 : 3)
      e.preventDefault()
      return
    }
    if (!keys.has(k)) return
    e.preventDefault()
    ui.dismiss()
    ui.interaction()
    if (!e.repeat) {
      if (document.activeElement !== canvas) canvas.focus({ preventScroll: true })
      pressed.add(k)
    }
  })
  window.addEventListener('keyup', (e) => {
    pressed.delete(e.code)
    eva?.release(e.code)
  })
  window.addEventListener('blur', () => {
    unlock()
    reset()
  })
  document.addEventListener('visibilitychange', reset)
  const axis = (a, b) => Number(pressed.has(a)) - Number(pressed.has(b))
  const move = new T.Vector2()
  function tick(delta) {
    if (canvas.closest('[inert]')) return false
    const dt = Math.min(delta, 0.195)
    const turnX = axis('ArrowLeft', 'ArrowRight'),
      turnY = axis('PageUp', 'PageDown')
    const boost = pressed.has('ShiftLeft') || pressed.has('ShiftRight')
    move
      .set(
        axis('KeyD', 'KeyA') + touchMove.x,
        axis('KeyS', 'KeyW') + axis('ArrowDown', 'ArrowUp') + touchMove.y,
      )
      .clampLength(0, 1)
    if (eva?.active) {
      if (turnX || turnY) eva.look(turnX * dt * 1.55, turnY * dt * 1.15)
      const inLift = eva.inLift
      const changed = eva.tick(dt, move, boost) || dirty
      // Reset a sideways or zoomed departure under the return fade.
      if (!inLift && eva.active && eva.inLift) faceLift()
      dirty = false
      if (eva.closing) {
        elapsed = Math.max(0, elapsed - dt * 1.68)
        aperture = room.door(elapsed)
      }
      if (!eva.active) lift(true)
      return changed
    }
    eva?.refresh()
    if (pushIn < 1 && warp.battle.tactical) updateFeed()
    if (centering) {
      if (warp.running && warp.frame.phase !== 'Disengaging') {
        const weight = 1 - ease(0, centering.duration, warp.frame.t)
        yaw = centering.yaw * weight
        pitch = positions[1].pitch + centering.pitch * weight
        scale = positions[1].fov + centering.scale * weight
        projection()
        gaze()
        if (weight === 0) centering = null
      } else centering = null
    }
    if (triggered && aperture < 1) {
      elapsed = Math.min(1.9, elapsed + delta)
      aperture = room.door(elapsed)
      dirty = true
    }
    if (turnX || turnY) {
      centering = null
      yaw += turnX * dt * 1.55
      pitch += turnY * dt * 1.15
      gaze()
    }
    const inCombat = warp.active && warp.battle.active
    if (inCombat) warp.battle.stick(touchMove.x, touchMove.y)
    if (inCombat) move.set(0, 0)
    if (move.lengthSq() > 0.002) {
      leave()
      walking = true
      if (current !== -1) {
        current = -1
        ui.changed(-1)
      }
    }
    const speed = boost ? 3.3 : 1.831
    move.rotateAround({ x: 0, y: 0 }, -yaw).multiplyScalar(speed)
    velocity.lerp(move, 1 - Math.exp(-15.1 * dt))
    const active = velocity.lengthSq() > 0.00035
    if (active) {
      hovered = null
      const steps = Math.ceil(dt / 0.025)
      for (let i = 0; i < steps; i++) {
        const previousZ = camera.position.z
        camera.position.x += (velocity.x * dt) / steps
        camera.position.z += (velocity.y * dt) / steps
        walk(camera.position, previousZ)
      }
      phase += dt * velocity.length() * 5.4
      dirty = true
    }
    if (walking && !seated) {
      const p = camera.position
      const y = 1.712 + deckY(p.x, p.z)
      const amp = active && !reduced ? Math.min(1, velocity.length() * 0.62) * 0.011 : 0
      height += (y - height) * (1 - Math.exp(-14 * dt))
      const next = height + amp * Math.sin(phase)
      if (Math.abs(next - p.y) > 0.0001) {
        p.y = next
        dirty = true
      }
    }
    if (trackingYaw !== tracking()) gaze()
    if (dirty) prompt()
    const changed = dirty
    dirty = false
    return changed
  }
  function restart() {
    eva?.reset()
    pushIn = 1
    reset()
    warp.reset()
    firstLook = true
    waitingForGesture = requestingLock = false
    triggered = false
    elapsed = 0
    yaw = phase = 0
    seated = candidate = null
    if (!room.door) return choose(0)
    aperture = room.door(0)
    camera.position.set(0, 2.032, threshold + 2.04)
    pitch = -0.114
    scale = defaultScale = 62
    height = camera.position.y
    walking = true
    current = -1
    firstChoice = false
    projection()
    gaze()
    ui.changed(-1)
    prompt()
  }
  if (room.door) prepareArrival()
  restart()
  return {
    restart,
    lift,
    get away() {
      return !!eva?.active
    },
    returnToBridge() {
      eva?.state?.recover()
    },
    takeCommand() {
      moveTo(1, positions[1])
    },
    combatView,
    aimForward() {
      // Use the shortest arc. Looking or zooming again immediately takes control.
      if (!reduced) {
        centering = {
          duration: 1.45 + Math.abs(Math.sin(yaw * 0.5)) * 1.65,
          yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
          pitch: pitch - positions[1].pitch,
          scale: scale - positions[1].fov,
        }
        return
      }
      yaw = 0
      pitch = positions[1].pitch
      scale = positions[1].fov
      projection()
      gaze()
    },
    pause() {
      const restoreLock = heldLock || locked() || requestingLock
      unlock()
      reset()
      prompt()
      return restoreLock
    },
    requestLook,
    unlock,
    get aperture() {
      return aperture
    },
    tick,
    observe,
    beginLook,
    choose,
    projection,
    nearest,
    zoom,
    reset,
    get seated() {
      return seated
    },
  }
}
