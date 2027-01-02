import { expect, it, vi } from 'vitest';
import { HZ, lineup } from '../src/game/commands';
import { type Effect, Game } from '../src/game/game';
import { heroes, heroIds } from '../src/game/heroes';
import { near, pt } from '../src/game/map';
import { capture } from '../src/render/impacts';
import { randomSource } from '../src/render/pattern';
import { CombatSound, type SoundId } from '../src/ui/combatSound';
import { commentary, original, plays, analyst, recording } from '../src/ui/commentaryBank';
import { isAnalyst, secondsFor } from '../src/ui/spoken';
import { live } from '../src/ui/liveBank';
import { FightPacing } from '../src/ui/commentaryPacing';
import { Narrator, observationGame } from '../src/ui/narration';

function event(kind: Effect['kind'], from: number, to: number, value = 0): Effect {
  return { kind, from, to, value, a: pt(100, 200), b: pt(300, 400) };
}

it('rotates all 16 balanced observer matchups without repeating the same teams in reverse', () => {
  let previous = '';
  const sides = new Set<string>();
  const random = randomSource(4881);
  // Drawing from opposite ends forces a potential repeat at the cycle boundary.
  for (const draw of [() => 0, () => 0.999, random]) {
    const seen = new Set<string>();
    for (let i = 0; i < 16; i++) {
      const g = observationGame(draw);
      expect(g.heroes.map((h) => h.hero).sort()).toEqual([...heroIds].sort());
      const teams = [0, 1].map((side) => g.heroes.filter((h) => h.team === side));
      for (const team of teams) {
        expect(team.every((h) => h.bot && h.name === heroes[h.hero].name)).toBe(true);
        expect(new Set(team.map((h) => heroes[h.hero].kit)).size).toBe(5);
        expect(team.every((h) => h.lane === heroes[h.hero].defaultLane)).toBe(true);
      }
      const rosters = teams.map((team) =>
        team
          .map((h) => h.hero)
          .sort()
          .join(','),
      );
      sides.add(rosters[0]);
      const pairing = rosters.sort().join('|');
      expect(pairing).not.toBe(previous);
      expect(seen.has(pairing)).toBe(false);
      previous = pairing;
      seen.add(pairing);

      const n = new Narrator(g, randomSource(i));
      const bottom = g.heroes.filter((h) => h.lane === 2);
      const support = teams[0].find((h) => heroes[h.hero].kit === 'support')!;
      let sawBottom = false;
      for (g.tick = 1; g.tick < 53 * HZ; g.tick++) {
        const line = n.tick();
        if (!line) continue;
        if (line.title === 'Bottom lane') {
          sawBottom = true;
          expect(n.focus).toBe(support);
          for (const h of bottom) expect(line.detail).toContain(h.name);
        }
        if (line.cue === 'support') {
          expect(support.hero).toBe('azura');
          expect(teams[0].some((h) => h.hero === 'fee')).toBe(true);
        } else {
          const named = g.heroes.find((h) => line.text.includes(h.name));
          if (named) expect(n.focus).toBe(named);
        }
      }
      expect(sawBottom).toBe(true);
    }
  }
  expect(sides.size).toBe(32);
});

it('watches a bot match without taking a seat or changing simulation state', () => {
  // This rotation reaches both the first minion clash and an early mid-lane fight.
  // In other rotations a fight can take priority and preempt the minion call.
  const seats = lineup();
  const g = new Game([...seats.slice(1, 5), seats[0], ...seats.slice(7), ...seats.slice(5, 7)]);
  const other = new Game(g.heroes.map(({ name, hero, bot }) => ({ name, hero, bot })));
  const narrator = new Narrator(g, randomSource(17));
  const calls = [narrator.current];
  expect(narrator.current.text).toContain('Blue versus Red');
  for (let tick = 0; tick < 65 * HZ; tick++) {
    const frame = { tick, orders: [], leavers: [] };
    g.step(frame);
    other.step(frame);
    const line = narrator.tick();
    if (line) calls.push(line);
  }
  expect(g.checksum()).toBe(other.checksum());
  expect(calls.map((line) => line.title)).toEqual(
    expect.arrayContaining(['Opening', 'Bottom lane', 'First wave', 'First clash']),
  );
  expect(calls[1].cue in analyst).toBe(true);
  expect(calls.find((line) => line.title === 'Bottom lane')?.focus).toBe(
    g.heroes.find((h) => h.hero === 'azura'),
  );
  expect(calls.find((line) => line.title === 'Top lane')?.detail).toMatch(/Blue’s .* vs. Red’s /);
  for (let i = 1; i < calls.length; i++) {
    const prev = calls[i - 1];
    const line = calls[i];
    const gap = (line.tick - prev.tick) / HZ - secondsFor(prev);
    if (line.interrupt) {
      expect(gap).toBeLessThan(0);
      expect(isAnalyst(line)).not.toBe(isAnalyst(prev));
    } else {
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(2.5);
    }
    if (line.speech) {
      const [part] = line.speech.parts;
      const take = Object.values(live).find(([start]) => start === part.start);
      expect(take?.[3]).toBe(line.text);
    } else {
      expect(line.text).toBe(commentary[line.cue][2]);
    }
  }
  expect(calls.every((line) => line.focus && !line.text.includes('undefined'))).toBe(true);
});

