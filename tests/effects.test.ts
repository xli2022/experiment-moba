import type { InterleavedBufferAttribute } from 'three';
import { expect, it } from 'vitest';
import { HZ, solo } from '../src/game/commands';
import { Game, type Missile, type MissileKind } from '../src/game/game';
import { heroIds, type HeroId } from '../src/game/heroes';
import { pt } from '../src/game/map';
import { DashTrail, enchant, fields } from '../src/render/enchantments';
import { capture, impact, phase, type Animation } from '../src/render/impacts';
import { Radiance, world } from '../src/render/radiance';
import {
  abilities,
  attacks,
  CombatSound,
  type PlaySound,
  type SoundId,
} from '../src/ui/combatSound';
import { lines, nextLine, type VoiceCue } from '../src/ui/heroVoice';
import { regions, sampleRate, variations } from '../src/ui/soundBank';
import { voiceRegions } from '../src/ui/voiceBank';
import { projectile } from '../src/render/spellArt';

function duel(hero: HeroId) {
  const g = new Game(solo(hero));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const player = g.heroes[0],
    enemy = g.heroes[5];
  Object.assign(player, {
    x: 0,
    z: 0,
    level: 12,
    ranks: [4, 3, 3, 2],
    eCharges: 2,
    focusStacks: 4,
    focusTimer: 6 * HZ,
  });
  player.rebuild();
  player.mana = player.resourceMax;
  Object.assign(enemy, { x: 340, z: 0 });
  return { g, player, enemy };
}

function vertices(f: Radiance) {
  let total = 0;
  for (const brush of [f.ink, f.light]) {
    const mesh = brush.mesh,
      count = mesh.geometry.drawRange.count;
    const pos = mesh.geometry.getAttribute('position') as InterleavedBufferAttribute;
    expect(mesh.visible).toBe(count > 0);
    expect(count % 3).toBe(0);
    expect(count).toBeLessThanOrEqual(pos.count);
    expect(pos.data.array.subarray(0, count * pos.data.stride).every(Number.isFinite)).toBe(true);
    total += count;
  }
  return total;
}

it.each(heroIds)('renders all four %s abilities without changing the match', (hero) => {
  const f = new Radiance();
  for (let index = 0; index < 4; index++) {
    const { g, player, enemy } = duel(hero);
    if (hero === 'yan' && index === 1) player.cooldowns[0] = 6 * HZ;
    const trail = new DashTrail();
    let active: Animation[] = [];
    let drew = false;
    const casts: boolean[] = [];
    const audio = new CombatSound();
    const cues: SoundId[] = [];
    const spoken: VoiceCue[] = [];
    for (let tick = 0; tick < HZ; tick++) {
      const command = { type: 'cast' as const, index, x: enemy.x, z: enemy.z };
      g.step({ tick, orders: tick === 0 ? [{ slot: 0, command }] : [], leavers: [] });
      const hash = g.checksum();
      const seen = new Set(g.units.filter((u) => g.visible(player.team, u)).map((u) => u.id));
      active = capture(active, g, player, seen);
      const line = audio.tick(g, player, active, player, (id, gain, pan, pitch, travel) => {
        cues.push(id);
        expect(gain).toBeGreaterThan(0);
        expect(Math.abs(pan)).toBeLessThanOrEqual(1);
        expect(pitch).toBeGreaterThan(0);
        if (id === 'volley') expect(travel!.pan).toBeGreaterThan(pan);
      });
      if (line) spoken.push(line);
      const now = g.tick + 0.5;
      f.begin();
      fields(f, g, player, now, () => true);
      if (hero === 'masamune' || hero === 'connie' || hero === 'leif') {
        trail.update(player, g.tick, true);
        trail.draw(f, world(player), now);
      }
      for (const e of active) {
        if (e.start === g.tick && e.from === player.id && e.kind === 'cast') casts.push(e.landing);
        impact(f, e, phase(e, now), now, world(e.b));
      }
      for (const m of g.missiles) projectile(f, m, now, 0.5);
      for (const u of [player, enemy]) enchant(f, u, world(u), now, 0);
      f.finish(now / HZ);
      if (vertices(f) > 0) drew = true;
      expect(g.checksum()).toBe(hash);
    }
    const landings: Record<string, SoundId> = {
      note: 'flower',
      rocket: 'touchdown',
      buster: 'detonate',
      eye: 'lightning',
    };
    const release = abilities[hero][index];
    const landing = landings[release];
    expect(casts).toEqual(landing ? [false, true] : [false]);
    expect(drew).toBe(true);
    expect(cues.filter((id) => id === release)).toHaveLength(1);
    expect(spoken).toEqual(['cast']);
    if (landing) expect(cues.indexOf(landing)).toBeGreaterThan(cues.indexOf(release));
  }
});

