import { expect, it } from 'vitest';
import { HZ } from '../src/game/commands';
import { Game } from '../src/game/game';
import { pt } from '../src/game/map';
import { recording, type Cue } from '../src/ui/commentaryBank';
import { type Call, Narrator } from '../src/ui/narration';
import { Storylines } from '../src/ui/storylines';

function match() {
  const g = new Game();
  const story = new Storylines(g);
  const blue = g.heroes[0],
    red = g.heroes[5];
  const mid = pt(0, 0);
  let current: Call = { ...new Narrator(g).current, focus: mid };
  const heard = new Map<Cue, number>();
  function at(seconds: number) {
    g.tick = seconds * HZ;
    story.update();
  }
  function speak(seconds: number) {
    at(seconds);
    const next = story.next(current, heard, true);
    if (next) {
      current = next;
      heard.set(next.cue, g.tick);
    }
    return next;
  }
  return { g, story, blue, red, mid, at, speak };
}

it('remembers first blood after a death to someone else and a rematch much later', () => {
  const { g, story, blue, red, mid, at, speak } = match();
  red.hero = blue.hero;
  at(65);
  story.kill(red, blue, mid);
  at(140);
  story.kill(g.heroes[6], blue, pt(3400, 2500));
  Object.assign(blue, mid);
  Object.assign(red, mid);
  const setup = speak(305)!;
  expect(setup).toMatchObject({
    cue: 'firstAgain',
    detail: 'Blue’s Fee 0–1 Red’s Fee · since 01:05',
  });
  red.x += 2100;
  const reply = speak(309)!;
  expect(reply.cue).toBe('firstForRed');
  expect(recording(reply.cue)).not.toBe(recording(setup.cue));
  at(355);
  story.kill(blue, red, mid);
  expect(speak(359)).toMatchObject({
    cue: 'firstPayback',
    detail: 'Blue’s Fee 1–1 Red’s Fee · since 01:05',
  });
  Object.assign(red, mid);
  expect(speak(440)?.cue).toBe('rivalFee');
  expect(speak(444)?.cue).toBe('firstEven');
  expect(speak(551)).toBeUndefined();
});

it('cancels an outdated answer when the matchup changes during the question', () => {
  const { story, blue, red, mid, at, speak } = match();
  at(65);
  story.kill(red, blue, mid);
  Object.assign(blue, mid);
  Object.assign(red, mid);
  expect(speak(170)?.cue).toBe('firstAgain');
  at(171);
  story.kill(blue, red, mid);
  expect(speak(174)).toBeUndefined();
});

it('recalls a clean fight at its original location and then a reversal there', () => {
  const { g, story, blue, red, mid, at, speak } = match();
  at(60);
  Object.assign(blue, mid);
  story.kill(blue, red, blue);
  at(65);
  story.kill(blue, g.heroes[6], pt(800, -250));
  blue.x = 4000;
  expect(speak(130)).toBeUndefined();
  Object.assign(g.heroes[3], mid);
  Object.assign(g.heroes[7], mid);
  expect(speak(135)).toMatchObject({ cue: 'rememberMid', detail: '01:00 · Blue 2–0 Red here' });
  expect(speak(139)?.cue).toBe('fightCleanBlue');
  at(204);
  story.kill(red, g.heroes[1], mid);
  at(210);
  story.kill(red, g.heroes[2], mid);
  expect(speak(214)?.cue).toBe('turnAskBack');
  expect(speak(218)?.cue).toBe('fightSwapRed');
});

it('links a won fight to a nearby tower, and tracks which team controlled the last drake', () => {
  const { g, story, blue, red, mid, at, speak } = match();
  at(115);
  story.kill(red, blue, mid);
  at(123);
  story.kill(red, g.heroes[1], mid);
  at(135);
  story.capture(1, pt(950, 1000), true);
  expect(speak(140)).toMatchObject({
    cue: 'convertFight',
    detail: 'Red · 2–0 at 01:55 · turret at 02:15',
  });
  at(180);
  story.capture(1, mid, false, true);
  g.drakes[1]++;
  at(520);
  story.capture(0, mid, false, true);
  g.drakes[0]++;
  expect(speak(524)).toMatchObject({
    cue: 'pitBackBlue',
    detail: 'Drakes · Blue 1–1 Red · previous at 03:00',
  });
});

it('builds a comeback from an earlier deficit through parity, the lead and victory', () => {
  const { story, blue, red, at, speak } = match();
  red.earned += 2300;
  at(180);
  blue.earned += 1450;
  expect(speak(195)).toBeUndefined();
  expect(speak(225)?.cue).toBe('chipBlue');
  blue.earned += 400;
  expect(speak(229)?.cue).toBe('cameNear');
  blue.earned += 450;
  expect(speak(300)?.cue).toBe('evenBlue');
  expect(speak(304)?.cue).toBe('cameEqual');
  blue.earned += 900;
  expect(speak(360)).toMatchObject({
    cue: 'goldBigBlue',
    detail: 'Blue gold · −2,300 at 03:00 → +900 now',
  });
  expect(speak(364)?.cue).toBe('cameThree');
  expect(speak(450)?.title).not.toBe('Gold comeback');
  expect(story.ending(0)).toEqual({
    cue: 'winBackBlue',
    detail: 'Blue trailed by 2,300 gold at 03:00.',
  });
  expect(story.ending(1).cue).toBe('victoryRed');
});

it('distinguishes a tied kill score from a small gold swing', () => {
  const { g, blue, red, at, speak } = match();
  blue.kills = g.heroes[1].kills = 2;
  red.earned += 650;
  at(101);
  red.kills = g.heroes[7].kills = 2;
  blue.earned += 1300;
  expect(speak(170)?.cue).toBe('killEvenRed');
  expect(speak(174)?.cue).toBe('cameKills');
  expect(speak(260)).toBeUndefined();
});