it('calls the actual fight location, gives kills priority and distinguishes mirror picks', () => {
  const g = new Game();
  const narrator = new Narrator(g);
  const [a, b] = [g.heroes[0], g.heroes[5]];
  b.hero = a.hero;
  Object.assign(b, { x: 0, z: 0, hp: 42 });
  g.tick = 71 * HZ;
  g.effects = [event('hit', a.id, b.id, 105)];
  const warning = narrator.tick();
  expect(warning?.title).toBe('In danger');
  expect(warning?.detail).toContain('Red’s Fee · 42 HP in mid lane');
  expect(warning?.text).not.toMatch(/42|damage/);
  g.tick++;
  g.effects = [event('fall', a.id, b.id), { ...event('cast', a.id, a.id, 3), primaryCast: true }];
  expect(narrator.tick()).toBeUndefined();
  g.tick += 3 * HZ;
  g.effects = [];
  const first = narrator.tick();
  expect(first?.title).toBe('First blood');
  expect(first?.detail).toMatch(/Blue’s Fee.*Red’s Fee/);
  expect(first?.text).toBe('Blue’s Fee draws first blood!');
  expect(narrator.focus).toEqual(pt(300, 400));
  expect(narrator.tick()).toBeUndefined();
  g.tick += 6 * HZ;
  a.spree = 2;
  g.effects = [event('fall', a.id, 6)];
  expect(narrator.tick()?.title).toBe('Multi-kill');
  g.tick += 12 * HZ;
  a.spree = 3;
  g.effects = [event('fall', a.id, 7)];
  expect(narrator.tick()?.title).toBe('Kill streak');
  g.tick += 7 * HZ;
  a.spree = 0;
  g.effects = [event('fall', 8, a.id)];
  expect(narrator.tick()).toMatchObject({
    title: 'Shutdown',
    detail: expect.stringContaining('+300 gold'),
  });
});

it('matches each new hero’s ability calls to their own spells', () => {
  for (const seat of [5, 6, 7, 8, 9]) {
    for (const [index, suffix] of ['Q', 'W', 'E', 'Ult'].entries()) {
      const g = new Game();
      const narrator = new Narrator(g);
      const caster = g.heroes[seat];
      const hero = heroes[caster.hero];
      Object.assign(caster, pt(0, 0));
      Object.assign(g.heroes[0], pt(0, 0));
      g.tick = 70 * HZ;
      g.effects = [{ ...event('cast', seat, seat, index), primaryCast: true }];
      const line = narrator.tick();
      expect(line?.cue).toBe(caster.hero + suffix);
      expect(line?.detail).toBe(`Red’s ${hero.name} · ${hero.skills[index].name}`);
    }
  }
});

it('ignores echoes, expires old calls and never queues a victory behind another event', () => {
  const g = new Game();
  const narrator = new Narrator(g);
  g.tick = 70 * HZ;
  const cast = event('cast', 0, 0, 3);
  g.effects = [cast];
  expect(narrator.tick()?.title).not.toBe('Ultimate');
  g.tick += 5 * HZ;
  cast.primaryCast = true;
  expect(narrator.tick()?.detail).toContain(heroes[g.heroes[0].hero].skills[3].name);
  g.tick++;
  g.effects = [event('fall', 0, 5)];
  expect(narrator.tick()).toBeUndefined();
  g.tick += 5 * HZ;
  g.effects = [];
  expect(narrator.tick()?.title).not.toBe('First blood');
  g.tick += 5 * HZ;
  g.effects = [event('objective', 5, 9999, 5)];
  expect(narrator.tick()?.text).toContain('Red slays Baron');
  g.tick++;
  g.winner = 0;
  expect(narrator.tick()?.text).toMatch(/Red Nexus falls.*Blue wins/);
  expect(narrator.focus).toBe(g.cores[1]);
  expect(narrator.tick()).toBeUndefined();
});

