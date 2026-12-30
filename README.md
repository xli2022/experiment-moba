# Pridefall

**[Play Pridefall on GitHub Pages](https://xli2022.github.io/experiment-moba/)**

Pridefall is a 5v5 browser MOBA built with TypeScript, Three.js and Vite. Teams fight across three lanes in **Pridefall Kingdom**. All five heroes have animated models, hand-painted portraits and four abilities. Bots pick heroes missing from your team. Friends can still choose the same hero. Minions, towers and Cores are procedural stand-ins.

| Hero | Role | Play style |
| --- | --- | --- |
| Fee | Marksman | Pierce groups with arrows and dash out of danger. |
| Lancelot | Vanguard | Charge into a fight and absorb damage with a shield. |
| Azura | Support | Heal allied heroes in a circle and give nearby allies shields and speed. |
| Masamune | Assassin | Dash through enemies and finish targets below half health. |
| Efrigid | Mage | Freeze groups and slow enemies who get too close. |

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

Pushes use the lightweight `ubuntu-slim` runner. For a manual run you can also choose `ubuntu-latest` or `ubuntu-24.04-arm` if the default pool is busy. A new build supersedes an older build while an active Pages publish can finish.

The workflow reads the site prefix from GitHub Pages. Local builds and previews default to `/experiment-moba/`. Set `BASE_PATH=/` for a root deployment, using the same value for build and preview. The development server stays at `/`.

## First match

The five-second [opening video](assets/intro.mp4) plays once per page load while the heroes load. Use **Skip** or **Esc** to go straight to selection. If the browser blocks autoplay with sound, the video starts muted. You can enable its audio in the bottom corner.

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

1. Add `assets/heroes/Name/Name_lowpoly_animated.glb` and `assets/heroes/Name/portrait.webp`. Match the existing 156 × 156 square portraits. Keep Blender projects local. Git ignores them.
2. Export a skinned model about 1.75 units tall at the origin, facing +Z with +Y up. Include the `idle`, `move`, `attack` and `die` clips. Materials ending in `_LowPoly` receive the enemy cloth tint.
3. Register the hero and its four skills in [heroes.ts](src/game/heroes.ts). The key doubles as the network hero ID. Add the same key and literal model and portrait URLs to [heroArt.ts](src/render/heroArt.ts). The selector, team lists, HUD and scoreboard all use that portrait.
4. Map the ability icons in [common.ts](src/ui/common.ts) and effects in [battle.ts](src/render/battle.ts). For new mechanics or bot decisions, update [game.ts](src/game/game.ts). Increment `PROTOCOL` for incompatible gameplay changes so different builds cannot start together.

Original generated environment and skill art, with prompts, are recorded in [ART.md](ART.md).

## Verification

```sh
npm test
npm run typecheck
npm run build
npm run test:browser
```

Vitest covers a complete bot match, route planning, combat, goals, recall, respawn, upgrades, command validation, ten simulated participants, disconnections and divergence detection. The browser suite needs installed Google Chrome. It builds and serves the game, checks the five portraits and hero selection at desktop and mobile sizes, runs solo and two-page multiplayer checks and writes screenshots to `.checks/`. It substitutes a local test relay for public signaling while exercising actual WebRTC data channels. It does not exercise internet routing or public relay availability.
