// Renders songs off the main thread, so the loading screen keeps moving.
import { loadBlood, alloc } from './wasm.js'

const ready = loadBlood().then(blood => {
  const size = blood.bb_max_samples()
  return { blood, size, out: alloc(blood, size * 4) }
})

onmessage = async ({ data: { id, style, seed } }) => {
  try {
    const { blood, size, out } = await ready
    const frames = blood.bb_render(style, seed, out, size) >>> 1
    const mixed = new Float32Array(blood.memory.buffer, out, frames * 2)
    const left = new Float32Array(frames), right = new Float32Array(frames)
    for (let i = 0; i < frames; i++) {
      left[i] = mixed[2 * i]
      right[i] = mixed[2 * i + 1]
    }
    postMessage({ id, left, right }, [left.buffer, right.buffer])
  } catch (error) {
    postMessage({ id, error: String(error) })
  }
}
