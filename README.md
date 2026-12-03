[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/gamespan88/volcano-island-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/gamespan88/volcano-island-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Volcano Island GP

An original top-down arcade racer: a 3-lap sprint for six cars around a
smoking volcano on a tropical island. One screenshot tells the whole story —
the loop around the crater, the lighthouse point, the beach, the pit boxes
and the grandstand over the start/finish straight.

**Play it:** open `game/index.html` in a desktop browser, or run
`node serve.ts` and visit http://localhost:8080. No network, no build step,
no dependencies.

| Key | Action |
|---|---|
| Arrows / WASD | Steer, accelerate, brake |
| Space (hold) | Drift |
| Enter / click | Start, race again |
| R | Restart the race |
| M | Mute |

**The racing:** corners are priced by the geometry — carry too much speed
into the hairpin on the island's east side and the rear steps out; brake
early and you keep the lap. Six cars with different silhouettes and pace,
rubber-banded so the field stays close for all three laps. Off the asphalt
is sand and grass: half speed and a warning until you find the road again.

**Layout of the source** (each file has one job):

| File | Job |
|---|---|
| `game/js/track.js` | The circuit: centreline maths, curvature, and drawing the island |
| `game/js/car.js` | Car physics (grip, drift, scrapes) and drawing the cars |
| `game/js/ai.js` | The rival drivers: racing line, corner braking, rubber band |
| `game/js/race.js` | Grid, countdown, laps, positions, smoke and skid marks |
| `game/js/hud.js` | Lap/speed/position panels, minimap, title and results |
| `game/js/input.js` | Keyboard state |
| `game/js/sound.js` | A tiny WebAudio synth: engine, beeps, jingle |
| `game/js/main.js` | Boot, screens, frame loop, screenshot staging |
| `main.ts` | The hand-in program: copies the game out and writes the dossier |

Entry for make.fun's *best racing game* bounty. MIT licensed.
