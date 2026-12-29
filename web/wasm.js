// Loads the Blood module. The page and the worker each get their own copy.
export async function loadBlood() {
  const response = await fetch('beats.wasm', { cache: 'no-cache' })
  if (!response.ok) throw new Error(`beats.wasm: ${response.status}. Run ./build.sh first.`)
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {})
  const blood = instance.exports
  blood.__wasm_call_ctors?.()
  return blood
}

export function alloc(blood, bytes) {
  const at = blood.blood_alloc(bytes, 16) >>> 0
  if (!at) throw new Error('out of memory')
  return at
}
