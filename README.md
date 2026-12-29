# Blood Beats

A rhythm game for the browser, written in [Blood](https://blood-lang.org). Pick a style and a difficulty, and it writes a new song every time you play.

## Play

```sh
python3 -m http.server 8137 --bind 127.0.0.1 --directory web
```

Open http://localhost:8137. The game needs a server because browsers won't load WebAssembly from a plain file.

| Key | Does |
|---|---|
| D F J K, or ← ↓ ↑ → | Hit the four lanes, left to right |
| Arrows | Choose on the menu |
| Enter | Play, or play a new song |
| Esc | Pause and resume |

On a phone, tap the four columns. It works upright or sideways.

## Build

```sh
brew install llvm lld
./build.sh
```

This checks the code, runs the tests and writes `web/beats.wasm`. Apple's own compiler can't build WebAssembly, so Homebrew's LLVM is required.

## Code

| File | Does |
|---|---|
| `src/song.blood` | Writes a song from a style and a random seed |
| `src/chart.blood` | Turns the song into notes, and holds the difficulty settings |
| `src/sound.blood` | Chooses instruments and renders the sound with Blood's `audio` package |
| `src/game.blood` | Timing, score, health and menus |
| `src/draw.blood`, `src/pen.blood` | Decide what each frame looks like |
| `src/web.blood` | Functions the page can call |
| `web/main.js` | Passes on keys, plays the sound and paints the shapes |

## Install on a phone

Open the site, then add it to the home screen: Share, then Add to Home Screen in Safari, or the menu, then Install app in Chrome. It opens full screen with its own icon.

## Deploy

Live at https://blood-beats.vercel.app. After `./build.sh`, upload the `web` folder again:

```bash
npx vercel deploy --cwd web --prod --scope robedgell-3310
```