it('keeps whole recorded phrases aligned with their captions and leaves room for the payoff', () => {
  const captions = Object.values(commentary).map(([, , text]) => text);
  expect(new Set(captions).size).toBe(captions.length);
  for (const bank of [original, plays, analyst]) {
    let end = 0;
    for (const [start, duration, words] of Object.values(bank)) {
      expect(start).toBeGreaterThanOrEqual(end);
      expect(words).toMatch(/[.!?]$/);
      expect(duration).toBeGreaterThan(0.7);
      end = start + duration;
    }
  }
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 70 * HZ;
  g.effects = [event('fall', 0, 5)];
  const opening = n.tick()!;
  g.tick += HZ;
  g.effects = [event('fall', 6, 0)];
  expect(n.tick()).toBeUndefined();
  g.effects = [];
  g.tick = opening.tick + Math.floor(secondsFor(opening) * HZ);
  expect(n.tick()).toBeUndefined();
  g.tick += HZ;
  expect(n.tick()).toMatchObject({ title: 'Trade', cue: 'tradedRed' });
});

it('holds the camera on a collapsing Nexus without starting a last-second warning', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 800 * HZ;
  const core = g.cores[0];
  core.hp = 70;
  core.lastHit = g.tick;
  g.effects = [event('hit', 6, core.id, 200)];
  expect(n.tick()).toBeUndefined();
  expect(n.focus).toBe(core);
  g.tick++;
  g.winner = 1;
  expect(n.tick()?.cue).toBe('victoryRed');
});

it('stays on the spoken subject through the final hit until the victory call', () => {
  const g = new Game();
  const n = new Narrator(g);
  const player = g.heroes[6];
  g.tick = 800 * HZ;
  player.level = 6;
  g.effects = [event('level', player.id, player.id, 6)];
  expect(n.tick()?.title).toBe('Level six');
  const core = g.cores[0];
  g.tick++;
  core.hp = 70;
  core.lastHit = g.tick;
  g.effects = [event('hit', 6, core.id, 200)];
  expect(n.tick()).toBeUndefined();
  expect(n.focus).toBe(player);
  g.tick++;
  g.winner = 1;
  expect(n.tick()?.title).toBe('Victory');
  expect(n.focus).toBe(core);
});

it('cuts to the reported kill even while another fight continues, then follows the next target', () => {
  const g = new Game();
  const n = new Narrator(g);
  const [a, b, c, d] = [g.heroes[0], g.heroes[5], g.heroes[1], g.heroes[6]];
  Object.assign(a, pt(100, 0));
  Object.assign(b, pt(0, 0));
  Object.assign(c, pt(5100, 4800));
  Object.assign(d, pt(5400, 4800));
  g.tick = 100 * HZ;
  g.effects = [event('hit', a.id, b.id, 60)];
  expect(n.tick()?.focus).toBe(b);

  // The result is a fixed impact point, even if the killer moves on.
  g.tick += 15 * HZ;
  b.damageLog[a.id] = g.tick;
  g.effects = [event('hit', a.id, b.id, 50), { ...event('fall', c.id, 7), b: pt(c.x, c.z) }];
  const result = n.tick()!;
  expect(result.title).toBe('First blood');
  expect(n.focus).toBe(result.focus);
  expect(n.focus).toEqual(pt(5100, 4800));
  c.x += 300;
  g.tick++;
  g.effects = [];
  expect(n.tick()).toBeUndefined();
  expect(n.focus).toEqual(pt(5100, 4800));

  g.tick += 8 * HZ;
  g.effects = [event('hit', c.id, d.id, 80)];
  n.tick();
  expect(n.focus).toBe(d);
});

it('shows the named level-up even during the hold after changing lanes', () => {
  const g = new Game();
  const n = new Narrator(g);
  Object.assign(g.heroes[0], pt(0, 0));
  Object.assign(g.heroes[5], pt(200, 0));
  g.tick = 100 * HZ;
  g.effects = [event('hit', 0, 5, 42)];
  n.tick();
  expect(n.focus).toBe(g.heroes[5]);
  g.tick += 8 * HZ;
  g.heroes[6].level = 6;
  g.effects = [event('level', 6, 6)];
  expect(n.tick()?.text).toContain('Red’s Leif');
  expect(n.focus).toBe(g.heroes[6]);
});

it('never substitutes a nearby fight for a player the casters are following', () => {
  const g = new Game();
  const n = new Narrator(g);
  const [a, b] = [g.heroes[0], g.heroes[5]];
  Object.assign(a, pt(0, 0));
  Object.assign(b, pt(250, 0));
  g.tick = 100 * HZ;
  b.damageLog[a.id] = g.tick - 3;
  g.heroes[6].level = 6;
  g.effects = [event('level', 6, 6)];
  expect(n.tick()?.title).toBe('Level six');
  expect(n.focus).toBe(g.heroes[6]);

  // A new exchange starts while the level-up call is still playing.
  g.tick++;
  a.winding = b.id;
  g.effects = [event('hit', a.id, b.id, 30)];
  g.heroes[6].x -= 20;
  expect(n.tick()).toBeUndefined();
  expect(n.focus).toBe(g.heroes[6]);
});

