# TURBO DIORAMA KART GP

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/tululo12/turbo-diorama-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/tululo12/turbo-diorama-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A toy-diorama tilt-shift kart racer built for the make.fun
[best-kart-racer-game](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
bounty. Eight giant, expressive animal racers — Ruby the fox (you), Miso the
cat, Bruno the bear, Pippa the frog, Pablo the panda, Hopper the rabbit,
Waddle the penguin and Hoot the owl — battle over three laps of a curving
miniature track with a castle, windmill, grandstands full of cheering crowds,
balloons, bunting and confetti.

Everything is drawn in code on a single canvas: layered gradients, specular
highlights, soft contact shadows and rim light give the scene its photographed
model-diorama look. No external assets, fully offline.

## What's in the race

- A starting grid under the gantry with countdown lights and a checkered
  start/finish line you can cross first
- Glowing `?` item boxes to pick up: **turbo**, **shield**, **banana** and
  **star power**, with a roulette reveal
- Drift with SHIFT to charge a boost, then release it in a burst of flame
- Seven rival AI with rubber-banding, banana drops and star-power spin-outs
- Live lap counter, position, leaderboard that matches the track, minimap,
  speedometer and a podium ceremony with full results

## Controls

| Key | Action |
| --- | --- |
| Arrow keys / WASD | Steer, accelerate, brake |
| SHIFT (while steering) | Drift — release for boost |
| X or SPACE | Use item |
| ENTER / tap | Start race |
| M | Mute |

## Run it

Open `game/index.html` in any browser. Deterministic review stills:
`game/index.html?shot=cover&seed=7` (also `play`, `mech`, `victory`).

## Layout

- `main.ts` — entry point; copies the game, screenshots and `shots.json` to
  `MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` via the
  kit's `buildDossier`
- `game/index.html`, `game/src/game.js` — the whole game
- `vendor/makefun-game.ts` — make.fun kit vendor file
- `screenshots/` — cover, play, mech and victory stills (1280×720)
- `shots.json` — how each still was captured

MIT licensed; see `LICENSE`.