it.each(heroIds)('uses every %s recording and rotates through that hero’s takes', (hero) => {
  const heroLines = lines[hero];
  const assigned = new Set(Object.values(heroLines).flat());
  expect(assigned).toEqual(new Set(Object.values(voiceRegions[hero])));
  for (const cue of Object.keys(heroLines) as VoiceCue[]) {
    const takes = heroLines[cue];
    expect(takes.length).toBeGreaterThan(1);
    const played = takes.map(() => nextLine(hero, cue));
    expect(played).toEqual(takes);
    expect(nextLine(hero, cue)).toBe(played[0]);
  }
});

it('limits spoken movement and spell responses, but always acknowledges a death or respawn', () => {
  const { g, player, enemy } = duel('azura');
  const audio = new CombatSound();
  const seen = new Set([player.id, enemy.id]);
  const listen = (tick: number, effects: Game['effects'] = []) => {
    g.tick = tick;
    g.effects = effects;
    return audio.tick(g, player, capture([], g, player, seen), player, () => {});
  };
  const event = { a: pt(0, 0), b: pt(100, 0), value: 0, from: player.id, to: player.id };
  const cast = { ...event, kind: 'cast' as const, primaryCast: true };
  player.vx = 10;
  expect(listen(1)).toBeUndefined();
  player.walk.x = 1;
  expect(listen(2)).toBe('move');
  player.walk.x = 0;
  expect(listen(3)).toBeUndefined();
  player.walk.x = 1;
  expect(listen(5 * HZ)).toBeUndefined();
  expect(listen(6 * HZ, [{ ...cast, from: enemy.id }])).toBeUndefined();
  expect(listen(6 * HZ + 1, [{ ...cast, primaryCast: false }])).toBeUndefined();
  expect(listen(7 * HZ, [cast])).toBe('cast');
  expect(listen(7 * HZ + 7, [cast])).toBeUndefined();
  expect(listen(12 * HZ, [cast])).toBeUndefined();
  expect(listen(13 * HZ, [{ ...event, kind: 'fall', to: enemy.id }])).toBe('kill');
  expect(listen(13 * HZ + 1, [{ ...event, kind: 'fall', from: enemy.id }])).toBe('death');
  expect(listen(21 * HZ, [{ ...event, kind: 'spawn' }])).toBe('select');
});

it('hides unseen launches, shows a visible hit, and expires it without drawing', () => {
  const { g, player, enemy } = duel('fee');
  const shot = { from: enemy.id, to: player.id, a: pt(0, 2000), b: pt(0, 0), value: 6 };
  g.effects = [
    { ...shot, kind: 'attack' },
    { ...shot, kind: 'hit', value: 90 },
  ];
  expect(capture([], g, player, new Set())).toHaveLength(0);
  const visible = new Set([player.id]);
  const active = capture([], g, player, visible);
  expect(active.map((e) => e.kind)).toEqual(['hit']);
  const audio = new CombatSound(),
    cues: SoundId[] = [];
  audio.tick(g, player, active, player, (id) => cues.push(id));
  expect(cues).toEqual(['hurt']);
  visible.add(enemy.id);
  const [flight] = capture([], g, player, visible);
  expect(phase(flight, g.tick + 3)).toBe(0.5);
  expect(phase(flight, g.tick + 6)).toBe(1);
  g.effects = [];
  g.tick += HZ;
  expect(capture(active, g, player, visible)).toHaveLength(0);
});

it('follows a visible arrow across the camera and keeps offscreen fights quiet', () => {
  const { g, player, enemy } = duel('fee');
  const shot = { from: player.id, to: enemy.id, a: pt(-600, 0), b: pt(1000, 0), value: 9 };
  g.effects = [
    { ...shot, kind: 'attack' },
    { ...shot, kind: 'hit', value: 125 },
    { ...shot, kind: 'fall' },
  ];
  const seen = new Set([player.id, enemy.id]);
  const active = capture([], g, undefined, seen);
  const calls: Parameters<PlaySound>[] = [];
  const play: PlaySound = (...args) => calls.push(args);
  const audio = new CombatSound();
  audio.tick(g, undefined, active, pt(8000, 8000), play);
  expect(calls).toHaveLength(0);
  audio.tick(g, undefined, active, pt(0, 0), play);
  expect(calls.map(([id]) => id)).toEqual(['bow', 'fallen', 'pierce']);
  expect(calls[0][2]).toBeLessThan(0);
  expect(calls[0][4]).toEqual({ seconds: 9 / HZ, pan: 1000 / 1500 });
  expect(calls[2][2]).toBeGreaterThan(0);
  expect(calls[2][5]).toBeCloseTo(1000 / 1500);

  calls.length = 0;
  const fog = capture([], g, player, new Set([player.id]));
  new CombatSound().tick(g, player, fog, player, play);
  expect(calls[0][4]).toBeUndefined();
  expect(calls.map(([id]) => id)).not.toContain('pierce');
});

