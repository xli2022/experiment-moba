# Pridefall League of Legends Design & Balance Guide

Pridefall copies League of Legends Summoner's Rift gameplay systems, economy, champion stats, ability scalings, attack animation timings, minion waves, turret mechanics, and item recipes.

## Hero-to-Champion Blueprints

Each of the ten Pridefall heroes is mapped 1-to-1 to its closest League of Legends champion by archetype, silhouette, weapon, and role (two complete 5-role teams):

| Hero | LoL Champion | Role / Lane | Resource | Passive & Signature Mechanics |
| --- | --- | --- | --- | --- |
| **Fee** | **Ashe** (*The Frost Archer*) | Marksman (Bot) | Mana | **Frost Shot** (attacks slow 20–30%, Crit Chance converts into bonus damage vs Frosted targets, crits double slow); Q **Ranger's Focus** (4 Focus stacks → AS steroid + 5-arrow flurry + AA reset); W **Volley** (7–11 arrow cone); E **Hawkshot** (2-charge global vision falcon revealing fog of war); R **Enchanted Crystal Arrow** (global 1.0–3.5s stun scaling with distance). |
| **Lancelot** | **Garen** (*The Might of Demacia*) | Juggernaut (Top) | Resourceless | **Perseverance** (out-of-combat % max HP regen after 8s); Q **Decisive Strike** (slow cleanse + 35% MS + AA reset + 1.5s Silence); W **Courage** (+0.25 Armor/MR per unit kill up to 30 + 10% bonus; active 30% DR + Shield + 60% Tenacity); E **Judgment** (AS-scaled spins + 6-hit 25% Armor shred); R **Demacian Justice** (150/300/450 + 25%/30%/35% missing HP True Damage execute). |
| **Azura** | **Seraphine** (*The Starry-Eyed Songstress*) | Enchanter Support (Bot) | Mana | **Stage Presence** (Echo double-casts every 3rd basic spell; Harmony Notes add +25 AA range & bonus magic damage); Q **High Note** (AoE magic blast up to +60% by missing HP); W **Surround Sound** (AoE Shield + MS, triggers missing-HP AoE heal if already shielded); E **Beat Drop** (99% Slow → Root → Stun upgrade); R **Encore** (Charm wave extending +1200 range through every champion hit). |
| **Masamune** | **Akali** (*The Rogue Assassin*) | Assassin (Jungle / Roam) | Energy (200 max, 50/5s) | **Assassin's Mark** (500-unit ring on champion spell hit → crossing empowers next AA with +125 range & bonus magic damage); Q **Five Point Strike** (blade cone + tip slow); W **Twilight Shroud** (+100 Energy & max Energy, smoke Invisibility, MS); E **Shuriken Flip** (backflip + mark → E2 homing dash); R **Perfect Execution** (R1 targeted dash → 2.5s → R2 missing-HP execute dash up to 3× damage). |
| **Efrigid** | **Lissandra** (*The Ice Witch*) | Burst / Control Mage (Mid) | Mana | **Iceborn Subjugation** (nearby enemy champion deaths raise chasing Frozen Thralls that slow and explode); Q **Ice Shard** (piercing shatter behind first hit); W **Ring of Frost** (instant AoE Root); E **Glacial Path** (slow ice claw → E2 recast blink); R **Frozen Tomb** (enemy 1.5s Stun OR self 2.5s invulnerable Stasis + missing-HP Heal + 3s slowing blizzard). |
| **Connie** | **Tristana** (*The Yordle Gunner*) | Marksman (Bot) | Mana | **Draw a Bead** (+7 attack, E, and R range per level beyond 1, up to 669 at Lv 18); Q **Rapid Fire** (+60–120% AS for 7s); W **Rocket Jump** (900-range leap slowing 60% on land, resets on champion takedown or 4-stack E detonation); E **Explosive Charge** (passive kill splash; active 4s turret-targetable bomb stacking up to 4× +30% and crit scaling); R **Buster Shot** (275/325/375 magic blast knocking foes back 600/800/1000u). |
| **Leif** | **Ornn** (*The Fire Below the Mountain*) | Vanguard (Top) | Mana | **Living Forge** (craft non-consumable items out of combat, +10% bonus HP/Armor/MR scaling up to +30% with Masterwork levels 13–17); Q **Volcanic Rupture** (fissure slow + 1.125s delayed magma pillar); W **Bellows Breath** (0.75s Unstoppable % max HP flame applying Brittle: +30% CC duration & % max HP proc on AA/immobilize); E **Searing Charge** (dash shattering pillars/terrain for AoE knockup); R **Call of the Forge God** (R1 incoming magma ram → R2 headbutt redirect knockup). |
| **Yan** | **Zilean** (*The Chronokeeper*) | Specialist Support (Bot) | Mana | **Time in a Bottle** (stores XP over time and transfers enough XP to level up nearby allies, granting Yan equal XP); Q **Time Bomb** (3s AoE bomb attaching to nearest unit; landing a second bomb detonates the first immediately for a 1.1–1.5s AoE Stun); W **Rewind** (-10s cooldown on Q and E); E **Time Warp** (40–99% MS haste on ally or slow on enemy for 2.5s); R **Chronoshift** (5s rune reviving a fatally damaged ally after 2s stasis for 600/850/1100 + 200% AP HP). |
| **Hogan** | **Olaf** (*The Berserker*) | Fighter / Diver (Jungle) | Mana | **Berserker Rage** (up to +50–100% AS and +8–25% lifesteal as HP drops to 30%); Q **Undertow** (425–1000u piercing axe slowing + shredding 20% Armor; picking up the dropped axe refunds CD to 2.5s); W **Tough It Out** (AA reset + 50–90% AS + missing-HP shield); E **Reckless Swing** (AS-scaled cast True Damage cleave costing 30% dmg as HP refunded on kill, -1s CD per AA / -2s vs monsters); R **Ragnarok** (passive +10/20/30 Armor/MR; castable while CC'd to cleanse disables, gain 3s Unstoppable + bonus AD + MS, refreshed up to 2.5s on champ AA/E). |
| **Bolton** | **Xerath** (*The Magus Ascended*) | Artillery Mage (Mid) | Mana | **Mana Surge** (every 16s, -2.5s per kill, next AA restores 30–195 Mana, doubled vs champions); Q **Arcanopulse** (Q1 charge up to 1.5s extending range 735→1450 while slowed; Q2 528ms cast piercing beam); W **Eye of Destruction** (528ms delayed AoE slow with +66.7% epicenter damage & 60–80% slow); E **Shocking Orb** (0.75–2.25s distance-scaling stun); R **Rite of the Arcane** (anchor for 10s gaining 4/5/6 5000-range barrages with 0.627s delay & stacking champion-hit damage; 50% CD refund if 0 shots fired). |

## Exact Attack Animation Timings & Base Stats

One world unit = 100 simulation units = 100 League of Legends units. The arena matches **Summoner's Rift** dimensions (`14,320 × 14,320` walkable inside a `15,200 × 15,200` minimap span, Fountain-to-Fountain diagonal `19,572` units, Nexus-to-Mid-Center `8,287` units ≈ 25.5s minion walk, Top/Bot Nexus-to-Corner ≈ 35s minion walk), topology, and landmarks: fortified base ramparts with 3 lane gates and 2 defending-team Base Gates, C-shaped Baron (opens SW) and Dragon (opens NE) pits, Top/Bot outer lane alcoves, Season 14+ 4-quadrant jungle walls, exact 16 camp locations, and 28 stealth Brush patches (with same-brush reveal, vision reveal, and 4.5s combat reveal). Basic attack range is **edge-to-edge** (`dist <= range + self.radius + target.radius`).

Attack Speed follows League of Legends' exact formula:
- `totalAS = min(2.50, baseAS + (bonusAS% / 100) * asRatio)`
- `attackInterval = 1000 / totalAS` (ms)
- `windupTime = baseWindup + (attackInterval * windupPct - baseWindup) * windupMod`

| Level 1 Hero (LoL) | HP (+Growth) | AD (+Growth) | Armor / MR | Range | MS | Base AS (Ratio / Growth) | Windup % (Lv 1 ms) | AA Missile | GLB Release Pose |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Fee** (Ashe) | 640 (+101) | 59 (+2.95) | 26 / 30 | 600 | 325 | 0.658 (0.658 / +3.33%) | 21.93% (333 ms) | 2,500 u/s | 37.5% |
| **Lancelot** (Garen) | 690 (+98) | 69 (+4.50) | 38 / 32 | 175 | 340 | 0.625 (0.625 / +3.65%) | 18.00% (288 ms) | Melee | 23.0% |
| **Azura** (Seraphine) | 570 (+95) | 50 (+3.00) | 26 / 30 | 525 | 330 | 0.669 (0.625 / +2.00%) | 20.60% (308 ms) | 1,800 u/s | 54.0% |
| **Masamune** (Akali) | 600 (+119) | 62 (+3.30) | 23 / 37 | 125 | 345 | 0.625 (0.625 / +3.20%) | 25.00% (400 ms) | Melee | 39.0% |
| **Efrigid** (Lissandra) | 620 (+110) | 55 (+2.70) | 22 / 30 | 550 | 325 | 0.656 (0.625 / +1.50%) | 21.50% (328 ms) | 2,200 u/s | 48.0% |
| **Connie** (Tristana) | 640 (+102) | 60 (+2.50) | 30 / 28 | 550–669 | 325 | 0.656 (0.679 / +1.50%) | 14.80% (226 ms) | 2,250 u/s | 74.0% |
| **Leif** (Ornn) | 660 (+109) | 69 (+3.50) | 33 / 32 | 175 | 335 | 0.625 (0.625 / +2.00%) | 29.00% (464 ms) | Melee | 48.0% |
| **Yan** (Zilean) | 574 (+96) | 52 (+3.00) | 24 / 30 | 550 | 335 | 0.658 (0.625 / +2.13%) | 18.00% (274 ms) | 1,500 u/s | 50.0% |
| **Hogan** (Olaf) | 645 (+119) | 68 (+4.70) | 35 / 32 | 125 | 350 | 0.694 (0.694 / +2.70%) | 23.44% (338 ms) | Melee | 57.0% |
| **Bolton** (Xerath) | 596 (+106) | 55 (+3.00) | 22 / 30 | 525 | 340 | 0.658 (0.625 / +1.36%) | 20.00% (304 ms) | 2,000 u/s | 48.0% |

The [renderer](src/render/battle.ts) maps simulation windup `[attackAt, releaseAt]` onto `[0, contact]` of each GLB attack clip and follow-through `[releaseAt, recoverAt]` onto `[contact, 1]`. Moving before release cancels non-empowered attacks; moving after release kites cleanly (orb-walking).

## Core Formulas & Progression

- **Levels 1–18**: Exact XP curve `180 + 100 * level` per level (280 for Lv 1→2 up to 1,880 for Lv 17→18; 18,360 cumulative).
- **Skill Ranks**: Q, W, and E have **5 ranks** (unlocked at levels 1, 3, 5, 7, 9). R has **3 ranks** (unlocked at levels **6, 11, 16**).
- **Non-linear Stat Growth**: `base + growth * (level - 1) * (0.7025 + 0.0175 * (level - 1))`.
- **Damage Mitigation**: Physical vs Armor (Shred → % Armor Pen) and Magic vs MR (Shred → % Magic Pen → Flat Magic Pen) use `100 / (100 + eff)` (or `2 - 100 / (100 - eff)` when negative). True Damage ignores resistances and damage reduction.
- **Movement Speed Soft Caps**: 100% up to 415, 80% from 415–490, 50% above 490, minimum floor 110. Only the strongest active slow applies.
- **Ability Haste**: `cooldown = baseCD * 100 / (100 + haste)` (with separate Ultimate Haste on Malignance).
- **Critical Strike**: 175% base damage (+40% with Infinity Edge = 215%), evaluated with deterministic pseudo-random distribution (PRD) for lockstep multiplayer parity.
- **Recall**: 8.0-second channel, reduced to 4 seconds with Hand of Baron (interrupted by movement, casting, CC, or unshielded HP damage).
- **Respawn Timers**: Exact BRW (`level * 2 + 4` for Lv 1–6, `21s` at Lv 7, `level * 2.5 + 7.5` for Lv 8–18) scaled by Time Increase Factor (TIF) after 15:00.

## Economy, Minions & Structures

- **Starting Gold**: 500 gold. **Passive Gold**: 20.4 gold / 10 seconds starting at 1:50.
- **Champion Bounties**: 300g base kill (+100g First Blood), kill-streak shutdowns up to +700g (1,000g cap), death-streak reduced bounties down to 100g, 50% base gold Assist pool (10s window), Kill XP `90 + 50 * victimLevel` (±7% per level difference within 1,600 units).
- **Waves**: Spawn at **0:30**, then every 30s (0:30–14:00), 25s (14:00–30:00), and 20s (30:00+). Each wave has **3 Melee + 3 Caster** minions, plus **1 Siege (Cannon)** every 3rd wave (<15:00), every 2nd wave (15:00–25:00), and every wave (25:00+). Destroyed enemy Inhibitors spawn **1 Super Minion** per wave in that lane (or **2 Super Minions** per lane if all 3 Inhibitors are down).

| Minion | Base HP (+90s) | Base AD (+90s) | Armor / MR | Range / AS | Gold (+90s) | Solo XP | Turret Shot % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Melee Minion** | 477 (+21) | 12 (+1) | 0–16 / 0 | 110 / 1.25 | 21g | 59 | 45% (2 shots + 1 AA) |
| **Caster Minion** | 296 (+14) | 24 (+2) | 0 / 0 | 550 / 0.667 | 14g | 29 | 70% (1 shot + 2 AAs) |
| **Siege Minion** | 912 (+50) | 41 (+2) | 0 / 0 | 300 / 1.00 | 60g (+3, cap 90) | 92 | 14% (~7 shots) |
| **Super Minion** | 1,600 (+100) | 230 (+5) | 100 / -30 | 170 / 0.85 | 60g (+3, cap 90) | 97 | 5% (+70 Arm/MR aura) |

- **Shared Minion XP**: Within 1,500 units, 1 champion gets 100%; multiple champions share 130.4% evenly (65.2% each for a duo lane).
- **Structures (11 Turrets, 3 Inhibitors, 1 Nexus per team)**:
  - **Outer Turrets (T1)**: 5,000 HP, 40 Armor/MR, 182–350 AD, 0.833 AS, **5 Turret Plates** before 14:00 (125g local gold each + Bulwark resistances).
  - **Inner Turrets (T2)**: 5,000 HP, 55 Armor/MR, 195–380 AD (425g mid / 675g side local gold + 50g global).
  - **Inhibitor Turrets (T3)**: 4,750 HP, 70 Armor/MR, regenerates 3 HP/s up to next 1/3 health tier.
  - **Inhibitors**: 4,000 HP, 20 Armor, 15 HP/s regen, 50g bounty, respawns after 5:00.
  - **Nexus Turrets (T4, ×2)**: 3,500 HP, 70 Armor/MR, regenerates 6 HP/s up to next 1/3 tier, respawns after 3:00.
  - **Nexus**: 5,500 HP, 20 HP/s regen, unlocked once an Inhibitor and both Nexus Turrets are down.
  - **Turret Rules**: 750 edge-to-edge range, 1,095 True Sight, 66.66% backdoor damage reduction without allied minions, +40% Heating damage per consecutive champion hit (up to +120%).

## Item Shop (56 League of Legends Items)

- **Starter & Consumables** (sell 40%): Health Potion (50g), Doran's Blade (450g), Doran's Ring (400g), Doran's Shield (450g), World Atlas (400g, upgrades at 400g and 800g earned), Scorchclaw Pup (450g).
- **Basic & Epic Components**, **5 Tier-2 Boots** (Berserker's Greaves, Plated Steelcaps, Sorcerer's Shoes, Ionian Boots of Lucidity, Mercury's Treads), and **19 Legendary Items** (Kraken Slayer, Phantom Dancer, Infinity Edge, Bloodthirster, Lord Dominik's Regards, Stridebreaker, Black Cleaver, Dead Man's Plate, Thornmail, Spirit Visage, Moonstone Renewer, Staff of Flowing Water, Ardent Censer, Malignance, Lich Bane, Shadowflame, Zhonya's Hourglass, Void Staff, Rabadon's Deathcap) with recursive component crafting, unique item passives, and `1`–`6` active item hotkeys. Standard items sell for 70%.

## Checking Changes

Run `npm test`, `npm run typecheck`, `npm run test:balance`, `npm run build`, and `npm run test:browser`. Increment `PROTOCOL` in [lockstep.ts](src/net/lockstep.ts) whenever simulation rules change.
