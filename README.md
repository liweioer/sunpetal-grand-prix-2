# Sunpetal Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/liweioer/sunpetal-grand-prix-2/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/liweioer/sunpetal-grand-prix-2/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original 8-kart, 3-lap kart racer in plain Canvas JavaScript. You are Pip,
starting 6th on the grid at Sunpetal Circuit — a meadow loop with a pond,
a grandstand, red-and-white kerbs and a folded Petal Hairpin that hides a
narrow dirt shortcut. No libraries, no build step, no network requests:
open `game/index.html` in desktop Chrome and race, online or off.

## How to play

| Input | Action |
| --- | --- |
| ↑ / W | Accelerate (hold as GO! flashes for a launch boost) |
| ↓ / S | Brake, then reverse |
| ← → / A D | Steer |
| Shift / Space | Drift — hold through the corner, release for a boost |
| E / Enter / click | Use the held item |
| P | Pause |
| R | Restart the race |
| M | Mute |

## The race

- **Drifting with intent.** Karts run on a velocity-vector model with real
  lateral grip, so a drift is a slide you start, hold and cash in: blue
  sparks mean a mini-turbo, orange means the big one. Hold the throttle too
  early on the grid and you wheelspin instead.
- **Four original items** from the `?` boxes, weighted so leaders draw
  hazards and tail-enders draw comebacks:
  - **Turbo Pepper** — instant fiery boost.
  - **Comet Shell** — homes on the kart ahead; a sharp hairpin can shake it.
  - **Slip Peel** — dropped behind you; one touch spins a rival exactly once.
  - **Sun Star** — six seconds of invincibility and extra pace; contact
    spins rivals instead.
- **Coins raise your top speed** (up to ten held), boost pads sit on corner
  exits, grass is a treacle wall, and the hairpin's dirt shortcut is shorter
  but narrow and grip-poor — worth it only if you thread it cleanly.
- **Seven AI rivals** (Marigold, Basil, Poppy, Aster, Clover, Fern, Rowan)
  follow their own racing lines, drift the fast corners, fire items, and get
  a gentle rubber-band so the pack stays honest.
- Synthesised engine audio that follows your speed, countdown lights, lap /
  position / standings HUD, a live minimap, wrong-way warning and a full
  results table with best lap.

## Run it

```sh
node serve.ts            # then open http://127.0.0.1:8080/
# or just open game/index.html in Chrome — it works from disk, offline.
```

Hand-in check (stages `game/` + `screenshots/` and writes `dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/kart2-out node main.ts
```

## Layout

- `game/index.html` — page shell; loads the scripts below, nothing else.
- `game/src/track.js` — Sunpetal Circuit geometry: centreline, surfaces, shortcut.
- `game/src/karts.js` — the eight racers and the drift/grip handling model.
- `game/src/items.js` — item boxes, coins, boost pads, shells and peels.
- `game/src/render.js` — pre-rendered circuit art, karts, particles, HUD.
- `game/src/audio.js` — WebAudio engine note and jingles, all synthesised.
- `game/src/main.js` — race state machine, AI drivers, camera, input.
- `main.ts` — stages the entry and writes the dossier.
- `serve.ts` — loopback static server for local play.
- `screenshots/` — real renders of the game (grid, drift, item, finish).

## License

MIT — see [LICENSE](LICENSE).
