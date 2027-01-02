import { HZ } from '../game/commands';
import type { Unit } from '../game/game';
import type { HeroId } from '../game/heroes';
import { near, teamNames, type Point } from '../game/map';
import { commentary, type Cue } from './commentaryBank';
import { byTeam, hero, who, laneAt, laneOpponent } from './coverage';
import type { Report } from './spoken';
import { clock } from './matchTime';
import type { Call } from './narration';
import { MatchHistory } from './matchHistory';

const named: Record<HeroId, [Cue, Cue, Cue]> = {
  fee: ['watchFeeBlue', 'watchFeeRed', 'rivalFee'],
  azura: ['watchAzuraBlue', 'watchAzuraRed', 'rivalAzura'],
  lancelot: ['watchLanceBlue', 'watchLanceRed', 'rivalLance'],
  masamune: ['watchMasaBlue', 'watchMasaRed', 'rivalMasa'],
  efrigid: ['watchIceBlue', 'watchIceRed', 'rivalIce'],
  connie: ['watchConnieBlue', 'watchConnieRed', 'rivalConnie'],
  leif: ['watchLeifBlue', 'watchLeifRed', 'rivalLeif'],
  yan: ['watchYanBlue', 'watchYanRed', 'rivalYan'],
  hogan: ['watchHoganBlue', 'watchHoganRed', 'rivalHogan'],
  bolton: ['watchBoltonBlue', 'watchBoltonRed', 'rivalBolton'],
};
const formatNumber = (amount: number) => amount.toLocaleString('en-US');
const kda = (h: Unit) => `${h.kills}/${h.deaths}/${h.assists}`;
const threshold = 1200;
type Story = {
  key: string;
  topic?: string;
  spotlight?: Unit;
  report?: Report;
  title: string;
  detail: string;
  focus: Point;
  rank: number;
  lines: Cue[];
  answers?: Cue[];
};

// Propose stories from current evidence, never queue their text. To answer
// a caster we must still be able to make the same case at the next handoff.
export class Storylines extends MatchHistory {
  private told = new Set<string>();
  private last = new Map<string, number>();
  private lastStory = -Infinity;
  private spotlights = new Map<number, { tick: number; score: string; kills: number }>();
  private reply?: { key: string; tick: number };

  answering(current: Call) {
    return this.reply?.tick === current.tick;
  }

  next(current: Call, played: ReadonlyMap<Cue, number>, canCut: boolean): Call | undefined {
    const { tick } = this.game;
    const answer =
      this.reply?.tick === current.tick && tick - current.tick < 6 * HZ
        ? this.reply.key
        : undefined;
    this.reply = undefined;
    const since = (tick - this.lastStory) / HZ;
    if (!answer && (tick < 90 * HZ || since < 14)) return;
    const ideas: Story[] = [];
    this.rivalries(ideas, current, answer);
    this.battles(ideas, current);
    this.comebacks(ideas, current);
    this.performances(ideas, current);
    const unused = (lines: Cue[]) => lines.find((c) => !played.has(c));
    for (const idea of ideas.sort((a, b) => b.rank - a.rank)) {
      const topic = idea.topic ?? idea.key;
      const responding = answer === topic;
      if (!responding) {
        if (answer || this.told.has(idea.key)) continue;
        if (idea.rank < 90 && (since < 30 || current.priority >= 2)) continue;
        if (tick - (this.last.get(idea.title) ?? -Infinity) < (idea.rank >= 95 ? 24 : 55) * HZ)
          continue;
        if (!canCut && !near(current.focus, idea.focus, 1550)) continue;
      }
      const cue = unused(responding ? (idea.answers ?? []) : idea.lines);
      if (!cue) continue;
      if (!responding) {
        if (idea.answers) {
          if (!unused(idea.answers)) continue;
          this.reply = { key: topic, tick };
        }
        if (idea.spotlight) {
          const h = idea.spotlight;
          this.spotlights.set(h.id, { tick, score: kda(h), kills: h.kills });
        }
        this.told.add(idea.key);
        this.last.set(idea.title, tick);
        this.lastStory = tick;
      }
      return {
        title: idea.title,
        detail: idea.detail,
        focus: idea.focus,
        report: idea.report,
        priority: 0,
        cue,
        tick,
        text: commentary[cue][2],
      };
    }
  }

