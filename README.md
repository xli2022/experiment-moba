# Pridefall

**[Play Pridefall on GitHub Pages](https://xli2022.github.io/experiment-moba/)**

Pridefall is a 5v5 browser MOBA built with TypeScript, Three.js and Vite. Teams fight across three lanes in **Pridefall Kingdom**. All ten heroes have animated models, hand-painted portraits, a passive and four abilities spanning five League of Legends roles (Bot Marksman, Top Tank/Juggernaut, Bot Support, Jungle Fighter/Assassin, Mid Mage). Bots fill the missing roles on each team. Friends can still choose the same hero. The game builds [troops, jungle creatures, structures and scenery](ART.md#battlefield-models) locally with Three.js.

| Hero | LoL Blueprint | Role | Play style |
| --- | --- | --- | --- |
| Fee | Ashe | Marksman (Bot) | Slow targets with Frost Shot, fire Volley cones, scout with Hawkshot, and initiate globally with Enchanted Crystal Arrow. |
| Lancelot | Garen | Juggernaut (Top) | Cleanse slows and silence foes with Decisive Strike, spin to shred armor with Judgment, and execute with Demacian Justice true damage. |
| Azura | Seraphine | Support (Bot) | Echo every third spell to shield, heal, root, and charm teams across extending Encore waves. |
| Masamune | Akali | Assassin (Jungle) | Vanish inside Twilight Shroud, mark foes with Shuriken Flip, and execute low-health targets with Perfect Execution. |
| Efrigid | Lissandra | Mage (Mid) | Shatter waves with Ice Shard, blink with Glacial Path, freeze targets or enter stasis with Frozen Tomb, and raise Frozen Thralls. |
| Connie | Tristana | Marksman (Bot) | Scale attack range with Draw a Bead, surge AS with Rapid Fire, reset Rocket Jump on takedowns or 4-stack Explosive Charges, and knock foes back with Buster Shot. |
| Leif | Ornn | Vanguard (Top) | Forge items anywhere out of combat with Living Forge, shatter Volcanic Rupture magma pillars with Searing Charge, apply Brittle with Unstoppable Bellows Breath, and headbutt Call of the Forge God. |
| Yan | Zilean | Support (Bot) | Store bonus XP in Time in a Bottle, chain double Time Bomb stuns with Rewind, haste allies or slow foes with Time Warp, and defy death with Chronoshift. |
| Hogan | Olaf | Fighter (Jungle) | Fight faster and lifesteal more at low HP with Berserker Rage, retrieve thrown Undertow axes, cleave with true-damage Reckless Swing, and cleanse CC to stay Unstoppable in Ragnarok. |
| Bolton | Xerath | Mage (Mid) | Restore mana with Mana Surge, charge long-range Arcanopulse beams, slow with Eye of Destruction, stun with Shocking Orb, and rain down Rite of the Arcane barrages. |

See [the hero comparisons and balance notes](BALANCE.md) for match pacing, attack timing, troop rewards and item builds.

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

The [Pages workflow](.github/workflows/deploy.yml) runs on pushes to `master` and can also be [started manually](https://github.com/xli2022/experiment-moba/actions/workflows/deploy.yml). It installs locked dependencies, runs `npm run test:deploy`, checks types and builds the game. The deployment suite skips long match tests tagged `simulation`. Run `npm test` locally to include them. Only `dist/` goes into the Pages artifact. Keep **Settings → Pages → Source** set to **GitHub Actions**.

Pushes use the lightweight `ubuntu-slim` runner. For a manual run you can also choose `ubuntu-latest` or `ubuntu-24.04-arm` if the default pool is busy. A new build supersedes an older build while an active Pages publish can finish.

The workflow reads the site prefix from GitHub Pages. Local builds and previews default to `/experiment-moba/`. Set `BASE_PATH=/` for a root deployment, using the same value for build and preview. The development server stays at `/`.

## First match

The five-second [opening video](assets/intro.mp4) plays once per page load while the heroes load. Use **Skip** or **Esc** to go straight to selection. If the browser blocks autoplay with sound, the video starts muted.

After your first click, tap or key press, [World 1 music](ART.md#music-and-hero-voices) plays in hero selection and switches to the battle theme during matches. Choosing a hero plays one of their voice lines. The speaker button mutes music, voices and effects together.

1. Choose a portrait. Drag the hero to rotate the model. Hover over, focus or tap a skill icon to read its description. **Play vs AI** starts one human and nine bots.
2. Press **P** at the Fountain and spend your 500 starting gold on your recommended starter item and Health Potions. Click **+** above a skill (or `Shift + Q/W/E/R`) to learn it. Your ultimate unlocks at level 6 (upgradable at 11 and 16).
3. Minion waves spawn at 0:30 (3 Melee + 3 Caster, plus Siege minions every 3rd wave). Stay behind your wave. When an enemy minion’s health bar turns gold, one basic hit finishes it for gold; nearby allies within 1,500 units share 130.4% experience.
4. Watch the thin windup bar below your resource bar overhead. Move before release to cancel a basic attack or move just after release to orb-walk and kite. Press **1–6** to drink Health Potions or trigger active items (Stridebreaker, Zhonya's Hourglass).
5. Press **B** to Recall to the Fountain for healing and shopping. The channel takes 8 seconds, or 4 with Hand of Baron. Moving, casting, CC, or unshielded HP damage interrupts recall. Buy and sell at your Fountain or while waiting to respawn.
6. Break Outer Turret plates before 14:00 for 125g each, push through Outer, Inner, and Inhibitor turrets to destroy an Inhibitor (unleashing Super Minions for 5 minutes), then destroy both Nexus Turrets and the enemy Nexus to win.

The minimap shows your planned route and marks your hero with a green ring and facing arrow. Allied portraits show respawn timers. A pale strip on your health bar shows shields, and a gold trail marks recent damage. After a solo match, **Play again** starts a fresh match with the same hero.

| Input | Action |
| --- | --- |
| Click or right-click ground | Move to that point |
| Click an enemy | Pursue and attack |
| A then click | Attack enemies along a route, or focus the enemy you clicked |
| Arrow keys | Move directly |
| Hold Q, W, E or R | Preview the skill at the cursor, release to cast (press again for E2/R2 recasts) |
| Click a skill, then a point | Cast using the pointer. Self skills activate immediately |
| Right-click while aiming or Escape | Cancel aim |
| 1–6 | Use active items or Health Potions in inventory slots 1–6 |
| Shift | Show basic attack range |
| Shift + Q, W, E or R | Learn or upgrade a skill |
| F | Smite the hovered monster. Without a valid target, Smite picks the lowest-health monster in range. |
| B / S or X | Recall / stop and hold fire |
| P / Tab | Toggle item shop / hold scoreboard |
| Right-click a shop item | Buy directly when in Fountain or dead |
| Wheel / middle-drag | Zoom / move the camera |
| Click or drag minimap / right-click minimap | Move the camera / send your hero |
| Space | Resume following your hero |
| Escape | Match menu. The shop and menus pause solo play only |

## Observe a match

Choose **Observe** on the hero selection screen to watch a local 5v5 bot match. The game randomly splits all ten heroes between Blue and Red. Each team gets a top laner, a mid laner, a jungler, a marksman and a support. **Watch again** draws a new matchup and shuffles starting positions. Each cycle covers all 16 team pairings in random order, counting a swap of team colors as the same pairing. The cycle resets when you reload the page.

All ten heroes are visible across the map. The camera follows the action, and a live caption describes lane matchups, skirmishes, kills, objectives and the final push. This mode runs locally and does not join a multiplayer room.

- The auto camera follows the subject of each call. It tracks moving heroes and shows where a kill happened, even if another fight is still going on. Drag the field or minimap to pan. Use the wheel to zoom. Press **Space** or tap **Free camera** to return to the current call.
- Hold **Tab** for the scoreboard. **Esc** pauses the match and opens the menu.
- The microphone button toggles the narrator independently of battle sounds. The speaker mutes everything. Captions stay on even when the browser cannot speak.

The [play-by-play commentator](src/ui/narration.ts) follows each fight from the first hit to a kill or escape. An [analyst](src/ui/coverage.ts) answers questions and explains the next decision, such as whether to push a wave, recall or contest a drake. The [two casters](src/ui/dialogue.ts) check the live match at each handoff. When the commentator asks who won a trade, the analyst compares the health bars at the moment of the reply. A kill or objective takes priority. During a Nexus siege, the cast follows the remaining health, arriving minions and defenders about to respawn. If the attackers return, the casters remember the previous attempt. The camera follows the play and the caption adds the heroes, location or numbers behind the call.

The casters keep a [history of each match](src/ui/matchHistory.ts), including plays that happened off camera. On a return to mid they can recall the score of the last fight there. They remember who took first blood, how those two heroes have fared against each other since, and how an individual’s kills, deaths, assists and farm have changed. [Storylines](src/ui/storylines.ts) follow a team back from a deficit of at least 1,200 gold or three kills once 30 seconds have passed. The analyst checks the facts again before answering. The casters say hero names, head-to-head scores, kill totals and individual stats out loud. Captions also show match times and supporting details. The closing call can revisit a Nexus defense, a gold deficit or the opening kill. **Watch again** starts a fresh history.

The [casters vary their pauses](src/ui/commentaryPacing.ts) with the action. Questions get quick replies. Longer explanations get room to breathe during quiet stretches. A new fight can shorten a pause, and either voice can cut in for a decisive play. During the same fight the mixer looks up to 120 ms ahead for a dip in the outgoing voice and fades it under the incoming reaction over 210 ms. When the camera cuts to a different lane, the old voice fades immediately.

The two voices use [995 full lines](src/ui/commentaryBank.ts) and [668 additional calls and phrases](src/ui/liveBank.ts) recorded with Sound. The [live commentary](src/ui/spoken.ts) reads the current score and player stats when a line starts. For example, the host can name both heroes in a rematch and the analyst can answer with the score between them. A player spotlight can include kills, deaths and assists. Farm comparisons match heroes by lane and role, so a marksman’s last hits are compared with the other marksman’s. At the end of the game, the commentators distinguish the kill leader from the team that won. Each line plays as a single clip so a cut also stops any remaining numbers.

The cast can recap a local fight, call out the gold earned from a shutdown, or point out a player’s fifth kill, tenth assist or hundredth last hit. The game remembers the exact wording of these live calls for the match. For routine commentary it favors recordings the audience hasn’t heard in the past 30 minutes. Urgent reactions and changing stats can return sooner. Decisive events still get a call even if the casters have used every matching line.

Only observers with voice enabled load the four commentary MP3 files (about 30.2 MB total). The game lowers battle audio while someone speaks. If the audio is unavailable, the [observer](src/ui/observer.ts) tries the browser’s speech synthesis and keeps captions on. No API key or narration server is required.

## Multiplayer

Pick a hero first, then open **Multiplayer**. Choose the same connection mode on each device. The host creates a room and shares the six-character code. Guests enter their name and the code, then join. Use **Switch side** to team up or play against each other. The host starts the match. Up to ten humans can join before the start. Empty slots are bots. A departed guest is replaced by a bot. If the host leaves, the match ends. There is no mid-match join, reconnect or host migration.

- **Local tabs** uses BroadcastChannel. Open a tab for each player with the same origin, browser profile and storage partition.
- **Online** uses five public Nostr relays for discovery. Each guest connects directly to the host over WebRTC. Each device must open the same build via HTTPS or its own localhost. A loopback URL on the host cannot be opened remotely. Network restrictions or unavailable public relays can prevent an online connection. This prototype does not include a TURN service.

If you see **Room unavailable**, the game timed out waiting for the host. Check that the host is still in the lobby and everyone selected the same mode. The room code stays in the form so you can select **Join** again. If one player repeatedly times out online, try switching networks or having a different player host a new room.

### How it relates to the sibling RTS

[Transport](src/net/transport.ts), [room](src/net/room.ts) and [lockstep](src/net/lockstep.ts) follow the RTS separation of input, networking, simulation and rendering. The game has no runtime dependency on that project.

- All modes feed the same [simulation](src/game/game.ts) 20 fixed ticks per second. Positions and orders use integer hundredths of a world unit. The simulation has no wall clock, renderer or random inputs.
- A human sends only their commands. The host binds each connection to a lobby slot, orders inputs by slot, and issues a frame to all participants. The initial input lead is zero for solo, two ticks for tabs and four for WebRTC. Every peer runs the same lane bots locally. The MOBA uses a host sequencer and reliable ordered frames to support ten slots.
- Every 60 ticks the host includes a simulation checksum. Clients stop on disagreement. Missing guest input pauses progress for up to 12 seconds before a bot takes over. Guests wait up to 15 seconds for the host so they can receive that handoff. A background worker supplies timing while animation frames are suspended.
- Team vision limits what the UI displays. Every participant simulates the whole map. Rooms are intended for casual play with trusted peers. There is no authoritative anti-cheat server.

## Adding a hero model

1. Add `Name_lowpoly_animated.glb` for matches, `Name_model.glb` for the lobby and a 156 × 156 `portrait.webp` to `assets/heroes/Name/`. Keep Blender projects local. Git ignores them.
2. Export a skinned model about 1.75 units tall at the origin, facing +Z with +Y up. Name its body mesh `Name_LowPoly`, keep equipment separate and include `idle`, `walk`, `run`, `attack` and `die` clips. Export the detailed body alone in the same bind pose with transforms applied. The [lobby preview](src/render/lobbyModel.ts) fits it to the selected hero's rig and keeps the equipment and idle animation. [Battle actors](src/render/actors.ts) switch from walking to running at 370 movement speed.
3. Register the hero, passive, attack release pose and four skills in [heroes.ts](src/game/heroes.ts). The key doubles as the network hero ID. Use it for the model and portrait URLs in [heroArt.ts](src/render/heroArt.ts), the gallery colors in [attunement.ts](src/render/attunement.ts) and the skill icons in [common.ts](src/ui/common.ts).
4. Add starting items and a suggested build in [items.ts](src/game/items.ts). Implement the mechanics in [game.ts](src/game/game.ts) and bot decisions in [ai.ts](src/game/ai.ts). Increment `PROTOCOL` in [lockstep.ts](src/net/lockstep.ts) for incompatible gameplay changes so different builds cannot start together.
5. Connect combat events to [impacts](src/render/impacts.ts), [projectiles](src/render/spellArt.ts), [persistent effects](src/render/enchantments.ts) and [combat sounds](src/ui/combatSound.ts). Check the four skills in [effects.test.ts](tests/effects.test.ts) and keep the lobby previews silent.

Original generated environment, item and skill art, with prompts, are recorded in [ART.md](ART.md).

## Verification

```sh
npm test
npm run typecheck
npm run test:balance
npm run build
npm run test:browser
```

Vitest compares checksums across two simulations for four minutes of game time. It also covers route planning, combat, effects, objectives, recall, respawn, upgrades, command validation, ten simulated participants, disconnections and divergence detection. The balance check rotates both teams across 25 full bot matches and fails if any game reaches 45 minutes without a winner.

The browser suite uses installed Google Chrome by default. Set `CHROME_PATH` to use a specific Chrome or Chromium executable. It builds and serves the game, checks all ten portraits and hero selection at desktop and mobile sizes, runs solo, observation and three-player multiplayer checks and writes screenshots to `.checks/`. Online tests use separate browser contexts and real WebRTC data channels. A local test relay limits the third player to one discovery relay and drops its first message. The suite does not exercise internet routing or public relay availability.

The [mobile check](scripts/check-mobile.mjs) measures WebGL texture allocations and checks the pixels drawn by each hero, the selection effects, Judgment and Recall. It also rotates the viewport during a match. To include Playwright's iPhone profile in WebKit, run `npx playwright-core install webkit` once, then `TEST_WEBKIT=1 npm run test:browser`. Emulation uses the host GPU. A physical iPhone can have different graphics and memory limits.
