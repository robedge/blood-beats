// The page's side of Blood Beats: keys in, sound and shapes out. The game itself is in ../src.
import { loadBlood, alloc } from './wasm.js'

const RATE = 48000, LEAD_IN_S = 3
const MAX_OPS = 65536, MAX_TEXT = 65536
const PLAYING = 2, FAILED = 4
const LOAD = 1, PAUSE = 2, RESUME = 3, STOP = 4, SHARE = 5, SUBMIT = 6, BOARD = 7
const KEYS = {
  d: 0, f: 1, j: 2, k: 3,
  arrowup: 4, arrowdown: 5, arrowleft: 6, arrowright: 7,
  enter: 8, ' ': 8, escape: 9, q: 10, r: 11, s: 12, t: 13,
}
const NAME_KEY = 'blood-beats-name'
const WAIT = 0, READY = 1, NONE = 2
const ESC = 9

const stage = document.getElementById('stage')
const status = document.getElementById('status')
const ctx = stage.getContext('2d')
const letters = new TextDecoder()

let blood, game, ops, text
let audio, source, gain, startAt = 0
let offset = null      // song seconds minus page seconds, or null while the sound is stopped
let frozen = -LEAD_IN_S
let playedAt = -Infinity // when a finger or click last landed during a song
const fingers = new Map() // the place of each finger on the track, so lifting it frees that lane
let song = 0           // counts loads, so a cancelled one is ignored

const worker = new Worker('worker.js', { type: 'module' })
worker.onmessage = ({ data }) => {
  if (data.id !== song) return
  if (data.error) fail(data.error)
  else play(data.left, data.right).catch(fail)
}
worker.onerror = event => fail(event.message)

function fail(error) {
  console.error(error)
  status.textContent = `Could not start the song: ${error}`
  if (blood) act(blood.bb_key_down(game, ESC, 0))
}

const screen = () => new Uint32Array(blood.memory.buffer, game, 1)[0]

// Song time as the player hears it, so notes stay in step with delayed speakers.
function heard() {
  return audio.currentTime - startAt - (audio.outputLatency || 0)
}

// The audio clock moves in small jumps, so follow it smoothly with the page clock.
function songTime(now) {
  if (offset === null) return frozen
  const target = heard() - performance.now() / 1000
  offset = Math.abs(target - offset) > 0.05 ? target : offset + (target - offset) * 0.05
  return now / 1000 + offset
}

function act(what) {
  if (what === LOAD) load()
  if (what === PAUSE) {
    frozen = heard()
    offset = null
    audio.suspend()
  }
  if (what === RESUME) audio.resume().then(() => { offset = heard() - performance.now() / 1000 }, fail)
  if (what === STOP) {
    stop()
    if (screen() === FAILED) scores(false)
  }
  if (what === SHARE) share()
  if (what === SUBMIT) scores(true)
  if (what === BOARD) scores(false)
}

// The song as six letters and digits, for links and for its leaderboard.
const songCode = () => (blood.bb_code(game) >>> 0).toString(32).toUpperCase().padStart(6, '0')

function share() {
  const url = `${location.origin}${location.pathname}?song=${songCode()}`
  if (navigator.share) navigator.share({ title: 'Blood Beats', text: 'Can you beat me on this song?', url }).catch(() => {})
  else navigator.clipboard.writeText(url).then(() => { status.textContent = 'Link copied.' }, () => { status.textContent = url })
}

// Initials travel as text, and live in the game as one number.
const initials = n => String.fromCharCode(...[n / 676, n / 26, n].map(c => 65 + Math.floor(c) % 26))
const number = name => [...name].reduce((n, c) => n * 26 + c.charCodeAt(0) - 65, 0)

// Fetches the song's top scores, first sending the player's own if `submit` is set.
async function scores(submit) {
  const song = songCode(), name = blood.bb_name(game) >>> 0
  blood.bb_board(game, WAIT, 0)
  if (submit) try { localStorage.setItem(NAME_KEY, name) } catch {}
  try {
    const response = await (submit
      ? fetch('api/scores', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ song, name: initials(name), score: blood.bb_score(game) >>> 0 }) })
      : fetch(`api/scores?song=${song}`))
    if (!response.ok) throw new Error(response.status)
    const { rows, rank = 0 } = await response.json()
    if (song !== songCode()) return
    blood.bb_board(game, READY, rank)
    for (const row of rows) blood.bb_board_row(game, number(row.name), row.score)
  } catch (error) {
    console.error(error)
    if (song === songCode()) blood.bb_board(game, NONE, 0)
  }
}

function load() {
  status.textContent = ''
  silence()
  audio ??= new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' })
  // Lets the game be heard on an iPhone with the silent switch on.
  if (navigator.audioSession) navigator.audioSession.type = 'playback'
  audio.resume()
  // The game keeps this number, unless a link, a replay or the daily song already chose the song.
  blood.bb_load(game, crypto.getRandomValues(new Uint32Array(1))[0])
  frozen = -LEAD_IN_S
  offset = null
  const style = new Uint32Array(blood.memory.buffer, game, 2)[1]
  worker.postMessage({ id: ++song, style, seed: blood.bb_seed(game) >>> 0 })
}