  private rivalries(ideas: Story[], current: Call, answer?: string) {
    const { tick } = this.game;
    for (const r of this.rivals.values()) {
      const [blue, red] = r.pair;
      const id = `${blue.id}-${red.id}`;
      const [a, b] = r.wins;
      const first = r === this.opening;
      const even = a === b;
      const again = r.previous >= 0 && r.previous !== r.last;
      const leader = a > b ? 0 : 1;
      const byLeader = (x: Cue, y: Cue) => byTeam(leader, x, y);
      const score = `Blue’s ${hero(blue)} ${a}–${b} Red’s ${hero(red)}`;
      const detail = `${score} · since ${clock(r.started)}`;
      const winner = r.pair[r.last];
      // A pair's lifetime score survives kills by other players.
      if (a + b >= 2 && tick - r.tick < 14 * HZ && winner.alive) {
        const lines: Cue[] = [];
        if (first && a + b === 2 && again) lines.push('firstPayback');
        if (first && again && r.last !== r.first && r.wins[r.last] === 1) lines.push('firstPaid');
        if (
          first &&
          r.last === r.first &&
          !again &&
          tick - r.started >= 60 * HZ &&
          near(current.focus, winner, 1450)
        )
          lines.push('earlyRepeat');
        if (again && r.wins[r.last] === 1 && r.wins[1 - r.last] === 2) lines.push('duelBounce');
        if (again && r.last !== r.first && even) lines.push('duelDone');
        if (r.wins[r.last] === 3) lines.push('duelClear');
        if (again) lines.push('duelSwitch');
        if (lines.length)
          ideas.push({
            key: `answer-${id}-${a + b}`,
            rank: first ? 97 : 91,
            title: 'Rivalry',
            detail,
            focus: winner,
            lines,
          });
      }
      if (tick - r.tick < 20 * HZ || !blue.alive || !red.alive) continue;
      const key = `duel-${id}-${a + b}`;
      const lastKey = `last-${id}-${a + b}`;
      // Once asked, the score remains relevant even if the two back away.
      const answering = answer === key || answer === lastKey;
      const active =
        near(current.focus, blue, 1450) ||
        tick - Math.max(blue.damageLog[red.id], red.damageLog[blue.id]) < 3 * HZ;
      if (!answering && (!active || !near(blue, red, 1600))) continue;
      const lines: Cue[] = [],
        answers: Cue[] = [];
      if (first) {
        lines.push('firstAgain');
        if (even) answers.push('firstEven');
        if (!even && leader !== r.first) answers.push('firstReversed');
        if (!even && leader === r.first) answers.push('firstUnbeaten');
        if (!a || !b) answers.unshift(byLeader('firstForBlue', 'firstForRed'));
      }
      if (blue.hero === red.hero) lines.push(named[blue.hero][2], 'mirrorWatch');
      if (a && b) lines.push('scoreAgain');
      if (a + b >= 3) lines.push('duelOrder', 'duelBeat');

      lines.push('duelBack', 'duelReset');
      if (even) answers.push('duelLevel');
      if (!even) {
        if (Math.max(a, b) === 3) answers.push(byLeader('duelThreeBlue', 'duelThreeRed'));
        if (Math.max(a, b) === 2 && (!a || !b))
          answers.push(byLeader('duelTwiceBlue', 'duelTwiceRed'));
        if (a + b === 1) answers.push(byLeader('duelOneBlue', 'duelOneRed'));
        answers.push(byLeader('duelUpBlue', 'duelUpRed'));
      }
      if (a && b) answers.push('duelBoth');
      const latest = byTeam(r.last, 'duelAgainBlue', 'duelAgainRed');
      if (a + b >= 2 && !this.told.has(key))
        ideas.push({
          key: lastKey,
          rank: 52,
          title: 'Head to head',
          report: { kind: 'duel', pair: r.pair, wins: r.wins },
          focus: blue,
          detail,
          lines: ['duelAgain'],
          answers: [latest],
        });
      if (this.told.has(lastKey)) continue;
      answers.push(latest);
      ideas.push({
        key,
        title: 'Head to head',
        report: { kind: 'duel', pair: r.pair, wins: r.wins },
        focus: blue,
        rank: first ? 86 : Math.min(83, 55 + 7 * (a + b)),
        detail,
        lines,
        answers,
      });
    }
  }

