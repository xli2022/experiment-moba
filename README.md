# Veilfall

**[Play Veilfall on GitHub Pages](https://xli2022.github.io/experiment-moba/)**

A playable 5v5 browser MOBA built with TypeScript, Three.js and Vite. Fee is a ranged archer and Lancelot is a melee knight. The two animated models can repeat on either team. Minions, towers and Cores are procedural stand-ins.

## Play with friends

1. Everyone opens the game link, chooses a hero and selects **Multiplayer → Online**.
2. One player selects **Create room** and shares the six-character code. Everyone else enters that code and selects **Join**.
3. Check the teams, switch sides if needed, then have the host select **Start match**. Bots fill the remaining seats. Keep the host tab open throughout the match.

Refresh all tabs if a new build was deployed while the game was open.

## Run locally

Use a current Node.js version with npm. The prototype was tested with Node 26 and Chrome.

```sh
npm ci
npm run dev
```

Open [the local game](http://127.0.0.1:5174/) or the port printed by Vite. Use a WebGL 2 browser. All models, fonts, art and gameplay code load from your game server. Solo and local tabs work offline after installation. Use `npm run build` for a static site in `dist/` and `npm run preview` to test that build. Serve the files over HTTP or HTTPS.

## Deployment

The [Pages workflow](.github/workflows/deploy.yml) runs on pushes to `master` and can also be [started manually](https://github.com/xli2022/experiment-moba/actions/workflows/deploy.yml). It installs locked dependencies, runs the simulation and networking tests, checks types and builds the game. Only `dist/` goes into the Pages artifact. Keep **Settings → Pages → Source** set to **GitHub Actions**.

The workflow reads the site prefix from GitHub Pages. Local builds and previews default to `/experiment-moba/`. Set `BASE_PATH=/` for a root deployment, using the same value for build and preview. The development server stays at `/`.

## First match

1. Choose a portrait. Drag the hero to rotate the model and hover a skill to read its effect. **Play vs AI** starts one human and nine bots.
2. Follow the middle wave toward the river. Stay behind your minions. Click an enemy to chase and attack, or stand still to attack nearby enemies automatically.
3. Help your minions take the outer and inner towers on one lane. That unlocks the enemy Core and adds a stronger siege unit to subsequent waves in that lane. Destroy the Core to win.
4. Fight near fallen enemies to earn experience and gold. Last hits pay extra. Abilities get stronger with levels and the ultimate unlocks at level 3. Open the shop anywhere to buy permanent upgrades for this match. Each item stacks three times.
5. Return to your own Core to heal and restore mana. Movement, taking damage and casting interrupt recall. Defeated heroes respawn automatically.

| Input | Action |
| --- | --- |
| Click or right-click ground | Move to that point |
| Click an enemy | Pursue and attack |
| Arrow keys | Move directly |
| Hold Q, W, E or R | Preview the skill at the cursor, release to cast |
| Click a skill, then a point | Cast using the pointer. Self skills activate immediately |
| Right-click while aiming or Escape | Cancel aim |
| Shift | Show basic attack range |
| B / X | Recall / stop moving |
| P / Tab | Toggle shop / hold scoreboard |
| Wheel / middle-drag | Zoom / move the camera |
| Click or drag minimap / right-click minimap | Move the camera / send your hero |
| Space | Resume following your hero |
| Escape | Match menu. The shop and menus pause solo play only |

## Multiplayer

Pick a hero first, then open **Multiplayer**. Choose the same connection mode on each device. The host creates a room and shares the six-character code. Guests enter their name and the code, then join. Use **Switch side** to team up or play against each other. The host starts the match. Up to ten humans can join before the start. Empty slots are bots. A departed guest is replaced by a bot. If the host leaves, the match ends. There is no mid-match join, reconnect or host migration.

- **Local tabs** uses BroadcastChannel. Open two tabs with the same origin, browser profile and storage partition.
- **Online** uses Trystero's Nostr discovery and direct WebRTC data channels. Each device must open the same build via HTTPS or its own localhost. A loopback URL on the host cannot be opened remotely. Network restrictions or unavailable public relays can prevent an online connection. This prototype does not include a TURN service.

### How it relates to the sibling RTS

[Transport](src/net/transport.ts), [room](src/net/room.ts) and [lockstep](src/net/lockstep.ts) follow the RTS separation of input, networking, simulation and rendering. The game has no runtime dependency on that project.

- All modes feed the same [simulation](src/game/game.ts) 20 fixed ticks per second. Positions and orders use integer hundredths of a world unit. The simulation has no wall clock, renderer or random inputs.
- A human sends only their commands. The host binds each connection to a lobby slot, orders inputs by slot, and issues a frame to all participants. The initial input lead is zero for solo, two ticks for tabs and four for WebRTC. Every peer runs the same lane bots locally. The MOBA uses a host sequencer and reliable ordered frames to support ten slots.
- Every 60 ticks the host includes a simulation checksum. Clients stop on disagreement. Missing guest input pauses progress for up to 12 seconds before a bot takes over. A background worker supplies timing while animation frames are suspended.
- Team vision limits what the UI displays. Every participant simulates the whole map. Rooms are intended for casual play with trusted peers. There is no authoritative anti-cheat server.

## Adding a hero model

The runtime imports GLBs directly from the project. Keep the original Blender files for editing.

1. Put the new GLB in its own folder. Export a skinned model standing at the origin, facing +Z with +Y up. The current files contain `idle`, `move`, `attack` and `die` clips.
2. In [heroes.ts](src/game/heroes.ts) add a unique key under `heroes`. Spread the existing `archer` or `knight` kit for a temporary moveset, then set name, title and bio. The key is also the network hero ID.
3. In [actors.ts](src/render/actors.ts) add the same key to `models` with a literal `new URL('../../Name/Name.glb', import.meta.url).href`, scale, yaw in radians and portrait camera height. Match the existing height of about 1.75 units. Portraits are rendered automatically. Materials ending in `_LowPoly` receive the enemy cloth tint.
4. [commands.ts](src/game/commands.ts) cycles through registered heroes to populate the five slots on each side. To introduce a new ability set, also update skill execution and bot choices in [game.ts](src/game/game.ts), the skill art mapping in [common.ts](src/ui/common.ts) and the effects in [battle.ts](src/render/battle.ts). Increment `PROTOCOL` for incompatible gameplay or network changes so different builds cannot start together.

Original generated environment and skill art, with prompts, are recorded in [ART.md](ART.md).

## Verification

```sh
npm test
npm run typecheck
npm run build
npm run test:browser
```

Vitest covers a complete bot match, route planning, combat, goals, recall, respawn, upgrades, command validation, ten simulated participants, disconnections and divergence detection. The browser suite needs installed Google Chrome. It builds and serves the game, runs solo and two-page multiplayer checks and writes screenshots to `.checks/`. It substitutes a local test relay for public signaling while exercising actual WebRTC data channels. It does not exercise internet routing or public relay availability.