it('keeps the strongest outgoing hit and the return hit when a wave lands together', () => {
  const { g, player, enemy } = duel('connie');
  const hit = {
    kind: 'hit' as const,
    from: player.id,
    to: enemy.id,
    a: pt(0, 0),
    b: pt(340, 0),
    value: 40,
  };
  g.effects = [
    hit,
    { ...hit, from: enemy.id, to: player.id, a: hit.b, b: hit.a, value: 145 },
    { ...hit, crit: true, value: 270 },
    hit,
  ];
  const active = capture([], g, player, new Set([player.id, enemy.id]));
  const sounds: SoundId[] = [];
  const audio = new CombatSound();
  audio.tick(g, player, active, player, (id) => sounds.push(id));
  expect(sounds).toEqual(['critical', 'hurt']);
  g.tick++;
  audio.tick(g, player, active, player, (id) => sounds.push(id));
  expect(sounds).toHaveLength(2);
});

it('pays a last-hit chime to the killer after the minion leaves the unit list', () => {
  const { g, player } = duel('lancelot');
  const step = () => g.step({ tick: g.tick, orders: [], leavers: [] });
  g.nextWaveTick = 0;
  step();
  const target = g.units.find((u) => u.team === 1 && u.kind === 'minion')!;
  Object.assign(target, { x: -120, z: 0, hp: 1, hold: true });
  Object.assign(player, { winding: target.id, releaseAt: g.tick + 1 });
  step();
  expect(g.get(target.id)).toBeUndefined();
  const seen = new Set(g.units.map((u) => u.id));
  const hear = (listener?: typeof player) => {
    const sounds: SoundId[] = [];
    const active = capture([], g, listener, seen);
    new CombatSound().tick(g, listener, active, player, (id) => sounds.push(id));
    return sounds;
  };
  expect(hear(player)).toContain('coin');
  expect(hear()).not.toContain('coin');
});

it('signals control once and distinguishes an item stasis from a timed revive', () => {
  const { g, player } = duel('efrigid');
  const audio = new CombatSound();
  const seen = new Set([player.id]);
  const effect = { from: player.id, to: player.id, a: pt(0, 0), b: pt(0, 0), value: 2 * HZ };
  const hear = (tick: number, effects: Game['effects'] = []) => {
    g.tick = tick;
    g.effects = effects;
    const sounds: SoundId[] = [];
    audio.tick(g, player, capture([], g, player, seen), player, (id) => sounds.push(id));
    return sounds;
  };
  player.root = HZ;
  expect(hear(1)).toEqual(['bind']);
  expect(hear(2)).toEqual([]);
  player.root = 0;
  expect(hear(HZ, [{ ...effect, kind: 'stasis' }])).toEqual(['stasis']);
  expect(hear(3 * HZ, [{ ...effect, kind: 'heal', value: 200 }])).toEqual(['restore']);
  // The listener may have missed the start of the stasis in fog of war.
  Object.assign(player, { hp: 100, chronoReviveHp: 300, chronoReviveAt: g.tick + 1 });
  g.step({ tick: g.tick, orders: [], leavers: [] });
  expect(hear(g.tick, g.effects)).toEqual(['revive']);
});

it('only gives a critical hit a directional cut when the attacker was visible', () => {
  const { g, player, enemy } = duel('fee');
  const f = new Radiance();
  const render = (x: number, visible: boolean) => {
    g.effects = [
      {
        kind: 'hit',
        from: enemy.id,
        to: player.id,
        a: pt(x, 0),
        b: pt(0, 0),
        value: 250,
        crit: true,
      },
    ];
    const seen = new Set([player.id]);
    if (visible) seen.add(enemy.id);
    const [hit] = capture([], g, player, seen);
    f.begin();
    impact(f, hit, 0.1, 1, world(hit.b));
    f.finish(1 / HZ);
    expect(vertices(f)).toBeGreaterThan(0);
    const geo = f.ink.mesh.geometry;
    const pos = geo.getAttribute('position');
    return Array.from({ length: geo.drawRange.count }, (_, i) => pos.getX(i));
  };
  expect(render(-500, false)).toEqual(render(500, false));
  expect(render(-500, true)).not.toEqual(render(500, true));
});