  private battles(ideas: Story[], current: Call) {
    const { tick, drakes } = this.game;
    const last = this.objective;
    if (last && tick - last.tick < 18 * HZ) {
      const { team } = last;
      const won = this.fights.find(
        (f) =>
          f.end <= last.tick &&
          last.tick - f.end <= 22 * HZ &&
          near(f, last.at, 3700) &&
          f.kills[team] >= 2 &&
          f.kills[team] > f.kills[1 - team],
      );
      if (won)
        ideas.push({
          key: `convert-${won.start}`,
          rank: 93,
          title: 'After the fight',
          detail: `${teamNames[team]} · ${won.kills[team]}–${won.kills[1 - team]} at ${clock(won.start)} · ${last.tower ? 'turret' : 'objective'} at ${clock(last.tick)}`,
          focus: last.at,
          lines: [last.tower ? 'convertFight' : 'convertPit'],
        });
      const prev = this.drakes.at(-2);
      if (prev && this.drakes.at(-1)?.tick === last.tick) {
        const lines: Cue[] = [];
        if (drakes[team] > drakes[1 - team] && this.drakes[0].team !== team)
          lines.push(byTeam(1 - team, 'pitFirstBlue', 'pitFirstRed'));
        lines.push(
          prev.team === team
            ? byTeam(team, 'pitTwiceBlue', 'pitTwiceRed')
            : byTeam(team, 'pitBackBlue', 'pitBackRed'),
        );
        ideas.push({
          key: `dragon-${last.tick}`,
          rank: 95,
          title: 'Dragon control',
          detail: `Drakes · Blue ${drakes[0]}–${drakes[1]} Red · previous at ${clock(prev.tick)}`,
          focus: last.at,
          lines,
        });
      }
    }
    const decisive = this.fights.filter(
      (f) => Math.max(...f.kills) >= 2 && f.kills[0] !== f.kills[1],
    );
    const recent = decisive.find((f) => near(current.focus, f, 1600));
    if (!recent) return;
    const before = decisive.find((f) => recent.start - f.end > 25 * HZ && near(recent, f, 1750));
    const team = recent.kills[0] > recent.kills[1] ? 0 : 1;
    const at = laneAt(recent);
    if (tick - recent.end < (current.title === 'Reversal' ? 26 : 20) * HZ) {
      if (before && tick - recent.end >= 3 * HZ && before.kills[team] < before.kills[1 - team]) {
        ideas.push({
          key: `reverse-${recent.start}`,
          rank: 96,
          title: 'Reversal',
          report: { kind: 'fight', kills: recent.kills },
          focus: recent,
          detail: `${teamNames[1 - team]} won at ${clock(before.start)} · ${teamNames[team]} ${recent.kills[team]}–${recent.kills[1 - team]} now`,
          lines: ['turnAskBack'],
          answers: [byTeam(team, 'fightSwapBlue', 'fightSwapRed'), 'fightHistory'],
        });
      } else if (tick - recent.end >= 4 * HZ && tick - recent.end < 14 * HZ) {
        ideas.push({
          key: `recap-${recent.start}`,
          rank: 90,
          title: 'Fight recap',
          report: { kind: 'fight', kills: recent.kills },
          focus: recent,
          detail: `Fight at ${clock(recent.start)} · Blue ${recent.kills[0]}–${recent.kills[1]} Red`,
          lines: recent.kills[1 - team]
            ? ['tradeCount', 'balance', 'tempo']
            : ['unanswered', byTeam(team, 'fightCleanBlue', 'fightCleanRed')],
        });
      }
      return;
    }
    // Return to a contested location, not an empty stretch of lane.
    if (
      tick - recent.end < 35 * HZ ||
      (current.title !== 'Earlier fight' &&
        ![0, 1].every((side) =>
          this.game.heroes.some((h) => h.team === side && h.alive && near(h, recent, 1600)),
        ))
    )
      return;
    const lines: Cue[] = ['rememberHere', byTeam(team, 'fightBlue', 'fightRed')];
    if (at >= 0 && at === laneAt(current.focus))
      lines.unshift((['rememberTop', 'rememberMid', 'rememberBot'] as const)[at]);
    const answers: Cue[] = [byTeam(team, 'fightLostRed', 'fightLostBlue')];
    if (!recent.kills[1 - team])
      answers.unshift(byTeam(team, 'fightCleanBlue', 'fightCleanRed'), 'unanswered');
    else answers.push('tradeCount');
    if (at === 0) answers.push(byTeam(team, 'fightTopBlue', 'fightTopRed'));
    ideas.push({
      key: `site-${recent.start}`,
      rank: 85,
      title: 'Earlier fight',
      report: { kind: 'fight', kills: recent.kills },
      focus: recent,
      detail: `${clock(recent.start)} · Blue ${recent.kills[0]}–${recent.kills[1]} Red here`,
      lines,
      answers,
    });
  }

