// A stand-in for the Redis the leaderboard uses, holding only the commands web/api/scores.mjs sends.
export function fakeRedis() {
  const sets = new Map()
  // Lowest score first, as Redis ranks them.
  const ranked = key => [...(sets.get(key) ?? [])].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
  const run = ([command, key, ...args]) => {
    const set = sets.get(key) ?? sets.set(key, new Map()).get(key)
    if (command === 'ZADD') {
      const [, score, member] = args
      const fresh = !set.has(member)
      if (fresh || score > set.get(member)) set.set(member, score)
      return +fresh
    }
    if (command === 'ZREMRANGEBYRANK') {
      const all = ranked(key), stop = args[1] < 0 ? all.length + args[1] : args[1]
      const gone = all.slice(args[0], stop + 1)
      for (const [member] of gone) set.delete(member)
      return gone.length
    }
    if (command === 'EXPIRE') return 1
    if (command === 'ZRANGE') return ranked(key).reverse().slice(args[0], args[1] + 1).flatMap(([member, score]) => [member, String(score)])
    if (command === 'ZREVRANK') {
      const place = ranked(key).reverse().findIndex(([member]) => member === args[0])
      return place < 0 ? null : place
    }
    throw new Error(`fake redis: ${command}`)
  }
  process.env.KV_REST_API_URL = 'http://redis.test'
  process.env.KV_REST_API_TOKEN = 'test'
  const real = globalThis.fetch
  globalThis.fetch = async (url, init) => String(url).startsWith('http://redis.test')
    ? Response.json(JSON.parse(init.body).map(command => ({ result: run(command) })))
    : real(url, init)
}