it('keeps fire breath visible with less motion and stops the windup when cancelled', () => {
  const { g, player, enemy } = duel('leif');
  const f = new Radiance();
  const draw = (reduce: boolean) => {
    f.begin(reduce);
    enchant(f, player, world(player), 2, Math.PI / 2);
    f.finish(2 / HZ);
    return vertices(f);
  };
  const idle = draw(false);
  Object.assign(player, { winding: enemy.id, attackAt: 0, releaseAt: 4 });
  expect(draw(false)).toBeGreaterThan(idle);
  player.cancelAttack();
  expect(draw(false)).toBe(idle);
  Object.assign(player, { wBreathTicks: 9, wBreathDx: 100 });
  const hash = g.checksum();
  const normal = draw(false);
  const reduced = draw(true);
  expect(reduced).toBeGreaterThan(idle);
  expect(reduced).toBeLessThan(normal);
  expect(f.ink.mesh.material.uniforms.seconds.value).toBe(0);
  expect(g.checksum()).toBe(hash);
});

it('keeps the charge warning at the full tower blast radius through its entire fuse', () => {
  const { g, player } = duel('connie');
  const tower = g.units.find((u) => u.kind === 'tower' && u.team !== player.team)!;
  g.zones.push({
    id: 1,
    kind: 'explosiveBomb',
    fromId: player.id,
    team: player.team,
    x: tower.x,
    z: tower.z,
    radius: 600,
    until: 4 * HZ,
    nextTick: 0,
    damage: 0,
    slowPct: 0,
    targetId: tower.id,
    stacks: 3,
  });
  const f = new Radiance();
  for (const now of [0, HZ * 2, HZ * 4 - 0.1]) {
    f.begin(true);
    fields(f, g, undefined, now, () => true);
    f.finish(now / HZ);
    expect(vertices(f)).toBeGreaterThan(0);
    const geo = f.ink.mesh.geometry;
    const pos = geo.getAttribute('position');
    let radius = 0;
    for (let i = 0; i < geo.drawRange.count; i++)
      radius = Math.max(radius, pos.getX(i) - tower.x / 100);
    expect(radius).toBeCloseTo(6);
  }
});

it('reserves the airborne scout for Fee and hides enemy sight markers from players', () => {
  const { g, player, enemy } = duel('fee');
  const bolton = g.heroes.find((u) => u.hero === 'bolton')!;
  const f = new Radiance();
  const sight = (caster: typeof player) => {
    g.zones = [
      {
        id: 1,
        kind: 'vision',
        fromId: caster.id,
        team: caster.team,
        x: 0,
        z: 0,
        radius: 500,
        until: 2 * HZ,
        nextTick: 0,
        damage: 0,
        slowPct: 0,
        targetId: -1,
      },
    ];
    f.begin();
    fields(f, g, undefined, 1, () => true);
    f.finish(1 / HZ);
    expect(vertices(f)).toBeGreaterThan(0);
    const geo = f.ink.mesh.geometry;
    const pos = geo.getAttribute('position');
    let height = 0;
    for (let i = 0; i < geo.drawRange.count; i++) height = Math.max(height, pos.getY(i));
    return height;
  };
  expect(sight(bolton)).toBeLessThan(0.2);
  expect(sight(player)).toBeGreaterThan(2);
  f.begin();
  fields(f, g, enemy, 1, () => true);
  f.finish(1 / HZ);
  expect(vertices(f)).toBe(0);
});

it('drops the dash trail the instant its caster disappears', () => {
  const { player } = duel('masamune');
  const trail = new DashTrail(),
    f = new Radiance();
  player.vx = 75;
  for (const visible of [true, false]) {
    trail.update(player, visible ? 1 : 2, visible);
    f.begin();
    trail.draw(f, world(player), 1.5);
    f.finish(0);
    expect(vertices(f) > 0).toBe(visible);
  }
});

