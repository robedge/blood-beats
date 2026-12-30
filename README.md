# Blood Beats

A rhythm game for the browser, written in [Blood](https://blood-lang.org). Pick a style and a difficulty, and it writes a new song every time you play.

## Play

```sh
node dev.mjs
```

Open http://localhost:8137. The game needs a server because browsers won't load WebAssembly from a plain file. This one also runs the leaderboard, with scores kept in memory until it stops.

| Key | Does |
|---|---|
| D F J K, or ← ↓ ↑ → | Hit the four lanes, left to right |
| Arrows | Choose on the menu |
| Enter | Play, or play a new song |
| T | Play today's song, which is the same for everyone |
| R | Play the same song again |
| S | Share a link to the song |
| Esc | Pause and resume |

On a phone, tap the four columns, or slide a finger across them to play a fast run. It works upright or sideways.

Some notes trail a stream: keep the key or finger down until the stream ends.

Every song has a six-character code. A link ending in `?song=` and that code plays the same song at the same difficulty, and each song has its own top ten.

## Build

```sh
brew install llvm lld
./build.sh
```

This checks the code, runs the tests (the leaderboard's need Node 22 or later) and writes `web/beats.wasm`. Apple's own compiler can't build WebAssembly, so Homebrew's LLVM is required.

## Code

| File | Does |
|---|---|
| `src/song.blood` | Writes a song from a style and a random seed |
| `src/chart.blood` | Turns the song into notes, and holds the difficulty settings |
| `src/sound.blood` | Chooses instruments and renders the sound with Blood's `audio` package |
| `src/game.blood` | Timing, score, health and menus |
| `src/board.blood` | Song codes, the daily song, initials and the top scores |
| `src/draw.blood`, `src/pen.blood` | Decide what each frame looks like |
| `src/web.blood` | Functions the page can call |
| `web/main.js` | Passes on keys, plays the sound, paints the shapes and fetches the scores |
| `web/api/scores.mjs` | The leaderboard, a Vercel function that keeps scores in Redis |
| `dev.mjs`, `tests/` | A local server and the leaderboard's tests, with a stand-in for Redis |

Changing the music or the charts changes what a song code plays. Bump `GEN` in `src/board.blood` when you do, so old links and scores are not mixed with new ones. A test fails to remind you.

## Install on a phone

Open the site, then add it to the home screen: Share, then Add to Home Screen in Safari, or the menu, then Install app in Chrome. It opens full screen with its own icon.

## Deploy

Live at https://blood-beats.vercel.app

The leaderboard needs a Redis database connected to the Vercel project, which sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.

