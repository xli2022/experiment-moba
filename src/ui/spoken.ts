import { HZ } from '../game/commands';
import { shutdown, type Game, type Unit } from '../game/game';
import { commentary, recording, type Cue } from './commentaryBank';
import { live } from './liveBank';
import type { Call } from './narration';

// Keep match facts separate from the caption. They follow the play if a
// different voice cuts in, and are read only when the line goes on air.
export type Report =
  | { kind: 'kill'; killer: Unit; victim: Unit; chain?: number; bounty?: number }
  | { kind: 'milestone'; stat: 'kills' | 'assists' | 'cs' | 'level' }
  | { kind: 'duel'; pair: [Unit, Unit]; wins: [number, number] }
  | { kind: 'fight'; kills: [number, number] }
  | { kind: 'gold'; team: number; peak: number }
  | { kind: 'farm'; margin: number }
  | { kind: 'compare'; other: Unit };

export type Track = ReturnType<typeof recording> | 'live';
export type Segment = {
  track: Track;
  start: number;
  seconds: number;
  analyst: boolean;
  pause: number;
};
export type Speech = { parts: Segment[]; duration: number };
export type RecordedCall = Call & { speech: Speech };
export function forPlayback(line: Call): RecordedCall {
  const speech = line.speech ?? {
    parts: original(line.cue).parts,
    duration: commentary[line.cue][1],
  };
  return { ...line, speech };
}

export const secondsFor = (c: Call) => c.speech?.duration ?? commentary[c.cue][1];
export const isAnalyst = (c: Call) =>
  c.speech?.parts.at(-1)?.analyst ?? recording(c.cue) === 'analyst';

type Phrase = { text: string; parts: Segment[] };
const part = (key: string, pause = 0): Phrase => {
  const [start, seconds, role, text] = live[key as keyof typeof live];
  return {
    text: text.replace(/\.\.\.$/, ''),
    parts: [{ track: 'live', start, seconds, analyst: role === 1, pause }],
  };
};
// The shuffled draft can put a hero on a side without a matching recording.
// Keep the original call in those cases.
const namedPart = (key: string) => (key in live ? part(key) : undefined);
function original(cue: Cue, pause = 0): Phrase {
  const [start, seconds, text] = commentary[cue];
  const track = recording(cue);
  return { text, parts: [{ track, start, seconds, analyst: track === 'analyst', pause }] };
}
function join(...phrases: Phrase[]): Phrase {
  const words = phrases.map((p) => p.text).join(' ');
  return {
    text: /[.!?]$/.test(words) ? words : words + '.',
    parts: phrases.flatMap((p) => p.parts),
  };
}

// Most scores need just two recorded phrases ("fourteen to", "nine").
// Hundreds, thousands and compound tens use the matching open inflection.
function numberParts(n: number, to = false): string[] {
  const keys: string[] = [];
  if (n >= 1000) {
    const thousands = Math.floor(n / 1000);
    if (thousands < 10) keys.push('g' + thousands);
    else keys.push(...numberParts(thousands), 'thousand');
    n %= 1000;
  }
  if (n >= 100) {
    keys.push('h' + Math.floor(n / 100));
    n %= 100;
  }
  if (n > 20 && n < 70 && n % 10 !== 0) {
    const together = (to ? 'toward' : 'whole') + n;
    if (together in live) return [...keys, together];
  }
  if (n > 20 && n % 10 !== 0) {
    keys.push('t' + (n - (n % 10)));
    n %= 10;
  }
  if (n || !keys.length) keys.push((to && n ? 'to' : 'n') + n);
  else if (to) keys.push('toWord');
  return keys;
}
const digits = (n: number) => n.toLocaleString('en-US');
function count(
  n: number,
  unit?: 'gold' | 'lastHits' | 'straight' | 'bank' | 'each' | 'kills' | 'assists',
  pause = 0,
): Phrase {
  if (unit === 'each' && n >= 1 && n <= 10)
    return { text: n + ' apiece', parts: part('tie' + n, pause).parts };
  const keys = numberParts(n);
  if (unit) keys.push(unit === 'lastHits' && n === 1 ? 'lastHit' : unit);
  const parts = keys.map((k, i) => part(k, i === keys.length - 1 ? pause : 0).parts[0]);
  const noun = unit
    ? live[keys.at(-1)! as keyof typeof live][3].toLowerCase().replace(/[.]$/, '')
    : '';
  return { text: digits(n) + (noun ? ' ' + noun : ''), parts };
}
function score(a: number, b: number): Phrase {
  const keys =
    a > b && a <= 8 ? ['pair' + a + '_' + b] : [...numberParts(a, true), ...numberParts(b)];
  return { text: `${a} to ${b}`, parts: keys.map((k) => part(k).parts[0]) };
}
function record(h: Unit): Phrase {
  const stats = [
    [h.kills, 'kill', 'k'],
    [h.deaths, 'death', 'd'],
    [h.assists, 'assist', 'a'],
  ] as const;
  const words = stats.map(([n, name]) => `${n} ${name}${n === 1 ? '' : 's'}`);
  const parts = stats.flatMap(([n, name, key], i) => {
    const clips = n < 20 ? [key + n] : [...numberParts(n), name + 's'];
    return clips.map((k, j) => part(k, j === clips.length - 1 && i < 2 ? 0.085 : 0).parts[0]);
  });
  return { text: words.join(', ') + '.', parts };
}
const id = (h: Unit) => `${h.team}_${h.hero}`;
function teamScore(blue: number, red: number, prefix: string, tied: string): Phrase {
  if (blue === red) return join(part(tied), count(blue, 'each'));
  const team = blue > red ? 0 : 1;
  return join(part(prefix + team, 0.045), score(Math.max(blue, red), Math.min(blue, red)));
}