it('does not follow a recalled hero back to the fountain', () => {
  const g = new Game();
  const n = new Narrator(g);
  const hero = g.heroes.find((h) => h === n.focus)!;
  Object.assign(hero, pt(500, 100), { recall: 1 });
  g.tick++;
  n.tick();
  Object.assign(hero, pt(-6800, 6800), { recall: 0 });
  g.tick++;
  n.tick();
  expect(n.focus).toEqual(pt(500, 100));
});

it('drops a queued level-up when the player recalls before the handoff', () => {
  const g = new Game();
  const n = new Narrator(g);
  const player = g.heroes[6];
  player.level = 6;
  g.tick = Math.floor(secondsFor(n.current) * HZ);
  g.effects = [event('level', player.id, player.id, 6)];
  expect(n.tick()).toBeUndefined();
  g.tick += HZ;
  g.effects = [event('recall', player.id, player.id)];
  expect(n.tick()?.title).toBe('Analysis');
  expect(n.focus).not.toBe(player);
});

it('keeps a level-up call on the field when it coincides with the last tick of recall', () => {
  const g = new Game();
  const n = new Narrator(g);
  const hero = g.heroes.find((h) => h === n.focus)!;
  Object.assign(hero, pt(300, 0), { level: 6, recall: 1 });
  g.tick = 100 * HZ;
  g.effects = [event('level', hero.id, hero.id, 6)];
  expect(n.tick()?.title).toBe('Level six');
  g.step({ tick: g.tick, orders: [], leavers: [] });
  n.tick();
  expect(hero.inFountain).toBe(true);
  expect(n.focus).toEqual(pt(300, 0));
});

it('resumes the call if the Nexus survives the finishing push', () => {
  const g = new Game();
  const n = new Narrator(g);
  const core = g.cores[1];
  core.hp = 650;
  g.tick = core.lastHit = 1200 * HZ;
  expect(n.tick()).toBeUndefined();
  g.tick += 1.2 * HZ;
  core.lastHit = g.tick;
  const call = n.tick();
  expect(call?.title).toBe('Base defense');
  expect(call?.focus).toBe(core);
  g.tick++;
  g.winner = 0;
  expect(n.tick()?.cue).toBe('victoryBlue');
});

it('only calls an escape when the threatened hero survives and breaks contact', () => {
  const g = new Game();
  const n = new Narrator(g);
  const v = g.heroes[5];
  Object.assign(v, { x: 0, z: 0, hp: 50 });
  Object.assign(g.heroes[0], { x: 200, z: 0 });
  g.tick = 70 * HZ;
  v.lastHit = g.tick;
  g.effects = [event('hit', 0, 5, 90)];
  expect(n.tick()?.title).toBe('In danger');
  g.effects = [];
  g.tick += 3 * HZ;
  const blocked = n.tick();
  expect(blocked?.title).not.toBe('Escape');
  const second = new Narrator(g);
  g.effects = [event('hit', 0, 5, 90)];
  expect(second.tick()?.title).toBe('In danger');
  g.heroes[0].x = 2200;
  g.effects = [];
  g.tick += 3 * HZ;
  expect(second.tick()?.title).toBe('Escape');
});

it('distinguishes a low-health reversal from a trade elsewhere on the map', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 80 * HZ;
  g.effects = [event('fall', 1, 5)];
  n.tick();
  g.tick += 5 * HZ;
  g.effects = [{ ...event('fall', 7, 4), b: pt(3400, 1000) }];
  expect(n.tick()?.title).toBe('Takedown');
  g.tick += 11 * HZ;
  g.heroes[0].hp = 10;
  g.heroes[0].damageLog[6] = g.tick - 1;
  g.effects = [event('fall', 0, 6)];
  expect(n.tick()).toMatchObject({ title: 'Turnaround', cue: 'reversalBlue' });
});

