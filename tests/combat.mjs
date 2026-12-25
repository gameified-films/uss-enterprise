import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { systems } from '../src/course.js'
import { mkdirSync } from 'node:fs'

const server = await createServer({
  server: { host: '127.0.0.1', port: 5259, hmr: false },
  logLevel: 'error',
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: [
    '--disable-dev-shm-usage',
    ...(process.env.BRIDGE_MESA === '1'
      ? [
          '--enable-webgl',
          '--enable-gpu',
          '--ignore-gpu-blocklist',
          '--use-gl=angle',
          '--use-angle=gl-egl',
          '--disable-software-rasterizer',
        ]
      : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']),
  ],
})
const destination = systems.findIndex((s) => s.hostile)
assert(destination > 0)
const errors = []
const out = process.env.OUT
if (out) mkdirSync(out, { recursive: true })
try {
  await server.listen()
  for (const touch of [false, true]) {
    const page = await browser.newPage({
      viewport: touch ? { width: 390, height: 844 } : { width: 1170, height: 688 },
      isMobile: touch,
      hasTouch: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    })
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 1000))
    })
    page.setDefaultTimeout(30000)
    await page.goto(server.resolvedUrls.local[0] + '?test')
    await page.waitForSelector('body[data-ready]', { timeout: 150000 })
    const key = (k) => page.keyboard.press(k)
    const click = (selector) => (touch ? page.tap(selector) : page.click(selector))
    const order = (k) => '[data-order="' + k + '"]'
    const ui = (k) => page.isVisible(k)
    const state = () =>
      page.evaluate(() => {
        const { warp } = tour,
          s = warp.battle.state
        return {
          ...s,
          ship: s ? undefined : warp.ship,
          system: warp.frame.system,
          piloting: warp.active,
          travel: warp.running,
          playing: warp.battle.active,
          tactical: warp.battle.tactical,
        }
      })
    const step = (dt) =>
      page.evaluate((dt) => {
        tour.warp.advance(dt)
        tour.nav.tick(0.016)
      }, dt)
    const draw = async (name, fast = false) => {
      const frame = await page.evaluate((fast) => {
        const { warp, renderer, camera, render, room } = tour
        const eye = camera.position.clone(),
          look = camera.quaternion.clone(),
          proj = camera.projectionMatrix.clone()
        const gl = renderer.getContext()
        const s = warp.encounter
        const ship = warp.ship
        const passes = []
        const renderScene = renderer.render
        const background = tour.scene.background
        renderer.render = function (scene, camera) {
          if (!this.getRenderTarget()) {
            const hand = scene.getObjectByName('Emergency handhold')
            passes.push({ scene, camera, clear: this.autoClear, hand })
          }
          return renderScene.call(this, scene, camera)
        }
        try {
          render(20 + (s?.time || 0), fast)
        } finally {
          renderer.render = renderScene
        }
        if (s?.failure?.opened) {
          const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
          const beyond = s.failure.outside && (calm || s.time > s.failure.outside)
          const throughGlass = beyond && !calm && s.time - s.failure.outside < 0.4 - 1e-6
          const inside = throughGlass && passes.shift()
          const [hull, cabin] = passes
          const deck = hull?.scene.getObjectByName('Deck one')
          if (!deck || !hull.clear || hull.scene === tour.scene || background !== tour.scene.background)
            throw Error('Missing shared hull or stale cabin background')
          if (beyond ? cabin : !cabin || cabin.camera !== hull.camera || cabin.clear)
            throw Error('Camera or depth changed at the window')
          if (throughGlass && (inside?.scene !== tour.scene || inside.camera !== hull.camera))
            throw Error('Unexpected view through the breach')
          const age = s.time - s.failure.opened
          if (age > 1 && age < 1.7 && warp.active && !cabin?.hand?.children[0]?.geometry.attributes.tailor)
            throw Error('Missing articulated glove at the captain’s chair')
        }
        const pixels = new Uint8Array(4 * 24 * 24)
        gl.readPixels(
          (gl.drawingBufferWidth >> 1) - 12,
          (gl.drawingBufferHeight >> 1) - 12,
          24,
          24,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        )
        if (
          !eye.equals(camera.position) ||
          !look.equals(camera.quaternion) ||
          !proj.equals(camera.projectionMatrix)
        )
          throw Error('Camera leaked')
        if (renderer.getRenderTarget() || !renderer.autoClear || camera.layers.mask !== 1)
          throw Error('Render state leaked')
        for (const name of ['Bridge discharge', 'Bridge wreckage']) {
          const mesh = tour.scene.getObjectByName(name)
          if (!ship?.faults.length || (s?.failure?.outside && name === 'Bridge discharge')) {
            if (mesh?.visible) throw Error('Bridge damage persisted after reset')
          } else {
            if (!mesh?.visible || !mesh.layers.isEnabled(1) || mesh.layers.isEnabled(2))
              throw Error('Incorrect damage layer for ' + name)
            const a = mesh.instanceMatrix ?? mesh.geometry.attributes.startSize
            const count = mesh.isInstancedMesh ? mesh.count : mesh.geometry.instanceCount
            if (!count || count > a.count || !a.array.subarray(0, count * a.itemSize).every(Number.isFinite))
              throw Error('Invalid instancing data for ' + name)
          }
        }
        const u = room.room.getObjectByName('Forward observation glass').material.uniforms
        const f = s?.failure
        const shards = tour.scene.getObjectByName('Window splinters')
        const fire = tour.scene.getObjectByName('Console fire')
        const since = f?.opened ? s.time - f.opened : -1
        const injury = tour.scene.getObjectByName('Peripheral injury')
        if (since > 0.38 && since < 3.5) {
          if (!injury?.visible || injury.material.depthTest || injury.material.depthWrite)
            throw Error('Missing injury at screen edge')
          const { side, strength } = injury.material.uniforms
          if (side.value !== Math.sign(f.point.x) || !(strength.value > 0 && strength.value < 1.2))
            throw Error('Incorrect injury direction or opacity')
          if (matchMedia('(prefers-reduced-motion: reduce)').matches && strength.value > 0.55)
            throw Error('Reduced motion injury too strong')
        }
        if ((since < 0.16 || since > 4.75) && injury?.visible) throw Error('Stale injury')
        if (since > 0.35 && since < 0.73) {
          if (!fire?.visible || !fire.geometry.instanceCount) throw Error('Missing interior blast')
          const centers = fire.geometry.attributes.centerSize
          if (Math.abs(centers.getX(0) - f.console.x) > 0.55 || centers.getZ(0) < f.console.z)
            throw Error('Blast missed flight console')
          let left = 0,
            right = 0,
            top = 0
          for (let i = 0; i < fire.geometry.instanceCount; i++) {
            const x = centers.getX(i),
              radius = centers.getW(i)
            left = Math.min(left, x - radius)
            right = Math.max(right, x + radius)
            top = Math.max(top, centers.getY(i) + radius)
          }
          if (left > -0.65 || right < 0.65 || top < 2.4) throw Error('Blast did not reach across helm')
        }
        if ((since < 0.14 || since > 1.6) && fire?.visible) throw Error('Stale console fire')
        if (since > 0.05 && since < 0.14) {
          const pulse = tour.scene.getObjectByName('Bridge discharge').geometry
          const a = pulse.attributes.startSize,
            b = pulse.attributes.endStyle
          if (
            b.getW(0) !== 6 ||
            Math.abs(a.getZ(0) - f.point.z) > 0.02 ||
            b.getZ(0) <= a.getZ(0) + 1 ||
            b.getZ(0) >= f.console.z
          )
            throw Error('The shot did not cross the glass')
        }
        if (tour.scene.getObjectByName('Emergency handhold')) throw Error('Glove persisted after rendering')
        if (f?.opened && !f.outside && s.time - f.opened > 0.25 && s.time - f.opened < 2.3) {
          const flow = tour.scene.getObjectByName('Bridge discharge').geometry
          const styles = flow.attributes.endStyle
          let gusts = 0
          for (let i = 0; i < flow.instanceCount; i++) if (styles.getW(i) === 5) gusts++
          if (gusts < 30) throw Error('Missing suction trails')
        }
        if (f?.opened && s.time - f.opened > 0.13) {
          if (!shards?.visible || shards.count < 90) throw Error('Missing window splinters')
          if (since > 0.38 && since < 0.7) {
            const matrix = shards.instanceMatrix.array
            let edges = 0
            for (let i = 0; i < shards.count; i++) {
              const x = matrix[i * 16 + 12],
                z = matrix[i * 16 + 14]
              if (Math.abs(x) > 2.15 && Math.abs(z - f.point.z) < 0.58) edges |= x > 0 ? 1 : 2
            }
            if (edges !== 3) throw Error('Fracture did not extend across both halves of the glass')
          }
        } else if (!f?.opened && shards?.visible) throw Error('Window splinters survived rematch')
        const tear = u.rupture.value
        if (f?.outside && Math.abs(s.time - f.outside - 0.8) < 0.02) {
          for (const pieces of [shards, tour.scene.getObjectByName('Bridge wreckage')]) {
            const buffer = pieces.instanceMatrix
            if (!pieces.visible || pieces.count >= buffer.count) throw Error('Invalid exterior debris budget')
            let near = 0,
              clear = 0
            for (let i = 0; i < pieces.count; i++) {
              const x = buffer.array[16 * i + 12],
                y = buffer.array[16 * i + 13],
                z = buffer.array[16 * i + 14]
              if (Math.abs(x) < 3 && y > 0 && y < 3.4 && Math.abs(z - f.point.z) < 1.6) near++
              if (z < f.point.z - 4) clear++
            }
            if (!near || !clear) throw Error('No trail from the windshield for ' + pieces.name)
          }
        }
        if (f?.fractured) {
          if (
            tear.x !== f.point.x ||
            tear.y !== f.point.y ||
            tear.z !== s.time - f.fractured ||
            tear.w !== (f.opened ? s.time - f.opened : 0)
          )
            throw Error('Rupture moved off impact point')
        } else if (tear.z || tear.w) throw Error('Glass not restored')
        if (u.wounds.value !== (ship?.scars.length ?? 0)) throw Error('Missing scar')
        if (ship) {
          for (let i = 0; i < ship.scars.length; i++) {
            const p = ship.scars[i],
              r = u.scars.value[i]
            if (r.x !== p.x || r.y !== p.z || Math.abs(r.w - (ship.time - p.born)) > 1e-6)
              throw Error('Breach moved or reheated')
          }
        }
        if (s) {
          if (s.time !== u.battleTime.value || !u.skirmish.value || !u.combatDepth.value?.isDepthTexture)
            throw Error('Missing exterior pass')
          if (!u.spill.value.toArray().every(Number.isFinite)) throw Error('Invalid light level')
          if (s.guard && u.spill.value.z < 0.02) throw Error('Shield light missing')
        } else if (u.battleTime.value >= 0 || u.raider.value.w || u.defense.value || u.indicators.value)
          throw Error('Combat state persisted')
        return { gl: gl.getError(), content: pixels.some((byte, i) => i % 4 !== 3 && byte > 0) }
      }, fast)
      assert.deepEqual(errors, [])
      assert.equal(frame.gl, 0)
      assert(frame.content)
      if (out)
        await page.screenshot({
          path: out + '/' + (touch ? 'touch-' : 'desktop-') + name + '.jpg',
          quality: 94,
        })
    }
    const seat = async () => {
      if (touch) {
        await click('#viewpoints')
        await click('#locations button:nth-child(2)')
        await click('#seat')
      } else {
        await key('2')
        await key('e')
      }
      await step(0.1)
      assert((await state()).piloting)
    }
    const plot = async () => {
      const btn = '[data-system="' + destination + '"]'
      await click(btn)
      assert.equal(await page.textContent('#courseStatus'), 'Combat zone')
      await click('#engage')
      assert(await ui('#briefing'))
    }
    const accessible = async (label) => {
      const failures = await page.evaluate(() => {
        const list = []
        for (const b of document.querySelectorAll(
          '#interface button:not([disabled]), #killed[open] button',
        )) {
          const r = b.getBoundingClientRect()
          if (!r.width || !r.height) continue
          const center = document.elementFromPoint(r.x + r.width * 0.5, r.y + r.height * 0.5)
          if (
            !b.contains(center) ||
            r.x < 0 ||
            r.right > innerWidth + 0.5 ||
            r.y < 0 ||
            r.bottom > innerHeight + 0.5 ||
            b.scrollWidth > b.clientWidth + 3
          )
            list.push(b.id || b.dataset.order || b.dataset.system)
        }
        return list
      })
      assert.deepEqual(failures, [], label + ' ' + JSON.stringify(failures))
    }
    const sizes = touch
      ? [
          [320, 568],
          [480, 320],
          [568, 320],
          [844, 390],
          [768, 1024],
          [390, 844],
        ]
      : [
          [1280, 720],
          [1061, 620],
          [940, 612],
          [720, 520],
          [1170, 688],
        ]
    async function layouts(where) {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height })
        // Inspection mode renders on demand. Let the resize handler update
        // the drawing buffer and projection before the next capture.
        await page.waitForFunction(() => tour.camera.aspect === innerWidth / innerHeight)
        await accessible(where + ' at ' + width)
      }
    }
    await seat()
    await layouts('course')
    await plot()
    await step(6)
    const autoPlan = () => (touch ? click('#autoPlan') : key('k'))
    await autoPlan()
    assert.equal(await page.getAttribute('#autoPlan', 'aria-pressed'), 'true')
    await click('#abort')
    assert(!(await ui('#briefing')))
    await step(40)
    assert(!(await state()).playing)
    assert.equal((await state()).system, 0)
    await plot()
    assert.equal(await page.getAttribute('#autoPlan', 'aria-pressed'), 'false')
    if (!touch) await key('e')
    await step(40)
    assert.equal((await state()).system, destination)
    assert((await state()).playing)
    assert(!(await ui('#course')))
    assert(await page.isDisabled('#replay'))
    if (!touch) {
      assert(!(await ui('#orders')))
      await key('t')
      await key('q')
      assert(!(await state()).guard)
      await seat()
    }
    assert((await state()).tactical)
    await layouts('combat')
    const grid = await page.locator('#maneuver').boundingBox()
    assert(grid.width >= 56 && grid.height >= 40)
    await step(2.6)
    await draw('lock')
    assert.equal(await page.locator('[data-order="orbit"]').count(), 0)
    if (!touch) await key('o')
    assert((await state()).tactical)
    await draw('glass', true)
    if (touch) {
      const devtools = await page.context().newCDPSession(page)
      const point = async (action, id) => {
        const b = await page.locator(order(action)).boundingBox()
        return { id, x: Math.round(b.x + b.width * 0.5), y: Math.round(b.y + b.height * 0.5) }
      }
      const touchPoints = [await point('right', 1), await point('fire', 2)]
      await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
      await step(1.38)
      await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(85)
      const s = await state()
      assert(s.x > 15 && s.hits >= 3, 'Touch should strafe and fire simultaneously')
      await step(1.26)
      assert.equal((await state()).hits, s.hits + s.pulses.length)
      assert((await state()).vx < 1)
      // Non-primary fingers do not reliably produce a compatibility click.
      // Hold fire while issuing each discrete command with another thumb.
      const trigger = await point('fire', 5)
      const chord = async (type, touchPoints) =>
        devtools.send('Input.dispatchTouchEvent', { type, touchPoints })
      await chord('touchStart', [trigger])
      for (const [action, id] of [
        ['boost', 6],
        ['torpedo', 7],
        ['escape', 8],
      ]) {
        const second = await point(action, id)
        await chord('touchStart', [trigger, second])
        await step(0.05)
        // Chromium expects the released point here, not the finger still down.
        await chord('touchEnd', [second])
      }
      const before = await state()
      await step(0.38)
      assert((await state()).hits > before.hits, 'First thumb should still be firing')
      await chord('touchEnd', [trigger])
      const orders = await state()
      assert(orders.guard > 0 && orders.torpedo > 0 && orders.escape > 0)
      await click(order('escape'))
      assert(!(await state()).escape, 'A single tap must cancel once')
      await step(0.32)
      await draw('boost')
      await click(order('scope'))
      assert(!(await state()).tactical)
      await draw('chair')
      await click(order('scope'))
      assert((await state()).tactical)
    } else {
      await page.keyboard.down('Space')
      await page.keyboard.down('d')
      await step(1.12)
      const s = await state()
      assert(s.hits >= 3 && s.x > 14 && s.piloting)
      assert(await page.evaluate(() => parseFloat(document.querySelector('#position').style.left) > 65))
      await key('Escape')
      await step(4)
      assert.deepEqual(await state(), s)
      await key('Escape')
      await step(0.5)
      await page.keyboard.up('Space')
      await page.keyboard.up('d')
      assert.equal((await state()).hits, s.hits + s.pulses.length)
      await key('i')
      assert(await ui('#orders'))
      await key('q')
      await step(1.84)
      await draw('barrier', true)
      assert(await ui('#fireLane'))
      assert((await state()).guard > 0)
      await key('b')
      assert(!(await state()).tactical)
      await draw('chair')
      await key('b')
      assert((await state()).tactical)
    }
    console.log(touch ? 'Touch' : 'Desktop', 'captain controls, crossfire, camera and layout passed')
    await step(29)
    const prior = await state()
    assert(prior.scars.length > 0)
    assert(prior.faults.length > 0)
    await draw('breached')
    if (!touch) {
      await key('Escape')
      await step(2)
      assert.deepEqual(await state(), prior)
      await key('Escape')
    }
    await click('#seat')
    assert(!(await state()).piloting)
    assert(!(await ui('#orders')))
    for (const k of ['Space', 'q', 't', 'x', 'j']) await key(k)
    await step(0.07)
    const away = await state()
    assert.equal(away.hits, prior.hits)
    assert(!away.escape && !away.guard && !away.torpedo)
    await key('8')
    await step(0.1)
    await draw('deck')
    await seat()
    for (let i = 0; i < 80 && !(await state()).end; i++) await step(0.5)
    const disabled = await state()
    assert.equal(disabled.phase, 'defeat')
    assert.equal(disabled.failure.stage, 'disabled')
    assert(!(await ui('#orders')) && !(await ui('#outcome')))
    await step(4.5)
    assert.equal((await state()).failure.stage, 'fractured')
    await draw('fracture')
    const cracked = await state()
    await step(cracked.end + 7.35 - cracked.time)
    const early = await state()
    assert(early.time - early.failure.opened > 0.05 && early.time - early.failure.opened < 0.12)
    await draw('penetration')
    await step(0.35)
    const leak = await state()
    assert.equal(leak.failure.stage, 'venting')
    assert.match(await page.textContent('#tacticalStatus'), /Venting.*kPa/)
    assert(!(await ui('#outcome')))
    await draw('vent')
    assert(!(await ui(order('scope'))))
    await step(0.35)
    assert((await state()).failure.pressure < leak.failure.pressure)
    await draw('air', true)
    await layouts('decompression')
    if (!touch) {
      const paused = await state()
      await key('Escape')
      await step(3)
      assert.deepEqual(await state(), paused)
      await key('Escape')
    }
    await step(leak.failure.opened + 1.2 - (await state()).time)
    await draw('grip')
    await step(leak.failure.opened + 1.62 - (await state()).time)
    await draw('slip')
    // Inspect the last tick in the room and the first tick in vacuum.
    // Both must render the real shell with the same camera.
    const venting = await state()
    await step(venting.failure.opened + 2.7 - venting.time - 1 / 60)
    assert(!(await state()).failure.outside)
    await draw('sill')
    await step(1 / 60)
    await draw('crossing')
    const outside = await state()
    assert.equal(outside.failure.stage, 'tumbling')
    assert.equal(outside.failure.pressure, 0)
    assert(!(await ui('#killed')) && !(await ui('#telemetry')))
    await draw('tumble')
    await click('#pauseGame')
    await step(10)
    assert.deepEqual(await state(), outside)
    await click('#resumeGame')
    for (const k of ['1', 'e', 'b', 'j', 'i']) await key(k)
    assert.deepEqual(await state(), outside)
    await step(1 / 60)
    await draw('look-back')
    await step(outside.failure.outside + 0.5 - (await state()).time)
    await draw('turn')
    await step(outside.failure.outside + 0.8 - (await state()).time)
    await draw('trail')
    await step(outside.failure.outside + 1 - (await state()).time)
    await draw('blowout')
    const blowout = await state()
    await click('#pauseGame')
    await step(2)
    assert.deepEqual(await state(), blowout)
    await click('#resumeGame')
    await step(outside.failure.outside + 3 - (await state()).time)
    assert.equal((await state()).failure.nacelle.severed, 0)
    await draw('nacelle')
    await step(outside.failure.outside + 7.25 - (await state()).time)
    const drifting = await state()
    assert(drifting.failure.nacelle.severed > drifting.failure.nacelle.hit)
    await draw('breakaway')
    await click('#pauseGame')
    await step(3)
    assert.deepEqual(await state(), drifting)
    await click('#resumeGame')
    await step(outside.failure.outside + 8.47 - (await state()).time)
    assert(!(await ui('#killed')))
    await step(0.05)
    const lost = await state()
    assert.equal(lost.failure.stage, 'lost')
    assert.deepEqual(lost.scars.slice(0, outside.scars.length), outside.scars)
    assert.equal(lost.scars.length, outside.scars.length + 13)
    assert(await ui('#killed'))
    assert.equal(await page.textContent('#lossTitle'), 'Killed in action')
    assert((await ui('#restartBattle')) && (await ui('#lossMenu')))
    assert(!(await ui('#outcome')))
    await layouts('outcome')
    await draw('defeat')
    await key('Escape')
    await step(4)
    assert.deepEqual(await state(), lost)
    assert(await ui('#killed'))
    await click('#restartBattle')
    assert(!(await ui('#killed')))
    assert(await ui('#orders'))
    assert.equal((await state()).hull, 100)
    assert.equal((await state()).failure, null)
    assert.equal((await state()).scars.length, 0)
    assert.equal((await state()).faults.length, 0)
    await draw('retry', true)
    assert.equal((await state()).time, 0)
    await step(2)
    await page.keyboard.down('Space')
    await page.keyboard.down('w')
    let steering = ''
    for (let i = 0; i < 850; i++) {
      const s = await state()
      if (s.end) break
      if (s.lock && !s.torpedo && !s.enemyShield) await key('t')
      // Absorb the first hull hit so there's physical damage to track on the return trip.
      const bolt = s.scars.length && s.incoming[0]
      if (bolt?.heavy && !s.recharge) await key('q')
      const direction = bolt && !s.guard ? (bolt.lock < 0 ? 'd' : 'a') : ''
      if (direction !== steering) {
        if (steering) await page.keyboard.up(steering)
        if (direction) await page.keyboard.down(direction)
        steering = direction
      }
      await step(0.1)
    }
    if (steering) await page.keyboard.up(steering)
    await page.keyboard.up('w')
    await page.keyboard.up('Space')
    assert.equal((await state()).phase, 'victory')
    await step(1.05)
    await draw('breakup')
    await step(2.7)
    assert(await ui('#outcome'))
    await draw('victory')
    const won = await state()
    console.log('Victory', { hull: won.hull, shield: won.shield, scars: won.scars.length })
    assert(won.hull > 0 && won.hull < 100 && won.scars.length && won.faults.length)
    assert(won.shield < 100)
    const damage = ({ hull, scars, faults }) => ({
      hull,
      scars: scars.map(({ x, y, z, scale }) => ({ x, y, z, scale })),
      faults: faults.map(({ side, site, seed }) => ({ side, site, seed })),
    })
    await click(order('course'))
    assert(!(await state()).playing)
    assert(await ui('#course'))
    assert(await ui('#shipStatus'))
    assert.equal(await page.textContent('#hullStatus'), won.hull + '%')
    assert.deepEqual(damage((await state()).ship), damage(won))
    await draw('navigate')
    await layouts('damaged course')
    await click('#pauseGame')
    const stopped = await state()
    await step(20)
    assert.deepEqual(await state(), stopped)
    await click('#resumeGame')
    await step(2)
    assert(Math.abs((await state()).ship.shield - won.shield - 10) < 1e-6)
    await click('[data-system="3"]')
    await click('#engage')
    await step(4)
    await click('#abort')
    await step(40)
    assert.equal((await state()).system, destination)
    assert.deepEqual(damage((await state()).ship), damage(won))
    await click('[data-system="0"]')
    await click('#engage')
    await step(15)
    await draw('warp-damage', true)
    await step(40)
    assert.equal((await state()).system, 0)
    assert.equal((await state()).ship.shield, 100)
    assert.deepEqual(damage((await state()).ship), damage(won))
    await draw('sol-damage')
    await plot()
    await step(40)
    assert.deepEqual(damage(await state()), damage(won))
    assert.equal((await state()).shield, 100)
    assert.equal((await state()).breaches, 0)
    await step(10.8)
    for (let i = 0; i < 35; i++) {
      if (await page.locator(order('torpedo')).evaluate((b) => b.classList.contains('counter'))) break
      await step(0.15)
    }
    assert(await page.locator(order('torpedo')).evaluate((b) => b.classList.contains('counter')))
    await click(order('torpedo'))
    const launch = (await state()).shots[0]
    await step(launch.duration - 0.04)
    assert.equal((await state()).interrupted, 0)
    await step(0.08)
    assert.equal((await state()).interrupted, 1)
    await draw('counter', true)
    // Escape with shields down. The next volley lands during the countdown.
    await step(9.5)
    assert.equal((await state()).shield, 0)
    await click(order('escape'))
    await step(0.21)
    await click(order('escape'))
    assert(!(await state()).escape)
    await click(order('escape'))
    await click('#seat')
    await step(4.97)
    assert(!(await state()).travel)
    await step(0.05)
    assert((await state()).travel)
    assert(!(await state()).piloting)
    assert(await page.evaluate(() => tour.warp.encounter.scars.length > 0))
    assert(await page.evaluate(() => tour.warp.encounter.faults.length > 0))
    await seat()
    assert(!(await ui('#abort')))
    await key('x')
    const escaped = (await state()).ship
    console.log('Retreat', { hull: escaped.hull, shield: escaped.shield, scars: escaped.scars.length })
    assert(escaped.hull < won.hull && escaped.hull > 0)
    assert(escaped.scars.length > won.scars.length)
    await step(3)
    assert((await state()).travel)
    await draw('withdraw', true)
    await step(40)
    assert(!(await page.evaluate(() => !!tour.warp.encounter)))
    assert.deepEqual(damage((await state()).ship), damage(escaped))
    assert.equal((await state()).ship.shield, 100)
    assert.equal(await page.textContent('#hullStatus'), escaped.hull + '%')
    assert.equal(await page.textContent('#shieldStatus'), '100%')
    await draw('returned')
    await click('[data-system="3"]')
    await click('#engage')
    await step(40)
    assert.equal((await state()).system, 3)
    assert.deepEqual(damage((await state()).ship), damage(escaped))
    await draw('vesper')
    await click('#seat')
    assert.equal((await state()).system, 3)
    assert(!(await state()).playing)
    assert(!(await page.isDisabled('#replay')))
    for (const [view, name] of [['8', 'vesper-bow'], ['6', 'vesper-engineering']]) {
      await key(view)
      await step(2)
      assert(!(await state()).piloting)
      assert.deepEqual(damage((await state()).ship), damage(escaped))
      await draw(name)
    }
    await seat()
    await plot()
    await step(40)
    assert.deepEqual(damage(await state()), damage(escaped))
    await draw('return-to-battle', true)
    await step(0.54)
    const pose = () => page.evaluate(() => [tour.camera.fov, ...tour.camera.position.toArray()])
    const midway = await pose()
    await click('#pauseGame')
    await step(2.8)
    assert.deepEqual(await pose(), midway)
    await click('#resumeGame')
    await step(1.68)
    if (touch) assert.deepEqual(await pose(), midway, 'Reduced motion skips arrival move')
    else assert((await pose())[3] < midway[3])
    // Even when down and up fall between frames, a tap gives one short
    // burst, then coasts to a stop. Check the keyboard and touch paths.
    if (touch) await click(order('ahead'))
    else await key('w')
    await step(0.76)
    const nudge = await state()
    assert(nudge.forward > 1 && nudge.forward < 3, 'Brief impulse should move the ship')
    await step(1.22)
    assert((await state()).speed < 0.3, 'A tap must not become stuck thrust')
    await click('#sound')
    await page.keyboard.down('Space')
    await page.keyboard.down('d')
    await step(0.56)
    const count = (await state()).hits
    assert(count > 0)
    await key('b')
    await step(0.64)
    assert((await state()).hits > count && (await state()).x > 14)
    await key('v')
    assert(!(await ui('#orders')))
    const released = await state()
    const last = released.hits + released.pulses.length
    await step(0.55)
    assert.equal((await state()).hits, last)
    await page.keyboard.up('Space')
    await page.keyboard.up('d')
    await key('v')
    await step(0.72)
    assert((await state()).vx < 1)
    assert.equal((await state()).hits, last)

    // Command stays with the seated captain. Assignments operate while
    // walking, survive a pause, and are reset when returning to the menu.
    const assign = () => (touch ? click(order('crew')) : key('k'))
    await assign()
    await step(0.4)
    const all = { helm: true, tactical: true, shields: true }
    assert.deepEqual((await state()).crew.assigned, all)
    assert(!(await ui(order('fire'))))
    assert(await ui(order('escape')))
    await layouts('crew')
    await draw('crew', true)
    await click('#watchBattle')
    assert(!(await ui('#orders')))
    await step(0.6)
    if (touch) await page.touchscreen.tap(180, 390)
    else await key('h')
    assert(await ui('#orders'))
    await click(order('helm'))
    await step(0.3)
    assert.deepEqual((await state()).crew.assigned, { ...all, helm: false })
    assert(await ui(order('fire')))
    await layouts('manual helm')
    await click(order('helm'))
    await key('a')
    await step(0.4)
    assert.equal((await state()).crew.reports.helm, 'Captain override')
    await click('#pauseGame')
    const paused = await state()
    await step(3)
    assert.deepEqual(await state(), paused)
    await click('#resumeGame')
    await step(2.7)
    assert.notEqual((await state()).crew.reports.helm, 'Captain override')
    await assign()
    assert(!(await ui('#stations')))
    assert(!(await state()).crew.assigned.tactical)
    await assign()
    await click('#seat')
    await key('k')
    await step(8)
    assert.deepEqual((await state()).crew.assigned, all)
    assert((await state()).hits > paused.hits)
    await seat()
    await click('#watchBattle')
    await step(108)
    // This route can cost the crew both the damaged ship and its first fresh replacement.
    for (let retry = 0; retry < 2 && (await state()).failure; retry++) {
      assert(await ui('#killed'))
      await click('#restartBattle')
      assert.deepEqual((await state()).crew.assigned, all)
      assert.equal((await state()).hull, 100)
      assert(!(await state()).scars.length && !(await state()).faults.length)
      await step(108)
    }
    assert(await ui('#outcome'))
    assert(!(await ui('#watchBattle')))
    const survivor = await state()
    await click(order('retry'))
    assert.deepEqual(damage(await state()), damage(survivor))
    assert.equal((await state()).shield, survivor.shield)
    assert.deepEqual((await state()).crew.assigned, all)
    await assign()
    await click('#seat')
    await step(90)
    assert(await ui('#killed'))
    assert(!(await state()).piloting)
    await click('#restartBattle')
    assert((await state()).piloting)
    assert(await ui('#orders'))
    await step(90)
    assert(await ui('#killed'))
    await click('#lossMenu')
    assert(await ui('#enterBridge'))
    assert(!(await page.evaluate(() => document.getElementById('view').inert)))
    assert(!(await state()).playing)
    assert(!(await state()).piloting)
    assert.equal((await state()).system, 0)
    assert.equal((await state()).ship, null)
    assert.deepEqual(errors, [])
    await page.close()
    console.log(
      touch ? 'Touch' : 'Desktop',
      'breach, walk, loss, retry, victory, persistent damage, travel, withdrawal, delegation, watch and reset passed',
    )
  }
} finally {
  await browser.close()
  await server.close()
}
