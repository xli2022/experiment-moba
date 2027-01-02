import { HZ } from '../game/commands';
import type { Game, Unit } from '../game/game';
import { near, type Point } from '../game/map';
import { commentary, recording, type Cue } from './commentaryBank';
import { byTeam, health, reactionTicks, reuseTicks } from './coverage';
import { isAnalyst, secondsFor } from './spoken';
import { oldest } from './dialogue';
import type { Call } from './narration';

// A local fight builds from the first trade to pressure and then a finish.
// Use the positions at impact: a retreat or a respawn must not move the fight.
export type Intensity = 0 | 1 | 2 | 3;
type Moment = Point & {
  tick: number;
  actor: number;
  target?: number;
  damage: number;
  kind: 'hit' | 'ultimate' | 'kill';
};

export class FightPacing {
  private moments: Moment[] = [];
  private lastBreak = -Infinity;
  private lastRecap = -Infinity;
  private peak?: { tick: number; at: Point };

  // Pick a beat once per line. Rerolling every tick would bias almost every
  // pause toward the shortest possible gap.
  private beat = 0;

  constructor(
    private g: Game,
    private random = Math.random,
  ) {}

  pause(line: Call, incoming: number, answering: boolean) {
    const r = this.beat;
    // A new play can shorten the silence, even after a long analysis.
    if (incoming >= 3) return 0.04 + 0.1 * r;
    if (incoming === 2) return 0.07 + 0.14 * r;
    const heat = line.intensity ?? 0;
    if (!incoming && line.priority >= 3 && !this.level(line.focus)) return 0.32 + 0.9 * r;
    if (heat === 3) return 0.06 + 0.24 * r;
    if (heat === 2 || incoming === 1) return 0.1 + 0.36 * r;
    if (answering || line.text.endsWith('?') || ['intro', 'opener', 'welcome'].includes(line.cue))
      return 0.16 + 0.32 * r;
    if (heat === 1) return 0.2 + 0.68 * r;
    // Leave a little more room to take in a stat or a longer explanation.
    const rest = secondsFor(line) >= 4 ? 0.38 : 0;
    return 0.36 + rest + 1.64 * r * r;
  }

  record(kind: Moment['kind'], actor: Unit, at: Point, victim?: Unit, damage = 0) {
    const { tick } = this.g;
    this.moments.push({
      tick,
      kind,
      actor: actor.id,
      target: victim?.id,
      damage: victim ? damage / victim.max : 0,
      x: at.x,
      z: at.z,
    });
    while (this.moments[0].tick < tick - 7 * HZ) this.moments.shift();
  }

  level(at: Point): Intensity {
    const { tick, cores } = this.g;
    if (cores.some((c) => near(c, at, 1400) && tick - c.lastHit < 2 * HZ)) return 3;
    const involved = new Set<number>();
    let hits = 0,
      burst = 0,
      kills = 0,
      ults = 0,
      recent = false;
    for (let i = this.moments.length - 1; i >= 0; i--) {
      const m = this.moments[i];
      const age = tick - m.tick;
      if (age > 6 * HZ) break;
      if (!near(m, at, 1450)) continue;
      recent = true;
      if (age > 3 * HZ) continue;
      involved.add(m.actor);
      if (m.target !== undefined) involved.add(m.target);
      if (m.kind === 'kill') kills++;
      else if (m.kind === 'ultimate') ults++;
      else {
        hits++;
        burst += m.damage;
      }
    }
    if (
      kills >= 2 ||
      (kills && involved.size >= 4) ||
      (hits && ults >= 2) ||
      (hits >= 3 && involved.size >= 5) ||
      burst >= 0.85
    )
      return 3;
    if (kills || (hits && ults) || involved.size >= 4 || burst >= 0.38) return 2;
    return recent ? 1 : 0;
  }

  // Only an actual escalation can break a sentence. Keep the last words
  // when a line is almost done and protect the payoff from a second cut.
  cut(current: Call, event: Call, played: ReadonlyMap<Cue, number>): Call | undefined {
    const { tick } = this.g;
    const elapsed = (tick - current.tick) / HZ;
    const left = secondsFor(current) - elapsed;
    const result = event.priority >= 3;
    if (
      current.priority >= 3 ||
      current.interrupt ||
      left < (result ? 0.45 : 0.72) ||
      elapsed < (result ? 0.75 : 1.2) ||
      tick - this.lastBreak < (result ? 4 : 11) * HZ ||
      tick - event.tick > (result ? 1 : 0.55) * HZ
    )
      return;
    const heat = this.level(event.focus);
    if (!result && event.title !== 'Base defense') {
      if (
        event.title !== 'In danger' &&
        event.title !== 'Tower dive' &&
        event.title !== 'At the pit' &&
        heat < 2
      )
        return;
      if (current.priority >= 2 || ((current.intensity ?? 0) >= 2 && event.priority < 2)) return;
      if (event.title === 'Skirmish' && heat < 3) return;
      if (event.title === 'In danger' && health(event.focus as Unit) > 0.15 && heat < 2) return;
    }
    const analyst = !isAnalyst(current);
    const choices = interruptions(event, analyst, heat);
    if (!analyst && choices.length && recording(event.cue) !== 'analyst') choices.push(event.cue);
    const fresh = choices.filter(
      (key) =>
        (recording(key) === 'analyst') === analyst &&
        tick - (played.get(key) ?? -Infinity) >= reactionTicks,
    );
    if (!fresh.length) return;
    const cue = oldest(played, fresh);
    this.lastBreak = tick;
    return { ...event, cue, text: commentary[cue][2], interrupt: true };
  }