it('reports a triple after a double and rotates repeated takedown calls in a mirror matchup', () => {
  const g = new Game();
  g.heroes[5].hero = g.heroes[0].hero;
  const n = new Narrator(g);
  const calls = [];
  g.tick = 80 * HZ;
  for (const v of [5, 6, 7]) {
    g.effects = [event('fall', 0, v)];
    calls.push(n.tick()?.cue);
    g.tick += 5 * HZ;
  }
  expect(calls).toEqual(['firstBlue', 'double', 'triple']);
  const takes = new Set();
  for (let i = 0; i < 4; i++) {
    g.tick += 20 * HZ;
    g.effects = [event('fall', 0, 5)];
    const line = n.tick()!;
    expect(line.title).toBe('Takedown');
    if (i === 0) expect(line.text).toBe('Blue’s Fee beats Red’s Fee!');
    else expect(line.text).not.toContain('Fee');
    takes.add(line.text);
  }
  expect(takes.size).toBe(4);
});

it('follows first blood with the bonus and remembers the rematch between those two heroes', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 80 * HZ;
  g.effects = [event('fall', 0, 6)];
  expect(n.tick()?.cue).toBe('firstBlue');
  g.tick += 7 * HZ;
  g.effects = [];
  expect(n.tick()?.cue).toBe('bonus');
  g.tick += 25 * HZ;
  g.effects = [event('fall', 6, 0)];
  expect(n.tick()).toMatchObject({
    title: 'Rematch',
    detail: 'Red’s Leif takes down Blue’s Fee',
  });
});

it('varies execution calls and avoids repeating them during a rapid collapse', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 120 * HZ;
  const calls = [];
  for (const victim of [5, 6, 7, 8, 9]) {
    g.effects = [event('fall', g.towers[0].id, victim)];
    const line = n.tick();
    calls.push(line?.title === 'Execution' ? line.cue : undefined);
    g.tick += 7 * HZ;
  }
  expect(calls).toEqual(['execTower', undefined, 'execution', undefined, 'denial']);
});

it('uses a quiet moment to explain when the gold and kill leads disagree', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.heroes[0].kills = 4;
  g.heroes[5].earned += 800;
  g.tick = 120 * HZ;
  expect(n.tick()).toMatchObject({ cue: 'oddRed', detail: 'Red +800 gold' });
  g.tick += 90 * HZ;
  g.heroes[0].earned += 1700;
  expect(n.tick()).toMatchObject({ cue: 'flipBlue', detail: 'Blue +900 gold' });
});

it('lets both voices breathe during a lull with varied gaps and no overlapping lines', () => {
  const g = new Game();
  const n = new Narrator(g, randomSource(9));
  const lines = [n.current];
  for (g.tick = 1; g.tick < 150 * HZ; g.tick++) {
    const line = n.tick();
    if (line) lines.push(line);
  }
  const analysis = lines.filter((l) => recording(l.cue) === 'analyst');
  expect(analysis.length).toBeGreaterThan(8);
  expect(lines.length - analysis.length).toBeGreaterThan(8);
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const previous = lines[i - 1];
    gaps.push((lines[i].tick - previous.tick) / HZ - secondsFor(previous));
    expect(lines[i].cue).not.toBe(previous.cue);
  }
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0);
  expect(Math.min(...gaps)).toBeLessThan(0.4);
  expect(Math.max(...gaps)).toBeGreaterThan(1.3);
  expect(Math.max(...gaps)).toBeLessThan(2.5);
  expect(new Set(gaps.map((v) => Math.round(v * 10))).size).toBeGreaterThan(8);
});

it('samples the gap once per line and lets an urgent play shorten a planned rest', () => {
  const g = new Game();
  const random = vi.fn(() => 0.95);
  const n = new Narrator(g, random);
  g.tick = 140 * HZ;
  const quiet = n.tick()!;
  const after = quiet.tick + Math.ceil((secondsFor(quiet) + 0.2) * HZ);
  random.mockClear();
  for (g.tick++; g.tick < after; g.tick++) expect(n.tick()).toBeUndefined();
  expect(random).not.toHaveBeenCalled();
  g.effects = [event('fall', 5, 0)];
  const result = n.tick()!;
  expect(result.title).toBe('First blood');
  expect(result.interrupt).toBeFalsy();
  expect(random).toHaveBeenCalledOnce();
});

