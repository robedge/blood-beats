import test from 'node:test'
import assert from 'node:assert/strict'
import { fakeRedis } from './fake_redis.mjs'
import { GET, POST } from '../web/api/scores.mjs'

fakeRedis()
const send = sent => POST(new Request('http://x/api/scores', { method: 'POST', body: typeof sent === 'string' ? sent : JSON.stringify(sent) }))
const top = async song => (await GET(new Request(`http://x/api/scores?song=${song}`))).json()

test('a song keeps each player\'s best score, highest first', async () => {
  assert.deepEqual(await (await send({ song: '0D0007', name: 'ROB', score: 4000 })).json(), { rows: [{ name: 'ROB', score: 4000 }], rank: 1 })
  await send({ song: '0D0007', name: 'AMY', score: 9000 })
  // A worse run changes nothing. A better one moves up.
  assert.equal((await (await send({ song: '0D0007', name: 'ROB', score: 100 })).json()).rank, 2)
  assert.deepEqual(await (await send({ song: '0D0007', name: 'ROB', score: 9500 })).json(), { rows: [{ name: 'ROB', score: 9500 }, { name: 'AMY', score: 9000 }], rank: 1 })
  assert.deepEqual(await top('0D0007'), { rows: [{ name: 'ROB', score: 9500 }, { name: 'AMY', score: 9000 }] })
  assert.deepEqual(await top('0D0008'), { rows: [] })
})

test('only the top ten are sent, and a lower place is still told', async () => {
  for (let i = 0; i < 12; i++) await send({ song: 'AAAAAA', name: 'AA' + String.fromCharCode(65 + i), score: 1000 + i })
  const last = await (await send({ song: 'AAAAAA', name: 'AAA', score: 1 })).json()
  assert.equal(last.rows.length, 10)
  assert.equal(last.rows[0].name, 'AAL')
  assert.equal(last.rank, 12)
})

test('anything but a song code, three capitals and a possible score is refused', async () => {
  const good = { song: '0D0009', name: 'ROB', score: 10 }
  const bad = [
    { ...good, song: '0d0009' }, { ...good, song: '0D00090' }, { ...good, song: 'WWWWWW' }, { ...good, song: ['0D0009'] },
    { ...good, name: 'rob' }, { ...good, name: 'ROBB' }, { ...good, name: ['ROB'] }, { ...good, name: 'R B' },
    { ...good, score: -1 }, { ...good, score: 1.5 }, { ...good, score: '10' }, { ...good, score: 500001 },
    { ...good, pad: 'x'.repeat(300) }, 'not json', 'null', '',
  ]
  for (const sent of bad) assert.equal((await send(sent)).status, 400, JSON.stringify(sent))
  assert.equal((await GET(new Request('http://x/api/scores?song=nope'))).status, 400)
  assert.equal((await GET(new Request('http://x/api/scores'))).status, 400)
  assert.deepEqual(await top('0D0009'), { rows: [] })
})
