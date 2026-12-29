// Serves the game and its leaderboard on this machine. Scores are kept in memory and are gone when it stops.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeRedis } from './tests/fake_redis.mjs'
import * as scores from './web/api/scores.mjs'

fakeRedis()
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
const web = fileURLToPath(new URL('./web/', import.meta.url))
const port = process.env.PORT || 8137

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`)
  try {
    if (url.pathname === '/api/scores') {
      const handler = scores[req.method]
      if (!handler) return res.writeHead(405).end()
      const body = req.method === 'POST' ? await new Response(req).text() : undefined
      const response = await handler(new Request(url, { method: req.method, body }))
      return res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text())
    }
    // Joining after the leading slash keeps the path inside the web folder.
    const path = join(web, join('/', decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)))
    const file = await readFile(path)
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(file)
  } catch {
    res.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () => console.log(`Blood Beats is at http://localhost:${port}`))