export class LiveCalls {
  private heard = new Set<string>();
  private scoreTurns = 0;
  private goldTurns = 0;
  private lastStreak = -Infinity;
  private lastStat = -Infinity;

  // Composition is synchronous and local. The simulation never waits for audio.
  present(line: Call, game: Game, totals: number[], gold: number): Call {
    const phrase = this.choose(line, game, totals, gold);
    if (!phrase) return line;
    // Several different cues can resolve to the very same named recording.
    // Retire that wording for the match and let the other takes be heard.
    if (this.heard.has(phrase.text) && line.title !== 'Victory') return line;
    if (line.title === 'Kill streak') this.lastStreak = game.tick;
    this.heard.add(phrase.text);
    const parts = phrase.parts;
    const duration = parts.reduce((t, p) => t + p.seconds + p.pause, 0);
    if (line.priority === 0) this.lastStat = game.tick;
    return { ...line, text: phrase.text, speech: { parts, duration } };
  }

  private choose(line: Call, game: Game, totals: number[], gold: number): Phrase | undefined {
    const { cue, title, focus, report } = line;
    const analyst = recording(cue) === 'analyst';
    const h = 'kind' in focus && focus.kind === 'hero' ? (focus as Unit) : undefined;
    const [blue, red] = totals;
    if (title === 'Victory') {
      // When the scores disagree, give the winning Nexus call the last word.
      if (blue !== red && game.winner !== (blue > red ? 0 : 1)) {
        const kills = teamScore(blue, red, 'past', 'allSquare');
        kills.parts.at(-1)!.pause = 0.18;
        return join(kills, original(cue));
      }
      const final =
        blue === red
          ? teamScore(blue, red, 'score', 'allSquare')
          : join(
              part('final' + (blue > red ? 0 : 1), 0.06),
              score(Math.max(blue, red), Math.min(blue, red)),
            );
      return join(original(cue, 0.24), final);
    }
    if (report?.kind === 'kill') {
      const { killer, victim } = report;
      const k = id(killer);
      if (title === 'Bounty' && report.bounty)
        return join(part('bonus'), count(report.bounty, 'gold'));
      if (!analyst && title === 'Trade') return namedPart('trade' + k);
      if (!analyst && title === 'Multi-kill' && report.chain === 2) return namedPart('double' + k);
      if (!analyst && title === 'Shutdown') return namedPart('shut' + id(victim));
      if (title === 'First blood') return namedPart((analyst ? 'first' : 'open') + k);
      if (title === 'Takedown' || title === 'Rematch' || title === 'Turnaround') {
        if (analyst) return namedPart('get' + k);
        return namedPart(`out${k}_${victim.hero}`);
      }
      if (
        title === 'Kill streak' &&
        'run' + k in live &&
        killer.spree >= 3 &&
        !line.interrupt &&
        game.tick - this.lastStreak > 16 * HZ
      )
        return join(part('run' + k), count(killer.spree, 'straight'));
    }
    if (h && title === 'In danger') {
      const named = namedPart((analyst ? 'save' : 'risk') + id(h));
      if (!line.interrupt && named && this.heard.has(named.text))
        return namedPart((analyst ? 'risk' : 'save') + id(h));
      return named;
    }
    if (h && title === 'Level six') return namedPart('six' + id(h));

    if (title === 'Score check' || (title === 'Kill comeback' && analyst))
      return teamScore(
        blue,
        red,
        ['score', 'scoreAlt', 'lookScore', 'aheadKills'][this.scoreTurns++ % 4],
        this.scoreTurns % 2 ? 'allSquare' : 'all',
      );
    if (title === 'Gold lead' && Math.abs(gold) >= 250) {
      const key = gold > 0 ? '0' : '1';
      return join(
        part((cue.startsWith('flip') ? 'ahead' : this.goldTurns++ % 2 ? 'hasGold' : 'gold') + key),
        count(Math.abs(gold), 'gold'),
      );
    }
    if (title === 'Dragon control')
      return teamScore(
        game.drakes[0],
        game.drakes[1],
        game.drakes[0] + game.drakes[1] > 3 ? 'onDrakes' : 'dragon',
        'dragonTie',
      );
    if (report?.kind === 'gold' && analyst) {
      const lead = report.team === 0 ? gold : -gold;
      if (lead < -225) return join(part('gap'), count(-lead, 'gold'));
      if (Math.abs(lead) <= 225)
        return join(part('down' + report.team), count(report.peak, 'gold'));
      return join(part('swing'), count(report.peak + lead, 'gold'));
    }
    if (report?.kind === 'duel') {
      const [a, b] = report.pair;
      if (title === 'Head to head' && !analyst) {
        if (cue === 'firstAgain' || cue === 'duelAgain') return;
        return namedPart(`duel_${a.hero}_${b.hero}`);
      }
      if (analyst && (cue === 'firstForBlue' || cue === 'firstForRed')) {
        const leader = report.wins[0] > report.wins[1] ? a : b;
        if (!('player' + id(leader) in live)) return;
        return join(part('player' + id(leader), 0.1), score(Math.max(...report.wins), 0));
      }
      if (analyst && title === 'Head to head' && !cue.startsWith('duelAgain'))
        return teamScore(
          ...report.wins,
          report.wins[0] + report.wins[1] >= 5
            ? 'favorite'
            : report.wins[0] + report.wins[1] > 2
              ? 'duel'
              : 'edge',
          'levelDuel',
        );
    }
    if (report?.kind === 'fight' && analyst)
      return teamScore(
        ...report.kills,
        title === 'Earlier fight' ? 'had' : title === 'Fight recap' ? 'win' : 'fightScore',
        'levelDuel',
      );
    if (!h) return;
    const player = id(h);
    const named = 'player' + player in live;
    if (report?.kind === 'milestone') {
      const { stat } = report;
      // The host has a full introduction for each hero on either team.
      // Where the analyst lacks a name clip, let them answer with the stat.
      if (!named) {
        const intro = original(cue, 0.22);
        if (stat === 'level') return join(intro, part('level'), count(h.level));
        return join(intro, part('farm'), count(h[stat], stat === 'cs' ? 'lastHits' : stat));
      }
      if (stat === 'level')
        return join(part('player' + player, 0.08), part('level'), count(h.level));
      if (stat === 'cs') return join(part('run' + player), count(h.cs, 'lastHits'));
      if (stat === 'assists' && h.assists < 20)
        return join(part('run' + player), {
          ...part('a' + h.assists),
          text: h.assists + ' assists.',
        });
      return join(part('stat' + player), count(h[stat], stat));
    }
    if (analyst && report?.kind === 'farm')
      return join(
        part(report.margin > 10 ? 'lastHitLead' : 'farmLead'),
        count(report.margin, 'lastHits'),
      );
    if (analyst && ['Player spotlight', 'Player update', 'First blood revisited'].includes(title)) {
      if (cue === 'starFarm') return join(part('farm'), count(h.cs, 'lastHits'));
      if (cue === 'starRich') return join(part('earned', 0.05), count(h.earned, 'gold'));
      const stats =
        title === 'Player spotlight' || !named
          ? record(h)
          : join(part('player' + player, 0.08), record(h));
      // Keep the analyst's explanation when it connects today's line to an earlier play.
      if (
        [
          'returnForm',
          'firstBoss',
          'firstStill',
          'firstLost',
          'brokeStart',
          'recoverRun',
          'earlyReturn',
          'killsRecover',
          'starSetups',
          'starSupport',
        ].includes(cue)
      ) {
        stats.parts.at(-1)!.pause = 0.19;
        return join(stats, original(cue));
      }
      return stats;
    }
    if (!named) return;
    if (title === 'Farm check') return join(part('stat' + player), count(h.cs, 'lastHits'));
    if (game.tick - this.lastStat < 14 * HZ) return;
    if (title === 'Bounty watch' && h.spree >= 3) {
      const name = part('player' + player, 0.1);
      name.text = name.text.replace(/,$/, '.');
      return join(name, part('bonus'), count(shutdown(h.spree), 'gold'));
    }
    if (title === 'Unspent gold') return join(part('run' + player), count(h.gold, 'bank'));
    if (title === 'Farm' && report?.kind === 'compare')
      return join(
        part('player' + player, 0.08),
        part('inFarm', 0.05),
        score(h.cs, report.other.cs),
      );
    if (title === 'Level lead') return join(part('stat' + player), part('level'), count(h.level));
  }
}
