import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

// Render the actual browser graph offline. Exercise the helmet submix,
// a wet mechanical latch, the alternating boot transducers and mute.
const server = await createServer({
  server: { host: '127.0.0.1', port: 5482, hmr: false },
  logLevel: 'error',
})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
try {
  await server.listen()
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'THREE-LICENSE.txt')
  const { events, levels, peak } = await page.evaluate(async () => {
    const { suitAudio } = await import('/src/eva/audio.js')
    const { airBuffer } = await import('/src/drive-audio.js')
    const rate = 48000
    async function render(seconds, actions) {
      const ctx = new OfflineAudioContext(2, Math.round(rate * seconds), rate)
      const mix = suitAudio(ctx, ctx.destination, airBuffer(ctx))
      const pauses = actions.map(([at, fn]) => {
        if (at === 0) {
          fn(mix)
          return null
        }
        return ctx.suspend(at).then(() => {
          fn(mix)
          return ctx.resume()
        })
      })
      const buffer = await ctx.startRendering()
      await Promise.all(pauses)
      return [buffer.getChannelData(0), buffer.getChannelData(1)]
    }
    function rms(ch, a, b) {
      const clip = ch.subarray(Math.round(a * rate), Math.round(b * rate))
      return Math.sqrt(clip.reduce((sum, x) => sum + x * x, 0) / clip.length)
    }
    const events = {}
    let peak = 0
    function measure(buffer) {
      for (const samples of buffer) {
        for (const v of samples) peak = Math.max(peak, Math.abs(v))
      }
    }
    for (const kind of [
      'ride',
      'seal',
      'door',
      'suit',
      'stow',
      'latch',
      'pressurize',
      'evacuate',
      'open',
      'board',
      'fill',
      'descend',
      'piston',
      'deckStep',
      'boots',
      'step',
      'release',
      'jets',
      'arc',
      'toolOn',
      'toolOff',
      'sealed',
    ]) {
      const audio = await render(3.5, [[0, (mix) => mix.play(kind)]])
      measure(audio)
      events[kind] = [rms(audio[0], 0, 3), rms(audio[0], 3.19, 3.48)]
    }
    const audio = await render(9, [
      [0, (s) => s.update({ clock: 0, helmet: 0 })],
      [0.4, (s) => s.update({ clock: 0.4, helmet: 1 })],
      [3, (s) => s.update({ clock: 3, helmet: 0.65 })],
      [4, (s) => s.play('step', -1)],
      [4.045, (s) => s.play('step', 1)],
      [4.6, (s) => s.play('step', 1)],
      [5.3, (s) => s.update({ clock: 5.3, helmet: 1 })],
      [
        5.54,
        (s) => {
          s.play('open')
          s.play('evacuate')
          s.play('step', -1)
        },
      ],
      [6.1, (s) => s.stop()],
    ])
    measure(audio)
    const levels = [
      [0, 0.35],
      [0.405, 0.8],
      [0.85, 1.92],
      [2.38, 2.97],
      [3.47, 3.91],
      [4, 4.28],
      [4.6, 4.88],
      [5.6, 6.08],
      [6.4, 8.97],
    ].map(([a, b]) => audio.map((ch) => rms(ch, a, b)))
    return { events, levels, peak }
  })
  console.log(
    'Suit mix peak',
    peak.toFixed(4),
    'Window RMS',
    levels.map((ch) => ch.map((v) => v.toFixed(5))),
  )
  assert(peak > 0.045 && peak < 0.97)
  for (const [name, [signal, tail]] of Object.entries(events)) {
    assert(signal > 0.00045, name + ' inaudible')
    assert.equal(tail, 0, name + ' exceeded duration')
  }
  for (const i of [0, 4, 8]) assert(levels[i].every((x) => x < 0.000001))
  for (const i of [1, 2, 3, 5, 6, 7]) assert(levels[i].every((x) => x > 0.0003))
  assert(levels[5][0] > levels[5][1] && levels[6][0] < levels[6][1])
  console.log('EVA mechanical cues, breathing, comms, boot stereo, unsealing and mute passed')
} finally {
  await browser.close()
  await server.close()
}