it(
  'keeps a half-hour bot broadcast varied and follows each call on air',
  { tags: 'simulation', timeout: 90000 },
  () => {
    const seats = lineup();
    // This rotation plays over 30 minutes with fights across all three lanes.
    const g = new Game([...seats.slice(1, 5), seats[0], ...seats.slice(7), ...seats.slice(5, 7)]);
    const n = new Narrator(g, randomSource(2027));
    const seen = new Map<string, number>();
    const quiet: number[] = [],
      hectic: number[] = [];
    let calls = 0,
      recent = 0;
    let previous = n.current;
    let subject = previous.focus;
    while (g.tick < 30 * 60 * HZ && g.winner === -1) {
      g.step({ tick: g.tick, orders: [], leavers: [] });
      const line = n.tick();
      if (!line) {
        const hero = g.heroes.find((h) => h === subject);
        if (hero && (!hero.alive || hero.recall)) subject = pt(hero.x, hero.z);
        if (g.tick - previous.tick < secondsFor(previous) * HZ && !near(n.focus, subject, 1))
          throw new Error(`Camera left ${previous.title} at tick ${g.tick}`);
        continue;
      }
      expect(n.focus).toBe(line.focus);
      subject = line.focus;
      const gap = (line.tick - previous.tick) / HZ - secondsFor(previous);
      if (line.interrupt) {
        expect(gap).toBeLessThan(0);
        expect(isAnalyst(line)).not.toBe(isAnalyst(previous));
      } else if (line.title !== 'Victory') {
        expect(gap).toBeGreaterThanOrEqual(0);
        if (previous.intensity === 0) quiet.push(gap);
        if (previous.intensity === 3) hectic.push(gap);
      }
      if (line.report?.kind === 'milestone') {
        const player = g.heroes.find((h) => h === n.focus)!;
        expect(line.text).toContain(heroes[player.hero].name);
        expect(line.text).toContain(String(player[line.report.stat]));
      }
      if (line.title === 'Dragon watch')
        expect(g.camps.some((c) => c.type === 'dragon' && near(c, n.focus, 100))).toBe(true);
      if (line.cue === 'aliveBlue' || line.cue === 'aliveRed') {
        const team = line.cue === 'aliveBlue' ? 0 : 1;
        expect(g.heroes.filter((h) => h.team === team && h.alive)).toEqual([n.focus]);
      }
      if (line.tick - (seen.get(line.text) ?? -Infinity) < 5 * 60 * HZ) recent++;
      seen.set(line.text, line.tick);
      previous = line;
      calls++;
    }
    expect(g.tick).toBe(30 * 60 * HZ);
    expect(calls).toBeGreaterThan(450);
    expect(seen.size / calls).toBeGreaterThan(0.9);
    expect(recent / calls).toBeLessThan(0.01);
    const average = (gaps: number[]) => gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    expect(average(quiet)).toBeGreaterThan(2 * average(hectic));
  },
);

it('lets a live takedown take the next turn ahead of analysis and drops stale warnings', () => {
  const g = new Game();
  const n = new Narrator(g);
  const start = 100 * HZ;
  g.tick = start;
  g.effects = [event('fall', 0, 5)];
  const first = n.tick()!;
  g.tick += HZ;
  g.heroes[6].hp = 5;
  g.effects = [event('hit', 1, 6, 200)];
  expect(n.tick()).toBeUndefined();
  g.tick += Math.floor(HZ / 2);
  g.effects = [event('fall', 1, 6)];
  expect(n.tick()).toBeUndefined();
  g.effects = [];
  g.tick = start + Math.ceil((secondsFor(first) + 0.15) * HZ);
  expect(n.tick()?.title).toBe('Takedown');
});

it('rechecks health before airing a queued warning and skips it after a rescue', () => {
  for (const rescued of [false, true]) {
    const g = new Game();
    const n = new Narrator(g);
    const victim = g.heroes[6];
    g.tick = 100 * HZ;
    g.effects = [event('fall', 0, 5)];
    const first = n.tick()!;
    g.tick += Math.floor((secondsFor(first) - 0.12) * HZ);
    victim.hp = 50;
    g.effects = [event('hit', 1, victim.id, 200)];
    expect(n.tick()).toBeUndefined();

    g.tick = first.tick + Math.ceil((secondsFor(first) + 0.32) * HZ);
    g.effects = [];
    victim.hp = rescued ? victim.max : 26;
    const next = n.tick()!;
    if (rescued) expect(next.title).not.toBe('In danger');
    else {
      expect(next.title).toBe('In danger');
      expect(next.detail).toContain('Red’s Leif · 26 HP');
    }
  }
});

it.each(['Crowd control', 'Tower dive'])('checks that a queued %s is still happening', (title) => {
  for (const resolved of [false, true]) {
    const g = new Game();
    const n = new Narrator(g, () => 0);
    const attacker = g.heroes[0];
    const victim = g.heroes[5];
    const tower = g.towers.find((t) => t.team === victim.team)!;
    Object.assign(attacker, pt(0, 0));
    Object.assign(victim, pt(90, 0));
    n.current = { ...n.current, tick: 100 * HZ, focus: victim };
    const end = n.current.tick + Math.ceil(secondsFor(n.current) * HZ);
    g.tick = end - 4;
    if (title === 'Crowd control') victim.stun = 2 * HZ;
    else tower.target = attacker.id;
    g.effects = [event('hit', attacker.id, victim.id, 55)];
    expect(n.tick()).toBeUndefined();

    g.effects = [];
    g.tick = end + 8;
    if (resolved) {
      victim.stun = 0;
      tower.target = -1;
    }
    const call = n.tick();
    if (resolved) expect(call?.title).not.toBe(title);
    else expect(call?.title).toBe(title);
  }
});