async function play(left, right) {
  const id = song
  await audio.resume()
  if (id !== song) return
  const buffer = audio.createBuffer(2, left.length, RATE)
  buffer.copyToChannel(left, 0)
  buffer.copyToChannel(right, 1)
  gain = new GainNode(audio)
  source = new AudioBufferSourceNode(audio, { buffer })
  source.connect(gain).connect(audio.destination)
  startAt = audio.currentTime + LEAD_IN_S
  source.start(startAt)
  const every = blood.bb_count_in_s(game)
  for (let left = 3; left > 0; left--) beep(startAt - left * every)
  offset = heard() - performance.now() / 1000
  blood.bb_start(game)
  if (document.hidden) act(blood.bb_key_down(game, ESC, 0))
}

// A short tone that counts the song in.
function beep(at) {
  const tone = new OscillatorNode(audio, { frequency: 880 })
  const level = new GainNode(audio, { gain: 0 })
  level.gain.setValueAtTime(0.35, at)
  level.gain.exponentialRampToValueAtTime(0.001, at + 0.12)
  // Through the song's own gain, so leaving the song silences these too.
  tone.connect(level).connect(gain)
  tone.start(at)
  tone.stop(at + 0.13)
}

function silence(fade = 0) {
  if (!source) return
  gain.gain.setTargetAtTime(0, audio.currentTime, fade / 4 + 0.005)
  source.stop(audio.currentTime + fade + 0.05)
  source = null
}

function stop() {
  song++
  if (offset !== null) frozen = heard()
  offset = null
  silence(0.6)
  // A paused context would hold the last notes and play them later.
  audio?.resume()
}

addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const typed = event.key.toLowerCase()
  // While the game asks for initials, letters are letters.
  if (blood && /^[a-z]$/.test(typed) && blood.bb_type(game, typed.charCodeAt(0) - 97)) return event.preventDefault()
  const key = KEYS[typed]
  if (key === undefined) return
  event.preventDefault()
  if (event.repeat || !blood) return
  // The event's own time is earlier than now if the page was busy drawing.
  act(blood.bb_key_down(game, key, songTime(event.timeStamp)))
})

addEventListener('keyup', event => {
  const key = KEYS[event.key.toLowerCase()]
  if (key !== undefined && blood) blood.bb_key_up(game, key)
})

function point(event) {
  const { scale, x, y } = fit()
  return [(event.clientX * devicePixelRatio - x) / scale, (event.clientY * devicePixelRatio - y) / scale]
}

function press(event) {
  const [x, y] = point(event)
  const touch = event.pointerType === 'mouse' ? 0 : 1
  if (touch && screen() === PLAYING) fingers.set(event.pointerId, x)
  act(blood.bb_click(game, x, y, songTime(event.timeStamp), touch))
}

// Lanes answer the moment a finger lands.
stage.addEventListener('pointerdown', event => {
  if (!blood || screen() !== PLAYING) return
  playedAt = performance.now()
  press(event)
})

// Buttons wait for the full click, because phones only allow sound after one.
// The pause keeps a player who is still tapping when a song ends from starting another.
stage.addEventListener('click', event => {
  if (!blood || screen() === PLAYING || performance.now() - playedAt <= 700) return
  press(event)
  // Covers a browser tab or a plain shortcut. iPhones have no such call.
  if (event.pointerType !== 'mouse' && !matchMedia('(display-mode: fullscreen)').matches) {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {})
  }
})

// A finger sliding into another lane plays it, so fast runs need no lifting.
addEventListener('pointermove', event => {
  if (!blood || !fingers.has(event.pointerId) || screen() !== PLAYING) return
  playedAt = performance.now()
  const [x] = point(event)
  if (blood.bb_slide(game, fingers.get(event.pointerId), x, songTime(event.timeStamp))) fingers.set(event.pointerId, x)
})

for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, event => {
    if (!fingers.has(event.pointerId)) return
    blood.bb_lift(game, fingers.get(event.pointerId))
    fingers.delete(event.pointerId)
  })
}
stage.addEventListener('contextmenu', event => event.preventDefault())

function pauseIfPlaying() {
  if (!blood) return
  for (let lane = 0; lane < 4; lane++) blood.bb_key_up(game, lane)
  if (screen() === PLAYING) act(blood.bb_key_down(game, ESC, 0))
}
addEventListener('blur', pauseIfPlaying)
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseIfPlaying() })

// Upright screens get a stage 720 wide and as tall as the screen, others one 720 tall and as wide as it.
function stageSize() {
  const { width, height } = stage
  return height > width ? [720, Math.min(1800, Math.max(1100, 720 * height / width))] : [Math.min(1800, Math.max(1280, 720 * width / height)), 720]
}