it('keeps stationary and moving missile geometry finite and clears both meshes on idle frames', () => {
  const types: MissileKind[] = [
    'hawk',
    'crystalArrow',
    'volley',
    'beatDrop',
    'encore',
    'highNote',
    'iceShard',
    'iceShardShatter',
    'glacialClaw',
    'shuriken',
    'explosiveCharge',
    'busterShot',
    'volcanicFissure',
    'forgeRamIn',
    'forgeRamOut',
    'timeBomb',
    'undertowAxe',
    'shockingOrb',
  ];
  const f = new Radiance();
  for (const kind of types) {
    for (const d of [0, 400]) {
      const m: Missile = {
        id: 1,
        fromId: 1,
        team: 1,
        skillIndex: 0,
        rank: 1,
        kind,
        a: pt(0, 0),
        b: pt(0, d),
        head: pt(0, d / 2),
        speed: 1100,
        radius: 90,
        traveled: d / 2,
        maxRange: d,
        hit: new Set(),
        groupId: 0,
      };
      f.begin();
      projectile(f, m, 7.5, 0.5, true);
      f.finish(0.375);
      expect(vertices(f)).toBeGreaterThan(0);
    }
  }
  f.begin();
  f.finish(1);
  expect(vertices(f)).toBe(0);
});

it('gives each ability and weapon its own sound and separates every take with silence', () => {
  const ids = [...Object.values(abilities).flat(), ...Object.values(attacks)];
  expect(new Set(ids).size).toBe(heroIds.length * 5);
  for (const attack of Object.values(attacks)) {
    expect(variations).toHaveProperty(attack);
  }
  for (const id of ids) expect(regions[id]).toBeDefined();
  const clips = [...Object.values(regions), ...Object.values(variations).flat()];
  let end = 0;
  for (const [start, length] of clips.sort((a, b) => a[0] - b[0])) {
    expect(start - end).toBeGreaterThanOrEqual(0.06 * sampleRate);
    expect(length).toBeGreaterThan(0);
    end = start + length;
  }
  let voiceEnd = 0;
  for (const [start, length] of Object.values(voiceRegions).flatMap(Object.values)) {
    expect(start).toBeGreaterThan(voiceEnd);
    expect(length).toBeGreaterThan(0);
    voiceEnd = start + length;
  }
});

it.each(['interrupted', 'target in stasis'])('cancels the sword strike when %s', (reason) => {
  const { g, player, enemy } = duel('lancelot');
  const audio = new CombatSound();
  const cues: SoundId[] = [];
  const command = { type: 'cast' as const, index: 3, x: enemy.x, z: enemy.z };
  for (let tick = 0; tick < HZ; tick++) {
    if (tick === 2 && reason === 'target in stasis') enemy.stasis = HZ;
    else if (tick === 2) {
      player.casting = undefined;
      player.stun = HZ;
    }
    g.step({ tick, orders: tick === 0 ? [{ slot: 0, command }] : [], leavers: [] });
    const events = capture([], g, player, new Set([player.id, enemy.id]));
    expect(audio.tick(g, player, events, player, (id) => cues.push(id))).toBeUndefined();
  }
  expect(cues).toContain('charge');
  expect(cues).not.toContain('justice');
});

it('keeps High Note impacts distinct from echoes launched on the same tick', () => {
  const { g, player, enemy } = duel('azura');
  player.echoCount = 2;
  const audio = new CombatSound();
  const cues: SoundId[] = [];
  const releases: boolean[] = [];
  const command = { type: 'cast' as const, index: 0, x: 455, z: 0 };
  for (let tick = 0; tick < HZ; tick++) {
    g.step({ tick, orders: tick === 0 ? [{ slot: 0, command }] : [], leavers: [] });
    const effects = capture([], g, player, new Set([player.id, enemy.id]));
    for (const e of effects) if (e.kind === 'cast' && !e.landing) releases.push(!!e.primaryCast);
    audio.tick(g, player, effects, player, (id) => cues.push(id));
  }
  expect(releases).toEqual([true, false]);
  expect(cues.filter((id) => id === 'note')).toHaveLength(2);
  expect(cues.filter((id) => id === 'flower')).toHaveLength(2);
});

it('distinguishes a flying glacial claw from its teleport recast', () => {
  const { g, player, enemy } = duel('efrigid');
  const audio = new CombatSound();
  const cues: SoundId[] = [];
  for (let tick = 0; tick < 12; tick++) {
    const command = { type: 'cast' as const, index: 2, x: 800, z: 0 };
    g.step({ tick, orders: tick === 0 || tick === 10 ? [{ slot: 0, command }] : [], leavers: [] });
    audio.tick(g, player, capture([], g, player, new Set([player.id, enemy.id])), player, (id) =>
      cues.push(id),
    );
  }
  expect(cues.filter((id) => id === 'claw' || id === 'blink')).toEqual(['claw', 'blink']);
});