it('drops an interruption that has gone stale but keeps the result', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 100 * HZ;
  n.current = { ...n.current, tick: g.tick, cue: 'sustain', text: commentary.sustain[2] };
  g.tick++;
  g.effects = [event('fall', 5, 0)];
  expect(n.tick()).toBeUndefined();
  g.effects = [];
  g.tick += 4 * HZ;
  expect(n.tick()).toBeUndefined();
  g.tick = n.current.tick + Math.ceil((commentary.sustain[1] + 0.15) * HZ);
  expect(n.tick()?.cue).toBe('firstRed');
});

it.each(['duel', 'team fight', 'Nexus siege', 'repeated push'])(
  'keeps a two-minute %s fresh and continuous',
  (kind) => {
    const g = new Game();
    const n = new Narrator(g, randomSource(37));
    const core = g.cores[1];
    const push = kind === 'Nexus siege' || kind === 'repeated push';
    const here = kind === 'duel' ? [g.heroes[0], g.heroes[5]] : g.heroes;
    for (const h of here) {
      const focus = push ? core : pt(0, 0);
      Object.assign(h, { x: focus.x, z: focus.z, level: 12, gold: 50 });
      h.ranks[3] = 1;
    }
    const calls = [];
    for (let i = 0; i < 120 * HZ; i++) {
      g.tick = 1200 * HZ + i;
      if (push) {
        // The defenders buy nine seconds every time they clear a wave.
        if (kind === 'repeated push' && i % (24 * HZ) >= 15 * HZ) g.effects = [];
        else {
          core.hp = Math.round(core.max * (1 - i / (125 * HZ)));
          core.lastHit = g.tick;
          g.effects = [event('hit', 0, core.id, 44)];
        }
      } else {
        const attacker = here[i % here.length],
          target = here[(i + here.length / 2) % here.length];
        target.damageLog[attacker.id] = target.lastHeroHit = g.tick;
        target.hp = Math.round(target.max * (target.team === 1 ? 0.58 : 0.8));
        g.effects = [event('hit', attacker.id, target.id, 55)];
      }
      const line = n.tick();
      if (line) calls.push(line);
    }
    expect(calls.length).toBeGreaterThan(37);
    expect(new Set(calls.map((line) => line.text)).size).toBe(calls.length);
    let switches = 0;
    for (let i = 1; i < calls.length; i++) {
      const a = calls[i - 1],
        b = calls[i];
      if (isAnalyst(a) !== isAnalyst(b)) switches++;
      const gap = (b.tick - a.tick) / HZ - secondsFor(a);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(a.intensity ? 1.5 : 2.5);
    }
    expect(switches).toBeGreaterThan(calls.length * 0.65);
    if (kind === 'repeated push')
      expect(calls.map((l) => l.cue)).toEqual(expect.arrayContaining(['relief', 'backAtIt']));
  },
);

it('answers a trade using the health at the handoff and lets a kill cancel the question', () => {
  for (const result of ['blue', 'red', 'kill', 'disengage']) {
    const g = new Game();
    const n = new Narrator(g);
    const blue = g.heroes[0],
      red = g.heroes[5];
    for (const h of [blue, red]) Object.assign(h, pt(0, 0));
    g.tick = 200 * HZ;
    red.hp = Math.floor(red.max * 0.6);
    red.damageLog[blue.id] = g.tick;
    g.effects = [event('hit', blue.id, red.id, 70)];
    const opening = n.tick()!;
    g.tick += Math.ceil((secondsFor(opening) + 0.9) * HZ);
    red.damageLog[blue.id] = g.tick;
    const question = n.tick()!;
    expect(question.cue).toBe('tradeAsk');
    g.tick += Math.ceil((secondsFor(question) + 0.5) * HZ);
    if (result === 'red') blue.hp = Math.floor(blue.max * 0.3);
    if (result !== 'disengage') blue.damageLog[red.id] = g.tick;
    g.effects = result === 'kill' ? [event('fall', red.id, blue.id)] : [];
    const response = n.tick()!;
    if (result === 'kill') expect(response.cue).toBe('firstRed');
    else if (result === 'disengage')
      expect(['tradeBlue', 'tradeRed', 'tradeEqual']).not.toContain(response.cue);
    else expect(response.cue).toBe(result === 'blue' ? 'tradeBlue' : 'tradeRed');
  }
});

