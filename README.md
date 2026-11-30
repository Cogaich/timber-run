# TIMBER RUN!

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/Cogaich/timber-run/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/Cogaich/timber-run/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A voxel sandbox in the sky where blocks have survival instincts, built for the
[make.fun "Make Minecraft (with a twist!)" bounty](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
(referral: `d9dj2dyr`). The grove floats as a cluster of voxel islands over an
empty sky: grass tops, dirt and stone undersides, and the void between. Trees
grow little legs and run away when you approach with an axe. Water slithers
after magma and cools it into basalt. Chop wood, bridge between islands, survive
the grove, and don't let the forest — or the fall — get you.

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). No network, no install, no account. Pointer-lock first-person
controls: WASD to move, mouse to look, break and place blocks, C switches
between first- and third-person camera.

## The twist: floating islands, and a living predator–prey voxel ecosystem

- **Floating islands** — the playable world is a main island plus three small
  satellites (an Ember Isle, a grove island, a stone islet) and a stepping
  stone in the void. They are close enough to see, jump, or bridge between.
  Falling off costs a heart and respawns you on the main island; lose them all
  and the sky swallows you.
- **Fleeing trees** — approach a tree while holding an axe and it grows legs,
  leans into a sprint and runs, leaving dust and falling leaves. Panicked
  eyes glance back at you.
- **Water hunts magma** — water blocks slither toward magma, cool it into
  basalt and throw up steam. Every cooling scores.
- **Enraged trees** — push the grove too far and trees turn on you, glowing
  red eyes and all. Get trampled and it's "THE FOREST GOT YOU!"

## Modes

- **Endless Survival** — chop, cool magma, bridge the gaps, rack up score,
  survive as long as you can.
- **Story Mode (The Awakened Grove)** — three puzzle-flavoured quests through
  an island grove that has woken up: fell three runners, guide water onto two
  magma blocks, then reach the Ember Isle across the void. Completing them
  wakes the **Grove Guardian**, an enraged ancient tree with a telegraphed
  charge. Cut it down for the celebration screen.

## Badges

Milestones are announced through the existing toast system: first tree fled,
first magma cooled, surviving 60 and 120 seconds, and defeating the Grove
Guardian. The current badge also shows in the menu panel.

## What the screenshots show

The four shots are staged in the live game: a drone cover over the floating
island cluster, hero (third-person avatar with the axe, runners, the island
edge and the void), elemental (water hunting magma at the island rim), and
defeat ("THE FOREST GOT YOU!") over the sunset island.

## Structure

```
game/
  index.html            page, import map, HUD and screens
  vendor/three.module.js   three.js, vendored offline
  src/main.js           boot, game loop, state machine, ?shot= staging
  src/world.js          floating-island voxel terrain, grove, void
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
game). The v1 screenshot set is kept in `screenshots-v1/` as a fallback;
`main.ts` copies only `screenshots/`. All art, sounds and names are original.

## License

MIT — see `LICENSE`.