  private comebacks(ideas: Story[], current: Call) {
    const { tick } = this.game;
    for (const team of [0, 1]) {
      const side = (blue: Cue, red: Cue) => byTeam(team, blue, red);
      const name = teamNames[team];
      const score = this.scores[team] - this.scores[1 - team];
      const lost = this.killsBehind[team];
      if (lost.amount >= 3 && tick - lost.tick >= 30 * HZ && score >= 0)
        ideas.push({
          key: `score-${team}`,
          title: 'Kill comeback',
          rank: 84,
          focus: current.focus,
          detail: `${name} down ${lost.amount} at ${clock(lost.tick)} · Blue ${this.scores[0]}–${this.scores[1]} Red`,
          lines: [
            score === 0 ? side('killEvenBlue', 'killEvenRed') : side('killLeadBlue', 'killLeadRed'),
          ],
          answers: [
            'cameKills',
            ...(this.opening?.first === 1 - team ? [side('revisitBlue', 'revisitRed')] : []),
          ],
        });
      const peak = this.goldBehind[team];
      const lead = this.margin(team);
      if (peak.amount < threshold || tick - peak.tick < 30 * HZ || lead <= -peak.amount / 2)
        continue;
      const lines: Cue[] = [],
        answers: Cue[] = [];
      const gap = peak.amount + lead;
      let stage = 'closing',
        rank = 76;
      if (lead >= 500) {
        stage = 'ahead';
        rank = 94;
        const swing = this.fights.find(
          (f) =>
            tick - f.end < 18 * HZ &&
            f.kills[team] >= 2 &&
            f.kills[team] > f.kills[1 - team] &&
            (team === 0 ? f.goldBefore : -f.goldBefore) < -200,
        );
        if (swing) {
          lines.push(side('fightTurnBlue', 'fightTurnRed'));
          answers.push('wonBack', 'backFight');
        }
        if (peak.amount > 2000) lines.push(side('goldBigBlue', 'goldBigRed'));
        if (this.leadChanges >= 3) lines.push('returnGold');
        lines.push(peak.amount >= 1600 ? side('goBlue', 'goRed') : side('comeBlue', 'comeRed'));
        if (score < 0) answers.push('cameFarm');
        if (this.opening?.first === 1 - team) answers.push('lostOpener');
      } else if (Math.abs(lead) <= 225) {
        stage = 'level';
        rank = 88;
        lines.push(side('evenBlue', 'evenRed'));
        if (Math.abs(lead) < 70) answers.push('cameEqual');
        answers.push('cameFew');
      } else if (lead < 0) {
        lines.push(side('chipBlue', 'chipRed'));
        if (lead >= -500) answers.push('cameNear');
      } else continue;
      if (gap > 3000) answers.push('cameThree');
      if (gap > 2000) answers.push('cameTwo');
      if (gap > 1000) answers.push('cameThousand');
      if (lead < 0) answers.push('cameHalf');
      if (this.game.drakes[team] < this.game.drakes[1 - team]) answers.push('oneDrake');
      if (this.leadChanges >= 2) answers.push('cameAgain');
      const towers = (t: number) => this.game.towers.filter((u) => u.team === t && u.alive).length;
      if (towers(team) < towers(1 - team)) answers.push('backTower');
      answers.push('spreadGold');
      if (stage !== 'ahead' && this.told.has(`gold-${team}-ahead`)) continue;
      if (stage === 'closing' && this.told.has(`gold-${team}-level`)) continue;
      ideas.push({
        key: `gold-${team}-${stage}`,
        topic: `gold-${team}`,
        rank,
        title: 'Gold comeback',
        report: { kind: 'gold', team, peak: peak.amount },
        focus: current.focus,
        detail: `${name} gold · −${formatNumber(peak.amount)} at ${clock(peak.tick)} → ${lead > 0 ? '+' : lead < 0 ? '−' : ''}${formatNumber(Math.abs(lead))} now`,
        lines,
        answers,
      });
    }
  }

