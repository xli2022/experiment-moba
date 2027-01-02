import { it, expect } from 'vitest';
import { HZ } from '../src/game/commands';
import { Game } from '../src/game/game';
import { heroes } from '../src/game/heroes';
import { commentary, type Cue } from '../src/ui/commentaryBank';
import { handoff } from '../src/ui/dialogue';
import { live } from '../src/ui/liveBank';
import { Narrator, type Call } from '../src/ui/narration';
import { LiveCalls, secondsFor, isAnalyst } from '../src/ui/spoken';

function setup() {
  const g = new Game();
  const n = new Narrator(g);
  const mic = new LiveCalls();
  const h = g.heroes[0];
  const say = (title: string, cue: Cue, totals = [0, 0], gold = 0, custom: Partial<Call> = {}) => {
    const call = {
      ...n.current,
      title,
      cue,
      text: commentary[cue][2],
      focus: h,
      tick: g.tick,
      ...custom,
    };
    return mic.present(call, g, totals, gold);
  };
  return { g, n, h, say };
}
const words = (line: Call) =>
  line.speech?.parts.map((p) => {
    if (p.track !== 'live') return p.track;
    const take = Object.values(live).find(
      ([start, duration]) => start === p.start && duration === p.seconds,
    );
    expect(take?.[2]).toBe(p.analyst ? 1 : 0);
    return take?.[3];
  });

it('has usable segments for every hero pairing on either side, including mirrors', () => {
  let end = 0;
  for (const [start, length, , text] of Object.values(live)) {
    expect(start).toBeGreaterThanOrEqual(end);
    expect(length).toBeGreaterThan(0.15);
    expect(text.length).toBeGreaterThan(0);
    end = start + length;
  }
  const { g, say } = setup();
  for (const killer of g.heroes)
    for (const victim of g.heroes) {
      if (killer.team === victim.team) continue;
      const line = say('Takedown', 'fallen', [], 0, { report: { kind: 'kill', killer, victim } });
      expect(words(line)).toEqual([line.text]);
      expect(line.text).toContain(heroes[killer.hero].name);
      expect(line.text).toContain(heroes[victim.hero].name);
      if (killer.team === 0) {
        const question = say('Head to head', 'duelBack', [], 0, {
          report: { kind: 'duel', pair: [killer, victim], wins: [1, 1] },
        });
        expect(words(question)).toEqual([question.text]);
        expect(question.text).toContain('Blue’s ' + heroes[killer.hero].name);
        expect(question.text).toContain('Red’s ' + heroes[victim.hero].name);
      }
    }
  const [killer, victim] = [g.heroes[0], g.heroes[5]];
  victim.hero = killer.hero;
  const mirror = say('Takedown', 'fallen', [], 0, { report: { kind: 'kill', killer, victim } });
  expect(words(mirror)).toEqual(['Blue’s Fee beats Red’s Fee!']);
});

it('has named calls for both voices and stat reads for every hero in the draft', () => {
  const { g, say } = setup();
  for (const h of g.heroes) {
    const name = (h.team ? 'Red’s ' : 'Blue’s ') + heroes[h.hero].name;
    const other = g.heroes[h.team ? 0 : 5];
    const custom = {
      focus: h,
      report: { kind: 'kill' as const, killer: h, victim: other, chain: 2 },
    };
    for (const [title, cue] of [
      ['First blood', 'firstBlue'],
      ['First blood', 'firstLife'],
      ['In danger', 'low'],
      ['In danger', 'ccRead'],
      ['Level six', 'level'],
      ['Trade', 'traded'],
      ['Multi-kill', 'double'],
      ['Takedown', 'firstLife'],
      ['Player update', 'starPerfect'],
      ['Unspent gold', 'banking'],
      ['Farm check', 'farm'],
    ] as const) {
      g.tick += 150 * HZ;
      const line = say(title, cue, [], 0, custom);
      expect(line.text).toContain(name);
      expect(words(line)?.[0]).toContain(name);
    }
    const shutdown = say('Shutdown', 'fallen', [], 0, {
      report: { kind: 'kill', killer: other, victim: h },
    });
    expect(words(shutdown)?.[0]).toContain(name);
  }
});

