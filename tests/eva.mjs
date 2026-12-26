import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  server: { host: '127.0.0.1', port: 5259, hmr: false },
  logLevel: 'error',
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
const errors = []

async function exercise(touch) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 912, height: 560 },
    isMobile: touch,
    hasTouch: touch,
    reducedMotion: touch ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(90000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 1200))
  })
  // Model a locked desktop even on window systems that deny pointer capture.
  if (!touch)
    await page.addInitScript(() => {
      let captured = null
      Object.defineProperty(document, 'pointerLockElement', { get: () => captured })
      function change(view) {
        captured = view
        document.dispatchEvent(new Event('pointerlockchange'))
      }
      HTMLCanvasElement.prototype.requestPointerLock = () => change(document.querySelector('#view'))
      document.exitPointerLock = () => change(null)
    })
  await page.goto(server.resolvedUrls.local[0] + '?test')
  await page.waitForSelector('body[data-ready]')
  const key = (k) => page.keyboard.press(k)
  const click = (id) => (touch ? page.tap('#' + id) : page.click('#' + id))
  const step = (dt) =>
    page.evaluate((time) => {
      for (let i = 0; i < time - 1e-8; i += 1 / 60) tour.nav.tick(Math.min(time - i, 1 / 60))
    }, dt)
  const advance = (dt) =>
    page.evaluate((time) => {
      tour.warp.advance(time)
      tour.nav.tick(0.016)
    }, dt)
  const frame = async (quick = false) => {
    const stats = await page.evaluate((quick) => {
      tour.render(6.3, quick)
      const { renderer } = tour
      const gl = renderer.getContext()
      const x = gl.drawingBufferWidth,
        y = gl.drawingBufferHeight
      const p = new Uint8Array(x * 4)
      let max = 0,
        min = 255
      for (const t of [0.25, 0.5, 0.75]) {
        gl.readPixels(0, Math.floor(y * t), x, 1, gl.RGBA, gl.UNSIGNED_BYTE, p)
        for (let i = 2; i < p.length; i += 4) {
          max = Math.max(max, p[i])
          min = Math.min(min, p[i])
        }
      }
      return { range: max - min, error: gl.getError(), ...renderer.info.memory }
    }, quick)
    assert.deepEqual(errors, [])
    assert.equal(stats.error, 0)
    assert(stats.range > 32, JSON.stringify(stats))
    return stats
  }
  const state = () =>
    page.evaluate(() => {
      const { eva, warp, nav, camera } = tour
      const s = eva.state
      return {
        phase: s?.phase || 'home',
        life: s?.helmet,
        pressure: s?.pressure,
        outer: s?.outer,
        inner: s?.inner,
        time: s?.time,
        x: s?.pose.x,
        y: s?.pose.y,
        flying: s?.feet?.flight.active,
        speed: s?.feet?.flight.speed,
        altitude: s?.feet?.flight.altitude,
        progress: s?.kit?.progress,
        damage: s?.kit?.remaining(),
        yaw: s?.pose.yaw,
        z: s?.pose.z,
        roll: s?.pose.roll,
        hatch: s?.feet?.nearHatch,
        glass: s?.feet?.nearGlass,
        guided: !!s?.feet?.goal,
        fov: camera.fov,
        seat: nav.seated?.name,
        orbit: warp.frame.system,
        warp: warp.running,
        combat: warp.battle.active,
        locked: !!document.pointerLockElement,
      }
    })
  const at = async (phase) => {
    const s = await state()
    assert.equal(s.phase, phase, JSON.stringify(s))
    return s
  }
  const visible = async (id) => assert(await page.isVisible('#' + id), id + ' should be available')
  const controls = async () => {
    const overlaps = await page.evaluate(() => {
      const boxes = []
      const fail = []
      for (const id of [
        'seat',
        'portLift',
        'suitMeter',
        'pauseGame',
        'toGlass',
        'recall',
        'dock',
        'magBoots',
        'toDamage',
        'jets',
      ]) {
        const e = document.getElementById(id)
        if (!e?.getClientRects().length) continue
        const b = e.getBoundingClientRect()
        if (b.left < -0.1 || b.right > innerWidth + 0.1 || b.top < -0.1 || b.bottom > innerHeight + 0.1)
          fail.push(id + ' clipped')
        for (const item of boxes) {
          const a = item.b
          if (b.left < a.right - 1 && a.left < b.right - 1 && b.top < a.bottom - 1 && a.top < b.bottom - 1)
            fail.push(id + ' overlaps ' + item.id)
        }
        boxes.push({ id, b: { left: b.left, right: b.right, top: b.top, bottom: b.bottom } })
      }
      return fail
    })
    assert.deepEqual(overlaps, [])
  }
  const pause = async () => {
    const s = await state()
    if (touch) await click('pauseGame')
    else await key('Escape')
    await visible('pauseMenu')
    await visible('safeReturn')
    await key('e')
    await step(1)
    assert.deepEqual({ ...(await state()), locked: s.locked }, s)
    await click('resumeGame')
    await at(s.phase)
  }
  const action = async () => {
    await visible('seat')
    await controls()
    if (touch) await click('seat')
    else await key('e')
  }
  const start = async () => {
    await visible('portLift')
    await controls()
    if (touch) await click('portLift')
    else await key('t')
    await step(4)
    await at('locker')
  }
  const leave = async (full) => {
    await start()
    if (full) await frame()
    if (full && !touch) {
      await key('p')
      assert((await state()).locked)
      await page.mouse.click(456, 277)
      await page.evaluate(() => document.querySelector('#seat').click())
      await at('locker')
    }
    await action()
    await step(1.52)
    await at('suit')
    if (full) await frame(true)
    await step(1.36)
    const suited = await at('suited')
    assert(suited.life === 1 && !suited.inner)
    await action()
    await step(1.75)
    await at('secured')
    await action()
    await step(2.42)
    const cycle = await at('cycle')
    assert(cycle.pressure > 0 && cycle.pressure < 1 && !cycle.outer && !cycle.inner)
    await key('e')
    await at('cycle')
    if (full) await pause()
    await step(1.64)
    const vacuum = await at('vacuum')
    assert(!vacuum.outer && !vacuum.pressure)
    await action()
    await step(2.97)
    await at('rise')
    if (full) await frame()
    await step(2.14)
    const deck = await at('deck')
    assert(deck.hatch && !deck.pressure)
    await controls()
    if (full) await frame()
    return deck
  }
  const command = async () => {
    await key('2')
    await key('e')
    assert((await state()).seat)
    await key('9')
    assert(!(await state()).seat)
    await visible('portLift')
  }
  await controls()
  if (touch) {
    await click('viewpoints')
    await page.tap('#locations button:last-child')
  } else await command()
  await frame()
  const deck = await leave(true)
  await key('-')
  assert((await state()).fov > deck.fov)
  await key('0')
  assert.equal((await state()).fov, deck.fov)
  for (const k of ['9', '2', '8', 'v', 'i', 'r', 'j', '[']) await key(k)
  assert(!(await page.isVisible('#views')))
  assert(!(await page.isVisible('#course')))
  await at('deck')
  if (touch) {
    const input = await page.context().newCDPSession(page)
    for (const [type, y] of [
      ['touchStart', 585],
      ['touchMove', 508],
      ['touchEnd', null],
    ]) {
      await input.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 81, y }] : [] })
      if (type === 'touchMove') await step(2.45)
    }
  } else {
    await page.keyboard.down('w')
    await step(2.45)
    await page.keyboard.up('w')
  }
  await step(1.4)
  const moved = await at('deck')
  assert(Math.hypot(moved.x - deck.x, moved.z - deck.z) > 3)
  assert(!moved.outer && !moved.hatch)
  if (touch) assert.equal(moved.roll, 0)
  await controls()
  const toggle = () => (touch ? click('magBoots') : key('z'))
  async function burn(code, id, seconds) {
    if (touch) {
      const driver = await page.context().newCDPSession(page)
      const box = await page.locator('#' + id).boundingBox()
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await driver.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await step(seconds)
      await driver.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await driver.detach()
    } else {
      await page.keyboard.down(code)
      await step(seconds)
      await page.keyboard.up(code)
    }
  }
  await toggle()
  await visible('jets')
  await controls()
  await burn('Space', 'ascend', 1.18)
  const risen = await state()
  assert(risen.flying && risen.altitude > 4 && risen.y > moved.y + 4)
  await step(0.6)
  assert((await state()).y > risen.y + 3)
  await pause()
  await burn('q', 'brake', 1.15)
  const stopped = await state()
  assert.equal(stopped.speed, 0)
  if (touch) await click('ascend')
  else await key('Space')
  await step(0.1)
  const pulse = await state()
  assert(pulse.speed > 0 && pulse.speed < 0.2)
  await step(0.1)
  assert.equal((await state()).speed, pulse.speed)
  await burn('q', 'brake', 0.1)
  await burn('c', 'descend', 0.62)
  assert((await state()).y < stopped.y - 0.6)
  await frame()
  await toggle()
  await step(10)
  assert(!(await state()).flying)
  assert(!(await page.isVisible('#jets')))
  assert(!(await page.isVisible('#toDamage')))
  if (touch) await click('toGlass')
  else await key('b')
  await page.waitForFunction(() => !!tour.eva.state.feet.goal, null, { timeout: 3000 })
  await step(2.2)
  assert((await state()).guided)
  await pause()
  await step(30)
  const glass = await at('deck')
  assert(glass.glass && !glass.guided)
  await frame()
  await visible('recall')
  if (touch) await click('recall')
  else await key('x')
  await step(32)
  assert((await state()).hatch)
  await action()
  await step(6.95)
  await at('fill')
  await pause()
  await step(3)
  const landed = await at('landed')
  assert.equal(landed.pressure, 1)
  assert(!landed.outer)
  await action()
  await step(2.56)
  await at('lift')
  await action()
  await step(4.5)
  await at('home')
  const first = await frame()
  console.log(touch ? 'Portrait touch' : 'Desktop', 'round trip', first)

  if (touch) {
    await start()
    await action()
    await step(0.26)
    await click('recall')
    await step(9)
    await at('home')
  } else {
    await leave(false)
    await key('b')
    await step(28)
    await frame()
    await click('pauseGame')
    await click('safeReturn')
    await step(51)
    await at('home')
    const second = await frame()
    assert(
      second.textures <= first.textures + 1 && second.geometries <= first.geometries + 2,
      JSON.stringify({ first, second }),
    )
    console.log('Return via pause menu, resource plateau', second)
    // Create real hull and station damage. Leave combat and change orbit
    // before going to the window, then let voyage time pass outside.
    await key('2')
    await key('e')
    await key('[')
    await key('j')
    assert((await state()).warp)
    await key('9')
    assert((await state()).seat)
    await key('t')
    await at('home')
    await advance(43)
    assert((await state()).combat)
    await key('9')
    assert((await state()).seat)
    const condition = () =>
      page.evaluate(() => {
        const { ship } = tour.warp
        return { hull: ship.hull, faults: ship.faults, scars: ship.scars, frameHits: ship.frameHits }
      })
    for (let i = 0; i < 200 && (await condition()).hull === 100; i++) await advance(0.25)
    await key('x')
    await advance(5.08)
    await advance(42)
    assert.equal((await state()).orbit, 0)
    for (let i = 0; i < 3; i++) await key(']')
    await key('j')
    await advance(42)
    assert.equal((await state()).orbit, 3)
    await key('9')
    const before = await condition()
    assert(before.hull > 0 && before.hull < 100 && before.scars.length)
    await leave(false)
    await key('b')
    await step(30)
    await advance(30)
    assert((await state()).glass)
    await frame()
    await click('pauseGame')
    await click('safeReturn')
    await step(56)
    await at('home')
    await key('2')
    await key('e')
    assert((await state()).seat)
    assert.deepEqual(await condition(), before)
    assert.equal((await state()).orbit, 3)
    console.log('Kharon to Vesper, preserved hull', before.hull, 'scars', before.scars.length)
    await key('9')
    await leave(false)
    const repairs = before.scars.length + before.frameHits.length
    assert.equal((await state()).damage, repairs)
    await visible('toDamage')
    for (let i = 0; i < repairs; i++) {
      await key('z')
      await key('r')
      await step(2)
      assert((await state()).guided)
      await controls()
      await step(22)
      const atSite = await at('deck')
      assert(!atSite.flying && !atSite.guided)
      await action()
      await step(1.5)
      const work = await state()
      assert(work.progress > 0 && work.progress < 1)
      const initial = await condition()
      if (i === 0) {
        await pause()
        await key('e')
        await step(6)
        assert.deepEqual(await condition(), before)
        await action()
        await step(1.5)
      }
      await frame()
      const value = await page.evaluate(() => tour.eva.state.kit.work.hit.loss)
      await step(5)
      const after = await condition()
      assert.equal(after.hull, initial.hull + value)
      assert.equal((await state()).damage, repairs - i - 1)
      assert.deepEqual(after.faults, before.faults)
    }
    assert.equal((await condition()).hull, 100)
    assert(!(await page.isVisible('#toDamage')))
    await frame()
    await key('z')
    await burn('Space', 'ascend', 1)
    await click('pauseGame')
    await click('safeReturn')
    await step(56)
    await at('home')
    await key('2')
    await key('e')
    assert.equal(await page.textContent('#hullStatus'), '100%')
    await key(']')
    await key('j')
    await advance(44)
    assert.notEqual((await state()).orbit, 3)
    const repaired = await condition()
    assert.equal(repaired.hull, 100)
    assert(!repaired.scars.length && !repaired.frameHits.length)
    assert.deepEqual(repaired.faults, before.faults)
    console.log(
      'Tethered flight, repair cancellation, ' + repairs + ' repairs and 100% hull after warp passed',
    )
    await key('9')
    await start()
  }
  if (touch) await start()
  await click('pauseGame')
  await click('mainMenu')
  await visible('enterBridge')
  await at('home')
  assert.equal((await state()).orbit, 0)
  assert.equal(await page.isVisible('#suitMeter'), false)
  await page.close()
  assert.deepEqual(errors, [])
}

try {
  await server.listen()
  await exercise(false)
  await exercise(true)
  console.log('EVA desktop, touch, repeated trips, voyage, short cuts, pause and reset passed')
} finally {
  await browser.close()
  await server.close()
}
