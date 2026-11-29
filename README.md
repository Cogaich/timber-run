# TIMBER RUN!

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/Cogaich/timber-run/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/Cogaich/timber-run/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A voxel sandbox where blocks have survival instincts, built for the
[make.fun "Make Minecraft (with a twist!)" bounty](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
(referral: `d9dj2dyr`). Trees grow little legs and run away when you approach
with an axe. Water slithers after magma and cools it into basalt. Chop wood,
survive the grove, and don't let the forest get you.

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). No network, no install, no account. Pointer-lock first-person
controls: WASD to move, mouse to look, break and place blocks, C switches
between first- and third-person camera.

## The twist: a living predator–prey voxel ecosystem

- **Fleeing trees** — approach a tree while holding an axe and it grows legs,
  leans into a sprint and runs, leaving dust and falling leaves. Panicked
  eyes glance back at you.
- **Water hunts magma** — water blocks slither toward magma, cool it into
  basalt and throw up steam. Every cooling scores.
- **Enraged trees** — push the grove too far and trees turn on you, glowing
  red eyes and all. Get trampled and it's "THE FOREST GOT YOU!"

## Modes

- **Endless Survival** — chop, cool magma, rack up score, survive as long
  as you can.
- **Story Mode (The Awakened Grove)** — three quests through a grove that
  has woken up.

## What the screenshots show

The four shots are staged in the live game: menu over the living grove,
hero (the whole twist in one frame — axe, fleeing trees, water and magma),
elemental (water hunting magma), and defeat ("THE FOREST GOT YOU!").

## Structure

```
game/
  index.html            page, import map, HUD and screens
  vendor/three.module.js   three.js, vendored offline
  src/main.js           boot, game loop, state machine, ?shot= staging
  src/world.js          voxel terrain, rolling hills, grove
  src/entities.js       trees, creatures, fleeing behaviour
  src/blocks.js         block types and properties
  src/noise.js          terrain noise
  src/textures.js       procedural voxel textures
  src/particles.js      dust, leaves, steam, sparks
  styles.css            HUD and menu styling
```

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory — verifying every file by hash — and writes
`dossier.json`. It runs twice and writes byte-identical output.

```
MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game's own code in headless Chrome
(`?shot=menu|hero|elemental|defeat` stages each composition in the live
game). All art, sounds and names are original.

## License

MIT — see `LICENSE`.