it('never uses a Red recording for a hero drafted on Blue', () => {
  const { g, h, say } = setup();
  h.hero = 'connie';
  const line = say('Takedown', 'fallen', [], 0, {
    report: { kind: 'kill', killer: h, victim: g.heroes[6] },
  });
  expect(line.speech).toBeUndefined();
  expect(line.text).toBe(commentary.fallen[2]);
  expect(say('Farm check', 'farm').text).toBe(commentary.farm[2]);
  h.assists = 10;
  const milestone = say('Player milestone', 'watchConnieBlue', [], 0, {
    report: { kind: 'milestone', stat: 'assists' },
  });
  expect(milestone.text).toBe(
    'Let’s talk about Blue’s Connie for a second. That’s already 10 assists.',
  );
  expect(words(milestone)).toEqual(['plays', 'That’s already...', 'Ten.', 'Assists.']);
  expect(say('Player spotlight', 'starPerfect').text).toBe('0 kills, 0 deaths, 10 assists.');
});

it('rotates both named warnings and keeps the base takes available throughout the match', () => {
  const { g, say } = setup();
  const first = say('In danger', 'lowFee');
  g.tick += 10 * 60 * HZ;
  const second = say('In danger', 'lowAgain');
  g.tick += 10 * 60 * HZ;
  const third = say('In danger', 'lowFee');
  expect(words(first)).toEqual([live.risk0_fee[3]]);
  expect(words(second)).toEqual([live.save0_fee[3]]);
  expect(third.text).toBe(commentary.lowFee[2]);
  expect(third.speech).toBeUndefined();
});

it('makes recorded milestone, shutdown and local fight calls from the live numbers', () => {
  const { h, g, say } = setup();
  Object.assign(h, { kills: 5, assists: 10, cs: 100, level: 16 });
  for (const [stat, phrase] of [
    ['kills', '5 kills'],
    ['assists', '10 assists'],
    ['cs', '100 last hits'],
    ['level', 'Level 16'],
  ] as const) {
    const line = say('Player milestone', 'feeView', [], 0, { report: { kind: 'milestone', stat } });
    expect(line.text).toContain(phrase);
    expect(words(line)?.[0]).toContain('Blue’s Fee');
    expect(isAnalyst(line)).toBe(true);
  }
  const reward = say('Bounty', 'bounty', [], 0, {
    report: { kind: 'kill', killer: h, victim: g.heroes[6], bounty: 400 },
  });
  expect(reward.text).toBe('That shutdown’s worth 400 gold.');
  const recap = say('Fight recap', 'tradeCount', [22, 19], 0, {
    report: { kind: 'fight', kills: [1, 3] },
  });
  expect(recap.text).toBe('Red takes that fight, 3 to 1.');
  expect(words(recap)).toEqual(['Red takes that fight,', 'Three to one.']);
});

it('uses whole small scores and reads compound numbers, ties and red leads in the right order', () => {
  const { say } = setup();
  const first = say('Score check', 'killsBlue', [3, 2]);
  expect(first.text).toContain('3 to 2');
  expect(words(first)?.at(-1)).toBe('Three to two.');
  const second = say('Score check', 'killsRed', [17, 38]);
  expect(second.text).toMatch(/Red.*38 to 17/);
  expect(words(second)?.slice(1)).toEqual(['Thirty-eight to...', 'Seventeen.']);
  const third = say('Score check', 'tied', [5, 5]);
  expect(third.text).toMatch(/tied.*5 apiece/);
  expect(words(third)?.at(-1)).toBe('Five apiece.');
  expect(words(say('Score check', 'killsBlue', [100, 99]))?.slice(1)).toEqual([
    'one hundred,',
    'to',
    'ninety,',
    'Nine.',
  ]);
  expect(words(say('Score check', 'killsBlue', [21, 0]))?.slice(1)).toEqual([
    'Twenty-one to...',
    'Zero.',
  ]);
});

it('reads KDA with singulars and freezes the stats when speech starts', () => {
  const { h, say } = setup();
  Object.assign(h, { kills: 21, deaths: 1, assists: 7 });
  const line = say('Player spotlight', 'starPerfect');
  h.deaths = 2;
  expect(line.text).toBe('21 kills, 1 death, 7 assists.');
  expect(words(line)).toEqual(['Twenty-one.', 'Kills.', 'One death,', 'Seven assists.']);
  expect(isAnalyst(line)).toBe(true);
  expect(secondsFor(line)).toBeCloseTo(
    line.speech!.parts.reduce((t, p) => t + p.seconds + p.pause, 0),
    6,
  );
});