  private performances(ideas: Story[], current: Call) {
    const { heroes, tick } = this.game;
    const first = this.opening;
    for (const h of heroes) {
      if (!h.alive) continue;
      const { team, kills, deaths, assists, spree } = h;
      const best = (stat: 'kills' | 'assists' | 'cs' | 'earned', onTeam = false) =>
        heroes.every((u) => h === u || (onTeam && u.team !== team) || h[stat] > u[stat]);
      const lead = kills >= 3 && best('kills', true);
      const namedCall = named[h.hero][team];
      const earlier = this.spotlights.get(h.id);
      const detail = `${who(h)} · ${kda(h)} K/D/A`;
      const answers: Cue[] = [];
      let rank = 64;
      // A short stat read can follow the player already in shot. Report a
      // landmark only while the number still holds, once per player.
      if (near(h, current.focus, 1450) && !h.inBase && !h.recall) {
        for (const stat of ['kills', 'assists', 'cs', 'level'] as const) {
          const value = h[stat];
          if (stat === 'level') {
            if (value !== 11 && value !== 16) continue;
          } else if (!value || value % (stat === 'cs' ? 50 : 5) !== 0) continue;
          ideas.push({
            key: `milestone-${h.id}-${stat}-${h[stat]}`,
            title: 'Player milestone',
            report: { kind: 'milestone', stat },
            rank: 71,
            lines: [namedCall],
            focus: h,
            detail: `${detail} · Lv ${h.level} · ${h.cs} last hits`,
          });
        }
      }
      if (first && tick - first.started > 60 * HZ && first.pair[team] === h) {
        if (team === first.first && kills >= 3) {
          if (!deaths) answers.push('firstStill');
          if (lead) answers.push('firstBoss');
          if (answers.length) {
            // A second look much later can link the same player's lead to the opener.
            if (earlier && tick - earlier.tick >= 120 * HZ && tick - first.started >= 300 * HZ)
              ideas.push({
                key: 'first-star',
                title: 'First blood revisited',
                rank: 74,
                lines: ['firstLate'],
                answers: [...answers],
                focus: h,
                detail: `${detail} · first blood at ${clock(first.started)}`,
              });
            rank = 89;
          }
        } else if (team !== first.first && kills >= 3) {
          if (kills === 3) answers.push('firstLost');
          if (kills > deaths) answers.push('earlyReturn');
          if (answers.length) rank = 84;
        }
      }
      const start = this.roughStart.get(h.id);
      if (start !== undefined && tick - start > 30 * HZ && kills > deaths) {
        if (deaths === 2) answers.push('brokeStart');
        if (spree === 3 && kills === 3) answers.push('recoverRun');
        answers.push('killsRecover');
        rank = 89;
      }
      if (spree >= 3 && this.stopped.has(h.id)) {
        answers.unshift('returnForm');
        rank = Math.max(rank, 87);
      }
      if (assists >= 4) {
        if (!deaths) answers.push('starUntouched');
        if (best('assists')) answers.push('starSupport');
        if (best('assists', true)) answers.push('starSetups');
        if (answers.length) rank = Math.max(rank, 81);
      }
      if (kills >= 3) {
        if (!deaths) answers.push('starPerfect');
        if (lead && kills >= 5) answers.push('starFive');
        if (best('kills')) answers.push('bestMap');
        if (lead) answers.push('bestKiller');
        if (kills * 2 >= this.scores[team]) answers.push('starHalf');
        if (spree >= 3) answers.push('starBounty', 'starLead');
        if (lead) rank = Math.max(rank, 79);
      }
      if (kills + assists >= 5) {
        if (!deaths) answers.push('starDeathless');
        if (2 * (kills + assists) > this.scores[team]) answers.push('starInvolved', 'starTogether');
      }
      // A new takedown can pay off a much earlier individual spotlight.
      if (
        earlier &&
        tick - earlier.tick >= 120 * HZ &&
        kills >= earlier.kills + 2 &&
        near(current.focus, h, 1450) &&
        [...this.rivals.values()].some((r) => r.pair[r.last] === h && tick - r.tick < 12 * HZ)
      )
        ideas.push({
          key: `follow-${h.id}`,
          title: 'Player update',
          rank: 92,
          lines: answers,
          focus: h,
          detail: `${who(h)} · ${earlier.score} at ${clock(earlier.tick)} → ${kda(h)} now`,
        });
      if (answers.length)
        ideas.push({
          key: `hero-${h.id}`,
          title: 'Player spotlight',
          spotlight: h,
          rank,
          lines: [namedCall],
          answers,
          focus: h,
          detail,
        });

      const behind = this.farmBehind.get(h.id);
      const other = laneOpponent(h, heroes);
      if (
        behind &&
        behind.amount >= 6 &&
        tick - behind.tick >= 35 * HZ &&
        other &&
        h.cs - other.cs >= 5
      ) {
        const farm: Cue[] = ['takeFarm', 'takeFarmMore'];
        if (h.level > other.level) farm.push('unbeatenFarm');
        ideas.push({
          key: `farm-${h.id}`,
          title: 'Lane turnaround',
          report: { kind: 'farm', margin: h.cs - other.cs },
          spotlight: h,
          rank: 82,
          lines: [namedCall],
          answers: farm,
          focus: h,
          detail: `${who(h)} · −${behind.amount} last hits at ${clock(behind.tick)} → +${h.cs - other.cs} now`,
        });
      }
      if (h.cs >= 60 && best('cs'))
        ideas.push({
          key: `cs-${h.id}`,
          title: 'Player spotlight',
          spotlight: h,
          rank: 61,
          lines: [namedCall],
          answers: ['starFarm'],
          focus: h,
          detail: `${who(h)} · ${h.cs} last hits`,
        });
      if (tick >= 300 * HZ && best('earned'))
        ideas.push({
          key: `income-${h.id}`,
          title: 'Player spotlight',
          spotlight: h,
          rank: 60,
          lines: [namedCall],
          answers: ['starRich'],
          focus: h,
          detail: `${who(h)} · ${formatNumber(h.earned)} gold earned`,
        });
    }
  }