it('credits assists and changes the reply if a teammate overtakes the player', () => {
  const { g, blue, at, speak } = match();
  blue.assists = 5;
  blue.deaths = 1;
  g.heroes[1].kills = 3;
  g.heroes[2].kills = 3;
  at(140);
  expect(speak(160)).toMatchObject({ cue: 'watchFeeBlue', detail: 'Blue’s Fee · 0/1/5 K/D/A' });
  g.heroes[3].assists = 6;
  expect(speak(164)?.cue).toBe('starInvolved');
});

it('follows a player from a rough start to a second streak and never reuses a spotlight', () => {
  const { story, red, blue, at, speak } = match();
  blue.deaths = 2;
  at(70);
  blue.spree = blue.kills = 3;
  expect(speak(160)?.cue).toBe('watchFeeBlue');
  expect(speak(164)?.cue).toBe('brokeStart');
  story.stopped.add(blue.id);
  blue.deaths = 3;
  blue.kills = 6;
  at(365);
  story.kill(blue, red, blue);
  expect(speak(370)).toMatchObject({
    cue: 'returnForm',
    detail: 'Blue’s Fee · 3/2/0 at 02:40 → 6/3/0 now',
  });
  expect(speak(540)).toBeUndefined();
});

it('recognizes a farm recovery against the other marksman regardless of support farm or seat order', () => {
  const { g, red, blue, at, speak } = match();
  const support = g.heroes[7];
  support.cs = 37;
  [g.heroes[5], g.heroes[7]] = [support, red];
  blue.cs = 14;
  red.cs = 23;
  at(150);
  blue.cs = 41;
  red.cs = 35;
  expect(speak(210)).toMatchObject({
    cue: 'watchFeeBlue',
    detail: 'Blue’s Fee · −9 last hits at 02:30 → +6 now',
  });
  expect(speak(214)?.cue).toBe('takeFarm');
});

it('lets a real takedown preempt a history question and drops its reply', () => {
  const g = new Game();
  const n = new Narrator(g);
  const mid = pt(0, 0);
  const fall = { kind: 'fall' as const, from: 0, to: 5, a: mid, b: mid, value: 0 };
  g.tick = 70 * HZ;
  g.effects = [fall];
  expect(n.tick()?.title).toBe('First blood');
  g.effects = [];
  g.tick += 5 * HZ;
  n.tick();
  g.tick = 180 * HZ;
  Object.assign(g.heroes[0], mid);
  Object.assign(g.heroes[5], mid);
  expect(n.tick()?.cue).toBe('firstAgain');
  g.tick += HZ;
  g.effects = [{ ...fall, from: 7, to: 1 }];
  expect(n.tick()).toMatchObject({ title: 'Takedown', interrupt: true });
  g.tick += 4 * HZ;
  g.effects = [];
  expect(n.tick()?.cue).not.toBe('firstForBlue');
});

it('carries a saved Nexus into the counterattack and victory, then resets in a fresh match', () => {
  const g = new Game();
  const n = new Narrator(g);
  const [ours, theirs] = g.cores;
  g.tick = ours.lastHit = 620 * HZ;
  ours.hp = ours.max * 0.3;
  n.tick();
  g.tick = theirs.lastHit = 680 * HZ;
  theirs.hp = theirs.max * 0.9;
  expect(n.tick()?.cue).toBe('threatBackBlue');
  g.tick += 10 * HZ;
  g.winner = 0;
  expect(n.tick()).toMatchObject({ cue: 'winHoldBlue', detail: expect.stringContaining('10:20') });
  const other = new Game();
  const next = new Narrator(other);
  other.tick = 700 * HZ;
  other.winner = 0;
  expect(next.tick()).toMatchObject({ cue: 'victoryBlue', detail: '' });
});

it('updates the comeback reply if the gold lead flips between speakers', () => {
  const { blue, red, at, speak } = match();
  blue.earned += 1600;
  at(120);
  red.earned += 1000;
  expect(speak(166)?.cue).toBe('chipRed');
  red.earned += 1200;
  expect(speak(170)).toMatchObject({
    cue: 'cameTwo',
    detail: 'Red gold · −1,600 at 02:00 → +600 now',
  });
});

it('separates simultaneous fights and attributes the lead change to the team that won the fight', () => {
  const { g, story, blue, red, mid, at, speak } = match();
  blue.earned += 1700;
  at(120);
  red.earned += 1300;
  at(201);
  story.kill(red, blue, mid);
  at(205);
  story.kill(g.heroes[2], g.heroes[6], pt(-4000, 4000));
  at(207);
  story.kill(red, g.heroes[3], mid);
  red.earned += 1000;
  expect(speak(212)?.cue).toBe('fightTurnRed');
  expect(speak(216)?.cue).toBe('wonBack');
  expect(story.fights.map((f) => f.kills)).toEqual([
    [0, 2],
    [1, 0],
  ]);
});

it('closes the first blood story with the right hero, their final score and the actual winner', () => {
  const { story, blue, red, mid, at } = match();
  at(90);
  story.kill(blue, red, mid);
  at(260);
  story.kill(red, blue, mid);
  Object.assign(blue, { kills: 4, deaths: 3, assists: 6 });
  expect(story.ending(1)).toEqual({
    cue: 'winAnswerRed',
    detail: 'Blue’s Fee got the opener at 01:30 and finished 4/3/6.',
  });
  expect(story.ending(0).cue).toBe('winOpenBlue');
});