  settle(current: Call, played: ReadonlyMap<Cue, number>): Call | undefined {
    const { tick } = this.g;
    if (!this.peak || tick - this.peak.tick < 3 * HZ) return;
    const { tick: peak, at } = this.peak;
    this.peak = undefined;
    if (
      tick - this.lastRecap < 70 * HZ ||
      tick - peak > 8 * HZ ||
      !near(at, current.focus, 1500) ||
      this.level(at) > 1
    )
      return;
    const cue = oldest(played, ['endReset', 'endBreath', 'endQuiet', 'endClose']);
    if (tick - (played.get(cue) ?? -Infinity) < reuseTicks) return;
    this.lastRecap = tick;
    return {
      cue,
      title: 'Regroup',
      detail: '',
      focus: at,
      tick,
      priority: 0,
      text: commentary[cue][2],
    };
  }

  present(line: Call): Call {
    this.beat = this.random();
    const local = this.level(line.focus);
    let intensity: Intensity = local;
    if (line.priority >= 4 || (line.title === 'Base defense' && line.priority > 0)) intensity = 3;
    else if (line.priority >= 2) intensity = local >= 2 ? 3 : 2;
    else if (line.priority === 1 && !local) intensity = 1;
    if (local === 3 && line.title !== 'Base defense')
      this.peak = { tick: this.g.tick, at: { x: line.focus.x, z: line.focus.z } };
    return { ...line, intensity };
  }
}

// Use a complete reaction in the other voice, preserving the team, target
// and play. Leave the original queued if there is no fitting interruption.
function interruptions(event: Call, analyst: boolean, heat: Intensity): Cue[] {
  const { cue, team, title } = event;
  const side = (blue: Cue, red: Cue) => byTeam(team!, blue, red);
  switch (title) {
    case 'First blood':
      return analyst ? [side('quickFirstBlue', 'quickFirstRed')] : [cue];
    case 'Trade':
      return analyst ? ['clapBack'] : ['stopTrade'];
    case 'Ace':
      return analyst ? ['wiped'] : ['rushAce'];
    case 'Shutdown':
      return analyst ? ['bountyDown'] : ['stopShut'];
    case 'Turnaround':
      return analyst ? ['bigTurn'] : [cue];
    case 'Multi-kill':
      if (cue === 'triple' || (event.report?.kind === 'kill' && event.report.chain === 3))
        return analyst ? ['threeNow'] : ['rushTriple'];
      if (cue === 'multi') return analyst ? ['nextDown'] : ['rushKill'];
      return analyst ? ['doubleNow'] : ['rushDouble'];
    case 'Kill streak':
    case 'Rematch':
      return analyst ? [] : [cue];
    case 'Takedown':
      return analyst
        ? [side('quickBlue', 'quickRed'), side('snatchBlue', 'snatchRed'), 'openerKill']
        : [side('stopPickBlue', 'stopPickRed'), 'stopTakedown', 'stopKill'];
    case 'Objective': {
      if (!analyst) return [cue];
      const objective: Partial<Record<Cue, Cue>> = {
        drakeBlue: 'blueDragon',
        drakeRed: 'redDragon',
        baronBlue: 'blueBaron',
        baronRed: 'redBaron',
        soul: 'soulTaken',
      };
      const answer = objective[cue];
      return answer ? [answer] : [];
    }
    case 'Inhibitor down':
      return analyst ? ['opened', 'baseBreak'] : ['stopInhib'];
    case 'Turret down':
      if (cue === 'exposed' || cue === 'noTurrets') return analyst ? ['lastTower'] : [cue];
      if (cue !== 'towerFirst' && heat < 2) return [];
      return analyst ? ['ohTower'] : ['stopPush'];
    case 'Base defense':
      return analyst ? ['atCore', 'onCore'] : ['stopCore'];
    case 'In danger': {
      const low = health(event.focus as Unit) < 0.11;
      const options: Cue[] = analyst
        ? [side('blueHurt', 'redHurt'), 'checkLife', 'soLow', 'haveToGo', 'caughtLow']
        : ['stopDanger', side('stopBlue', 'stopRed'), 'stopNear'];
      if (low) options.unshift(analyst ? 'lastLife' : side('blueLast', 'redLast'));
      return options;
    }
    case 'Tower dive':
      return analyst ? ['seeDive'] : ['stopDive'];
    case 'Ultimate':
      return analyst ? ['ultLook', 'ultRush', 'diveUlt'] : ['stopUlt'];
    case 'Crowd control':
      return analyst
        ? ['catchWait', 'catchWatch']
        : [
            cue === 'stun'
              ? 'stopStun'
              : cue === 'root'
                ? 'stopRoot'
                : cue === 'charm'
                  ? 'stopCharm'
                  : 'stopCatch',
          ];
    case 'At the pit':
      if (!['last', 'contest', 'bothTeams'].includes(cue)) return [];
      return analyst ? ['atPit'] : ['stopPit'];
    case 'Skirmish': {
      if (heat < 2) return [];
      if (analyst)
        return ['swarm', 'brawl', 'teamfight', 'allIn', 'fullFight'].includes(cue)
          ? ['seeAll', 'joinBattle', 'growing']
          : ['hereTheyGo', 'fightTurn'];
      const lanes: Partial<Record<Cue, Cue>> = {
        topFight: 'stopTop',
        midFight: 'stopMid',
        bottomFight: 'stopBottom',
      };
      return [lanes[cue] ?? 'stopFight', 'stopFight'];
    }
    default:
      return [];
  }
}