  held(team: number) {
    const saved = this.savedBase[team];
    return saved && this.game.tick - saved.tick >= 15 * HZ ? saved : undefined;
  }

  ending(team: number): { cue: Cue; detail: string } {
    const { tick } = this.game;
    const name = teamNames[team];
    const peak = this.goldBehind[team];
    const first = this.opening;
    const hold = this.held(team);
    if (hold)
      return {
        cue: byTeam(team, 'winHoldBlue', 'winHoldRed'),
        detail: `${name}’s Nexus was down to ${formatNumber(hold.hp)} HP at ${clock(hold.tick)}.`,
      };
    if (peak.amount >= threshold && tick - peak.tick >= 30 * HZ)
      return {
        cue: byTeam(team, 'winBackBlue', 'winBackRed'),
        detail: `${name} trailed by ${formatNumber(peak.amount)} gold at ${clock(peak.tick)}.`,
      };
    if (first && tick - first.started >= 120 * HZ)
      return {
        cue:
          team === first.first
            ? byTeam(team, 'winOpenBlue', 'winOpenRed')
            : byTeam(team, 'winAnswerBlue', 'winAnswerRed'),
        detail: `${who(first.pair[first.first])} got the opener at ${clock(first.started)} and finished ${kda(first.pair[first.first])}.`,
      };
    return { cue: byTeam(team, 'victoryBlue', 'victoryRed'), detail: '' };
  }
}