function fit() {
  const [w, h] = stageSize()
  const scale = Math.min(stage.width / w, stage.height / h)
  return { scale, x: (stage.width - w * scale) / 2, y: (stage.height - h * scale) / 2 }
}

const css = n => '#' + n.toString(16).padStart(6, '0')
const ALIGN = ['left', 'center', 'right']
const FONT = ['ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace', 'Impact, HelveticaNeue-CondensedBlack, "Arial Narrow Bold", sans-serif-condensed, sans-serif']
// Many phones lack Impact, and what they use instead needs to be told to be heavy.
ctx.font = '100px Impact, monospace'
const impact = ctx.measureText('BLOOD').width
ctx.font = '100px monospace'
const TITLE_WEIGHT = ctx.measureText('BLOOD').width === impact ? 900 : 400

// Paints the list from src/pen.blood.
function paint(list, bytes) {
  let i = 0
  while (i < list.length) {
    const op = list[i++], color = css(list[i++])
    ctx.globalAlpha = list[i++]
    ctx.fillStyle = color
    if (op === 1) {
      const n = list[i++]
      ctx.beginPath()
      for (let k = 0; k < n; k++, i += 2) ctx.lineTo(list[i], list[i + 1])
      ctx.fill()
    } else if (op === 2) {
      const [size, align, x, y, at, length, display] = list.subarray(i, i += 7)
      ctx.font = `${display ? TITLE_WEIGHT : 500} ${size}px ${FONT[display]}`
      ctx.textAlign = ALIGN[align]
      ctx.save()
      ctx.translate(x, y)
      const words = letters.decode(bytes.subarray(at, at + length))
      // Titles are squeezed to the width Impact would take, so they fit whatever the font.
      ctx.scale(display ? Math.min(1, words.length * size * 0.47 / ctx.measureText(words).width) : 0.86, 1)
      ctx.fillText(words, 0, 0)
      ctx.restore()
    } else if (op === 3) {
      const [x, y, r] = list.subarray(i, i += 3)
      ctx.beginPath()
      ctx.moveTo(x, y - r * 1.9)
      ctx.bezierCurveTo(x + r * 0.35, y - r * 1.05, x + r, y - r * 0.55, x + r, y)
      ctx.arc(x, y, r, 0, Math.PI)
      ctx.bezierCurveTo(x - r, y - r * 0.55, x - r * 0.35, y - r * 1.05, x, y - r * 1.9)
      ctx.fill()
      ctx.globalAlpha *= 0.35
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.ellipse(x - r * 0.4, y - r * 0.05, r * 0.16, r * 0.34, 0.5, 0, 7)
      ctx.fill()
    } else if (op === 4) {
      const [x, y, r, squash] = list.subarray(i, i += 4)
      ctx.beginPath()
      ctx.ellipse(x, y, Math.max(r, 0), Math.max(r * squash, 0), 0, 0, 7)
      ctx.fill()
    } else {
      const [x, y, r] = list.subarray(i, i += 3)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
      glow.addColorStop(0, color)
      glow.addColorStop(1, color + '00')
      ctx.fillStyle = glow
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
}

function frame(now) {
  const width = Math.round(stage.clientWidth * devicePixelRatio), height = Math.round(stage.clientHeight * devicePixelRatio)
  if (stage.width !== width || stage.height !== height) {
    stage.width = width
    stage.height = height
  }
  blood.bb_view(game, ...stageSize())
  blood.bb_today(game, Math.floor(Date.now() / 86400000))
  const t = songTime(now)
  act(blood.bb_tick(game, t))
  const count = blood.bb_draw(game, t, now / 1000, ops, MAX_OPS, text, MAX_TEXT) >>> 0
  const { scale, x, y } = fit()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.fillStyle = '#090909'
  ctx.fillRect(0, 0, width, height)
  ctx.setTransform(scale, 0, 0, scale, x, y)
  // Memory can move when Blood asks for more, so take fresh views every frame.
  paint(new Float32Array(blood.memory.buffer, ops, count), new Uint8Array(blood.memory.buffer, text, MAX_TEXT))
  requestAnimationFrame(frame)
}

loadBlood().then(exports => {
  const size = exports.bb_game_size()
  game = alloc(exports, size)
  ops = alloc(exports, MAX_OPS * 4)
  text = alloc(exports, MAX_TEXT)
  new Uint8Array(exports.memory.buffer, game, size).fill(0)
  blood = exports
  if (matchMedia('(pointer: coarse)').matches) blood.bb_use_touch(game)
  let saved = null
  try { saved = localStorage.getItem(NAME_KEY) } catch {}
  if (/^\d{1,5}$/.test(saved) && saved < 17576) blood.bb_set_name(game, +saved)
  const linked = new URLSearchParams(location.search).get('song')
  if (linked && !(/^[0-9a-v]{6}$/i.test(linked) && blood.bb_use_code(game, parseInt(linked, 32)))) {
    status.textContent = 'That song link doesn\'t work with this version of the game.'
  }
  requestAnimationFrame(frame)
}).catch(error => { status.textContent = `Could not load the game: ${error.message}` })
