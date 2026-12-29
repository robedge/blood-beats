// The leaderboard. Each song keeps the best score for each set of initials, in a Redis sorted set.
// Scores come from the player's browser, so a determined player can send a false one.
const SONG = /^[0-9A-V]{6}$/, NAME = /^[A-Z]{3}$/
// More than a perfect run of the longest chart the game can hold.
const MAX_SCORE = 500000
const KEPT = 100, DAYS = 90

async function redis(commands) {
  const response = await fetch(`${process.env.KV_REST_API_URL}/multi-exec`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.KV_REST_API_TOKEN}` },
    body: JSON.stringify(commands),
  })
  if (!response.ok) throw new Error(`redis: ${response.status}`)
  return (await response.json()).map(reply => reply.result)
}

// Redis answers with names and scores in turn.
function rows(reply) {
  const flat = reply.flat(), out = []
  for (let i = 0; i < flat.length; i += 2) out.push({ name: flat[i], score: +flat[i + 1] })
  return out
}

const refuse = () => Response.json({ error: 'bad request' }, { status: 400 })
const matches = (value, pattern) => typeof value === 'string' && pattern.test(value)

// The top ten for a song.
export async function GET(request) {
  const song = new URL(request.url).searchParams.get('song')
  if (!matches(song, SONG)) return refuse()
  const [top] = await redis([['ZRANGE', `board:${song}`, 0, 9, 'REV', 'WITHSCORES']])
  return Response.json({ rows: rows(top) }, { headers: { 'cache-control': 'no-store' } })
}

// Adds a score, then answers with the top ten and the sender's place.
export async function POST(request) {
  const body = await request.text()
  let sent
  try { sent = body.length <= 200 && JSON.parse(body) } catch {}
  const { song, name, score } = sent || {}
  if (!matches(song, SONG) || !matches(name, NAME) || !Number.isInteger(score) || score < 0 || score > MAX_SCORE) return refuse()
  const key = `board:${song}`
  const [, , , top, place] = await redis([
    ['ZADD', key, 'GT', score, name],
    ['ZREMRANGEBYRANK', key, 0, -KEPT - 1],
    ['EXPIRE', key, DAYS * 86400],
    ['ZRANGE', key, 0, 9, 'REV', 'WITHSCORES'],
    ['ZREVRANK', key, name],
  ])
  return Response.json({ rows: rows(top), rank: place === null ? 0 : place + 1 })
}