it('lets either voice cut in on a result but protects the payoff', () => {
  for (const cue of ['sustain', 'moneyBlue'] as const) {
    const g = new Game();
    const n = new Narrator(g);
    g.tick = 120 * HZ;
    n.current = { ...n.current, tick: g.tick, cue, text: commentary[cue][2] };
    g.tick += 1.25 * HZ;
    g.effects = [event('fall', 5, 0)];
    const cut = n.tick()!;
    expect(cut).toMatchObject({ title: 'First blood', interrupt: true, intensity: 3, team: 1 });
    expect(n.focus).toEqual(pt(300, 400));
    expect(recording(cut.cue) === 'analyst').not.toBe(recording(cue) === 'analyst');
    expect(cut.text).toContain('Red');
    const take = isAnalyst(cut) ? live.first1_connie : live.open1_connie;
    expect(cut.text).toBe(take[3]);
    expect(secondsFor(cut)).toBe(take[1]);
    expect(cut.speech?.parts[0].start).toBe(take[0]);
    g.tick += HZ;
    g.effects = [event('fall', 1, 6)];
    expect(n.tick()).toBeUndefined();
    g.tick = cut.tick + Math.ceil((secondsFor(cut) + 0.15) * HZ);
    g.effects = [];
    expect(n.tick()).toMatchObject({ title: 'Trade', team: 0 });
  }
});

it('keeps a small trade under the conversation and breaks in on critical health', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 120 * HZ;
  const [a, b] = [g.heroes[0], g.heroes[5]];
  Object.assign(a, pt(100, 0));
  Object.assign(b, pt(0, 0));
  n.current = { ...n.current, tick: g.tick, cue: 'farm', text: commentary.farm[2] };
  g.tick += 1.25 * HZ;
  g.effects = [event('hit', 0, 5, 15)];
  expect(n.tick()).toBeUndefined();
  g.tick += 0.25 * HZ;
  b.hp = 15;
  g.effects = [event('hit', 0, 5, 200)];
  const call = n.tick()!;
  expect(call).toMatchObject({ title: 'In danger', interrupt: true, focus: b });
  expect(recording(call.cue)).toBe('analyst');
});

it('finishes the last word before a kill and ignores a stale warning', () => {
  const g = new Game();
  const n = new Narrator(g);
  g.tick = 100 * HZ;
  n.current = { ...n.current, tick: g.tick, cue: 'sustain', text: commentary.sustain[2] };
  g.tick += Math.floor((commentary.sustain[1] - 0.2) * HZ);
  g.effects = [event('fall', 0, 5)];
  expect(n.tick()).toBeUndefined();
  g.tick += 0.4 * HZ;
  g.effects = [];
  const call = n.tick()!;
  expect(call.cue).toBe('firstBlue');
  expect(call.interrupt).toBeFalsy();
});

it('builds from a trade to a team fight and cools down locally', () => {
  const g = new Game();
  const pacing = new FightPacing(g);
  const [a, b] = [g.heroes[0], g.heroes[5]];
  const here = pt(200, 400);
  expect(pacing.level(here)).toBe(0);
  pacing.record('hit', a, here, b, 40);
  expect(pacing.level(here)).toBe(1);
  g.tick += HZ;
  pacing.record('ultimate', b, here);
  expect(pacing.level(here)).toBe(2);
  pacing.record('hit', g.heroes[1], here, g.heroes[6], 90);
  pacing.record('hit', g.heroes[2], here, b, 80);
  expect(pacing.level(here)).toBe(3);
  expect(pacing.level(pt(5000, 5000))).toBe(0);
  g.tick += 4 * HZ;
  expect(pacing.level(here)).toBe(1);
  g.tick += 3 * HZ;
  expect(pacing.level(here)).toBe(0);
});

it('uses neutral camera audio and no private gold, even outside Blue vision', () => {
  const g = new Game();
  const enemy = g.heroes[5];
  expect(g.visible(0, enemy)).toBe(false);
  g.effects = [
    { ...event('attack', 5, 0), a: enemy },
    event('gold', 0, 0, 200),
    event('gold', 5, 5, 200),
  ];
  const active = capture([], g, undefined, new Set(g.units.map((u) => u.id)));
  expect(active.map((e) => e.kind)).toEqual(['attack']);
  const audio = new CombatSound();
  const sounds: SoundId[] = [];
  const play = (id: SoundId) => sounds.push(id);
  expect(audio.tick(g, undefined, active, enemy, play)).toBeUndefined();
  expect(sounds).toHaveLength(1);
  audio.tick(g, undefined, active, g.heroes[0], play);
  expect(sounds).toHaveLength(1);
});