it('says exact gold, farm, streak and objective counts without reading formatted captions', () => {
  const { h, g, say } = setup();
  const money = say('Gold lead', 'moneyBlue', [1, 1], -2463);
  expect(money.text).toMatch(/Red.*2,463 gold/);
  expect(words(money)?.slice(1)).toEqual([
    'two thousand,',
    'four hundred,',
    'Sixty-three.',
    'Gold.',
  ]);
  h.cs = 128;
  const farm = say('Farm check', 'farm');
  expect(farm.text).toBe('Blue’s Fee is at 128 last hits.');
  expect(words(farm)).toEqual([
    'Blue’s Fee is at...',
    'one hundred,',
    'Twenty-eight.',
    'Last hits.',
  ]);
  h.spree = 7;
  const streak = say('Kill streak', 'rollBlue', [], 0, {
    report: { kind: 'kill', killer: h, victim: g.heroes[7] },
  });
  expect(streak.text).toBe('Blue’s Fee has 7 kills in a row.');
  g.drakes[1] = 2;
  expect(say('Dragon control', 'pitTwiceRed').text).toMatch(/Red.*2 to 0/);
});

it('lets the two voices ask about named opponents, then read the head-to-head', () => {
  const { h, g, say } = setup();
  const report: Call['report'] = { kind: 'duel', pair: [h, g.heroes[6]], wins: [1, 3] };
  const question = say('Head to head', 'duelBack', [], 0, { report });
  expect(question.text).toMatch(/Blue’s Fee.*Red’s Leif/);
  const reply = say('Head to head', 'duelUpRed', [], 0, { report });
  expect(reply.text).toMatch(/Red.*3 to 1/);
  expect(isAnalyst(reply)).not.toBe(isAnalyst(question));
  g.tick += 500 * HZ;
  expect(say('Head to head', 'duelOrder', [], 0, { report }).text).not.toBe(question.text);
});

it('hands a spoken gold update to the host for a question and back to the analyst', () => {
  const { g, say } = setup();
  const mic = new LiveCalls();
  const update = say('Gold lead', 'moneyBlue', [], 7543, { detail: 'Blue +7,543 gold' });
  expect(isAnalyst(update)).toBe(true);
  const played = new Map<Cue, number>([['convert', 0]]);
  g.tick = Math.ceil((secondsFor(update) + 0.3) * HZ);
  const question = mic.present(handoff(g, update, played)!, g, [], 7683);
  expect(question.text).toBe(commentary.goldAsk[2]);
  expect(question.detail).not.toContain('7,543');
  expect(isAnalyst(question)).toBe(false);
  g.tick += 3 * HZ;
  expect(handoff(g, question, played)?.cue).toBe('buyEdge');
});

it('asks how to spend a named player’s gold only while they still have it', () => {
  const { g, h, say } = setup();
  h.gold = 1640;
  const update = say('Unspent gold', 'banking');
  expect(update.text).toBe('Blue’s Fee has 1,640 gold to spend.');
  g.tick = Math.ceil((secondsFor(update) + 0.3) * HZ);
  const ask = handoff(g, update, new Map())!;
  expect(ask?.cue).toBe('shopAsk');
  expect(isAnalyst(ask)).toBe(false);
  g.tick += 3 * HZ;
  expect(handoff(g, ask, new Map())?.cue).toBe('buyNow');
  h.gold = 10;
  expect(handoff(g, ask, new Map())).toBeUndefined();
});

it('keeps the winning team and the kill leader distinct and finishes on the win', () => {
  const { g, n } = setup();
  g.tick = 800 * HZ;
  g.heroes[0].kills = 24;
  g.heroes[5].kills = 36;
  g.winner = 0;
  const end = n.tick()!;
  expect(end.title).toBe('Victory');
  expect(end.text).toMatch(/Red.*36 to 24.*Blue wins/);
  expect(words(end)?.at(-1)).toBe('original');
  expect(secondsFor(end)).toBeGreaterThan(commentary[end.cue][1]);
});

it('lets a live event interrupt the actual spoken score using the opposite voice', () => {
  const { g, n } = setup();
  g.tick = 115 * HZ;
  g.heroes[0].kills = 12;
  g.heroes[0].earned += 350;
  const line = n.tick()!;
  expect(line.text).toContain('12 to 0');
  expect(isAnalyst(line)).toBe(true);
  g.tick += HZ;
  g.effects = [{ kind: 'fall', from: 5, to: 0, value: 0, a: g.heroes[5], b: g.heroes[0] }];
  const cut = n.tick()!;
  expect(cut.interrupt).toBe(true);
  expect(isAnalyst(cut)).toBe(false);
  expect(cut.text).toContain('Red’s Connie');
});
